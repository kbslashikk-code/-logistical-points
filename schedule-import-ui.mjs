import { parseSchedule, planSchedule } from './schedule-import.mjs';
const MSK = 'Europe/Moscow';
const LIMIT = 1024 * 1024;
const LEGACY = { math: ['algebra', 'geometry'] };
const el = id => document.getElementById('scheduleImport' + id);
const node = (tag, text) => {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
};
const humanDate = date => date.split('-').reverse().join('.');
const samePlan = (a,b) => JSON.stringify(a) === JSON.stringify(b);

export function bindScheduleImport({courses,getRole,getUser,db,serverTimestamp,onSaved,notify}) {
  const dialog = el('Dialog'), courseSelect = el('Course'), fileInput = el('File');
  const status = el('Status'), list = el('Rows'), check = el('Preview'), submit = el('Commit');
  let ready = null, busy = false;

  function currentCourses() {
    const role = getRole();
    return role === 'full' ? courses : role === 'physics' ? courses.filter(c => c.subject === 'physics') : [];
  }
  function show(text='', error=false) {
    status.dataset.error = String(error);
    status.textContent = text;
  }
  function controls() {
    courseSelect.disabled = fileInput.disabled = check.disabled = busy;
    el('Close').disabled = el('Cancel').disabled = busy;
    submit.disabled = busy || !ready || !ready.plan.add.length || !!ready.plan.conflicts.length;
    submit.textContent = !submit.disabled ? 'Добавить ' + ready.plan.add.length + ' в расписание' : 'Добавить занятия';
  }
  function reset() {
    ready = null;
    list.replaceChildren();
    list.hidden = true;
    show();
    controls();
  }
  function currentScope() {
    const user = getUser();
    const course = currentCourses().find(c => c.id === courseSelect.value);
    if (!user || !course) throw new Error('Войдите как администратор и выберите доступный курс.');
    return {user,course};
  }
  function scopeMatches(scope) {
    try {
      const now = currentScope();
      return now.user.uid === scope.user.uid && now.course.id === scope.course.id;
    } catch { return false; }
  }
  async function existingFor(course) {
    const ids = [course.id, ...(LEGACY[course.id] || [])];
    const snaps = await Promise.all(ids.map(id => db.collection('schedule')
      .where('courseId','==',id).get({source:'server'})));
    const data = [];
    for (const snap of snaps) {
      if (snap.metadata?.fromCache || snap.metadata?.hasPendingWrites) {
        throw new Error('Не удалось получить актуальное расписание с сервера.');
      }
      snap.forEach(doc => data.push(doc.data()));
    }
    return data;
  }
  function present(rows,plan,scope,changed=false) {
    ready = {rows,plan,scope};
    list.replaceChildren();
    list.hidden = false;
    const entries = [
      ['conflict', plan.conflicts, 'Конфликт времени'],
      ['add', plan.add, 'Новое занятие'],
      ['duplicate', plan.duplicates, 'Уже есть, будет пропущено']
    ].flatMap(([kind,items,label]) => items.map(row=>({kind,row,label})))
      .sort((a,b)=>(a.row.date+a.row.time).localeCompare(b.row.date+b.row.time));
    for (const {kind,row,label} of entries) {
      const card = node('li','');
      card.dataset.kind = kind;
      card.append(node('span',humanDate(row.date)+' · '+row.time+' МСК'),
        node('strong',row.name),node('small',label+' · '+(row.link?'ссылка указана':'без ссылки')));
      list.append(card);
    }
    show((changed?'Расписание изменилось. Проверьте обновлённый список. ':'')+
      'Курс: '+scope.course.name+'. К добавлению: '+plan.add.length+
      '. Повторы: '+plan.duplicates.length+'. Конфликты: '+plan.conflicts.length+'.'+
      (plan.conflicts.length?' Исправьте время в файле или существующем расписании. Ничего не добавлено.':''),
      !!plan.conflicts.length);
    controls();
  }
  check.addEventListener('click',async ()=>{
    if (busy) return;
    reset();
    busy = true;
    controls();
    try {
      const scope = currentScope();
      const f = fileInput.files?.[0];
      if (!f) throw new Error('Выберите файл расписания.');
      if (f.size > LIMIT) throw new Error('Файл должен быть не больше 1 МБ.');
      const fmt = f.name.toLowerCase().split('.').pop();
      if (!['json','csv'].includes(fmt)) throw new Error('Выберите файл .json или .csv.');
      const rows = parseSchedule(await f.text(),fmt);
      const plan = planSchedule(rows,await existingFor(scope.course));
      if (!scopeMatches(scope)) throw new Error('Сессия или курс изменились. Откройте импорт заново.');
      present(rows,plan,scope);
    } catch(error) {
      show(error.message || 'Не удалось прочитать файл расписания.',true);
    } finally { busy = false; controls(); }
  });
  submit.addEventListener('click',async ()=>{
    if (busy || !ready || !ready.plan.add.length || ready.plan.conflicts.length) return;
    busy = true;
    controls();
    const preview = ready;
    try {
      if (!scopeMatches(preview.scope)) throw new Error('Сессия или курс изменились. Откройте импорт заново.');
      const {user,course} = preview.scope;
      const updated = planSchedule(preview.rows,await existingFor(course));
      if (!scopeMatches(preview.scope)) throw new Error('Сессия или курс изменились.');
      if (!samePlan(updated,preview.plan)) {
        present(preview.rows,updated,preview.scope,true);
        return;
      }
      const batch = db.batch();
      for (const row of updated.add) {
        batch.set(db.collection('schedule').doc(), {
          date: row.date, time: row.time, name: row.name, link: row.link,
          subject: course.subject, courseId: course.id, timeZone: MSK,
          createdAt: serverTimestamp(), createdBy: user.email || ''
        });
      }
      await batch.commit();
    } catch(error) {
      ready = null;
      show('Не удалось подтвердить импорт: '+(error.message || 'ошибка записи')+'. Перед новой попыткой обновите предпросмотр.',true);
      return;
    } finally { busy = false; controls(); }
    const count = preview.plan.add.length;
    reset();
    fileInput.value = '';
    dialog.close();
    notify('Добавлено занятий: '+count+'.','success');
    onSaved();
  });
  courseSelect.addEventListener('change',reset);
  fileInput.addEventListener('change',reset);
  for (const name of ['Close','Cancel']) el(name).addEventListener('click',()=>{if(!busy)dialog.close();});
  dialog.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  el('Template').addEventListener('click',()=>{
    const sample = JSON.stringify({timezone:MSK,lessons:[
      {date:'2027-01-13',time:'16:00',name:'Все прототипы №1. Сборник Ященко',link:''}
    ]},null,2);
    const href = URL.createObjectURL(new Blob([sample+'\n'],{type:'application/json;charset=utf-8'}));
    const a = node('a',''); a.href = href; a.download = 'schedule-template.json';
    document.body.append(a); a.click(); a.remove(); setTimeout(()=>URL.revokeObjectURL(href),3000);
  });

  return {open(){
    if (dialog.open) return;
    if (!getUser() || !currentCourses().length) {
      notify('Недостаточно прав для импорта расписания.','error');
      return;
    }
    const empty = node('option','Выберите курс'); empty.value='';
    courseSelect.replaceChildren(empty);
    for (const c of currentCourses()) {
      const opt=node('option',c.name); opt.value=c.id; courseSelect.append(opt);
    }
    fileInput.value='';
    reset();
    dialog.showModal();
  }};
}
