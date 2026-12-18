const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 100;
const fields = ['date', 'time', 'name', 'link'];
const timezone = 'Europe/Moscow';
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const isObject = value => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const fail = (row, message) => { throw new Error('Строка ' + row + ': ' + message); };

function validDate(date) {
  if (date.length !== 10) return false;
  const match = /^(19[0-9]{2}|20[0-9]{2}|21[0-9]{2})-(0[1-9]|1[0-2])-([0-2][0-9]|3[01])$/.exec(date);
  if (!match) return false;
  const [year, month, day] = match.slice(1).map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return day >= 1 && day <= days[month - 1];
}

function validLink(value) {
  if (!/^https?:\/\/[^/]/i.test(value) || /[\s\\\u0000-\u001f\u007f]/u.test(value)) return false;
  try {
    const target = new URL(value);
    return ['http:', 'https:'].includes(target.protocol) && Boolean(target.hostname);
  } catch {
    return false;
  }
}

function normalizeLesson(record, row) {
  if (!isObject(record)) fail(row, 'запись должна быть объектом с полями date, time, name и необязательным link.');
  for (const key of Object.keys(record)) {
    if (!fields.includes(key)) fail(row, 'неподдерживаемое поле «' + key + '». Предмет и курс выбираются в кабинете.');
  }
  if (typeof record.date !== 'string' || !validDate(record.date)) {
    fail(row, 'укажите существующую дату в формате ГГГГ-ММ-ДД (1900–2199).');
  }
  if (typeof record.time !== 'string' || record.time.length !== 5 || !/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(record.time)) {
    fail(row, 'укажите время в формате ЧЧ:ММ (от 00:00 до 23:59).');
  }
  if (typeof record.name !== 'string') fail(row, 'название занятия должно быть текстом.');
  const name = record.name.trim();
  if (!name || [...name].length > 140 || /[\u0000-\u001f\u007f]/u.test(name)) {
    fail(row, 'укажите название занятия от 1 до 140 символов без переноса строки.');
  }
  if (own(record, 'link') && typeof record.link !== 'string') fail(row, 'ссылка должна быть текстом.');
  const link = record.link?.trim() ?? '';
  if (link && !validLink(link)) fail(row, 'укажите полную ссылку, начинающуюся с http:// или https://.');
  return {date: record.date, time: record.time, name, link};
}

function normalizeRows(values) {
  if (!values.length) throw new Error('В файле нет занятий.');
  if (values.length > MAX_ROWS) throw new Error('В одном файле может быть не больше 100 занятий.');
  return values.map(({record, row}) => normalizeLesson(record, row));
}

function parseJSON(text) {
  let payload;
  try { payload = JSON.parse(text); }
  catch { throw new Error('Некорректный JSON. Проверьте кавычки, запятые и скобки.'); }
  if (isObject(payload)) {
    if (own(payload, 'timezone') && payload.timezone !== timezone) {
      throw new Error('Поддерживается только часовой пояс Europe/Moscow.');
    }
    for (const key of Object.keys(payload)) {
      if (key !== 'timezone' && key !== 'lessons') throw new Error('Неподдерживаемое поле JSON «' + key + '».');
    }
    payload = payload.lessons;
  }
  if (!Array.isArray(payload)) {
    throw new Error('Ожидается массив занятий или объект с полем lessons, содержащим массив занятий.');
  }
  if (payload.length > MAX_ROWS) throw new Error('В одном файле может быть не больше 100 занятий.');
  return normalizeRows(Array.from(payload, (record, index) => ({record, row: index + 1})));
}

function csvDelimiter(text) {
  const firstLine = text.split(/\r\n?|\n/, 1)[0];
  let quoted = false;
  let commas = 0;
  let semicolons = 0;
  for (const c of firstLine) {
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === ',') commas++;
    else if (!quoted && c === ';') semicolons++;
  }
  return semicolons > commas ? ';' : ',';
}

