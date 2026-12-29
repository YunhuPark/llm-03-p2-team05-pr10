import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fakeAI } from '../src/ai.js';
import { addedNumbers } from '../src/eval.js';
import { run, makeAI, parseArgs } from '../scripts/eval.mjs';
import { startApp, students } from './helper.js';

const quiet = () => { const logs = []; return { logs, log: m => logs.push(String(m)) }; };

test('번역 검수: 한국어 근거에 원래 답변에 없는 숫자가 더해지면 찾는다', () => {
  assert.deepEqual(addedNumbers('khoảng 1 năm, 3 người', '1년 동안 3명과 일했습니다.'), []);
  assert.deepEqual(addedNumbers('khoảng 1 năm', '2년 동안 30% 늘렸습니다.'), ['2', '30']);
  assert.deepEqual(addedNumbers('1,200 phần', '1200인분'), []);
});

test('npm run eval: 가짜 AI로 가상 학생 6명을 끝까지 돌리고 점수표를 남긴다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-')), q = quiet();
  const { card, file } = await run(['--out', dir], { env: {}, ai: fakeAI, log: q.log, now: new Date('2026-12-29T03:00:00Z') });
  assert.equal(card.totals.personas, 6); assert.equal(card.totals.errors, 0, JSON.stringify(card.personas.map(r => r.errors)));
  for (const r of card.personas) assert.deepEqual(Object.keys(r.docs), ['letter', 'resume', 'portfolio'], r.id);
  assert.deepEqual(card.personas.map(r => r.lang.detected), ['vi', 'en', 'mn', 'en', 'zh', 'ko'], '가짜 AI는 우즈베크어(라틴 문자)를 영어로 어림한다');
  assert.ok(card.personas.every(r => r.match.rank), '목표 공고가 모두 추천 3개 안에 든다');
  /* 숫자와 직함이 있는 지어낸 문장은 코드가 걸러 낸다. 숫자도 직함도 없는 "기획했다"는 실제 AI의 대조에 맡긴다 */
  const missed = card.personas.flatMap(r => r.planted.missed);
  assert.deepEqual(missed.map(x => x.replace(/ \(.+\)$/, '')), ['고객 만족도 조사를 직접 기획했습니다.']);
  assert.ok(fs.existsSync(file) && fs.existsSync(file.replace(/\.md$/, '.json')));
  const md = fs.readFileSync(file, 'utf8');
  assert.match(md, /\[가정\]/); assert.match(md, /AI 판단/); assert.match(md, /가짜 AI로 돌린 결과/);
  assert.ok(!/ANTHROPIC|sk-ant|serviceKey/i.test(md + q.logs.join('\n')));
  assert.ok(q.logs.some(l => l.startsWith('[통과]') || l.startsWith('[미달]')));
});

test('한 명만 돌릴 수 있고, 모르는 학생이나 옵션은 알려 준다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-'));
  const { card } = await run(['--only', 'p6-inflated', '--out', dir], { ai: fakeAI, log() {} });
  assert.equal(card.personas.length, 1); assert.equal(card.personas[0].planted.total, 6);
  await assert.rejects(run(['--only', 'none', '--out', dir], { ai: fakeAI, log() {} }), /평가할 학생이 없습니다/);
  assert.throws(() => parseArgs(['--x']), /모르는 옵션/);
  await assert.rejects(makeAI({ AI: 'gpt' }), /fake나 claude/);
  assert.equal((await makeAI({})).mode, 'fake');
});

const { student } = students[0], facts = [{ id: 'F1', answer: 1, ko: '카페에서 1년 동안 주문을 받았습니다.', native: '', quote: 'q' }], posting = { id: 'ex01' };
test('포트폴리오: 사례마다 상황·한 일·결과·이어지는 점으로 쓰고, 근거 없는 문장은 빠진다', async () => {
  const app = await startApp();
  try {
    const r = await app.call('/api/documents', { consent: true, type: 'portfolio', student, facts, posting });
    assert.equal(r.status, 200);
    assert.ok(r.body.sentences.every(s => ['상황', '한 일', '결과', '이어지는 점'].includes(s.part)));
    assert.equal(r.body.sentences.find(s => s.ko.includes('팀장')).status, 'bad');
    assert.equal(r.body.sentences.find(s => s.part === '이어지는 점').kind, 'wish');
  } finally { await app.close(); }
});
test('포트폴리오 제목에 근거 없는 숫자나 직함이 있으면 "경험 1"로 바꾼다', async () => {
  /* 두 사례가 서로 다른 경험(F1, F2)이어야 합쳐지지 않는다 */
  const s = (part, ko, f) => ({ part, ko, native: '', kind: 'fact', refs: [f] }), two = [...facts, { id: 'F2', answer: 1, ko: '도서관에서 책을 정리했습니다.', native: '', quote: 'q' }];
  const ai = (t, x, sig) => t === 'portfolio' ? { cases: [{ title: '카페 매니저 3년', sentences: [s('상황', '카페에서 1년 동안 주문을 받았습니다.', 'F1')] }, { title: '도서관 책 정리', sentences: [s('한 일', '책을 정리했습니다.', 'F2')] }] } : fakeAI(t, x, sig);
  const app = await startApp({ ai });
  try { const r = await app.call('/api/documents', { consent: true, type: 'portfolio', student, facts: two, posting }); assert.deepEqual(r.body.sentences.map(x => x.section), ['경험 1', '도서관 책 정리']); }
  finally { await app.close(); }
});
