#!/usr/bin/env python3
"""Offline regression checks for a staged Blood release site folder."""
import hashlib
import posixpath
import re
import sys
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit

SAME_HOSTS = {"musaddiqr.com", "www.musaddiqr.com"}
BASE_RE = re.compile(r"^/assets/blood-[0-9a-f]{16}/$")
CSS_COMMENT_RE = re.compile(r"/\*.*?\*/", re.S)
CSS_URL_RE = re.compile(r"""url\(\s*(?:"([^"]*)"|'([^']*)'|([^)]*?))\s*\)""", re.I)
CSS_IMPORT_RE = re.compile(r"""@import\s+(?:"([^"]*)"|'([^']*)')""", re.I)

RESOURCE_ATTRS = {
    "img": ("src",),
    "source": ("src",),
    "video": ("src", "poster"),
    "audio": ("src",),
    "track": ("src",),
    "iframe": ("src",),
    "embed": ("src",),
    "input": ("src",),
    "object": ("data",),
}


class CheckError(Exception):
    pass


VOID_TAGS = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class Landing(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.tags = []
        self.paths = []
        self.script_data = []
        self.style_data = []
        self._stack = []
        self._in_script = False
        self._in_style = False
        self._buf = []

    def _record(self, tag, attrs):
        tag = tag.lower()
        attrs = [(k.lower(), v or "") for k, v in attrs]
        self.tags.append((tag, attrs))
        self.paths.append(tuple(self._stack))
        if tag not in VOID_TAGS:
            self._stack.append(tag)
        if tag == "script":
            self._in_script = True
            self._buf = []
        elif tag == "style":
            self._in_style = True
            self._buf = []

    def handle_starttag(self, tag, attrs):
        self._record(tag, attrs)

    def handle_startendtag(self, tag, attrs):
        tag = tag.lower()
        self.tags.append((tag, [(k.lower(), v or "") for k, v in attrs]))
        self.paths.append(tuple(self._stack))
        if tag == "script":
            self._in_script = False
            self._buf = []
        elif tag == "style":
            self._in_style = False
            self._buf = []

    def handle_data(self, data):
        if self._in_script or self._in_style:
            self._buf.append(data)

    def handle_endtag(self, tag):
        tag = tag.lower()
        if tag == "script" and self._in_script:
            self.script_data.append("".join(self._buf))
            self._in_script = False
        elif tag == "style" and self._in_style:
            self.style_data.append("".join(self._buf))
            self._in_style = False
        if self._stack:
            if self._stack[-1] == tag:
                self._stack.pop()
            elif tag in self._stack:
                while self._stack and self._stack[-1] != tag:
                    self._stack.pop()
                if self._stack:
                    self._stack.pop()


class Site:
    def __init__(self, root, base):
        self.root = root
        self.base = base

    def resolve(self, ref, from_path=None, *, allow_external=False):
        ref = ref.strip()
        if not ref or ref.startswith("#"):
            return None
        u = urlsplit(ref)
        scheme = u.scheme.lower()
        if scheme:
            if scheme == "javascript":
                raise CheckError(f"javascript URL: {ref!r}")
            if scheme in ("data", "mailto", "tel", "sms", "blob", "about"):
                return None
            if scheme not in ("http", "https"):
                raise CheckError(f"unsupported URL scheme: {ref!r}")
        if scheme or u.netloc:
            host = (u.hostname or "").lower()
            if host not in SAME_HOSTS:
                if allow_external:
                    return None
                raise CheckError(f"external URL not allowed: {ref!r}")
            decoded = unquote(u.path or "/")
            if not decoded.startswith("/"):
                decoded = "/" + decoded
        else:
            raw = u.path
            if not raw:
                return None
            decoded = unquote(raw)
            if not decoded.startswith("/"):
                base = from_path if from_path is not None else self.base
                base_dir = base if base.endswith("/") else posixpath.dirname(base) + "/"
                decoded = posixpath.join(base_dir, decoded)
        if "\x00" in decoded or "\\" in decoded:
            raise CheckError(f"unsafe path character in URL: {ref!r}")
        if any(seg == ".." for seg in decoded.split("/")):
            raise CheckError(f"path escape: {ref!r}")
        trail = decoded.endswith("/")
        norm = posixpath.normpath(decoded)
        if not norm.startswith("/"):
            norm = "/" + norm
        site_path = norm
        if trail and site_path != "/":
            site_path += "/"
        candidate = (self.root / site_path.lstrip("/")).resolve()
        if not candidate.is_relative_to(self.root):
            raise CheckError(f"path escapes site root: {ref!r}")
        if site_path.endswith("/") or candidate.is_dir():
            candidate = (candidate / "index.html").resolve()
            if not candidate.is_relative_to(self.root):
                raise CheckError(f"path escapes site root: {ref!r}")
        if not candidate.is_file():
            raise CheckError(f"missing file for {ref!r}: {site_path}")
        return site_path, candidate


def check_required(root, rel, errors):
    path = (root / rel).resolve()
    if not path.is_relative_to(root):
        errors.append(f"{rel} escapes site root")
        return None
    if not path.is_file():
        errors.append(f"missing {rel}")
        return None
    if path.stat().st_size == 0:
        errors.append(f"empty {rel}")
        return None
    return path


def check_base(parser, errors):
    bases = [attrs for tag, attrs in parser.tags if tag == "base"]
    if len(bases) != 1:
        errors.append(f"expected exactly one <base>, found {len(bases)}")
        return None
    hrefs = [value for key, value in bases[0] if key == "href"]
    if len(hrefs) != 1:
        errors.append(f"expected exactly one href on <base>, found {len(hrefs)}")
        return None
    href = hrefs[0].strip()
    if not BASE_RE.fullmatch(href):
        errors.append(f"invalid base href {href!r}; expected /assets/blood-<16 lowercase hex>/")
        return None
    return href


def check_landing(site, parser, errors):
    base = site.base
    css_queue = []
    css_seen = set()

    def add_css(result, force=False):
        if not result:
            return
        site_path, file_path = result
        if site_path in css_seen:
            return
        if force or site_path.lower().endswith(".css"):
            css_seen.add(site_path)
            css_queue.append((site_path, file_path))

    def check_ref(ref, from_path, allow_external, where):
        try:
            return site.resolve(ref, from_path, allow_external=allow_external)
        except CheckError as exc:
            errors.append(f"{where}: {exc}")
            return None

    def scan_css(text, from_path, where):
        clean = CSS_COMMENT_RE.sub("", text)
        for match in CSS_URL_RE.finditer(clean):
            ref = next((g for g in match.groups() if g is not None), "").strip()
            if not ref:
                continue
            result = check_ref(ref, from_path, False, where)
            if result:
                add_css(result)
        for match in CSS_IMPORT_RE.finditer(clean):
            ref = (match.group(1) or match.group(2) or "").strip()
            if not ref:
                continue
            result = check_ref(ref, from_path, False, where)
            if result:
                add_css(result, force=True)

    scripts = [attrs for tag, attrs in parser.tags if tag == "script"]
    if len(scripts) != 1:
        errors.append(f"expected exactly one <script> (host/host.js), found {len(scripts)}")
    for index, attrs in enumerate(scripts):
        body = parser.script_data[index] if index < len(parser.script_data) else ""
        if body.strip():
            errors.append("inline script content is not allowed")

    canonical_count = 0
    og_image_count = 0
    for tag, attrs in parser.tags:
        data = {}
        for key, value in attrs:
            data[key] = value
            if key.startswith("on"):
                errors.append(f"inline handler {key!r} on <{tag}>")
            if key in ("href", "src", "action", "poster", "data", "xlink:href") and "javascript:" in value.lower():
                errors.append(f"javascript: URL in {key!r} on <{tag}>")

        if tag in ("base", "style"):
            continue

        if tag == "script":
            src = data.get("src", "").strip()
            if not src:
                errors.append("inline <script> without src is not allowed")
            else:
                result = check_ref(src, base, False, "<script src>")
                if result and result[0] != base + "host/host.js":
                    errors.append(f"<script src> must be host/host.js, found {result[0]}")
            if data.get("type", "").strip().lower() != "module":
                errors.append("<script> must have type=module")

        elif tag == "meta":
            prop = data.get("property", "").strip().lower()
            name = data.get("name", "").strip().lower()
            content = data.get("content", "").strip()
            if name in ("robots", "googlebot", "bingbot", "yandex") or prop == "robots":
                tokens = set(re.split(r"[\s,]+", content.lower()))
                if "noindex" in tokens or "none" in tokens:
                    errors.append(f"robots meta contains noindex: {content!r}")
            if prop == "og:image" or name == "og:image":
                og_image_count += 1
                if not content:
                    errors.append("og:image meta is empty")
                else:
                    result = check_ref(content, base, False, "<meta og:image>")
                    if result is None:
                        errors.append(f"og:image must resolve to a same-site file: {content!r}")
            elif prop in ("og:image:url", "og:image:secure_url") or name in ("og:image:url", "og:image:secure_url"):
                if content:
                    result = check_ref(content, base, False, "<meta og:image:url>")
                    if result is None:
                        errors.append(f"og:image:url must resolve to a same-site file: {content!r}")

        elif tag == "link":
            rel = set(data.get("rel", "").lower().split())
            href = data.get("href", "").strip()
            if "canonical" in rel:
                canonical_count += 1
                if not href:
                    errors.append("canonical link is missing href")
                else:
                    result = check_ref(href, base, False, "<link canonical>")
                    if result is None:
                        errors.append(f"canonical link must resolve to a same-site file: {href!r}")
                    elif result[0] not in ("/", "/index.html"):
                        errors.append(f"canonical link must point to the site root, found {result[0]}")
            else:
                if "href" in data:
                    if not href:
                        errors.append(f"empty href on <link rel={data.get('rel', '')!r}>")
                    else:
                        result = check_ref(href, base, False, f"<link rel={data.get('rel', '')!r}>")
                        if "stylesheet" in rel and result:
                            add_css(result, force=True)
                elif "stylesheet" in rel:
                    errors.append("stylesheet link is missing href")

        elif tag in ("a", "area"):
            if "href" not in data or not data["href"].strip():
                errors.append(f"<{tag}> is missing href")
            else:
                check_ref(data["href"], base, True, f"<{tag} href>")

        else:
            for key in RESOURCE_ATTRS.get(tag, ()):
                if key in data:
                    value = data[key].strip()
                    if not value:
                        errors.append(f"empty {key} on <{tag}>")
                    else:
                        check_ref(value, base, False, f"<{tag} {key}>")

        for key in ("srcset", "imagesrcset"):
            if key in data:
                value = data[key].strip()
                if not value:
                    errors.append(f"empty {key} on <{tag}>")
                else:
                    for part in value.split(","):
                        part = part.strip()
                        if part:
                            check_ref(part.split()[0], base, False, f"<{tag} {key}>")
        if "style" in data and data["style"].strip():
            scan_css(data["style"], base, f"<{tag} style>")

    if canonical_count != 1:
        errors.append(f"expected exactly one canonical link, found {canonical_count}")
    if og_image_count == 0:
        errors.append("missing og:image meta")

    for ancestor in ("noscript", "details"):
        if not any(
            tag == "a" and ancestor in path and dict(attrs).get("href", "").strip()
            for (tag, attrs), path in zip(parser.tags, parser.paths)
        ):
            errors.append(f"missing <{ancestor}> fallback link")

    for text in parser.style_data:
        if text.strip():
            scan_css(text, base, "inline <style>")

    index = 0
    while index < len(css_queue):
        site_path, file_path = css_queue[index]
        index += 1
        try:
            text = file_path.read_text(encoding="utf-8")
        except (OSError, UnicodeError) as exc:
            errors.append(f"cannot read CSS {site_path}: {exc}")
            continue
        scan_css(text, site_path, site_path)


def check_host_files(root, base_path, errors):
    base_dir = (root / base_path.lstrip("/")).resolve()
    if not base_dir.is_relative_to(root) or not base_dir.is_dir():
        errors.append(f"staged asset directory missing: {base_path}")
        return
    manifest = Path(__file__).resolve().parents[1] / "web" / "runtime.sha256"
    try:
        raw = manifest.read_text(encoding="utf-8")
    except (OSError, UnicodeError) as exc:
        errors.append(f"cannot read {manifest}: {exc}")
        return

    entries = []
    for line_number, line in enumerate(raw.splitlines(), 1):
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) != 2 or not re.fullmatch(r"[0-9a-f]{64}", parts[0].lower()):
            errors.append(f"bad runtime.sha256 line {line_number}: {line!r}")
            continue
        digest = parts[0].lower()
        rel = parts[1].lstrip("*").strip().replace("\\", "/")
        if (
            rel.startswith("/")
            or any(seg == ".." for seg in rel.split("/"))
            or not rel.startswith("host/")
            or not rel.endswith(".js")
        ):
            errors.append(f"bad runtime.sha256 path {rel!r}")
            continue
        entries.append((digest, rel))

    if len(entries) != 8:
        errors.append(f"runtime.sha256 must list eight runtime JS files, found {len(entries)}")
    expected = set()
    for digest, rel in entries:
        if rel in expected:
            errors.append(f"duplicate runtime.sha256 path: {rel}")
            continue
        expected.add(rel)
        target = (base_dir / rel).resolve()
        if not target.is_relative_to(root):
            errors.append(f"host file escapes site root: {rel}")
            continue
        if not target.is_file():
            errors.append(f"missing host file: {rel}")
            continue
        actual = hashlib.sha256(target.read_bytes()).hexdigest()
        if actual != digest:
            errors.append(f"host hash mismatch: {rel} ({actual} != {digest})")

    host_dir = base_dir / "host"
    if not host_dir.is_dir():
        errors.append(f"missing host directory: {base_path}host/")
    else:
        actual_js = {
            p.relative_to(base_dir).as_posix()
            for p in host_dir.rglob("*.js")
            if p.is_file()
        }
        if actual_js != expected:
            missing = sorted(expected - actual_js)
            extra = sorted(actual_js - expected)
            if missing:
                errors.append(f"missing host JS files: {', '.join(missing)}")
            if extra:
                errors.append(f"unexpected host JS files: {', '.join(extra)}")

    for rel, kind in (("surface.wasm", "wasm"), ("host/ui.wgsl", "wgsl"), ("host/reef.vert","glsl"), ("host/reef.frag","glsl"),
                      ("host/basin.frag","glsl"), ("host/coral.vert","glsl"), ("host/coral.frag","glsl"),
                      ("host/solid.frag","glsl"), ("host/ridges.frag","glsl"), ("host/noise.frag","glsl")):
        target = (base_dir / rel).resolve()
        if not target.is_relative_to(root) or not target.is_file():
            errors.append(f"missing runtime file: {base_path}{rel}")
            continue
        if kind == "wasm":
            if target.stat().st_size < 8 or target.read_bytes()[:4] != b"\x00asm":
                errors.append(f"invalid wasm binary: {base_path}{rel}")
        else:
            try:
                text = target.read_text(encoding="utf-8")
            except (OSError, UnicodeError) as exc:
                errors.append(f"cannot read WGSL {base_path}{rel}: {exc}")
            else:
                if not text.strip():
                    errors.append(f"empty shader: {base_path}{rel}")


