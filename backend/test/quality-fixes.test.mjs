/* 실제 AI 점수표(2026-12-29)에서 나온 다섯 가지를 고친 뒤의 동작. 학생과 공고는 모두 가상이다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeAgent, danglingAfterDrop, profileOf, HOW_KO } from '../src/agent.js';
import { fakeAI } from '../src/ai.js';
import { postingEcho, shapeOf, compareRows } from '../src/eval.js';
import { run, previousCard } from '../scripts/eval.mjs';
import { students } from './helper.js';

const { student } = students[0];
const facts = [{ id: 'F1', answer: 1, ko: '서면 카페에서 1년 동안 메뉴를 베트남어로 설명했습니다.', native: '', quote: 'q' }];
const posting = { key: 'x1', text: '가상 회사 해외 마케팅\n베트남 시장에 제품을 소개하는 콘텐츠를 기획합니다.' };
const record = (answer) => { const calls = []; return { calls, ai: async (task, x, s) => { calls.push({ task, ...x }); return answer[task] ? answer[task](x) : fakeAI(task, x, s); } }; };
const letterWith = (...sentences) => ({ letter: () => ({ sections: [{ title: '관련 경험', sentences: sentences.map(([ko, refs, kind = 'fact']) => ({ ko, native: '', kind, refs })) }] }) });

test('1. 경험 정리 지시: 지원 이유 답에 "그래서 지원했습니다"를 붙이지 않게 한다', async () => {
  const { calls, ai } = record({});
  await makeAgent(ai).organize({ student, qa: [{ kind: 'why', question: 'q', answer: 'Mình thích giới thiệu sản phẩm Hàn Quốc.', posting: 'x1' }] });
  const sys = calls.find(c => c.task === 'facts').system;
  assert.match(sys, /"그래서 지원했습니다"/); assert.match(sys, /좋아하는 것이나 생각이면 "~합니다"/);
});

test('2. 근거 없는 문장이 빠진 바로 뒤의 "이 경험을…" 문장을 찾는다', () => {
  const s = (ko, status, section = 'a') => ({ ko, status, section });
  assert.deepEqual(danglingAfterDrop([s('카페에서 일했습니다.', 'ok'), s('매출을 30% 높였습니다.', 'bad'), s('이 경험을 살리고 싶습니다.', 'ok'), s('이렇게 배웠습니다.', 'ok')]), [2]);
  assert.deepEqual(danglingAfterDrop([s('x', 'bad'), s('이 두 경험을 살리겠습니다.', 'ok', 'b')]), [], '다른 부분의 문장은 이어진 것으로 보지 않는다');
  assert.deepEqual(danglingAfterDrop([s('x', 'bad'), s('입사 후 콘텐츠를 만들고 싶습니다.', 'ok')]), [], '가리키는 말이 없으면 그대로 둔다');
});
test('2. 고친 문장은 근거와 다시 대조해 통과할 때만 쓴다. 못 고치면 학생이 확인하게 한다', async () => {
  const sents = [['서면 카페에서 1년 동안 메뉴를 베트남어로 설명했습니다.', ['F1']], ['행사 전체를 총괄했습니다.', ['F1']], ['이 경험을 콘텐츠 기획에 살리고 싶습니다.', ['F1', 'P2'], 'wish']];
  const good = record({ ...letterWith(...sents), repair: x => ({ results: x.input.idx.map(i => ({ i, drop: false, ko: '메뉴를 베트남어로 설명한 경험을 콘텐츠 기획에 살리고 싶습니다.', native: '', refs: ['F1', 'P2'] })) }) });
  let r = await makeAgent(good.ai).write({ type: 'letter', student, facts, posting });
  assert.deepEqual(r.sentences.map(x => x.status), ['ok', 'bad', 'ok']);
  assert.match(r.sentences[2].ko, /^메뉴를 베트남어로 설명한 경험을/); assert.match(r.sentences[2].reason, /이어지도록 고쳤습니다/);
  assert.match(good.calls.find(c => c.task === 'repair').user, /\[빠짐\] 행사 전체를 총괄했습니다\./);
  /* 고친 문장에 근거 없는 숫자를 넣으면 다시 대조에서 걸려, 원래 문장을 학생 확인으로 남긴다 */
  const sneaky = record({ ...letterWith(...sents), repair: x => ({ results: x.input.idx.map(i => ({ i, drop: false, ko: '3년 동안 메뉴를 설명한 경험을 살리고 싶습니다.', native: '', refs: ['F1'] })) }) });
  r = await makeAgent(sneaky.ai).write({ type: 'letter', student, facts, posting });
  assert.equal(r.sentences[2].status, 'ask'); assert.equal(r.sentences[2].ko, '이 경험을 콘텐츠 기획에 살리고 싶습니다.'); assert.match(r.sentences[2].reason, /가리키는지 흐려졌습니다/);
  const gaveUp = record({ ...letterWith(...sents), repair: x => ({ results: x.input.idx.map(i => ({ i, drop: true, ko: '', native: '', refs: [] })) }) });
  assert.equal((await makeAgent(gaveUp.ai).write({ type: 'letter', student, facts, posting })).sentences[2].status, 'ask');
  /* 빠진 문장이 없으면 고치기를 부르지 않는다 */
  const plain = record(letterWith(sents[0], sents[2]));
  await makeAgent(plain.ai).write({ type: 'letter', student, facts, posting });
  assert.ok(!plain.calls.some(c => c.task === 'repair'));
});

