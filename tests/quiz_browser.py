"""Browser smoke test; all network fixtures are intercepted or loaded from the local tree."""
import json, mimetypes, os, re
from pathlib import Path
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright, expect
ROOT=Path(__file__).resolve().parents[1]
admin=(ROOT/'admin.html').read_text()
email,uid=re.search(r"'([^'\s]+)':\s*\{\s*role: 'full',\s*name: '[^']+',\s*uid: '([^']+)'",admin).groups()
ADMIN={"email":email,"uid":uid,"providerData":[],"emailVerified":True}
QUIZ={
  "id":"mockquiz","title":"Тестовый квиз","topic":"Стереометрия","subject":"math","courseId":"math",
  "questions":[{"question":"Найди объём конуса","options":[r"$24\pi$",r"$32\pi$"],"correctIndex":1,
    "explanation":r"$V=\frac13\pi r^2h=32\pi$.","imageUrl":"https://example.test/cone.svg"},
    {"question":"Старый вопрос без пояснения","options":["Верно","Неверно"],"correctIndex":0}]
}
FIREBASE = """
(()=>{
const fixtures=QUIZDATA;
let quizzes={[fixtures.id]:fixtures}, next=0;
window.testFirestore={quizzes,writes:[]};
const docUser={uid:'lp-quiz-test',providerData:[],emailVerified:true,displayName:'Тестовый ученик',email:'student@example.test'};
const active=location.pathname.endsWith('admin.html') ? ADMIN_DATA : docUser;
const clone=x=>JSON.parse(JSON.stringify(x));
let userData={name:'Тестовый ученик',email:docUser.email,grade:'11',enrolledCourses:['math'],courseEnabled:{math:true},completedLessons:[],quizzesCompleted:[],mockExamScores:[],topicStats:{}};
const snap = data=>({metadata:{fromCache:false},docs:data,empty:!data.length,forEach(fn){data.forEach(fn);}});
function collection(name, constraints=[]) {
 return {
    where(key,_,val){return collection(name,[...constraints,[key,val]])},
    limit(){return this},orderBy(){return this},
    async get(){
      const records=name==='quizzes'?Object.entries(quizzes).filter(([,v])=>constraints.every(([k,val])=>v[k]===val)):[];
      return snap(records.map(([id,data])=>({id,data:()=>clone(data)})));
    },
    doc(id){
      return {id,async get(){
          const data=name==='quizzes'?quizzes[id]:name==='users'?userData:null;
          return {exists:!!data,data:()=>data?clone(data):null};
        },async update(diff){
          window.testFirestore.writes.push({name,id,data:clone(diff)});
          if(name==='quizzes')quizzes[id]={...quizzes[id],...clone(diff)};
          if(name==='users')userData={...userData,...clone(diff)};
        },async set(){},async delete(){}}
    },
    async add(data){
      const id='created'+(++next);
      window.testFirestore.writes.push({name,id,data:clone(data)});
      if(name==='quizzes')quizzes[id]={id,...clone(data)};
      return {id};
    }
 };
}
const auth={currentUser:active,onAuthStateChanged(f){setTimeout(()=>f(active),0)},setPersistence:async()=>{},signOut:async()=>{}};
const authFn=()=>auth, firestore=()=>({collection});
firestore.FieldValue={serverTimestamp:()=>777};
authFn.Auth={Persistence:{LOCAL:'local'}};
window.firebase={initializeApp:()=>({auth:authFn,firestore,storage:()=>({})}),auth:authFn,firestore,storage:()=>({})};
Math.random=()=>.9999;
})();
""".replace('QUIZDATA',json.dumps(QUIZ,ensure_ascii=False)).replace('ADMIN_DATA',json.dumps(ADMIN))

SVG='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120"><path d="M10 100 L80 10 L150 100Z" fill="#e8829d"/><ellipse cx="80" cy="100" rx="70" ry="15" fill="#e8829d"/></svg>'

