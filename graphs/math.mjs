const algebra = 'Алгебраические';
const transformed = 'Модуль, корни и степени';
const growth = 'Показательные и логарифмы';
const trigonometry = 'Тригонометрические';
const param = (key, value, min = -10, max = 10, step = 0.1) => ({
  key, label: key, value, min, max, step
});
const family = (id, group, label, formula, params) => ({ id, group, label, formula, params });
const a = () => param('a', 1);
const h = () => param('h', 0);
const k = () => param('k', 0);
const shift = () => [a(), h(), k()];
const wave = () => [a(), param('b', 1, -8, 8), h(), k()];
const base = () => param('b', 2, 0.1, 10);
export const families = [
  family('constant', algebra, 'Постоянная', 'y = c', [param('c', 1)]),
  family('linear', algebra, 'Линейная', 'y = ax + b', [a(), param('b', 0)]),
  family('quadratic', algebra, 'Квадратичная', 'y = ax² + bx + c', [a(), param('b', 0), param('c', 0)]),
  family('cubic', algebra, 'Кубическая', 'y = ax³ + bx² + cx + d', [a(), param('b', 0), param('c', 0), param('d', 0)]),
  family('reciprocal', algebra, 'Обратная пропорциональность', 'y = a/(x − h) + k', shift()),
  family('rational', algebra, 'Дробно-рациональная', 'y = (ax + b)/(x − h) + k', [a(), param('b', 1), h(), k()]),
  family('power', transformed, 'Степенная', 'y = a(x − h)ⁿ + k', [a(), param('n', 3, -6, 8, 0.1), h(), k()]),
  family('absolute', transformed, 'Модуль', 'y = a|x − h| + k', shift()),
  family('sqrt', transformed, 'Квадратный корень', 'y = a√(x − h) + k', shift()),
  family('cbrt', transformed, 'Кубический корень', 'y = a∛(x − h) + k', shift()),
  family('exponential', growth, 'Показательная', 'y = abˣ⁻ʰ + k', [a(), base(), h(), k()]),
  family('log', growth, 'Логарифмическая', 'y = a logᵦ(x − h) + k', [a(), base(), h(), k()]),
  family('sin', trigonometry, 'Синус', 'y = a sin(b(x − h)) + k', wave()),
  family('cos', trigonometry, 'Косинус', 'y = a cos(b(x − h)) + k', wave()),
  family('tan', trigonometry, 'Тангенс', 'y = a tg(b(x − h)) + k', wave()),
  family('cot', trigonometry, 'Котангенс', 'y = a ctg(b(x − h)) + k', wave())
];

const definitions = new Map(families.map(item => [item.id, item]));
const finite = Number.isFinite;
const pickBreak = (x, xmin, xmax) => finite(x) && x >= xmin && x <= xmax ? [x] : [];

function trigPoles(b, h, phase, xmin, xmax) {
  if (!b || !finite(xmin) || !finite(xmax) || xmax < xmin) return [];
  const step = Math.PI / Math.abs(b);
  const offset = h + phase * step;
  const start = Math.ceil((xmin - offset) / step - 1e-13);
  const last = Math.floor((xmax - offset) / step + 1e-13);
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(last) || last < start) return [];
  const count = last - start + 1;
  const stride = Math.max(1, Math.ceil(count / 2048));
  return Array.from({ length: Math.ceil(count / stride) }, (_, index) => offset + (start + index * stride) * step)
    .filter(x => x >= xmin && x <= xmax);
}

