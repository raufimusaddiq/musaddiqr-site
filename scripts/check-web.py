#!/usr/bin/env python3
"""Mobile touch regression check: opening, title, Soundloop, sonar, Richmod coffee demo."""
import json, os, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8280/'
ENGINE = sys.argv[2] if len(sys.argv) > 2 else 'chromium'
if ENGINE not in ('chromium', 'webkit'):
    raise SystemExit('browser must be chromium or webkit')
def tap_selector(page, selector, label):
    loc = page.locator(selector).first
    loc.wait_for(state='visible', timeout=15000)
    box = loc.bounding_box()
    assert box and box['width'] > 0 and box['height'] > 0, f'{label}: empty box'
    page.touchscreen.tap(box['x'] + box['width'] / 2, box['y'] + box['height'] / 2)
def diagnostics(page, engine, errors, console_errors):
    info = {'engine': engine, 'url': URL, 'page_errors': errors, 'console_errors': console_errors[-10:]}
    probes = {
        'status': "document.querySelector('#status')?.textContent",
        'error_text': "document.querySelector('#error')?.textContent",
        'error_hidden': "document.querySelector('#error')?.hidden",
        'controls': "Array.from(document.querySelectorAll('#access button,#access-overlay button'), b => b.getAttribute('aria-label'))",
    }
    for key, expr in probes.items():
        try:
            info[key] = page.evaluate(expr)
        except Exception as exc:
            info[key] = f'<eval failed: {exc}>'
    return info
def main():
    errors, console_errors = [], []
    launch = {'headless': True}
    executable = os.environ.get('BROWSER_PATH')
    if executable:
        launch['executable_path'] = executable
    with sync_playwright() as playwright:
        browser = getattr(playwright, ENGINE).launch(**launch)
        page = browser.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2,
                                   is_mobile=True, has_touch=True).new_page()
        page.set_default_timeout(15000)
        page.on('pageerror', lambda err: errors.append(str(err)))
        page.on('console', lambda msg: console_errors.append(msg.text) if msg.type == 'error' else None)
        try:
            page.goto(URL, wait_until='load')
            page.wait_for_selector('#access button', state='attached')
            page.touchscreen.tap(190, 471)
            page.wait_for_selector(':is(#access,#access-overlay) [aria-label="Sonar"]')
            page.wait_for_timeout(700)
            title = page.evaluate("""() => {
              const sig = document.querySelector('#signature'), h = sig?.querySelector('h1');
              if (!sig || !h) return null;
              const hs = getComputedStyle(h), ss = getComputedStyle(sig);
              const hr = h.getBoundingClientRect(), sr = sig.getBoundingClientRect();
              return {
                font: parseFloat(hs.fontSize) * sr.height / Math.max(1, sig.offsetHeight), height: hr.height, width: hr.width,
                display: hs.display, visibility: hs.visibility, opacity: parseFloat(hs.opacity),
                sig_display: ss.display, sig_visibility: ss.visibility,
                sig_width: sr.width, sig_height: sr.height,
              };
            }""")
            assert title, 'title missing'
            assert title['font'] > 40, f'title font too small: {title}'
            assert title['height'] > 90, f'title height too small: {title}'
            assert (title['width'] > 0 and title['display'] != 'none'
                    and title['visibility'] == 'visible' and title['opacity'] > 0.5), f'title hidden: {title}'
            assert (title['sig_display'] != 'none' and title['sig_visibility'] == 'visible'
                    and title['sig_width'] > 0 and title['sig_height'] > 0), f'signature hidden: {title}'
            page.wait_for_selector('#access [aria-label="Explore Soundloop"]')
            assert page.locator('#link34').get_attribute('href') == 'https://github.com/raufimusaddiq/soundloop'
            assert page.locator('article.read #work h3').first.text_content().strip() == 'Soundloop'
            tap_selector(page, '#signature h1 span:nth-of-type(8)', 'title second line')
            page.wait_for_selector('#access [aria-label="Soundloop"]')
            page.wait_for_selector(':is(#access,#access-overlay) [aria-label="Richmod"]')
            tap_selector(page, ':is(#access,#access-overlay) [aria-label="Richmod"]', 'Richmod')
            page.wait_for_selector(':is(#access,#access-overlay) [aria-label="Try the coffee demo"]')
            page.wait_for_timeout(800)
            tap_selector(page, ':is(#access,#access-overlay) [aria-label="Try the coffee demo"]', 'coffee demo')
            page.wait_for_selector(':is(#access,#access-overlay) [aria-label="Same purchase"]')
            tap_selector(page, ':is(#access,#access-overlay) [aria-label="Same purchase"]', 'Same purchase')
            tap_selector(page, ':is(#access,#access-overlay) [aria-label="Close"]', 'coffee close')
            page.wait_for_selector(':is(#access,#access-overlay) [aria-label="Close"]', state='detached')
            result = page.evaluate("""() => {
              const status = document.querySelector('#status')?.textContent || '';
              const err = document.querySelector('#error');
              return {status, error_hidden: !err || err.hidden, error_text: err?.textContent || ''};
            }""")
            assert any(api in result['status'] for api in ('WebGL2', 'WebGPU', 'Canvas')), f'bad status: {result}'
            assert result['error_hidden'] and not result['error_text'], f'error panel: {result}'
            assert not errors, f'page errors: {errors}'
        except Exception:
            print(json.dumps(diagnostics(page, ENGINE, errors, console_errors), indent=2), file=sys.stderr)
            raise
        finally:
            browser.close()
    print(f'ok {ENGINE} {result["status"].strip()}')
if __name__ == '__main__':
    main()