def fixture_route(route):
    url=route.request.url
    if url.startswith('https://quiz.test/'):
        rel=urlparse(url).path.lstrip('/') or 'index.html'
        path=ROOT/rel
        if not path.is_file():return route.fulfill(status=404,body='')
        mime='text/javascript' if path.suffix=='.mjs' else mimetypes.guess_type(path.name)[0]
        return route.fulfill(status=200,content_type=mime or 'application/octet-stream',path=path)
    if 'firebase-app-compat.js' in url:return route.fulfill(status=200,content_type='application/javascript',body=FIREBASE)
    if 'tex-svg.js' in url:
        mathfile=os.getenv('LP_MATHJAX_FILE')
        if mathfile: return route.fulfill(status=200,content_type='application/javascript',path=mathfile)
        return route.fulfill(status=200,content_type='application/javascript',
            body='window.MathJax.typesetPromise=async els=>{ for(const el of els||[]) if(el.id==="quizFeedback") el.dataset.mathRequested="true"; };')
    if url=='https://example.test/cone.svg':return route.fulfill(status=200,content_type='image/svg+xml',body=SVG)
    if route.request.resource_type=='script':return route.fulfill(status=200,content_type='application/javascript',body='')
    return route.abort()

def browser_context(browser,mobile):
    ctx=browser.new_context(viewport={'width':390,'height':844} if mobile else {'width':1360,'height':900},
                            is_mobile=mobile,has_touch=mobile)
    pg=ctx.new_page()
    progress=[]
    pg.on('pageerror',lambda error:progress.append(str(error)))
    pg.route('**/*',fixture_route)
    return ctx,pg,progress

def student(browser,mobile):
    ctx,pg,errors=browser_context(browser,mobile)
    pg.clock.install()
    pg.goto('https://quiz.test/index.html')
    # Finish the cabinet entry animation before interacting with the course.
    pg.clock.run_for(3100)
    pg.locator('#cabCard_math .ccc-name-wrap').click()
    pg.locator('#cabCard_math [data-tab=quizzes]').click()
    pg.get_by_role('button',name='Пройти квиз').click()
    expect(pg.locator('.quiz-badge')).to_have_text('Вопрос 1 из 2')
    expect(pg.locator('#quizClockValue')).to_have_text('00:35')
    expect(pg.locator('#quizFigure')).to_be_visible()
    assert pg.locator('#quizFigure').evaluate('(img)=>img.naturalWidth')>0
    pg.clock.fast_forward(35000)
    expect(pg.locator('#quizClockValue')).to_have_text('00:00')
    expect(pg.locator('#quizFeedback')).to_contain_text('Время вышло')
    expect(pg.locator('#quizFeedback')).to_contain_text('Правильный ответ')
    expect(pg.locator('.quiz-feedback .quiz-explain')).to_be_visible()
    if os.getenv('LP_MATHJAX_FILE'):
        expect(pg.locator('#quizFeedback .quiz-explain mjx-container')).to_be_visible()
    else:
        expect(pg.locator('#quizFeedback')).to_have_attribute('data-math-requested','true')
    assert all(b.is_disabled() for b in pg.locator('.quiz-option').all())
    pg.locator('#quizNext').click()
    expect(pg.locator('#quizPrompt')).to_have_text('Старый вопрос без пояснения')
    expect(pg.locator('#quizClockValue')).to_have_text('00:35')
    pg.locator('.quiz-option').first.click()
    expect(pg.locator('.quiz-feedback .quiz-explain')).to_have_count(0)
    expect(pg.locator('#quizFeedback')).to_contain_text('Правильный ответ: Верно')
    pg.locator('#quizNext').click()
    expect(pg.locator('.quiz-badge')).to_have_text('Повторение 1 из 2')
    pg.locator('.quiz-option').last.click()
    expect(pg.locator('#quizFeedback')).to_contain_text('1 из 2 повторений')
    pg.locator('#quizNext').click()
    expect(pg.locator('.quiz-badge')).to_have_text('Повторение 2 из 2')
    pg.locator('.quiz-option').last.click()
    pg.locator('#quizNext').click()
    expect(pg.locator('.quiz-result')).to_contain_text('С первого раза: 1 из 2')
    assert pg.evaluate("testFirestore.writes.filter(w=>w.name==='users'&&w.data.quizzesCompleted).length")==1
    assert pg.evaluate("document.getElementById('quizPage').scrollWidth<=innerWidth")
    pg.locator('#quizDone').click()
    expect(pg.locator('#quizPage')).not_to_be_visible()
    pg.get_by_role('button',name='Пройти квиз').click()
    pg.locator('#quizPage .close-btn').click()
    pg.clock.fast_forward(40000)
    expect(pg.locator('#quizPage')).not_to_be_visible()
    assert not errors,errors
    ctx.close()