test('3. 자기소개서 지시: 공고 문구는 한 번만, "~하고 싶습니다"는 두 번까지, 중심 경험 장면으로 시작', async () => {
  const { calls, ai } = record({});
  await makeAgent(ai).write({ type: 'letter', student, facts, posting, main: ['F1'] });
  const sys = calls.find(c => c.task === 'letter').system;
  for (const w of ['글 전체에서 한 번만', '두 번까지만', '가장 구체적인 장면', '공고 문구를 풀어 쓴 문장으로 채우지 않는다']) assert.ok(sys.includes(w), w);
});
test('3. 공고 문구 되풀이와 "~하고 싶습니다"를 코드로 센다', () => {
  const said = ['베트남 시장에 제품을 소개하는 콘텐츠를 기획하는 일을 하고 싶습니다.', '카페 경험을 베트남 시장에 제품을 소개하는 콘텐츠에 살리겠습니다.', '메뉴를 설명했습니다.'];
  assert.equal(postingEcho(said, posting.text), 1);
  assert.equal(postingEcho(said.slice(1), posting.text), 0);
  const shape = shapeOf('letter', said.map(ko => ({ ko, status: 'ok' })), posting.text);
  assert.deepEqual(shape, { mixed: 0, echo: 1, wish: 1, repaired: 0, dangling: 0 });
});

test('4. 이력서 기본 칸(학력, 한국어, 언어)은 AI 없이 조건으로 만든다', () => {
  assert.deepEqual(profileOf({ major: '경영학', degree: '4년제 졸업', topik: 4, kiip: 3, languages: ['베트남어', '영어'], skills: '', workYears: 0 }),
    [{ label: '학력', value: '경영학 · 4년제 졸업' }, { label: '한국어', value: 'TOPIK 4급, 사회통합프로그램 3단계' }, { label: '언어', value: '베트남어, 영어' }]);
});

test('5. 첫 경험을 들은 뒤에는 "어떻게 했나요, 결과는요?"를 학생의 언어로 한 번 묻는다', async () => {
  const { calls, ai } = record({});
  const agent = makeAgent(ai), first = { kind: 'basic', question: 'q', answer: 'Mình làm thêm ở quán cà phê khoảng 1 năm.' };
  const q = await agent.nextQuestion({ student: { ...student, language: 'vi' }, qa: [first] });
  assert.equal(q.question.ko, HOW_KO); assert.match(q.question.text, /cụ thể bạn đã làm như thế nào/); assert.equal(calls.length, 0, '정해진 질문이라 AI를 부르지 않는다');
  await agent.nextQuestion({ student: { ...student, language: 'vi' }, qa: [first, { kind: 'basic', question: HOW_KO, answer: 'Mình chỉ vào ảnh món.' }] });
  assert.match(calls.find(c => c.task === 'question').system, /이미 물은 것은 다시 묻지 않는다/);
  await agent.nextQuestion({ student, qa: [first], posting });
  assert.match(calls.find(c => c.task === 'posting').system, /직접 어떻게 했는지나 결과가 빠졌으면/);
});

test('평가: --how는 되묻기 답을 넣고, 같은 설정의 지난 점수표와 자동으로 비교한다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-')), go = (args, at) => run([...args, '--out', dir, '--only', 'p1-vi'], { env: {}, ai: fakeAI, log() {}, now: new Date(at) });
  const a = await go([], '2026-12-29T05:00:00Z');
  assert.equal(a.card.compare, undefined, '처음에는 비교할 점수표가 없다');
  assert.ok(a.card.totals.shape && typeof a.card.totals.shape.letterWish === 'number');
  const h = await go(['--how'], '2026-12-29T05:10:00Z');
  assert.match(h.file, /-fake-how-p1-vi\.md$/); assert.equal(h.card.personas[0].facts.total, a.card.personas[0].facts.total + 1, '되묻기 답이 경험 하나로 더해진다');
  assert.equal(h.card.compare, undefined, '되묻기 답을 넣은 실행은 넣지 않은 점수표와 자동으로 섞지 않는다');
  const b = await go([], '2026-12-29T05:20:00Z');
  assert.equal(b.card.compare.file.endsWith('20261229-0500-fake-p1-vi.json'), true); assert.equal(b.card.compare.sameInput, true);
  assert.match(fs.readFileSync(b.file, 'utf8'), /## 지난 점수표와 비교/);
  assert.equal(previousCard(dir, '-fake-how-p1-vi', '20261229-0530'), path.join(dir, '20261229-0510-fake-how-p1-vi.json'));
  const c = await go(['--compare', path.join(dir, '20261229-0510-fake-how-p1-vi.json')], '2026-12-29T05:30:00Z');
  assert.equal(c.card.compare.sameInput, false);
  /* 이력서 완성본은 기본 칸 다음에 묶음 제목과 항목으로 보인다 */
  assert.match(b.card.personas[0].texts.find(t => t.type === 'resume').text, /^학력: .+\n[\s\S]*■ /);
});
test('평가 비교: 예전 점수표처럼 글 모양 값이 없으면 "-"로 둔다', () => {
  const card = { checks: [{ name: 'x', value: '1' }], personas: [], totals: { shape: { letterWish: 2 } } };
  const rows = compareRows({ checks: [{ name: 'x', value: '0' }], personas: [], totals: {} }, card);
  assert.deepEqual(rows[0], { name: 'x', before: '0', after: '1' });
  assert.deepEqual(rows.find(r => r.name.includes('하고 싶습니다')), { name: '자기소개서 "~하고 싶습니다" 문장 수', before: '-', after: 2 });
});
