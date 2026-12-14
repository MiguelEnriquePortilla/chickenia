"""Real inventory APIs and isolated PostgreSQL; dashboard-only mobile presentation."""
import os,subprocess,re
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
NODE=os.environ.get('NODE_BINARY',str(Path.home()/'AppData/Local/Programs/Python312/Lib/site-packages/playwright/driver/node.exe'))
proc=subprocess.Popen([NODE,'test/protein-browser-server.js'],cwd=ROOT,env={**os.environ,'TEST_PROTEIN_DASHBOARD':'1'},stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,creationflags=getattr(subprocess,'CREATE_NO_WINDOW',0))
try:
 base=proc.stdout.readline().strip();assert base.startswith('http://127.0.0.1:')
 with sync_playwright() as p:
  browser=p.chromium.launch(channel='msedge');page=browser.new_page(viewport={'width':390,'height':844});errors=[];writes=[]
  page.on('pageerror',lambda e:errors.append(str(e)))
  page.on('request',lambda r:writes.append(r.url) if '/api/' in r.url and r.method=='POST' else None)
  page.route('https://**/*',lambda r:r.abort())
  # Evaluation shape is covered against its real handler by equipo_checklist_browser.
  page.route('**/api/summary?calibre=1*',lambda r:r.fulfill(json={'start':'2026-10-01','weekly':{'dates':['2026-10-'+str(i) for i in range(19,26)],'areas':[{'code':'cocina','name':'Cocina','days':[{'date':'2026-09-26','score':120,'done':14,'total':14}]},{'code':'rosticero','name':'Rosticero','days':[{'date':'2026-09-26','score':0,'done':0,'total':3}]},{'code':'freidoras','name':'Freidoras','days':[]}]}}))
  catalog=[{'id':'rostizado','name':'Rostizado','label':'Rostizado','unit':'pollos'}]
  page.route('**/api/inventory?action=physical-inventory*',lambda r:r.fulfill(json={'catalog':catalog,'balance':{'lines':[{'id':'rostizado','qty':100 if 'location=sucursal' in r.request.url else 246}]}}))
  page.route('**/api/inventory?action=cedis-*',lambda r:r.fulfill(json={'day':'2026-09-26','catalog':catalog,'orders':[{'date':'2026-09-26','receivedAtCapture':True,'actual':{'rostizado':100}}]}))
  page.route('**/api/inventory?action=paper-get&source=sheets*',lambda r:r.fulfill(json={
   'revision':1,'catalog':[{'id':'1','name':'Costilla','unit':'kg','area':'Hornos'}],
   'lines':[{'id':'1','previous':7,'initial':2.5,'additional':1,'closing':0}]
  }))
  page.goto(base+'/dashboard.html?date=2026-09-26')
  expect(page.locator('#overview-week button')).to_have_count(7)
  expect(page.locator('#overview-production')).to_contain_text('3.5 kg')
  expect(page.locator('#daily-captures')).to_contain_text('Cierre: 0 kg')
  expect(page.locator('#overview-inventory')).to_contain_text('Remanente en Sucursal: 100 pollos')
  expect(page.locator('#overview-inventory')).to_contain_text('CEDIS: 246 pollos')
  page.locator('#overview-share').click()
  preview=page.locator('.summary-share-dialog')
  expect(preview.locator('pre')).to_contain_text('246 pollos')
  expect(preview.locator('pre')).to_contain_text('Remanente en Sucursal · Proteínas')
  expect(preview.locator('pre')).not_to_contain_text('pendiente de confirmar')
  expect(preview.locator('pre')).to_contain_text('Costilla · Producción registrada: 3.5 kg')
  expect(preview.locator('a').first).to_have_attribute('href',re.compile(r'^https://wa\.me/\?text='))
  preview.locator('[data-close]').click()

  host=page.locator('#protein-overview');expect(host.locator('.feed-card')).to_have_count(2)
  expect(host).to_contain_text('160');expect(host).not_to_contain_text('Destino: Móvil')
  expect(page.locator('#equipo-weekly .feed-card')).to_have_count(3)
  expect(page.locator('#equipo-weekly')).to_contain_text('120%')
  expect(page.locator('#resumen-evaluation>summary')).to_contain_text('2 de 3')
  cards=page.locator('#equipo-weekly .feed-card')
  expect(cards.first).to_contain_text('Cocina')
  expect(page.locator('.overview-cards > details > summary')).to_have_count(3)
  page.set_viewport_size({'width':850,'height':844})
  card=page.locator('.overview-cards > details').first
  expect(card).to_have_css('padding-left','0px')
  expect(card.locator('summary').first).to_have_css('padding-left','16px')
  expect(card).to_have_css('background-image',re.compile('linear-gradient'))
  page.set_viewport_size({'width':390,'height':844})
  page.locator('.overview-cards > details > summary').first.click()
  page.locator('[data-pending-first]').check()
  expect(cards.first).to_contain_text('Rosticero')
  expect(cards.first).to_contain_text('0%')
  expect(cards.nth(1)).to_contain_text('Sin revisi' + chr(243) + 'n')
  page.locator('[data-pending-first]').uncheck()
  expect(cards.first).to_contain_text('Cocina')
  assert 'date=2026-09-26' in cards.first.locator('.feed-actions a').get_attribute('href')
  expect(page.locator('.area-sidebar,.sidebar-toggle,.corner-menu')).to_have_count(0)
  expect(page.get_by_role('link',name='Inicio',exact=True)).to_have_attribute('href','/')
  expect(host.locator('table')).to_have_count(0)
  page.locator('#resumen-informes-anteriores>summary').click()
  page.locator('#resumen-proteins>summary').click()
  host.locator('summary').first.click();expect(host.locator('.feed-history').first).to_be_visible()
  expect(host.locator('.feed-history').first).to_contain_text('Llegó')
  page.locator('#resumen-proteins .summary-section-tools button').click()
  dialog=page.locator('.summary-share-dialog');expect(dialog).to_be_visible();expect(dialog.locator('pre')).to_contain_text('26/09/2026')
  expect(dialog.locator('pre')).not_to_contain_text('Destino: Móvil')
  href=dialog.locator('a').first.get_attribute('href');assert href.startswith('https://wa.me/?text=')
  dialog.locator('[data-image]').click();expect(dialog.locator('img')).to_be_visible();expect(dialog.locator('a[download]')).to_be_visible()
  dialog.locator('[data-close]').click()
  host.locator('[data-summary-report]').first.click();expect(dialog.locator('pre')).not_to_contain_text('Destino: Móvil');dialog.locator('[data-close]').click()
  for width in [320,390,1440]:
   page.set_viewport_size({'width':width,'height':844})
   page.wait_for_timeout(200)
   assert page.evaluate('document.documentElement.scrollWidth<=innerWidth'),width
   if width<761:
    expect(page.locator('#app-content')).to_have_css('padding-left','0px')
    page.evaluate("location.hash = 'resumen-cedis'");expect(page.locator('#resumen-cedis')).to_have_attribute('open','');expect(page.locator('#date-input')).to_have_value('2026-09-26')
   out=ROOT/'.local/dashboard-feed';out.mkdir(parents=True,exist_ok=True)
   page.evaluate('window.scrollTo(0,0)');page.screenshot(path=str(out/f'feed-{width}.png'))
  page.locator('#resumen-proteins').evaluate('(section) => section.open = true');host.scroll_into_view_if_needed()
  page.screenshot(path=str(out/'proteins-visible-only.png'))
  page.locator('#date-input').fill('2026-09-20');page.locator('#date-input').press('Tab');expect(host).to_contain_text('Sin captura')
  page.evaluate("document.documentElement.dataset.theme='dark'");page.screenshot(path=str(out/'feed-dark.png'))
  page.goto(base+'/proteinas-movil.html');expect(page).to_have_url(re.compile(re.escape(base)+r'/($|\?)'))
  assert page.locator('[data-protein-inventory=movil]').count()==0
  page.goto(base+'/index.html');expect(page.locator('a.home-history[href="/manejo-inventario.html"]')).to_have_count(1)
  assert not errors,errors
  assert not writes,writes
  # Isolated empty inventory, intercepting both reads and saves.
  stock=browser.new_page(viewport={'width':390,'height':844})
  stock.route('https://**/*',lambda r:r.abort())
  for category,unit in [('proteinas','pollos'),('vegetales','kg')]:
   model={'day':'2026-12-14','canWrite':True,'catalog':[{'id':'a','name':'Producto','unit':unit}],'counts':[],'entries':[],'balance':None}
   def respond(route):
    if route.request.method=='POST':
     body=route.request.post_data_json
     assert body['action']=='add-entry' and body['note']=='Prueba' and body['id']=='a'
     model['balance']={'countedAt':None,'lines':[{'id':'a','qty':body['qty']}]}
    route.fulfill(json=model)
   stock.route('**/api/inventory?action=physical-inventory*',respond)
   stock.goto(base+'/manejo-inventario.html?almacen=cedis&inventario='+category)
   stock.get_by_role('button',name='Agregar inventario').click()
   form=stock.locator('#inventory-entry-form')
   form.locator('select').first.select_option('a')
   form.locator('input').fill('5')
   form.locator('textarea').fill('Prueba')
   form.locator('button').click()
   expect(stock.locator('.inventory-row strong')).to_have_text('5 '+unit)
   expect(stock.locator('body')).not_to_contain_text('conteo')
   stock.unroute('**/api/inventory?action=physical-inventory*')
  stock.goto(base+'/manejo-inventario.html')
  expect(stock.locator('#inventory-cards > *')).to_have_count(4)
  requests=[]
  def receive(route):
   if route.request.method=='POST': requests.append(route.request.post_data_json)
   route.fulfill(json={'day':'2026-12-14','catalog':catalog,'orders':[]})
  stock.route('**/api/inventory?action=cedis-proteins',receive)
  stock.goto(base+'/pedido-cedis-vegetales.html?categoria=proteinas')
  stock.locator('#vegetable-kilos-0').fill('33')
  expect(stock.locator('output')).to_have_text('Recibido: 33')
  stock.locator('#vegetable-order-save').click()
  expect(stock.locator('#vegetable-order-result')).to_be_visible()
  assert len(requests)==1 and requests[0]['action']=='request-delivered'
  assert requests[0]['lines']==[{'id':'rostizado','qty':33}]
  def branch(route):
   if route.request.method=='POST': requests.append(route.request.post_data_json)
   route.fulfill(json={'day':'2026-12-14','catalog':catalog,'canWrite':True,'history':[],
    'balance':{'lines':[{'id':'rostizado','qty':33}]},'movements':[
      {'id':'rostizado','label':'De CEDIS','at':'2026-12-14T15:00:00Z','actor':'Prueba','qty':33}]})
  stock.route('**/api/inventory?action=physical-inventory*',branch)
  stock.goto(base+'/manejo-inventario.html?almacen=sucursal&inventario=proteinas')
  stock.locator('.product-toggle').click()
  stock.get_by_text('Ver movimientos',exact=True).click()
  expect(stock.locator('.product-log')).to_contain_text('+33 pollos')
  stock.get_by_text('Registrar movimiento',exact=True).click()
  form=stock.locator('#inventory-entry-form')
  form.locator('select').last.select_option('waste')
  form.locator('input').fill('2')
  expect(form).to_contain_text('31 pollos')
  form.locator('textarea').fill('Prueba')
  form.locator('button').click()
  expect(stock.locator('#inventory-status')).to_have_text('Movimiento guardado.')
  assert requests[-1]['kind']=='waste'
  browser.close()
 print('PASS: vertical cards, Mobile hidden, Sucursal and CEDIS retained, real balances, empty dates, week details, 320/390/1440, standalone header and dark theme. No production writes.')
finally:
 proc.terminate();proc.wait(timeout=15)