export function makeFunction(id, params = {}) {
  const definition = definitions.get(id);
  if (!definition) throw new Error('Неизвестный вид функции.');
  const p = {};
  for (const {key, value} of definition.params) {
    const raw = params?.[key] ?? value;
    const candidate = typeof raw === 'string' ? raw.trim().replace(',', '.') : raw;
    if ((typeof candidate !== 'number' && (typeof candidate !== 'string' || !candidate))
      || !finite(Number(candidate)) || Math.abs(Number(candidate)) > 1e6) {
      throw new Error(`Параметр «${key}»: введите число от −1 000 000 до 1 000 000.`);
    }
    p[key] = Number(candidate);
  }
  const {a, b, c, d, h = 0, k = 0, n} = p;
  let fn;
  let segmentBreaks = () => [];
  const atShift = (xmin, xmax) => pickBreak(h, xmin, xmax);
  let frequency = 0;
  switch (id) {
    case 'constant': fn = () => c; break;
    case 'linear': fn = x => a * x + b; break;
    case 'quadratic': fn = x => (a * x + b) * x + c; break;
    case 'cubic': fn = x => ((a * x + b) * x + c) * x + d; break;
    case 'reciprocal':
      fn = x => x === h ? NaN : a / (x - h) + k;
      segmentBreaks = atShift;
      break;
    case 'rational':
      fn = x => x === h ? NaN : (a * x + b) / (x - h) + k;
      segmentBreaks = atShift;
      break;
    case 'power':
      fn = x => {
        const s = x - h;
        if ((s < 0 && !Number.isInteger(n)) || (s === 0 && n <= 0)) return NaN;
        return a * s ** n + k;
      };
      if (!Number.isInteger(n) || n <= 0) segmentBreaks = atShift;
      break;
    case 'absolute': fn = x => a * Math.abs(x - h) + k; segmentBreaks = atShift; break;
    case 'sqrt': fn = x => a * Math.sqrt(x - h) + k; segmentBreaks = atShift; break;
    case 'cbrt': fn = x => a * Math.cbrt(x - h) + k; segmentBreaks = atShift; break;
    case 'exponential':
      if (b <= 0 || b === 1) throw new Error('Основание показательной функции должно быть больше нуля и не равно 1.');
      fn = x => a === 0 ? k : a * b ** (x - h) + k;
      break;
    case 'log':
      if (b <= 0 || b === 1) throw new Error('Основание логарифма должно быть больше нуля и не равно 1.');
      fn = x => x <= h ? NaN : a * Math.log(x - h) / Math.log(b) + k;
      segmentBreaks = atShift;
      break;
    case 'sin': fn = x => a * Math.sin(b * (x - h)) + k; frequency = Math.abs(b); break;
    case 'cos': fn = x => a * Math.cos(b * (x - h)) + k; frequency = Math.abs(b); break;
    case 'tan':
    case 'cot': {
      if (id === 'cot' && b === 0) throw new Error('При b = 0 котангенс не определён.');
      const cosinePole = id === 'tan';
      fn = x => {
        const t = b * (x - h);
        const numerator = cosinePole ? Math.sin(t) : Math.cos(t);
        const denominator = cosinePole ? Math.cos(t) : Math.sin(t);
        return Math.abs(denominator) <= 1e-14 ? NaN : a * numerator / denominator + k;
      };
      segmentBreaks = (xmin, xmax) => trigPoles(b, h, cosinePole ? 0.5 : 0, xmin, xmax);
      frequency = Math.abs(b);
      break;
    }
  }
  return {
    id,
    params: Object.freeze(p),
    frequency,
    evaluate(x) {
      if (!finite(x)) return NaN;
      const y = fn(x);
      return finite(y) ? y : NaN;
    },
    breaks(xmin, xmax) { return segmentBreaks(xmin, xmax); }
  };
}

const sample = (a, b, x) => {
  const ya = a.evaluate(x);
  const yb = b.evaluate(x);
  return {x, ya, yb, d: ya - yb};
};
const valid = s => finite(s.d);
const nearEqual = s => valid(s) && Math.abs(s.d) <= 2e-10 + 3e-14 * Math.max(Math.abs(s.ya), Math.abs(s.yb));
const roundoffEqual = s => valid(s) && Math.abs(s.d) <= 64 * Number.EPSILON * Math.max(1, Math.abs(s.ya), Math.abs(s.yb));

function bisect(a, b, lo, hi) {
  let best = Math.abs(lo.d) < Math.abs(hi.d) ? lo : hi;
  for (let i = 0; i < 64; i++) {
    const m = sample(a, b, lo.x + (hi.x - lo.x) * 0.5);
    if (!valid(m)) return null;
    if (Math.abs(m.d) < Math.abs(best.d)) best = m;
    if (m.d === 0) return m;
    if (m.x === lo.x || m.x === hi.x) break;
    if (Math.sign(m.d) === Math.sign(lo.d)) lo = m;
    else hi = m;
  }
  return best;
}

function localMinimum(a, b, x1, x2) {
  let lo = x1;
  let hi = x2;
  const t = (Math.sqrt(5) - 1) / 2;
  let l = sample(a, b, hi - t * (hi - lo));
  let r = sample(a, b, lo + t * (hi - lo));
  const abs = q => valid(q) ? Math.abs(q.d) : Infinity;
  for (let i = 0; i < 60 && l.x < r.x; i++) {
    if (abs(l) <= abs(r)) {
      hi = r.x;
      r = l;
      l = sample(a, b, hi - t * (hi - lo));
    } else {
      lo = l.x;
      l = r;
      r = sample(a, b, lo + t * (hi - lo));
    }
  }
  return abs(l) <= abs(r) ? l : r;
}

