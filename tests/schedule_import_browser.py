"""Smoke test of the admin UI; all Firestore reads/writes are in-memory."""
from http.server import SimpleHTTPRequestHandler,ThreadingHTTPServer
import json,os,re,threading
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
ROOT=Path(__file__).resolve().parents[1]
admin=(ROOT/'admin.html').read_text()
identities={role:{"email":email,"uid":uid} for email,role,uid in re.findall(
    r"'([^'\s]+)':\s*\{\s*role: '([^']+)',\s*name: '[^']+',\s*uid: '([^']+)'",admin)}
assert set(identities)=={'full','physics'}
FIREBASE = """
(()=>{
const identities=IDENTITIES;
const role=new URLSearchParams(location.search).get('role') || 'full';
let active=identities[role] || null;
const makeSnap=data=>({metadata:{fromCache:false,hasPendingWrites:false},empty:!data.length,docs:data,
 forEach(f){data.forEach((v,i)=>f({id:'s'+i,data:()=>({...v})}));}});
let seq=0;
window.testSchedule=[]; window.batchCount=0; window.failBatch=false;
const db={
 collection(name){
  return {
    where(key,_,val){return {get:async()=>makeSnap(name==='schedule'?window.testSchedule.filter(r=>r[key]===val):[])}},
    get:async()=>makeSnap(name==='schedule'?window.testSchedule:[]),
    doc(id='new'+(++seq)){return {id,name}}
  };
 },
 batch(){
  const rows=[];
  return {set(ref,row){if(ref.name!=='schedule')throw Error('wrong store'); rows.push({...row})},
    async commit(){ if(window.failBatch)throw Error('Тестовый отказ');window.testSchedule.push(...rows);window.batchCount++;}};
 }
};
const auth={onAuthStateChanged(f){window.changeAuth=(who)=>{active=identities[who]||null;f(active);};setTimeout(()=>f(active),0)},signOut:async()=>{}};
const authFn=()=>auth, firestore=()=>db;
firestore.FieldValue={serverTimestamp:()=>777};
window.firebase={initializeApp:()=>({auth:authFn,firestore,storage:()=>({})}),auth:authFn,firestore,storage:()=>({})};
})();
""".replace('IDENTITIES',json.dumps(identities))

class Handler(SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):super().__init__(*args,directory=str(ROOT),**kwargs)
    def log_message(self,*args):pass

def payload(data,format='json'):
    return {'name':'schedule.'+format,'mimeType':'application/json' if format=='json' else 'text/csv',
        'buffer':(json.dumps({'timezone':'Europe/Moscow','lessons':data},ensure_ascii=False) if format=='json' else data).encode()}

rows=[dict(date='2026-12-23',time='16:00',name='Все прототипы №1. Сборник Ященко'),
      dict(date='2026-12-26',time='13:30',name='№17. Подобие треугольников')]

def run(browser, url, mobile):
    viewport={'width':390,'height':844} if mobile else {'width':1360,'height':900}
    ctx=browser.new_context(viewport=viewport,is_mobile=mobile,has_touch=mobile)
    pg=ctx.new_page()
    errs=[]
    pg.on('pageerror',lambda e: errs.append(str(e)))
    def route(r):
        u=r.request.url
        if u.startswith(url):return r.continue_()
        if 'firebase-app-compat.js' in u:return r.fulfill(status=200,content_type='application/javascript',body=FIREBASE)
        if r.request.resource_type=='script':return r.fulfill(status=200,content_type='application/javascript',body='')
        return r.abort()
    pg.route('**/*',route)
    pg.goto(url+'admin.html?role=guest')
    expect(pg.locator('#openScheduleImport')).not_to_be_visible()
    pg.goto(url+'admin.html')
    expect(pg.locator('#adminPanel')).to_be_visible(timeout=5000)
    # Use the actual navigation handler; on mobile it is behind the sidebar menu.
    if mobile:
        pg.locator("button.hamburger-btn").click()
    pg.locator('li[data-tab=schedule]').click()
    expect(pg.locator('#scheduleTab')).to_be_visible()
    pg.locator('#openScheduleImport').click()
    d=pg.locator('#scheduleImportDialog')
    expect(d).to_be_visible()
    assert d.bounding_box()['width']<=viewport['width']
    course=d.locator('#scheduleImportCourse'); f=d.locator('#scheduleImportFile'); status=d.locator('#scheduleImportStatus')
    pd=d.locator('#scheduleImportPreview'); commit=d.locator('#scheduleImportCommit')
    expect(commit).to_be_disabled()
    course.select_option('math')
    f.set_input_files(payload(rows))
    pd.click()
    expect(status).to_contain_text('К добавлению: 2')
    expect(d.locator('#scheduleImportRows li')).to_have_count(2)
    expect(d.locator('#scheduleImportRows li').first).to_contain_text('23.12.2026 · 16:00 МСК')
    assert pg.evaluate('window.batchCount')==0
    # Failed commit must neither write nor be presented as a success.
    pg.evaluate('window.failBatch=true')
    commit.click()
    expect(status).to_contain_text('Тестовый отказ')
    expect(commit).to_be_disabled()
    assert pg.evaluate('window.testSchedule.length')==0
    pg.evaluate('window.failBatch=false')
    pd.click()
    expect(commit).to_be_enabled()
    commit.click()
    expect(d).not_to_be_visible()
    assert pg.evaluate('window.batchCount')==1
    assert pg.evaluate('window.testSchedule.map(x=>[x.courseId,x.timeZone,x.name])')==[['math','Europe/Moscow',r['name']] for r in rows]
    expect(pg.locator('#scheduleList')).to_contain_text('16:00 МСК')
    pg.locator('#openScheduleImport').click()
    course.select_option('math')
    f.set_input_files(payload(rows))
    pd.click()
    expect(status).to_contain_text('Повторы: 2')
    expect(commit).to_be_disabled()
    assert pg.evaluate('window.batchCount')==1
    f.set_input_files(payload('date;time;name;link\n2026-12-23;16:00;Другое занятие;\n','csv'))
    pd.click()
    expect(status).to_contain_text('Конфликты: 1')
    expect(commit).to_be_disabled()
    # Existing course entries in a legacy collection alias are also checked.
    pg.evaluate("window.testSchedule.push({courseId:'geometry',date:'2027-01-02',time:'13:30',name:'Старое занятие',link:''})")
    f.set_input_files(payload('date;time;name;link\n2027-01-02;13:30;Новое занятие;\n','csv'))
    pd.click()
    expect(status).to_contain_text('Конфликты: 1')
    expect(commit).to_be_disabled()
    assert pg.evaluate('window.batchCount')==1
    d.locator('#scheduleImportClose').click()
    pg.goto(url+'admin.html?role=physics')
    expect(pg.locator('#adminPanel')).to_be_visible(timeout=5000)
    if mobile:
        pg.locator("button.hamburger-btn").click()
    pg.locator('li[data-tab=schedule]').click()
    pg.locator('#openScheduleImport').click()
    expect(course.locator('option')).to_have_count(2)
    assert course.locator('option').last.get_attribute('value')=='physics'
    assert not errs,errs
    ctx.close()

if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox'])
            for mobile in [False,True]:run(browser,f'http://127.0.0.1:{server.server_port}/',mobile)
    print('Schedule import admin flows passed on desktop and mobile, with an in-memory Firestore.')
