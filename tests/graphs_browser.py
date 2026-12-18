"""Browser smoke test: python tests/graphs_browser.py (Playwright + Chromium)."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
import os
from pathlib import Path
import threading
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
FIREBASE="""
const testUser={uid:'lp-graphs-test',providerData:[],emailVerified:true,displayName:'Тестовый ученик'};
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
def run(browser, url, output):
    for mobile in [False, True]:
        ctx=browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1360,'height':920},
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
        page.goto(url+'?guest=1',wait_until='domcontentloaded')
        expect(page.locator('#graphsLaunchButton')).not_to_be_visible()
        page.goto(url+'?preview=graphs',wait_until='domcontentloaded')
        expect(page.locator('#graphsLaunchButton')).to_be_visible(timeout=7000)
        expect(page.locator('#geometryLaunchButton')).to_be_visible()
        if mobile:
            page.locator('#hamburgerBtn').click()
            page.locator('#graphsMenuButton').tap()
        else:
            page.locator('#graphsLaunchButton').click()
        expect(page.locator('#graphsDialog')).to_be_visible()
        editor=page.frame_locator('#graphsFrame')
        points=editor.locator('.point')
        stage=editor.locator('#plane')
        expect(points).to_have_count(2)
        expect(points.first.locator('.point-coordinate')).to_have_text('(−1; 1)')
        expect(points.last.locator('.point-coordinate')).to_have_text('(2; 4)')
        expect(stage.locator('.marker')).to_have_count(2)
        stage.locator('.marker').last.click() if mobile else points.last.click()
        expect(points.last).to_have_attribute('aria-pressed','true')
        if output:
            page.screenshot(path=str(Path(output)/('graphs-mobile.png' if mobile else 'graphs-desktop.png')))
        editor.locator('#preset').select_option('touch')
        expect(points).to_have_count(1)
        expect(points.first.locator('.point-coordinate')).to_have_text('(1; 1)')
        editor.locator('#showPoints').uncheck()
        expect(stage.locator('.marker')).to_have_count(0)
        editor.locator('#showPoints').check()
        editor.locator('#preset').select_option('pole')
        expect(points).to_have_count(2)
        expect(points.first.locator('.point-coordinate')).to_have_text('(−1; −1)')
        expect(points.last.locator('.point-coordinate')).to_have_text('(1; 1)')
        editor.locator('#family').select_option('log')
        editor.locator('#add').click()
        expect(editor.locator('.graph')).to_have_count(3)
        f=editor.locator('.graph[data-family=log]')
        f.locator('input[data-param=b]').fill('1')
        expect(f.locator('.error')).to_contain_text('больше нуля')
        f.locator('input[data-param=b]').fill('2,5')
        expect(f.locator('.error')).to_be_empty()
        editor.locator('#preset').select_option('two')
        editor.locator('.graph[data-family=linear] input[data-param=b]').fill('0')
        expect(points.first.locator('.point-coordinate')).to_have_text('(0; 0)')
        expect(points.last.locator('.point-coordinate')).to_have_text('(1; 1)')
        editor.locator('.graph[data-family=linear] input[type=checkbox]').uncheck()
        expect(points).to_have_count(0)
        editor.locator('.graph[data-family=linear] input[type=checkbox]').check()
        expect(points).to_have_count(2)
        if not mobile:
            stage.focus()
            page.keyboard.press('Escape')
        else:
            page.locator('#graphsCloseButton').tap()
        expect(page.locator('#graphsDialog')).not_to_be_visible()
        page.locator('#graphsLaunchButton').click()
        expect(points.last.locator('.point-coordinate')).to_have_text('(1; 1)')
        assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
        assert editor.locator('body').evaluate('(e) => e.scrollWidth <= e.ownerDocument.defaultView.innerWidth')
        page.locator('#graphsCloseButton').click()
        page.locator('#geometryLaunchButton').click()
        expect(page.locator('#geometryDialog')).to_be_visible()
        expect(page.frame_locator('#geometryFrame').locator('#stageTag')).to_contain_text('Куб')
        assert not errors,errors
        ctx.close()

if __name__=='__main__':
    output=os.getenv('LP_SCREENSHOTS')
    if output: Path(output).mkdir(parents=True,exist_ok=True)
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
        if os.getenv('LP_TEST_URL'):
            run(browser,os.environ['LP_TEST_URL'],output)
        else:
            with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
                threading.Thread(target=server.serve_forever,daemon=True).start()
                run(browser,f'http://127.0.0.1:{server.server_port}/',output)
    print('Student cabinet: desktop and mobile graph flows passed.')