function csvRecords(text, delimiter) {
  const records = [];
  let row = [];
  let value = '';
  let mode = 'open'; // open, quoted, or closed
  let rowLine = 1;
  let line = 1;
  const field = () => { row.push(value); value = ''; mode = 'open'; };
  const submit = () => {
    field();
    // Ignore blank lines, but keep delimiter-only records and require validation.
    if (row.length > 1 || row[0].trim()) records.push({cells: row, row: rowLine});
    if (records.length > MAX_ROWS + 1) throw new Error('В одном файле может быть не больше 100 занятий.');
    row = [];
  };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\r' || c === '\n') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      if (mode === 'quoted') value += '\n';
      else submit();
      line++;
      if (mode !== 'quoted') rowLine = line;
    } else if (mode === 'quoted') {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') { value += '"'; i++; }
      else mode = 'closed';
    } else if (c === delimiter) {
      field();
    } else if (mode === 'closed') {
      if (c !== ' ' && c !== '\t') fail(rowLine, 'после закрывающей кавычки нужен разделитель или конец строки.');
    } else if (c === '"') {
      if (value.trim()) fail(rowLine, 'кавычка внутри поля: заключите всё поле в кавычки и удвойте внутренние кавычки.');
      value = '';
      mode = 'quoted';
    } else {
      value += c;
    }
  }
  if (mode === 'quoted') fail(rowLine, 'незакрытые кавычки.');
  if (row.length || value || mode === 'closed') submit();
  return records;
}

function parseCSV(text) {
  // Permit empty lines before the header without losing physical line numbers.
  const scan = text.replace(/^(?:[ \t]*(?:\r\n|\r|\n))+/, '');
  const records = csvRecords(text, csvDelimiter(scan));
  const header = records.shift();
  if (!header) throw new Error('В файле нет заголовка CSV. Нужны столбцы date,time,name,link.');
  const keys = header.cells.map(cell => cell.trim());
  if (keys.length !== fields.length || fields.some(key => !keys.includes(key))) {
    fail(header.row, 'нужны столбцы date,time,name,link, каждый ровно один раз.');
  }
  return normalizeRows(records.map(({cells, row}) => {
    // A missing final link is equivalent to an empty field; omitted required columns are not allowed.
    if (cells.length === keys.length - 1 && keys.at(-1) === 'link') cells.push('');
    if (cells.length !== keys.length) fail(row, 'в записи должно быть четыре поля: date, time, name и link.');
    return {row, record: Object.fromEntries(keys.map((key, index) => [key, cells[index].trim()]))};
  }));
}

export function parseSchedule(text, format) {
  if (typeof text !== 'string') throw new Error('Не удалось прочитать файл как текст.');
  if (text.length > MAX_BYTES || new TextEncoder().encode(text).byteLength > MAX_BYTES) {
    throw new Error('Размер файла не должен превышать 1 МБ.');
  }
  text = text.replace(/^\uFEFF/, '');
  if (!text.trim()) throw new Error('Файл пуст.');
  if (format === 'json') return parseJSON(text);
  if (format === 'csv') return parseCSV(text);
  throw new Error('Поддерживаются только файлы CSV и JSON.');
}

const slot = row => row.date + 'T' + row.time;
const content = row => JSON.stringify([typeof row.name === 'string' ? row.name.trim() : null, typeof row.link === 'string' ? row.link.trim() : row.link ?? '']);

/**
 * Classify validated imports against data for exactly one course. A conflicting
 * slot is blocked as a whole; import never updates or deletes existing records.
 */
export function planSchedule(rows, existing = []) {
  const slots = new Map();
  for (const row of [...existing, ...rows]) {
    const key = slot(row);
    if (!slots.has(key)) slots.set(key, new Set());
    slots.get(key).add(content(row));
  }
  const occupied = new Set(existing.map(slot));
  const add = [];
  const duplicates = [];
  const conflicts = [];
  for (const row of rows) {
    const key = slot(row);
    if (slots.get(key).size > 1) conflicts.push(row);
    else if (occupied.has(key)) duplicates.push(row);
    else {
      add.push(row);
      occupied.add(key);
    }
  }
  return {add, duplicates, conflicts};
}
