"""Offline asset build. Requires Chrome with WebGPU, playwright, Pillow and qrcode."""
from io import BytesIO
from pathlib import Path
import os
import sys
from urllib.parse import urlsplit

from PIL import Image
from playwright.sync_api import sync_playwright
import qrcode

HERE = Path(__file__).resolve().parent
SITE = HERE.parents[1] / 'site'
ASSETS = SITE / 'assets'
URL = 'https://musaddiqr.com/'


def main():
    qr = qrcode.QRCode(error_correction=qrcode.constants.ERROR_CORRECT_Q, box_size=6)
    qr.add_data(URL)
    image = BytesIO()
    qr.make_image(fill_color='#06191e', back_color='#eefff8').save(image, format='PNG')

    def serve(route):
        path = urlsplit(route.request.url).path
        if path == '/qr.png':
            route.fulfill(body=image.getvalue(), content_type='image/png')
        elif path == '/':
            route.fulfill(path=HERE / 'og.html')
        elif path.startswith('/assets/'):
            route.fulfill(path=SITE / path.lstrip('/'))
        else:
            route.abort()

    with sync_playwright() as playwright:
        chrome = sys.argv[1] if len(sys.argv) > 1 else os.getenv('CHROME')
        options = {'executable_path': chrome} if chrome else {'channel': 'chrome'}
        browser = playwright.chromium.launch(**options)
        page = browser.new_page(device_scale_factor=int(os.getenv('ART_SCALE', '2')))
        page.route('**/*', serve)
        page.on('pageerror', lambda e: print(e, file=sys.stderr))
        page.on('console', lambda msg: print(msg.text, file=sys.stderr) if msg.type == 'error' else None)
        page.goto('http://localhost/')
        page.wait_for_function('!!window.render', timeout=12000)

        def capture(kind, width, height, phase=.065):
            page.set_viewport_size({'width': width, 'height': height})
            page.evaluate('args => window.render(...args)', [kind, phase])
            frame = Image.open(BytesIO(page.screenshot(omit_background=kind == 'icon')))
            return frame.resize((width, height), Image.Resampling.LANCZOS)

        logo = capture('icon', 512, 512)
        logo.save(SITE / 'favicon.ico', sizes=[(16, 16), (32, 32), (48, 48), (64, 64)])
        logo.resize((180, 180), Image.Resampling.LANCZOS).save(ASSETS / 'manta-180.png')
        for kind in ['opening', 'terrain']:
            capture(kind, 1440, 900).save(ASSETS / f'{kind}.webp', quality=93)
        capture('opening', 645, 1398).save(ASSETS / 'opening-mobile.webp', quality=82)
        for kind, width, height, filename in [
            ('og', 1200, 630, 'manta-og.jpg'),
            ('story', 1080, 1920, 'musaddiqr-story.jpg'),
        ]:
            capture(kind, width, height).convert('RGB').save(
                ASSETS / filename, quality=94, subsampling=0, optimize=True
            )
        browser.close()


if __name__ == '__main__':
    main()
