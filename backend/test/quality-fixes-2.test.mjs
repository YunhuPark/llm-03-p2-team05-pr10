/* 두 번째 실제 AI 점수표(2026-12-29 05:43, 되묻기 답 넣음)에서 자연스러움을 깎은 것을 고친 뒤의 동작. 학생과 공고는 모두 가상이다 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeAgent, mergeCases, skillLabel, profileOf } from '../src/agent.js';
import { fakeAI } from '../src/ai.js';
import { evalPersona } from '../src/eval.js';
import { students, exampleJobs } from './helper.js';

const { student } = students[0];
const F = (id, ko) => ({ id, answer: 1, ko, native: '', quote: 'q' });
const facts = [F('F1', '서면 카페에서 약 1년 동안 아르바이트를 했습니다.'), F('F2', '매주 새 메뉴를 소개하는 인스타그램 게시물을 베트남어로 썼습니다.'), F('F3', '메뉴를 베트남어로 설명했습니다.')];
const posting = { key: 'x1', text: '가상 회사 해외 마케팅\n베트남 시장에 제품을 소개하는 콘텐츠를 기획합니다.' };
const record = answer => { const calls = []; return { calls, ai: async (task, x, s) => { calls.push({ task, ...x }); return answer[task] ? answer[task](x, calls.filter(c => c.task === task).length) : fakeAI(task, x, s); } }; };
const row = (part, ko, refs) => ({ part, ko, native: '', kind: part === '이어지는 점' ? 'wish' : 'fact', refs });

test('포트폴리오: 같은 경험을 근거로 쓴 두 사례는 하나로 합치고, 부분마다 남길 수를 정한다', () => {
  const c = (title, rows) => ({ title, rows: rows.map(([p, ko, refs]) => ({ ...row(p, ko, refs), section: '' })) });
  const merged = mergeCases([
    c('부산 불꽃축제 통역 자원봉사', [['상황', '축제에서 이틀 동안 봉사했습니다.', ['F1']], ['한 일', '통역했습니다.', ['F1']], ['이어지는 점', '살리겠습니다.', ['F1', 'P1']]]),
    c('부산 불꽃축제 안내소 응대', [['상황', '안내소에 있었습니다.', ['F2']], ['한 일', '질문에 답했습니다.', ['F2']], ['결과', '30명을 응대했습니다.', ['F2']], ['이어지는 점', '또 살리겠습니다.', ['F2', 'P1']]]),
    c('대학 조별 과제', [['한 일', '가격을 비교했습니다.', ['F3']]])
  ]);
  assert.deepEqual(merged.map(x => x.title), ['부산 불꽃축제 통역 자원봉사', '대학 조별 과제'], '제목 앞 두 낱말이 같으면 합친다');
  assert.deepEqual(merged[0].rows.map(x => x.part), ['상황', '한 일', '한 일', '결과', '이어지는 점'], '상황과 이어지는 점은 하나씩만 남기고 순서대로 둔다');
  const byFact = mergeCases([c('카페 인스타그램 게시물', [['한 일', '썼습니다.', ['F1', 'F2']]]), c('베트남 손님 메뉴 설명', [['한 일', '설명했습니다.', ['F1', 'F3']]])]);
  assert.equal(byFact.length, 1, '같은 경험(F1)을 근거로 쓰면 제목이 달라도 합친다');
  assert.equal(mergeCases([c('학교 동아리', [['한 일', 'a', ['F1']]]), c('학교 축제', [['한 일', 'b', ['F2']]])]).length, 2, '앞 두 낱말이 다르고 근거도 다르면 그대로 둔다');
});

test('포트폴리오 지시: 상황에서 말한 곳·기간·역할을 되풀이하지 않고, 결과가 없으면 쓰지 않는다', async () => {
  const { calls, ai } = record({});
  await makeAgent(ai).write({ type: 'portfolio', student, facts, posting });
  const sys = calls.find(c => c.task === 'portfolio').system;
  for (const w of ['같은 경험을 두 사례로 나누지 않는다', '되풀이하지 않는다', '채우려고 만들지 않는다']) assert.ok(sys.includes(w), w);
});

test('이력서: 중심 경험이 근거 있는 항목으로 남지 않으면 한 번 더 쓰게 하고, 더 많이 담은 쪽을 쓴다', async () => {
  const group = items => ({ groups: [{ title: '서면 카페 아르바이트', period: '약 1년', refs: ['F1'], items }] });
  const { calls, ai } = record({ resume: (x, n) => n === 1 ? group([{ ko: '메뉴 베트남어 설명', native: '', refs: ['F3'] }]) : group([{ ko: '새 메뉴 소개 인스타그램 게시물 베트남어 작성 (매주)', native: '', refs: ['F2'] }, { ko: '메뉴 베트남어 설명', native: '', refs: ['F3'] }]) });
  const r = await makeAgent(ai).write({ type: 'resume', student, facts, posting, main: ['F2'] });
  const asks = calls.filter(c => c.task === 'resume');
  assert.equal(asks.length, 2); assert.match(asks[0].system, /빠뜨리지 말고 반드시 항목으로 쓴다/); assert.match(asks[1].system, /중심 경험 F2이\(가\) 빠졌다/);
  assert.match(r.sentences[0].ko, /인스타그램/); assert.equal(r.sentences[0].period, '약 1년');
  /* 처음부터 담았으면 다시 부르지 않는다 */
  const once = record({ resume: () => group([{ ko: '새 메뉴 소개 인스타그램 게시물 베트남어 작성', native: '', refs: ['F2'] }]) });
  await makeAgent(once.ai).write({ type: 'resume', student, facts, posting, main: ['F2'] });
  assert.equal(once.calls.filter(c => c.task === 'resume').length, 1);
  assert.match(once.calls[0].system, /"~법 습득"처럼 배운 것으로 쓰지 말고 한 일로 쓰되/);
});
test('이력서: "작년"처럼 흐린 기간은 그대로 두고, 몇 년인지 적으라고 알린다', async () => {
  const f = [F('F1', '작년 부산 불꽃축제에서 이틀 동안 자원봉사를 했습니다.')];
  const { ai } = record({ resume: () => ({ groups: [{ title: '부산 불꽃축제 자원봉사', period: '작년, 이틀', refs: ['F1'], items: [{ ko: '관광객 안내', native: '', refs: ['F1'] }] }] }) });
  const s = (await makeAgent(ai).write({ type: 'resume', student, facts: f, posting })).sentences[0];
  assert.equal(s.period, '작년, 이틀'); assert.equal(s.status, 'ok'); assert.match(s.reason, /"작년, 이틀"이 몇 년인지 기간 칸에 적으면/);
});
test('이력서 기본 칸: 자격증 없이 도구만 적었으면 "사용 기술"로 부른다', () => {
  assert.equal(skillLabel('HTML, JavaScript'), '사용 기술'); assert.equal(skillLabel('컴퓨터활용능력 2급, 엑셀'), '자격과 도구');
  assert.deepEqual(profileOf({ major: '컴퓨터공학', degree: '전문학사 졸업', topik: 4, languages: ['영어'], skills: 'HTML, JavaScript' }).at(-1), { label: '사용 기술', value: 'HTML, JavaScript' });
});

