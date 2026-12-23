#!/usr/bin/env python3
"""Measure deployable site artifacts offline.

Usage: python3 scripts/measure-blood.py DIR [DIR ...]

For each directory walk real files (no symlinks), skipping dotfiles/dirs,
.git, stats.json and motion/ mounts. Compress every file independently with
gzip -9 (mtime=0) and Brotli q=11 when libbrotlienc.so.1 is loadable, keep the
smallest of raw/gzip/brotli per file, then sum by artifact group. Output JSON.
"""
import argparse
import ctypes
import ctypes.util
import gzip
import json
import os
import sys
from pathlib import PurePosixPath

GROUPS = (
    'wasm', 'scripts', 'shaders', 'other_web_text',
    'images', 'fonts', 'notices_other',
)
IMAGES = {'.png', '.jpg', '.jpeg', '.webp', '.avif', '.gif', '.svg', '.ico', '.bmp'}
FONTS = {'.woff', '.woff2', '.ttf', '.otf', '.eot'}
TEXT = {'.html', '.htm', '.css', '.json', '.txt', '.md', '.xml', '.map',
        '.webmanifest', '.csv'}


def load_brotli():
    for name in ('libbrotlienc.so.1', ctypes.util.find_library('brotlienc')):
        if not name:
            continue
        try:
            lib = ctypes.CDLL(name)
        except OSError:
            continue
        lib.BrotliEncoderMaxCompressedSize.argtypes = [ctypes.c_size_t]
        lib.BrotliEncoderMaxCompressedSize.restype = ctypes.c_size_t
        lib.BrotliEncoderCompress.argtypes = [
            ctypes.c_int, ctypes.c_int, ctypes.c_int, ctypes.c_size_t,
            ctypes.c_void_p, ctypes.POINTER(ctypes.c_size_t), ctypes.c_void_p,
        ]
        lib.BrotliEncoderCompress.restype = ctypes.c_int
        return lib
    return None


def brotli_size(lib, data):
    if lib is None:
        return None
    try:
        n = len(data)
        capacity = lib.BrotliEncoderMaxCompressedSize(n) or n + 64
        out = ctypes.create_string_buffer(max(capacity, 1))
        out_size = ctypes.c_size_t(len(out))
        src = ctypes.create_string_buffer(data if data else b'\0', max(n, 1))
        ok = lib.BrotliEncoderCompress(
            11, 22, 0, n, src, ctypes.byref(out_size), out,
        )
        return out_size.value if ok else None
    except Exception:
        return None


def classify(rel):
    parts = PurePosixPath(rel).parts
    low = parts[-1].lower()
    if 'notices' in parts[:-1] or 'license' in low or 'notice' in low or 'ofl' in low:
        return 'notices_other'
    ext = PurePosixPath(low).suffix
    if ext == '.wasm':
        return 'wasm'
    if ext in {'.js', '.mjs', '.cjs'}:
        return 'scripts'
    if ext in {'.wgsl', '.glsl', '.vert', '.frag'}:
        return 'shaders'
    if ext in IMAGES:
        return 'images'
    if ext in FONTS:
        return 'fonts'
    if ext in TEXT:
        return 'other_web_text'
    return 'notices_other'


def skipped_name(name, is_dir):
    return name.startswith('.') or (is_dir and name == 'motion') or (
        not is_dir and name == 'stats.json')


def walk_files(root):
    stack = [(root, '')]
    while stack:
        path, prefix = stack.pop()
        try:
            entries = sorted(os.scandir(path), key=lambda e: e.name)
        except OSError as exc:
            raise SystemExit(f'measure-blood: cannot read {path}: {exc}')
        dirs = []
        for entry in entries:
            name = entry.name
            is_dir = entry.is_dir(follow_symlinks=False)
            if skipped_name(name, is_dir) or entry.is_symlink():
                continue
            rel = f'{prefix}/{name}' if prefix else name
            if is_dir:
                dirs.append((entry.path, rel))
            elif entry.is_file(follow_symlinks=False):
                yield rel, entry.path
        stack.extend(reversed(dirs))


def logical_root(arg):
    path = os.path.normpath(arg)
    if os.path.isabs(arg):
        name = os.path.basename(path.rstrip(os.sep))
        return name or '.'
    return path.replace(os.sep, '/')


def measure_dir(arg, brotli_lib):
    if not os.path.isdir(arg):
        raise SystemExit(f'measure-blood: not a directory: {arg}')
    if os.path.islink(arg):
        raise SystemExit(f'measure-blood: refusing symlink directory: {arg}')
    sums = {
        g: {'files': 0, 'raw': 0, 'gzip': 0,
            'brotli': 0 if brotli_lib is not None else None, 'best': 0}
        for g in GROUPS
    }
    wasm_files = []
    for rel, full in walk_files(arg):
        try:
            with open(full, 'rb') as handle:
                data = handle.read()
        except OSError as exc:
            raise SystemExit(f'measure-blood: cannot read {rel}: {exc}')
        raw = len(data)
        gz = len(gzip.compress(data, compresslevel=9, mtime=0))
        br = brotli_size(brotli_lib, data)
        best = min(raw, gz, br) if br is not None else min(raw, gz)
        group = classify(rel)
        acc = sums[group]
        acc['files'] += 1
        acc['raw'] += raw
        acc['gzip'] += gz
        if acc['brotli'] is not None:
            acc['brotli'] += br if br is not None else 0
        acc['best'] += best
        if group == 'wasm':
            wasm_files.append({
                'path': rel, 'raw': raw, 'gzip': gz,
                'brotli': br, 'best': best,
            })
    sums['wasm']['files_list'] = wasm_files
    total = {'files': 0, 'raw': 0, 'gzip': 0,
             'brotli': 0 if brotli_lib is not None else None, 'best': 0}
    for group in GROUPS:
        acc = sums[group]
        total['files'] += acc['files']
        total['raw'] += acc['raw']
        total['gzip'] += acc['gzip']
        if total['brotli'] is not None:
            total['brotli'] += acc['brotli'] or 0
        total['best'] += acc['best']
    return {
        'directory': logical_root(arg),
        'groups': sums,
        'total': total,
    }


def main(argv=None):
    parser = argparse.ArgumentParser(
        description='Offline raw/gzip/brotli size report for deployable site directories.',
    )
    parser.add_argument('directories', nargs='+', help='site artifact directories')
    args = parser.parse_args(argv)
    brotli_lib = load_brotli()
    report = {
        'brotli': brotli_lib is not None,
        'directories': [measure_dir(d, brotli_lib) for d in args.directories],
    }
    json.dump(report, sys.stdout, indent=2)
    sys.stdout.write('\n')


if __name__ == '__main__':
    main()
