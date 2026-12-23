# Smart Expenses | Made by Harsh Marathe | Copyright (c) 2026 Harsh Marathe | MIT License
import pathlib, subprocess, time, tempfile
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parent.parent
ext = str(root/'extension'); shots = root/'shots'
srv = subprocess.Popen(['python3','-m','http.server','8765','-d',str(root/'website')], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
FAKE = '''<html><body><h1><span id="productTitle">Puma Men Running Shoes</span></h1><a id="bylineInfo">Visit the Puma Store</a>
<div class="priceToPay"><span class="a-price"><span class="a-offscreen">₹2,499</span></span></div><div class="basisPrice"><span class="a-offscreen">₹4,999</span></div></body></html>'''
errors = []
try:
  with sync_playwright() as p:
    ctx = p.chromium.launch_persistent_context(tempfile.mkdtemp(), channel='chromium', headless=True,
        args=[f'--disable-extensions-except={ext}', f'--load-extension={ext}'], viewport={'width':1200,'height':850})
    ctx.on('weberror', lambda e: errors.append(str(e.error)))
    sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event('serviceworker')
    eid = sw.url.split('/')[2]
    def watch(pg): 
        pg.on('console', lambda m: m.type=='error' and errors.append(m.text)); pg.on('pageerror', lambda e: errors.append(str(e))); return pg
    dash = watch(ctx.new_page()); dash.goto(f'chrome-extension://{eid}/dashboard/index.html')
    dash.wait_for_selector('.hero'); print('mode:', dash.inner_text('#mode'))
    dash.click('[data-t=settings]'); dash.fill('[name=total]','8000'); dash.fill('[name=Footwear]','2000'); dash.click('text=Save budgets'); time.sleep(.5)
    shop = watch(ctx.new_page())
    shop.route('https://www.amazon.in/**', lambda r: r.fulfill(body=FAKE, content_type='text/html; charset=utf-8'))
    shop.goto('https://www.amazon.in/dp/B000TEST'); shop.wait_for_selector('#bt', timeout=8000)
    print('panel:', shop.inner_text('.panel')[:400].replace('\n',' | '))
    shop.screenshot(path=str(shots/'panel.png'))
    shop.click('[data-tab=watch]'); shop.click('[data-watch] >> nth=2'); shop.wait_for_selector('[data-unwatch]'); print('watch:', shop.inner_text('.body').split('\n')[0])
    # background check with a lower price served to the service worker
    sw.evaluate('''() => { self.fetch = async () => new Response('<div id="corePriceDisplay_desktop_feature_div"><span class="a-offscreen">₹1,999</span></div>'); return checkWatches(true); }''')
    print('after check:', sw.evaluate('async () => { const d = await chrome.storage.local.get(null); return [d.alerts[0].last, d.alerts[0].hit, d.seen[0].hist.map(h => h.p)]; }'))
    shop.click('[data-tab=compare]'); time.sleep(.3); shop.screenshot(path=str(shots/'panel-compare.png'))
    # a month of history, to see the graph and rating
    sw.evaluate('async () => { const d = await chrome.storage.local.get(null), n = Date.now(); d.seen[0].hist = [[40,3299],[31,2999],[22,3199],[12,2699],[5,2499]].map(([a,p]) => ({ t: n - a*864e5, p })); d.seen[0].price = 2499; await chrome.storage.local.set({ seen: d.seen }); }')
    shop.click('[data-tab=price]'); time.sleep(.8); print('rating:', shop.inner_text('.tag')); shop.screenshot(path=str(shots/'panel-graph.png'))
    shop.click('#bt'); time.sleep(1.2); print('button:', shop.inner_text('#bt')); assert shop.inner_text('#bt') == 'Added'
    dash.bring_to_front(); dash.click('[data-t=home]'); time.sleep(.5); print('home:', dash.inner_text('.hero').replace('\n',' | '))
    pop = watch(ctx.new_page()); pop.set_viewport_size({'width':400,'height':600}); pop.goto(f'chrome-extension://{eid}/popup.html')
    pop.click('[data-t=month]'); time.sleep(.3); print('popup:', pop.inner_text('#v').replace('\n',' | ')); pop.screenshot(path=str(shots/'popup.png'))
    # product tab of the popup, opened against the shop tab
    pv = watch(ctx.new_page()); pv.set_viewport_size({'width':380,'height':600})
    pv.add_init_script("if (window.chrome && chrome.tabs) { const q = chrome.tabs.query.bind(chrome.tabs); chrome.tabs.query = async () => (await q({})).filter(t => t.url && t.url.includes('amazon')); }")
    pv.goto(f'chrome-extension://{eid}/popup.html'); time.sleep(1); print('popup page:', pv.inner_text('#v')[:200].replace('\n',' | ')); pv.screenshot(path=str(shots/'popup-page.png'))
    site = watch(ctx.new_page()); site.goto('http://localhost:8765/smart-expenses/'); site.wait_for_selector('.hero')
    print('site mode:', site.inner_text('#mode'))
    site.click('[data-t=purchases]'); site.click('[data-act=add]'); site.fill('[name=title]','Offline kurta'); site.fill('[name=amount]','899'); print('guessed category:', site.input_value('[name=cat]')); site.click('#save'); time.sleep(.8)
    print('rows:', site.inner_text('#rows').replace('\n',' | '))
    dash.bring_to_front(); time.sleep(.5); print('after site add:', dash.inner_text('.hero h1'))
    ctx.close()
    b = p.chromium.launch()
    for scheme,w,name in [('light',1200,'dash-light'),('dark',1200,'dash-dark'),('light',390,'dash-mobile')]:
        pg = watch(b.new_page(viewport={'width':w,'height':900}, color_scheme=scheme)); pg.goto('http://localhost:8765/smart-expenses/'); pg.wait_for_selector('[data-act=sample]'); pg.click('[data-act=sample]'); pg.wait_for_selector('text=Sample data, not'); time.sleep(.3)
        pg.screenshot(path=str(shots/f'{name}.png'), full_page=True)
        print(name, 'overflow px:', pg.evaluate('document.documentElement.scrollWidth - innerWidth'))
        for t in ['purchases','settings','watch','home']: pg.click(f'[data-t={t}]')
        pg.click('[data-act=add]'); pg.screenshot(path=str(shots/f'{name}-dialog.png')); pg.click('[data-act=close]')
        pg.click('[data-t=watch]'); pg.screenshot(path=str(shots/f'{name}-watch.png'), full_page=True)
    b.close()
finally:
  srv.terminate()
print('errors:', errors)
# Made by Harsh Marathe