test('자기소개서 지시: 지원 동기 둘째 문장, 조건 문장 따로, 부르는 말 하나로', async () => {
  const { calls, ai } = record({});
  await makeAgent(ai).write({ type: 'letter', student, facts, posting, main: ['F2'] });
  const sys = calls.find(c => c.task === 'letter').system;
  for (const w of ['"지원 동기"는 두 문장까지', '"좋아하는 이 일을"', '"~되기를 바라며"', '경험 문장과 섞지 않고', '(손님, 고객, 구매자)은 한 서류 안에서 하나로']) assert.ok(sys.includes(w), w);
});

test('평가: 완성본은 화면에서 복사하는 모양 그대로 읽힌다 (포트폴리오 제목은 한 번, 자기소개서는 부분별 문단)', async () => {
  const { jobs } = exampleJobs();
  const p = { id: 't', name: 't', lang: 'vi', target: 'ex01', student: { ...student }, answers: ['Mình làm thêm ở quán cà phê khoảng 1 năm.', 'Mình viết bài Instagram mỗi tuần.'], why: 'Mình thích.', plan: 'Mình muốn làm nội dung.' };
  const out = await evalPersona(fakeAI, jobs, p, [], () => {}, '2026-12-29');
  const text = type => out.texts.find(t => t.type === type).text;
  assert.match(text('portfolio'), /^■ .+\n- 상황: /); assert.ok(!/\[.+ \/ 상황\]/.test(text('portfolio')));
  assert.match(text('letter'), /^지원 동기\n/); assert.match(text('letter'), /\n\n관련 경험\n/);
  assert.equal(typeof out.docs.letter.shape.mixed, 'number');
});
