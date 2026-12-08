"""Headless check: serves the repo, opens each page with service workers
blocked, fails on page errors, console errors or 404s, and saves screenshots.
Not iPhone acceptance — always test on the phone too.

Usage: python3 tools/smoke_test.py [screenshot folder]
"""
import functools, http.server, os, sys, threading
from playwright.sync_api import sync_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, '.screenshots')
os.makedirs(OUT, exist_ok=True)

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f'http://127.0.0.1:{srv.server_port}/'

PAGES = [
    ('home', 'index.html', None, (844, 390)),
    ('play-landscape', 'play.html?mode=play', None, (844, 390)),
    ('make-landscape', 'play.html?mode=make', 'tap', (844, 390)),
    ('make-portrait', 'play.html?mode=make', None, (390, 844)),
]
problems = []
with sync_playwright() as p:
    browser = p.chromium.launch(args=['--use-gl=swiftshader', '--enable-unsafe-swiftshader'])
    for name, path, action, size in PAGES:
        ctx = browser.new_context(viewport={'width': size[0], 'height': size[1]}, service_workers='block', device_scale_factor=2)
        page = ctx.new_page()
        page.on('pageerror', lambda e, n=name: problems.append(f'{n}: page error {e}'))
        page.on('console', lambda m, n=name: m.type == 'error' and problems.append(f'{n}: console {m.text}'))
        page.on('response', lambda r, n=name: r.status >= 400 and problems.append(f'{n}: {r.status} {r.url}'))
        page.goto(base + path)
        page.wait_for_timeout(1200)
        if action == 'tap':
            # Tap the avatar's head in the scene, which should open that part.
            box = page.locator('#stage').bounding_box()
            page.mouse.click(box['x'] + box['width'] * 0.5, box['y'] + box['height'] * 0.3)
            page.wait_for_timeout(400)
            title = page.locator('.part-title').all_text_contents()
            print(f'{name}: tapped part ->', title)
            if title != ['Head']:
                problems.append(f'{name}: tapping the head opened {title}')
            # Editing a left part changes the right one too, and survives a reload.
            page.evaluate("DM.App.select('hand.L')")
            page.wait_for_timeout(100)
            page.locator('.dock-panel input[type=range]').first.evaluate(
                "el => { el.value = 0.1; el.dispatchEvent(new Event('input')); }")
            page.wait_for_timeout(600)
            page.reload()
            page.wait_for_timeout(800)
            sizes = page.evaluate("[DM.App.partById('hand.L').rx, DM.App.partById('hand.R').rx]")
            print(f'{name}: hand widths after reload ->', sizes)
            if not all(abs(s - 0.1) < 0.003 for s in sizes):
                problems.append(f'{name}: paired edit not saved: {sizes}')
            page.evaluate("localStorage.clear()")
        page.screenshot(path=os.path.join(OUT, f'{name}.png'))
        ctx.close()
    browser.close()
srv.shutdown()
print('\n'.join(problems) if problems else 'No errors or missing files.')
sys.exit(1 if problems else 0)
