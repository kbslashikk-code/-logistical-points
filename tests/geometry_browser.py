"""Browser smoke test: python tests/geometry_browser.py (Playwright + Chromium)."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
FIREBASE="""
const testUser={uid:'lp-geometry-test',providerData:[],emailVerified:true,displayName:'Тестовый ученик'};
const testData={name:'Тестовый ученик',enrolledCourses:[],courseEnabled:{},completedLessons:[],quizzesCompleted:[],mockExamScores:[],topicStats:{}};
const mockSnap={exists:true,data:()=>({...testData}),docs:[],empty:true,forEach:()=>{}};
const mockDoc={get:async()=>mockSnap,update:async()=>{},set:async()=>{}};
const mockCollection={doc:()=>mockDoc,get:async()=>mockSnap,where(){return this},orderBy(){return this},limit(){return this}};
const stubAuth={currentUser:testUser,onAuthStateChanged(fn){setTimeout(()=>fn(location.search.includes('guest')?null:testUser),0);},setPersistence:async()=>{},signOut:async()=>{}};
const stubAuthFn=()=>stubAuth; stubAuthFn.Auth={Persistence:{LOCAL:'local'}};
window.firebase={initializeApp(){},auth:stubAuthFn,firestore:()=>({collection:()=>mockCollection}),storage:()=>({})};
"""
class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs): super().__init__(*args,directory=str(ROOT),**kwargs)
    def log_message(self,*args): pass
with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        for mobile in [False,True]:
            ctx=browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1360,'height':900},
                                    device_scale_factor=2 if mobile else 1,is_mobile=mobile,has_touch=mobile)
            page=ctx.new_page()
            errors=[]
            page.on('pageerror',lambda e: errors.append(str(e)))
            def route(r):
                u=r.request.url
                if u.startswith(url): return r.continue_()
                if 'firebase-app-compat.js' in u: return r.fulfill(status=200,content_type='application/javascript',body=FIREBASE)
                if r.request.resource_type=='script': return r.fulfill(status=200,content_type='application/javascript',body='')
                return r.abort()
            page.route('**/*',route)
            page.goto(url+'?guest=1')
            expect(page.locator('#geometryLaunchButton')).not_to_be_visible()
            page.goto(url)
            expect(page.locator('#geometryLaunchButton')).to_be_visible(timeout=5000)
            if mobile:
                page.locator('#hamburgerBtn').click()
                page.locator('#geometryMenuButton').tap()
            else:
                page.locator('#geometryLaunchButton').click()
            expect(page.locator('#geometryDialog')).to_be_visible()
            ed=page.frame_locator('#geometryFrame')
            stage=ed.locator('#stage')
            expect(ed.locator('#stageTag')).to_contain_text('Куб')
            assert stage.locator('line').count()==12
            prev=stage.inner_html()
            if mobile:
                box=stage.bounding_box()
                t={'x':int(box['x']+box['width']/2),'y':int(box['y']+box['height']/2)}
                cdp=ctx.new_cdp_session(page)
                cdp.send('Input.dispatchTouchEvent',{'type':'touchStart','touchPoints':[t]})
                for k in (8,16,24,32,40):
                    cdp.send('Input.dispatchTouchEvent',{'type':'touchMove','touchPoints':[{'x':t['x']+k,'y':t['y']+k//2}]})
                cdp.send('Input.dispatchTouchEvent',{'type':'touchEnd','touchPoints':[]})
            else:
                pos=stage.bounding_box()
                page.mouse.move(pos['x']+pos['width']/2,pos['y']+pos['height']/2)
                page.mouse.down()
                page.mouse.move(pos['x']+pos['width']/2+70,pos['y']+pos['height']/2+20,steps=6)
                page.mouse.up()
            page.wait_for_timeout(60)
            assert stage.inner_html()!=prev
            ed.locator('#shapeChoice').select_option('cylinder')
            ed.get_by_role('button',name='Добавить',exact=True).click()
            expect(ed.locator('#objects button')).to_have_count(2)
            expect(ed.locator('#stageTag')).to_contain_text('Цилиндр')
            ed.locator('#preset').select_option('nested')
            expect(ed.locator('#objects button')).to_have_count(2)
            expect(ed.locator('#stageTag')).to_contain_text('Шар')
            ed.locator('#objects').get_by_role('button',name='Куб',exact=False).click()
            ed.locator('#edgeList').select_option('0')
            ed.locator('#chooseEdge').click()
            expect(ed.locator('#focus')).to_be_checked()
            expect(stage.locator('line[stroke="#b84f14"]').first).to_be_visible()
            ed.locator('#from').select_option('0')
            ed.locator('#to').select_option('6')
            ed.locator('#addSegment').click()
            expect(ed.locator('#edgesList')).to_contain_text('AG')
            ed.locator('#preset').select_option('section')
            expect(ed.locator('#flat')).to_be_visible()
            expect(ed.locator('#cutStatus')).to_contain_text('Сечение построено')
            expect(stage.locator('circle[fill="#e8a747"]')).to_have_count(3)
            ed.locator('#clearPoints').click()
            expect(ed.locator('#cutStatus')).to_contain_text('0 из 3')
            for n in ('0','3','6'):
                ed.locator('#edgeList').select_option(n)
                ed.locator('#addPoint').click()
            expect(stage.locator('circle[fill="#e8a747"]')).to_have_count(3)
            ed.locator('#preset').select_option('cylinder')
            expect(ed.locator('#cutStatus')).to_contain_text('приближённо')
            expect(ed.locator('#flat')).to_be_visible()
            if not mobile and os.getenv('LP_SCREENSHOT'):
                page.screenshot(path=os.environ['LP_SCREENSHOT'])
            stage.focus()
            page.keyboard.press('Escape')
            expect(page.locator('#geometryDialog')).not_to_be_visible()
            page.locator('#geometryLaunchButton').click()
            expect(ed.locator('#stageTag')).to_contain_text('Цилиндр')
            ed.locator('#freeMode').click()
            ed.locator('#hullExample').click()
            ed.get_by_role('button',name='Построить по точкам').click()
            expect(ed.locator('#hullMessage')).to_contain_text('вершин 5')
            expect(ed.locator('#objects button')).to_have_count(2)
            ed.locator('#planeInput').fill('0 2 0\n4 2 0\n0 2 4')
            ed.get_by_role('button',name='Построить плоскость').click()
            expect(ed.locator('#worldPlaneMessage')).to_contain_text('Плоскость построена')
            expect(ed.locator('#flat')).to_be_visible()
            ed.locator('#exactMode').click()
            expect(ed.locator('#objects button')).to_have_count(0)
            expect(ed.locator('#addForm')).not_to_be_visible()
            expect(ed.locator('#hullPanel')).not_to_be_visible()
            ed.locator('#dimensionType').select_option('cylinder')
            ed.locator('#dimensionFields input[data-key=r]').fill('2,5')
            ed.locator('#dimensionFields input[data-key=h]').fill('5')
            ed.locator('#buildExact').click()
            expect(ed.locator('#exactDims')).to_contain_text('радиус основания 2,5')
            ed.get_by_role('button',name='Вписать шар',exact=True).click()
            expect(ed.locator('#objects button')).to_have_count(2)
            expect(ed.locator('#exactDims')).to_contain_text('радиус 2,5')
            ed.locator('#freeMode').click()
            expect(ed.locator('#objects button')).to_have_count(2)
            expect(ed.locator('#stageTag')).to_contain_text('Многогранник')
            expect(ed.locator('#flat')).to_be_visible()
            ed.locator('#exactMode').click()
            expect(ed.locator('#stageTag')).to_contain_text('Шар')
            ed.locator('#preset').select_option('pythagoras')
            expect(ed.locator('#edgesList')).to_contain_text('BD = 5')
            expect(ed.locator('#edgesList')).to_contain_text('BH = 13')
            expect(ed.locator('#angleResult')).to_contain_text('90°')
            expect(ed.locator('#triangleFormula')).to_contain_text('5² + 12² = 13²')
            ed.locator('#triangleBase').click()
            expect(ed.locator('#triangleFormula')).to_contain_text('3² + 4² = 5²')
            expect(ed.locator('#edgesList')).not_to_contain_text('BH')
            ed.locator('#triangleSpace').click()
            expect(ed.locator('#edgesList')).to_contain_text('BH = 13')
            ed.get_by_role('button',name='Приблизить').click()
            expect(ed.locator('#edgesList')).to_contain_text('BH = 13')
            ed.locator('#loadDims').click()
            ed.locator('#dimensionFields input[data-key=h]').fill('0')
            ed.locator('#applyDims').click()
            expect(ed.locator('#dimensionMessage')).to_contain_text('от 0,0001')
            expect(ed.locator('#edgesList')).to_contain_text('BH = 13')
            ed.locator('#dimensionFields input[data-key=h]').fill('4')
            ed.locator('#applyDims').click()
            expect(ed.locator('#edgesList')).to_contain_text('BH = 6,4031')
            ed.locator('#cutMode').select_option('y')
            ed.locator('#cutCoordinate').fill('0,5')
            ed.locator('#cutCoordinate').press('Tab')
            expect(ed.locator('#flat')).to_be_visible()
            if not mobile and os.getenv('LP_EXACT_SCREENSHOT'):
                ed.locator('body').evaluate('(el) => el.ownerDocument.defaultView.scrollTo(0,0)')
                page.screenshot(path=os.environ['LP_EXACT_SCREENSHOT'])
            assert not errors,errors
            ctx.close()
        browser.close()
        print('Cabinet guest/auth, desktop and iPhone-size launch, rotation, nested solids, focus, manual points, section preview, exact dimensions, fitting, measurement, and isolated mode state passed.')