def quiz_admin(browser,mobile):
    ctx,pg,errors=browser_context(browser,mobile)
    pg.on('dialog',lambda dialog:dialog.accept())
    pg.goto('https://quiz.test/admin.html')
    expect(pg.locator('#adminPanel')).to_be_visible()
    if mobile:pg.locator('button.hamburger-btn').click()
    pg.locator('li[data-tab=quizzes]').click()
    pg.locator('.quiz-card').filter(has_text='Тестовый квиз').get_by_role('button',name='Ред.').click()
    expect(pg.locator('#quizImport')).not_to_be_visible()
    explanation=pg.locator('textarea[id^=qexplanation_]').first
    image=pg.locator('input[id^=qimage_]').first
    expect(explanation).to_have_value(QUIZ['questions'][0]['explanation'])
    expect(image).to_have_value(QUIZ['questions'][0]['imageUrl'])
    explanation.fill(r'Новое $V=\frac13 Sh$.')
    image.fill('javascript:alert(1)')
    pg.get_by_role('button',name='Сохранить квиз').click()
    expect(pg.locator('#toastContainer')).to_contain_text('HTTPS')
    assert pg.evaluate('testFirestore.writes.length')==0
    image.fill('https://example.test/other.svg')
    pg.get_by_role('button',name='Сохранить квиз').click()
    expect(pg.locator('#quizModal')).not_to_be_visible()
    assert pg.evaluate("testFirestore.quizzes.mockquiz.questions[0].explanation")==r'Новое $V=\frac13 Sh$.'
    assert pg.evaluate("testFirestore.quizzes.mockquiz.questions[0].imageUrl")=='https://example.test/other.svg'
    assert pg.evaluate("!('imageUrl' in testFirestore.quizzes.mockquiz.questions[1])")
    pg.get_by_role('button',name='Создать квиз').click()
    example={**QUIZ,'title':'Импортированный квиз'}
    pg.locator('#quizFile').set_input_files({'name':'test.json','mimeType':'application/json','buffer':json.dumps(example).encode()})
    expect(pg.locator('#quizTitle')).to_have_value(example['title'])
    expect(pg.locator('textarea[id^=qexplanation_]').first).to_have_value(example['questions'][0]['explanation'])
    pg.get_by_role('button',name='Сохранить квиз').click()
    expect(pg.locator('#quizModal')).not_to_be_visible()
    assert pg.evaluate("testFirestore.quizzes.created1.questions[0].imageUrl")==example['questions'][0]['imageUrl']
    assert pg.evaluate("testFirestore.quizzes.created1.questions[0].explanation")==example['questions'][0]['explanation']
    assert not errors,errors
    ctx.close()

if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),
            args=['--no-sandbox','--disable-dev-shm-usage','--disable-gpu','--disable-software-rasterizer','--disable-webgl','--use-gl=disabled'],
            ignore_default_args=['--enable-unsafe-swiftshader'])
        for mobile in [False,True]:
            student(browser,mobile)
            quiz_admin(browser,mobile)
        browser.close()
    print('Student and admin quiz browser flows passed on desktop and mobile.')