def main(argv):
    if len(argv) != 2:
        print("usage: scripts/check-blood.py <staged-site-dir>", file=sys.stderr)
        return 2
    root = Path(argv[1]).resolve()
    if not root.is_dir():
        print(f"not a directory: {root}", file=sys.stderr)
        return 2
    errors = []

    landing_path = check_required(root, "index.html", errors)
    for rel in ("privacy/index.html", "terms/index.html"):
        check_required(root, rel, errors)

    sitemap = check_required(root, "sitemap.xml", errors)
    if sitemap:
        try:
            root_el = ET.parse(sitemap).getroot()
        except (ET.ParseError, OSError) as exc:
            errors.append(f"sitemap.xml: {exc}")
        else:
            if root_el.tag.rsplit("}", 1)[-1] != "urlset":
                errors.append("sitemap.xml root is not urlset")

    robots = check_required(root, "robots.txt", errors)
    if robots:
        try:
            if not robots.read_text(encoding="utf-8").strip():
                errors.append("robots.txt is empty")
        except (OSError, UnicodeError) as exc:
            errors.append(f"robots.txt: {exc}")

    base_path = None
    if landing_path:
        try:
            text = landing_path.read_text(encoding="utf-8")
        except (OSError, UnicodeError) as exc:
            errors.append(f"index.html: {exc}")
        else:
            parser = Landing()
            try:
                parser.feed(text)
                parser.close()
            except Exception as exc:
                errors.append(f"index.html parse error: {exc}")
            else:
                base_path = check_base(parser, errors)
                if base_path:
                    site = Site(root, base_path)
                    check_landing(site, parser, errors)
                    check_host_files(root, base_path, errors)

    if errors:
        for error in errors:
            print(f"FAIL: {error}", file=sys.stderr)
        print(f"{len(errors)} check(s) failed", file=sys.stderr)
        return 1
    print(f"OK {root} {base_path}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
