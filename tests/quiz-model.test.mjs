import test from 'node:test';
import assert from 'node:assert/strict';
import model from '../quiz/model.js';
const source = {questions: [{question:'Первый',options:['неверно','верно'],correctIndex:1},
    {question:'Второй',options:['верно','неверно'],correctIndex:0},
    {question:'Третий',options:['верно','неверно'],correctIndex:0}]};
const setup = () => model.start(source, x => x);
const fakeRandom = () => 0;

test('legacy quizzes work; every appearance begins a fresh 35 seconds', () => {
    const s = setup();
    let a = model.open(s, 1000);
    assert.equal(a.deadline, 36000);
    assert.equal(model.submit(s, a, 1, 35999).right, true);
    a = model.open(s, 123456);
    assert.equal(a.deadline, 158456);
    assert.equal(s.correctFirstTry, 1);
    assert.equal(Object.keys(source.questions[0]).length, 3);
});

test('deadline is hard, countdown cannot append duplicate entries, timer miss resets streak', () => {
    const s = setup();
    const a = model.open(s, 1000);
    assert.equal(model.submit(s, a, null, 35999), null);
    const expired = model.submit(s, a, 1, 36000, fakeRandom);
    assert.equal(expired.timedOut, true);
    assert.equal(expired.choice, null);
    assert.equal(s.correctFirstTry, 0);
    assert.deepEqual(s.queue, [1,2,0]);
    assert.equal(model.submit(s, a, null, 36000), null);
    const b = model.open(s, 37000);
    assert.equal(model.submit(s, a, 1, 37100), null);
    model.submit(s,b,0,37100,fakeRandom);
    const c = model.open(s, 38000);
    model.submit(s,c,0,38100,fakeRandom);
    const first = model.open(s, 40000);
    model.submit(s,first,1,40100,fakeRandom);
    assert.equal(s.questions[0].correct,1);
    const second = model.open(s, 50000);
    model.submit(s,second,null,85000,fakeRandom);
    assert.equal(s.questions[0].correct,0);
    const repeat1 = model.open(s, 95000);
    model.submit(s,repeat1,1,95100,fakeRandom);
    const repeat2 = model.open(s, 96000);
    model.submit(s,repeat2,1,96100,fakeRandom);
    assert.equal(s.questions[0].done,true);
    assert.equal(s.correctFirstTry,2);
    assert.equal(s.queue.length,0);
});

test('accepts safe HTTPS images only, with no userinfo, control characters, or credentials', () => {
    assert.equal(model.imageUrl(' https://example.com/picture.png '),'https://example.com/picture.png');
    for (const bad of [false,null,'','http://example.com/img.png','https://','javascript:alert(1)',
        'https://u:pw@example.com/x.png','https://a.com\\x','//a.com/x','data:image/png;base64,aa',
        'https://a.com/xx\nq']) assert.equal(model.imageUrl(bad),'');
});
