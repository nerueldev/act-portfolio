'use strict';
const { test, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const growth = require('../public/js/lib/growth.js');
const profile = { nick:'러너', job: '기획', major: '경영', grade: '3학년' };
const key = growth.profileKeyOf(profile);
const task = { title: '공고 비교', type: '인턴', reason: '필요 역량 확인' };

beforeEach(() => {
  const store = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: {
    getItem: k => store.get(k) ?? null,
    setItem: (k, v) => store.set(k, v),
    removeItem: k => store.delete(k)
  } });
  growth.clearAll();
});

test('growth is isolated by nickname, job, major and grade, including embedded separators', () => {
  assert.equal(key, '러너|기획|경영|3학년');
  growth.addNote(key, '첫 실행');
  for (const field of Object.keys(profile)) {
    const other = growth.profileKeyOf({ ...profile, [field]: '다른 값' });
    assert.deepEqual(growth.getProfileLog(other).notes, []);
  }
  assert.notEqual(growth.profileKeyOf({ job: 'a|b', major: 'c' }), growth.profileKeyOf({ job: 'a', major: 'b|c' }));
});

test('task completion persists with an ISO timestamp and toggles off', () => {
  growth.toggleTask(key, task);
  const [saved] = JSON.parse(sessionStorage.getItem('act-growth-v2'))[key].tasks;
  assert.deepEqual(saved, { ...task, doneAt: new Date(saved.doneAt).toISOString() });
  growth.toggleTask(key, task);
  assert.deepEqual(growth.getProfileLog(key).tasks, []);
});

test('notes retain the latest ten, limit length and support removal', () => {
  for (let i = 0; i < 11; i++) growth.addNote(key, String(i));
  growth.addNote(key, '가'.repeat(201));
  growth.addNote(key, '   ');
  const { notes } = growth.getProfileLog(key);
  assert.equal(notes.length, 10);
  assert.equal(notes[0].text.length, 200);
  assert.equal(notes.at(-1).text, '2');
  growth.removeNote(key, 0);
  assert.equal(growth.getProfileLog(key).notes[0].text, '10');
});

test('clearProfile keeps other records and clearAll removes the storage key', () => {
  growth.addNote(key, '기록');
  growth.toggleTask('other', task);
  growth.clearProfile(key);
  assert.deepEqual(growth.getProfileLog(key), { tasks: [], notes: [] });
  assert.equal(growth.getProfileLog('other').tasks.length, 1);
  growth.clearAll();
  assert.equal(sessionStorage.getItem(growth.STORAGE_KEY), null);
  assert.deepEqual(growth.loadAll(), {});
});

test('chat payload sends only recent titles and dates within the total budget', () => {
  for (let i = 0; i < 8; i++) {
    growth.toggleTask(key, { ...task, title: '과제' + i });
    growth.addNote(key, '메모' + i);
  }
  const log = growth.getProfileLog(key);
  const payload = growth.toChatPayload(log);
  assert.deepEqual(payload.filter(e => e.kind === 'task'), log.tasks.slice(0, 6).map(t => ({ kind: 'task', title: t.title, date: t.doneAt })));
  assert.deepEqual(payload.filter(e => e.kind === 'note'), log.notes.slice(0, 4).map(n => ({ kind: 'note', title: n.text, date: n.date })));
  for (const t of log.tasks) t.title = '가'.repeat(300);
  for (const n of log.notes) n.text = '나'.repeat(200);
  const bounded = growth.toChatPayload(log);
  assert.ok(bounded.length && bounded.every(e => e.title.length <= 240));
  assert.ok(JSON.stringify(bounded).length <= 2400);
});

test('corrupt and unavailable session storage fall back safely', () => {
  sessionStorage.setItem(growth.STORAGE_KEY, '{');
  assert.deepEqual(growth.loadAll(), {});
  Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, get() { throw Error('blocked'); } });
  growth.addNote(key, '임시 메모');
  assert.equal(growth.getProfileLog(key).notes[0].text, '임시 메모');
  growth.clearAll();
  assert.deepEqual(growth.loadAll(), {});
});
