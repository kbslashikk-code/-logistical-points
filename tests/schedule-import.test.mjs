import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSchedule, planSchedule } from '../schedule-import.mjs';

const lesson = (change = {}) => ({date: '2028-02-29', time: '10:15', name: 'Алгебра', link: '', ...change});
const parse = x => parseSchedule(JSON.stringify(x), 'json');

test('JSON accepts arrays and Moscow envelope; never reorders or fills slot', () => {
  const values = [lesson({date:'2028-03-01'}), lesson({name:' Геометрия ',link:' https://example.com/meet?a=3 '})];
  assert.deepEqual(parse({timezone:'Europe/Moscow',lessons:values}), [
    lesson({date:'2028-03-01'}), lesson({name:'Геометрия',link:'https://example.com/meet?a=3'})
  ]);
  assert.deepEqual(parse([{date:'2028-02-29',time:'10:15',name:'Алгебра'}]), [lesson()]);
  assert.deepEqual(parseSchedule('\uFEFF'+JSON.stringify([lesson()]), 'json'), [lesson()]);
  assert.throws(() => parse({timezone:'UTC',lessons:[lesson()]}), /Europe\/Moscow/);
  assert.throws(() => parse({lessons:[lesson()],courseId:'other'}), /Неподдерживаемое поле JSON/);
  assert.throws(() => parse([lesson({courseId:'other'})]), /Строка 1:.*courseId/);
  assert.throws(() => parse([lesson({subject:'physics'})]), /Строка 1:.*subject/);
});

test('rejects invalid real dates and times with row context', () => {
  for (const date of ['1900-02-29','2027-02-29','2100-02-29','2028-04-31','2029-01-00',
    '2028-13-01','1899-12-31','2200-01-01','2028-2-29','2028-02-29\n',20280229]) {
    assert.throws(() => parse([lesson(),lesson({date})]), /Строка 2:.*дату/);
  }
  for (const time of ['1:00','24:00','12:60','10:15:00','10:15\n',null]) {
    assert.throws(() => parse([lesson({time})]), /Строка 1:.*время/);
  }
  assert.equal(parse([lesson({date:'2000-02-29',time:'00:00'})])[0].time, '00:00');
  assert.equal(parse([lesson({date:'2199-12-31',time:'23:59'})])[0].time, '23:59');
});

test('names and links are checked, normalized and bounded', () => {
  for (const name of ['', ' ', 'a'.repeat(141), 4, 'две\nстроки']) {
    assert.throws(() => parse([lesson({name})]), /Строка 1:.*название/);
  }
  assert.equal(parse([lesson({name:'я'.repeat(140)})])[0].name.length, 140);
  for (const link of ['javascript:alert(1)','data:text/html,test','file:///test',
    '//example.com','https:/example.com','https://','https://ex ample.com',
    'https://example.com\\test', 5]) {
    assert.throws(() => parse([lesson({link})]), /Строка 1:.*ссылк/i);
  }
  assert.equal(parse([lesson({link:'http://example.com'})])[0].link, 'http://example.com');
});

test('CSV supports BOM, CRLF, semicolons, reordered columns and escaped quotes', () => {
  const commas = '\uFEFFdate,time,name,link\r\n2028-02-29,10:15,"Алгебра, группа ""А""",https://example.com/u?a=b,c\r\n';
  assert.throws(() => parseSchedule(commas,'csv'), /Строка 2:.*четыре поля/);
  assert.deepEqual(parseSchedule(commas.replace('https://example.com/u?a=b,c','"https://example.com/u?a=b,c"'),'csv'),
    [lesson({name:'Алгебра, группа "А"', link:'https://example.com/u?a=b,c'})]);
  assert.deepEqual(parseSchedule('\r\nname;date;link;time\r\n"Алгебра; А";2028-02-29;;10:15','csv'),
    [lesson({name:'Алгебра; А'})]);
  assert.deepEqual(parseSchedule('date;time;name;link\n2028-02-29;10:15;Алгебра','csv'), [lesson()]);
  assert.deepEqual(parseSchedule('date,time,name,link\n2028-02-29,10:15,Алгебра,\n','csv'),[lesson()]);
});

test('broken CSV syntax and row contents have actual line numbers', () => {
  assert.throws(() => parseSchedule('date,time,name,subject\n2028-02-29,10:15,Урок,','csv'), /Строка 1/);
  assert.throws(() => parseSchedule('date,time,name,name\n2028-02-29,10:15,Урок,','csv'), /Строка 1/);
  assert.throws(() => parseSchedule('date,time,name,link\n\n2028-02-29,10:15,"Урок,','csv'), /Строка 3: незакрытые/);
  assert.throws(() => parseSchedule('date,time,name,link\n2028-02-29,10:15,"Урок"лишнее,','csv'), /Строка 2: после/);
  assert.throws(() => parseSchedule('date,time,name,link\n2028-02-29,10:15,"Две\nстроки",','csv'), /Строка 2:.*название/);
  assert.throws(() => parseSchedule('date,time,name,link\n2028-02-29,10:15,"Две",""\n2028-02-30,10:15,Урок,','csv'),
    /Строка 3:.*дату/);
});

test('file size is measured in UTF-8 bytes and lesson count is bounded', () => {
  assert.throws(() => parseSchedule('ё'.repeat(525000), 'json'), /1 МБ/);
  assert.throws(() => parseSchedule(' ', 'csv'), /Файл пуст/);
  assert.throws(() => parseSchedule('null', 'json'), /массив/);
  assert.throws(() => parseSchedule('[', 'json'), /Некорректный JSON/);
  assert.throws(() => parse([]), /нет занятий/);
  assert.throws(() => parseSchedule('date,time,name,link', 'csv'), /нет занятий/);
  assert.equal(parse(Array(100).fill(lesson())).length, 100);
  assert.throws(() => parse(Array(101).fill(lesson())), /100 занятий/);
  assert.throws(() => parseSchedule('date,time,name,link\n'+'2028-02-29,10:15,Алгебра,\n'.repeat(101), 'csv'), /100 занятий/);
});

test('planner skips an existing and repeated exact match, preserves unrelated order and data', () => {
  const first = lesson({time:'16:00'});
  const later = lesson({time:'08:00'});
  const existing = [{...lesson(),link:undefined,id:'saved'}];
  const repeated = {...first};
  const rows = [first, lesson(), later, repeated];
  assert.deepEqual(planSchedule(rows,existing), {add:[first,later],duplicates:[lesson(),repeated],conflicts:[]});
  assert.equal(existing[0].id,'saved');
  assert.deepEqual(rows,[first,lesson(),later,repeated]);
});

test('planner blocks all differing contents for a slot, including changes to only the link', () => {
  const base = lesson();
  const linkEdit = lesson({link:'https://example.com'});
  const conflict1 = lesson({time:'12:00',name:'Один'});
  const conflict2 = lesson({time:'12:00',name:'Два'});
  const safe = lesson({time:'15:45'});
  const rows = [base, conflict1, linkEdit, safe, conflict2];
  assert.deepEqual(planSchedule(rows,[base]), {add:[safe],duplicates:[],conflicts:[base,conflict1,linkEdit,conflict2]});
  assert.deepEqual(planSchedule([base, safe], [base, linkEdit]), {add:[safe],duplicates:[],conflicts:[base]});
});
