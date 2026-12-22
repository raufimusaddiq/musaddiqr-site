#!/usr/bin/env python3
"""Regression checks for the reef fallback: readiness, time-based motion and pause."""
import mimetypes, os, shutil, sys
from pathlib import Path
from urllib.parse import unquote, urlsplit
from playwright.sync_api import sync_playwright

ROOT = (Path(__file__).resolve().parents[1] / 'site').resolve()
FAN = '/assets/reef/fan.webp'
INIT = r"""
(() => {
  Object.defineProperty(Navigator.prototype, 'gpu', {get: () => undefined, configurable: true});
  const start = performance.now();
  let elapsed = 0, nextId = 0;
  const queue = new Map();
  window.requestAnimationFrame = cb => { const id = ++nextId; queue.set(id, cb); return id; };
  window.cancelAnimationFrame = id => queue.delete(id);
  window.__tick = ms => {
    elapsed += ms;
    const due = [...queue.values()]; queue.clear();
    due.forEach(cb => cb(start + elapsed));
  };
  window.__draws = 0;
  const drawImage = CanvasRenderingContext2D.prototype.drawImage;
  CanvasRenderingContext2D.prototype.drawImage = function (...args) {
    window.__draws++;
    return drawImage.apply(this, args);
  };
})();
"""
fan = {'hold': True, 'routes': []}

def serve(route):
    url = urlsplit(route.request.url)
    if url.hostname not in ('localhost', '127.0.0.1'):
        return route.abort()
    if url.path == FAN and fan['hold']:
        fan['routes'].append(route)
        return
    rel = unquote(url.path).lstrip('/')
    if not rel or rel.endswith('/'):
        rel += 'index.html'
    target = (ROOT / rel).resolve()
    if not target.is_relative_to(ROOT) or not target.is_file():
        return route.fulfill(status=404, body=b'not found')
    ctype = mimetypes.guess_type(target.name)[0] or 'application/octet-stream'
    route.fulfill(path=str(target), content_type=ctype)

def release_fan():
    fan['hold'] = False
    while fan['routes']:
        serve(fan['routes'].pop())

def tick(page, ms=100, count=1):
    page.evaluate('([ms, n]) => { for (let i = 0; i < n; i++) window.__tick(ms); }', [ms, count])

def set_time(page, value):
    page.locator('#time').evaluate(
        "(el, v) => { el.value = String(v); el.dispatchEvent(new Event('input', {bubbles: true})); el.blur(); }",
        value,
    )

def main():
    chrome = sys.argv[1] if len(sys.argv) > 1 else os.getenv('CHROME')
    if not chrome:
        chrome = next((p for n in ('google-chrome', 'chromium', 'chromium-browser')
                       if (p := shutil.which(n))), None)
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(**({'executable_path': chrome} if chrome else {}))
        page = browser.new_context(
            viewport={'width': 390, 'height': 844}, device_scale_factor=2,
            is_mobile=True, has_touch=True, reduced_motion='no-preference',
        ).new_page()
        page.set_default_timeout(10000)
        errors = []
        page.on('pageerror', errors.append)
        page.route('**/*', serve)
        page.add_init_script(INIT)
        page.goto('http://localhost/', wait_until='domcontentloaded')

        page.wait_for_function("""() => {
          const controls = document.querySelector('.controls');
          const gate = document.querySelector('#enter');
          return controls && !controls.hidden && gate && !gate.hidden;
        }""", polling=50)
        tick(page, 0, 2)
        page.wait_for_function("""() => {
          window.__tick(0);
          return document.querySelector('[data-renderer="canvas2d"]') && window.__draws > 0;
        }""", polling=50)
        gate = page.locator('#enter')
        assert gate.is_visible(), 'title gate not visible'
        assert page.locator('#underwater').is_visible(), 'fallback canvas not visible'
        assert page.evaluate(
            "!!document.querySelector('[data-renderer=\"canvas2d\"]') && window.__draws > 0"
        ), 'fallback canvas not active'

        release_fan()
        gate.click()  # unblock the opening once fallback is ready
        motion = page.locator('#motion')
        motion.wait_for(state='visible')
        assert motion.is_enabled(), '#motion disabled'
        assert page.evaluate("!document.querySelector('#motion').closest('[inert]')"), '#motion inert'

        set_time(page, 200)
        assert page.locator('#time').evaluate('el => el.valueAsNumber') == 200
        motion.click()
        tick(page, 0)
        tick(page, 100, 10)
        phase = page.locator('#time').evaluate('el => el.valueAsNumber / 1000')
        advance = phase - 0.2
        assert abs(advance - 1 / 35) < 0.0011, f'phase advance {advance:.5f} != {1/35:.5f}'

        before = page.evaluate('window.__draws')
        page.wait_for_function("""before => {
          window.__tick(0);
          return window.__draws > before;
        }""", arg=before, polling=50)
        before = page.evaluate('window.__draws')
        tick(page, 100)
        assert page.evaluate('window.__draws') > before, 'animation did not draw'

        viewer = page.locator('#enlarge')
        page.locator('.preview').first.click()
        assert viewer.evaluate('el => el.open'), 'viewer did not open'
        before = page.evaluate('window.__draws')
        tick(page, 100)
        assert page.evaluate('window.__draws') == before, 'viewer open kept drawing'
        page.locator('#enlarge button').click()
        assert viewer.evaluate('el => !el.open'), 'viewer did not close'
        page.wait_for_function("""before => {
          window.__tick(0);
          return window.__draws > before;
        }""", arg=before, polling=50)

        motion.click()
        assert motion.get_attribute('aria-label') == 'Play motion'
        tick(page, 100)
        settled = page.evaluate('window.__draws')
        tick(page, 100, 5)
        assert page.evaluate('window.__draws') == settled, 'pause kept drawing'

        page.evaluate("document.querySelector('#agents').scrollIntoView()")
        page.wait_for_function(
            "getComputedStyle(document.querySelector('.rules canvas')).backgroundImage.includes('handoff.webp')",
            polling=50,
        )

        motion.click()
        tick(page, 100)
        page.emulate_media(reduced_motion='reduce')
        page.wait_for_function(
            "matchMedia('(prefers-reduced-motion: reduce)').matches &&"
            " document.querySelector('#motion').getAttribute('aria-label') === 'Play motion'",
            polling=50,
        )
        tick(page, 100)
        settled = page.evaluate('window.__draws')
        tick(page, 100, 3)
        assert page.evaluate('window.__draws') == settled, 'reduced motion kept drawing'
        assert not errors, errors
        browser.close()
    print('performance checks passed')

if __name__ == '__main__':
    main()
