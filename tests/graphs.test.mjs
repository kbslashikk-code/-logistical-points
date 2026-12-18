import { test } from 'node:test';
import assert from 'node:assert/strict';
import { families, makeFunction, findIntersections } from '../graphs/math.mjs';

const view = {xmin: -6, xmax: 6, ymin: -6, ymax: 6};
const graph = makeFunction;
const tol = 1e-6;
const approx = (actual, expected, tolerance = tol) =>
  assert.ok(Math.abs(actual - expected) < tolerance, `${actual} ≠ ${expected}`);
function points(a, b, expected, bounds = view) {
  const result = findIntersections(a, b, bounds);
  assert.equal(result.coincident, false);
  assert.equal(result.points.length, expected.length, JSON.stringify(result.points));
  for (const [i, [x, y]] of expected.entries()) {
    approx(result.points[i].x, x);
    approx(result.points[i].y, y);
  }
}

test('families have unique IDs and defaults that construct', () => {
  assert.ok(families.length >= 14);
  assert.equal(new Set(families.map(item => item.id)).size, families.length);
  for (const item of families) {
    const f = graph(item.id);
    assert.equal(f.id, item.id);
    assert.equal(typeof f.evaluate(0.7), 'number');
  }
});

test('school parameter transformations and decimal commas', () => {
  approx(graph('linear', { a: '2,5', b: -1 }).evaluate(2), 4);
  approx(graph('cubic', { a: -1, b: -2, c: 1, d: 1 }).evaluate(2), -13);
  approx(graph('cbrt', { a: -2, h: 2, k: 3 }).evaluate(-6), 7);
  approx(graph('absolute', { a: 2, h: 1 }).evaluate(-2), 6);
  approx(graph('power', { n: 2 }).evaluate(-3), 9);
  approx(graph('power', { n: -2 }).evaluate(-3), 1 / 9);
  approx(graph('exponential', { a: 3, b: 2, h: 1, k: 4 }).evaluate(2), 10);
  approx(graph('log', {a: 2, b: 2, h: 1, k: 4}).evaluate(5), 8);
});

test('domains, holes and poles are explicit', () => {
  assert.ok(Number.isNaN(graph('sqrt').evaluate(-1)));
  assert.equal(graph('sqrt').evaluate(0), 0);
  assert.ok(Number.isNaN(graph('log').evaluate(0)));
  assert.ok(Number.isNaN(graph('power', {n: 2.5}).evaluate(-1)));
  assert.ok(Number.isNaN(graph('power', {n: -2}).evaluate(0)));
  assert.deepEqual(graph('reciprocal', { h: 2 }).breaks(-4, 4), [2]);
  assert.ok(Number.isNaN(graph('rational', {a: 1, b: 0}).evaluate(0)));
  approx(graph('tan', {b: -2, h: 1}).breaks(1, 2)[0], 1 + Math.PI / 4);
  assert.ok(Number.isNaN(graph('tan').evaluate(Math.PI / 2)));
  assert.ok(Number.isNaN(graph('cot').evaluate(0)));
  assert.throws(() => graph('log', { b: 1 }), /Основание/);
  assert.throws(() => graph('exponential', { b: -2 }), /Основание/);
  assert.throws(() => graph('cot', { b: 0 }), /не определён/);
  assert.throws(() => graph('linear', { a: ' ' }), /Параметр/);
  assert.throws(() => graph('linear', { a: Infinity }), /Параметр/);
});

test('line and parabola have both intersections, in sorted order', () => {
  points(graph('linear', { a: 0, b: 4 }), graph('quadratic'), [[-2, 4], [2, 4]]);
  const r = (1 + Math.sqrt(5)) / 2;
  const l = (1 - Math.sqrt(5)) / 2;
  points(graph('linear', {a: 1, b: 1}), graph('quadratic'), [[l, l * l], [r, r * r]]);
});

test('tangency between sample points is detected; a close non-contact is not', () => {
  const x = 0.21749;
  points(graph('constant', {c: 0}), graph('quadratic', {a: 1, b: -2 * x, c: x * x}), [[x, 0]]);
  points(graph('constant', {c: 0}), graph('quadratic', {a: 1, b: -2 * x, c: x * x + 1e-12}), []);
  points(graph('constant', {c: 1}), graph('cos', {h: x}), [[x, 1]]);
});

test('valid domain boundary and viewport edges are counted once', () => {
  points(graph('sqrt', {h: 1, k: 2}), graph('constant', {c: 2}), [[1, 2]]);
  points(graph('quadratic'), graph('constant', {c: 4}), [[-2, 4], [2, 4]],
    {xmin: -2, xmax: 2, ymin: 0, ymax: 4});
});

test('vertical discontinuities are not crossings', () => {
  points(graph('reciprocal', {h: .2478}), graph('constant', {c: 0}), []);
  points(graph('reciprocal'), graph('linear'), [[-1, -1], [1, 1]]);
  points(graph('tan'), graph('constant', {c: 0}), [[-Math.PI, 0], [0, 0], [Math.PI, 0]]);
  points(graph('cot'), graph('constant', {c: 0}), [
    [-3 * Math.PI / 2, 0], [-Math.PI / 2, 0], [Math.PI / 2, 0], [3 * Math.PI / 2, 0]
  ]);
});

test('identical functions are not shown as a list of sample points', () => {
  assert.deepEqual(findIntersections(graph('linear'), graph('linear'), view), {points: [], coincident: true});
  assert.deepEqual(findIntersections(graph('constant', {c: 1}), graph('linear', {a: 0, b: 1}), view),
    {points: [], coincident: true});
  points(graph('constant', {c: 1}), graph('constant', {c: 1 + 1e-11}), []);
  points(graph('absolute'), graph('linear'), []); // Infinite matches on x ≥ 0 are not isolated.
});

test('out-of-frame intersections are filtered', () => {
  points(graph('constant', {c: 9}), graph('quadratic'), []);
  assert.deepEqual(findIntersections(graph('linear'), graph('quadratic'), {...view, xmax: 0, xmin: 1}),
    {points: [], coincident: false});
});