export function findIntersections(a, b, view) {
  const {xmin, xmax, ymin, ymax} = view ?? {};
  const empty = {points: [], coincident: false};
  if (![xmin, xmax, ymin, ymax].every(finite) || !(xmin < xmax && ymin < ymax)) return empty;
  const width = xmax - xmin;
  if (!finite(width)) return empty;
  if (a.id === b.id && a.params && b.params &&
      Object.keys(a.params).every(key => a.params[key] === b.params[key])) {
    return {points: [], coincident: true};
  }
  const boundaries = [...new Set([xmin, xmax, ...a.breaks(xmin, xmax), ...b.breaks(xmin, xmax)])]
    .filter(x => finite(x) && x >= xmin && x <= xmax).sort((x, y) => x - y);
  const rows = [];
  let same = 0;
  let mismatch = 0;
  const samples = Math.min(8192, Math.max(1536, Math.ceil(width * Math.max(a.frequency ?? 0, b.frequency ?? 0) * 6)));
  for (let j = 0; j + 1 < boundaries.length; j++) {
    const l = boundaries[j];
    const r = boundaries[j + 1];
    const count = Math.max(7, Math.ceil(samples * (r - l) / width));
    const row = [];
    const leftEnd = sample(a, b, l);
    const rightEnd = sample(a, b, r);
    // Probe each side of an excluded endpoint; do not bracket roots across a pole.
    const inset = Math.min((r - l) * 1e-6,
      Math.max((r - l) * 1e-11, 6 * Number.EPSILON * Math.max(1, Math.abs(l), Math.abs(r))));
    for (let i = 0; i <= count; i++) {
      const x = i === 0 ? l + inset : i === count ? r - inset : l + (r - l) * (i / count);
      const s = i === 0 && valid(leftEnd) ? leftEnd : i === count && valid(rightEnd) ? rightEnd : sample(a, b, x);
      row.push(s);
      if (finite(s.ya) !== finite(s.yb)) mismatch++;
      if (valid(s)) {
        if (s.d === 0 || Math.abs(s.d) <= 8 * Number.EPSILON * Math.max(Math.abs(s.ya), Math.abs(s.yb))) same++;
        else mismatch++;
      }
    }
    rows.push(row);
  }
  if (same >= 8 && mismatch === 0) return {points: [], coincident: true};
  const points = [];
  const edgeTol = 1e-9 * Math.min(1, ymax - ymin);
  const dedupTol = Math.max(1e-12, Math.min(1e-7, width * 1e-8));
  const register = s => {
    if (!s || !nearEqual(s) || s.x < xmin || s.x > xmax) return;
    const y = s.ya + (s.yb - s.ya) / 2;
    if (y < ymin - edgeTol || y > ymax + edgeTol) return;
    if (!points.some(p => Math.abs(p.x - s.x) <= dedupTol)) points.push({x: s.x, y});
  };
  const overlaps = (s, t) => valid(s) && valid(t) && s.d === 0 && t.d === 0;
  boundaries.forEach((x, i) => {
    const s = sample(a, b, x);
    const leftRow = rows[i - 1];
    const left = leftRow?.[leftRow.length - 2];
    const right = rows[i]?.[1];
    if (!overlaps(s, left ?? {}) && !overlaps(s, right ?? {})) {
      // Include exact viewport/domain endpoints. Requiring a near-exact match here
      // avoids showing an edge as a root merely because the curves pass very close.
      if (valid(s) && Math.abs(s.d) <= 8 * Number.EPSILON * Math.max(1, Math.abs(s.ya), Math.abs(s.yb))) register(s);
    }
  });
  for (const row of rows) {
    for (let i = 0; i < row.length; i++) {
      const s = row[i];
      if (!valid(s)) continue;
      const prev = row[i - 1];
      const next = row[i + 1];
      if (prev && next && s.d === 0 && !overlaps(s, prev) && !overlaps(s, next)) register(s);
      if (next && valid(next) && s.d && next.d && Math.sign(s.d) !== Math.sign(next.d)) register(bisect(a, b, s, next));
      if (prev && next && valid(prev) && valid(next) && s.d !== 0 &&
          Math.sign(prev.d) === Math.sign(s.d) && Math.sign(next.d) === Math.sign(s.d) &&
          Math.abs(s.d) < Math.abs(prev.d) && Math.abs(s.d) < Math.abs(next.d)) {
        // A tangency only touches zero, so it has no sign-changing bracket.
        const minimum = localMinimum(a, b, prev.x, next.x);
        if (roundoffEqual(minimum)) register(minimum);
      }
    }
  }
  points.sort((p, q) => p.x - q.x);
  return {points, coincident: false};
}
