/* 2026-12-29 Eval(0543)에서 남은 서류 자연스러움·맞춤 문제 세 가지(포트폴리오·자기소개서·이력서)를 고친 뒤의 동작.
   학생과 공고는 모두 가상이고, AI는 부르지 않는다(가짜 AI 또는 지시문만 확인) */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeAgent, profileOf } from '../src/agent.js';
import { skillsLabel, buildSources, checkSentence } from '../src/evidence.js';
import { finalText } from '../src/eval.js';
import { fakeAI } from '../src/ai.js';
import { run } from '../scripts/eval.mjs';
import { students } from './helper.js';

const { student } = students[0];
const facts = [{ id: 'F1', answer: 1, ko: '서면 카페에서 약 1년 동안 아르바이트를 했고, 매주 새 메뉴를 소개하는 인스타그램 게시물을 베트남어로 썼습니다.', native: '', quote: 'q' }];
const posting = { key: 'x1', text: '가상 회사 해외 마케팅\n베트남 시장에 제품을 소개하는 콘텐츠를 기획합니다.' };
const record = (answer = {}) => { const calls = []; return { calls, ai: async (task, x, s) => { calls.push({ task, ...x }); return answer[task] ? answer[task](x) : fakeAI(task, x, s); } }; };

test('포트폴리오 완성본: 사례 제목은 한 번만 쓰고 part를 줄로 적는다', () => {
  const s = (section, part, ko, status = 'ok') => ({ section, part, ko, status, kind: part === '이어지는 점' ? 'wish' : 'fact' });
  const title = '카페 새 메뉴를 소개한 베트남어 인스타그램 게시물';
  const list = [
    s(title, '상황', '서면 카페에서 아르바이트를 했습니다.'),
    s(title, '한 일', '매주 새 메뉴를 소개하는 게시물을 썼습니다.'),
    s(title, '한 일', '베트남어로 썼습니다.'),
    s(title, '결과', '손님이 게시물을 보고 왔다고 했습니다.'),
    s(title, '이어지는 점', '콘텐츠 기획에 살리겠습니다.'),
    s(title, '결과', '근거 없는 문장입니다.', 'bad'),
    s('무역 관련 조별 프로젝트', '상황', '대학교에서 프로젝트를 했습니다.'),
    s('무역 관련 조별 프로젝트', '한 일', '상품 가격을 비교했습니다.'),
  ];
  const out = finalText('portfolio', list);
  assert.equal(out, [
    '■ ' + title,
    '- 상황: 서면 카페에서 아르바이트를 했습니다.',
    '- 한 일: 매주 새 메뉴를 소개하는 게시물을 썼습니다. 베트남어로 썼습니다.',
    '- 결과: 손님이 게시물을 보고 왔다고 했습니다.',
    '- 이어지는 점: 콘텐츠 기획에 살리겠습니다.',
    '',
    '■ 무역 관련 조별 프로젝트',
    '- 상황: 대학교에서 프로젝트를 했습니다.',
    '- 한 일: 상품 가격을 비교했습니다.',
  ].join('\n'));
  assert.equal(out.split(title).length - 1, 1, '제목은 사례당 한 번만 나온다');
  assert.ok(!out.includes('['), '문장마다 제목을 되풀이하지 않는다');
  assert.ok(!out.includes('근거 없는 문장'), '근거 없음(빠짐) 문장은 완성본에 없다');
  /* 문장의 section과 part 메타데이터는 그대로 남는다 */
  assert.equal(list[0].section, title);
  assert.equal(list[1].part, '한 일');
});

test('포트폴리오 지시: 같은 경험을 사례로 쪼개지 말고, 상황·한 일·결과·이어지는 점의 말을 되풀이하지 않는다', async () => {
  const { calls, ai } = record();
  await makeAgent(ai).write({ type: 'portfolio', student, facts, posting, main: ['F1'] });
  const sys = calls.find(c => c.task === 'portfolio').system;
  for (const w of ['같은 경험(같은 근무처나 같은 활동)은 사례 하나로만 쓴다', '사례를 나누지 말고 그 사례의 "한 일"에 함께 쓴다', '25자 안팎', '같은 낱말이나 같은 내용을 되풀이하지 않는다', '"이 경험을 살려" 같은 상투구를 사례마다 똑같이 쓰지 않는다']) assert.ok(sys.includes(w), w);
});

test('자기소개서 지시: 번역 투를 막고, "~하고 싶습니다"는 한 번만, 긴 문장은 나눈다', async () => {
  const { calls, ai } = record();
  await makeAgent(ai).write({ type: 'letter', student, facts, posting, main: ['F1'] });
  const sys = calls.find(c => c.task === 'letter').system;
  for (const w of [
    '글 전체에서 한 번까지만', '"~가 되기를 바라며"', '"~을 직업으로 하고 싶어"', '번역 투나 어색한 표현은 쓰지 않는다',
    '한 문장에 몰아넣지 말고 각각 따로 쓴다', '45자를 넘으면 나눈다', '한 문장 안에서 같은 낱말이나 같은 말을 되풀이하지 않는다',
    '첫 문장은 "~하는 일에 힘을 보태고 싶어 지원합니다"처럼 지원하는 목적을 바로 밝힌다', '"~를 좋아합니다"로 시작해 다음 문장을 "그래서"로 잇는 틀을 쓰지 않는다',
    '"입사 후 할 일"의 문장은 "~하겠습니다", "~에 기여하겠습니다"로 끝내고 "~하고 싶습니다"를 쓰지 않는다'
  ]) assert.ok(sys.includes(w), w);
});

test('이력서 지시: 중심 경험의 가장 가까운 사실을 첫 항목에 쓰고, "담당"·"습득" 대신 한 행동을 쓰며, 같은 일을 두 줄로 쓰지 않는다', async () => {
  const { calls, ai } = record();
  await makeAgent(ai).write({ type: 'resume', student, facts, posting, main: ['F1'] });
  const sys = calls.find(c => c.task === 'resume').system;
  for (const w of [
    '중심 경험은 F1이다', '그 묶음의 첫 항목에는 중심 경험 가운데 공고의 주된 업무와 가장 가까운 사실을 반드시 쓴다',
    '인스타그램 게시물을 베트남어로 작성', '빠지거나 다른 항목에 묻히지 않게 한다', '공고의 업무와 가까운 항목부터 쓴다',
    '"~ 담당"이나 "~하는 방법 습득"처럼 맡은 자리나 배운 점만 적지 말고', '같은 일을 두 줄로 나눠 쓰지 않는다'
  ]) assert.ok(sys.includes(w), w);
});

test('이력서 기술 칸: 자격증이 없으면 "자격과 도구" 대신 "사용 기술"로 적고, 근거 번호 S5는 그대로다', () => {
  assert.equal(skillsLabel('HTML, JavaScript'), '사용 기술');
  assert.equal(skillsLabel('엑셀'), '사용 기술');
  assert.equal(skillsLabel('정보처리기사, 엑셀'), '자격과 도구');
  assert.equal(skillsLabel('컴퓨터활용능력 2급'), '자격과 도구');
  assert.equal(skillsLabel(''), '');
  const noCert = profileOf({ major: '컴퓨터공학', degree: '전문학사 졸업', topik: 4, languages: ['영어'], skills: 'HTML, JavaScript', workYears: 0 });
  assert.deepEqual(noCert.find(x => x.value.includes('JavaScript')), { label: '사용 기술', value: 'HTML, JavaScript' });
  assert.ok(!noCert.some(x => x.label === '자격과 도구'));
  const withCert = profileOf({ major: '경영학', degree: '4년제 졸업', topik: 5, languages: [], skills: '정보처리기사', workYears: 0 });
  assert.equal(withCert.find(x => x.value === '정보처리기사').label, '자격과 도구');
  /* 이력서 완성본에도 같은 이름이 나온다 */
  const out = finalText('resume', [{ section: '학생 동아리 웹사이트 조별 과제', ko: '로그인 폼 제작', status: 'ok', period: '' }], noCert);
  assert.match(out, /\n사용 기술: HTML, JavaScript\n/); assert.ok(!out.includes('자격과 도구'));
  /* 근거 번호 S5의 이름도 같고, 번호 자리(S1~S7)는 그대로다 */
  const src = buildSources({ major: '컴퓨터공학', degree: '전문학사 졸업', topik: 4, kiip: 0, languages: ['영어'], skills: 'HTML, JavaScript', workYears: 0 });
  assert.equal(src.S5.text, '사용 기술: HTML, JavaScript');
  assert.equal(checkSentence({ ko: 'HTML로 로그인 폼을 만들었습니다.', kind: 'fact', refs: ['S5'] }, src).status, 'ok');
});

test('근거 검사는 그대로다: 포트폴리오 완성본에는 근거 없는 문장이 빠지고, 지어낸 숫자·직함은 여전히 걸러진다', async () => {
  const { ai } = record();
  const d = await makeAgent(ai).write({ type: 'portfolio', student, facts, posting });
  assert.ok(d.sentences.some(s => s.status === 'bad'), '가짜 AI의 "팀장" 문장은 근거 없음');
  const text = finalText('portfolio', d.sentences);
  assert.ok(!text.includes('팀장'), '근거 없는 문장은 완성본에 없다');
  assert.match(text, /^■ /);
  assert.ok(!/\[.+ \/ (상황|한 일|결과|이어지는 점)\]/.test(text));
  const src = buildSources(student, facts);
  assert.equal(checkSentence({ ko: '카페에서 2년 동안 일했습니다.', kind: 'fact', refs: ['F1'] }, src).status, 'bad');
  assert.equal(checkSentence({ ko: '카페 매니저로 일했습니다.', kind: 'fact', refs: ['F1'] }, src).status, 'bad');
});

test('eval 완성본: 포트폴리오는 "■ 제목" 아래 part별 줄로 나오고, 사례 수와 "한 일"·"결과" 집계는 그대로다', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'eval-'));
  const { card } = await run(['--out', dir, '--only', 'p1-vi'], { env: {}, ai: fakeAI, log() {}, now: new Date('2026-12-29T06:00:00Z') });
  const p = card.personas[0], text = p.texts.find(t => t.type === 'portfolio').text;
  assert.match(text, /^■ .+\n- 상황: /);
  assert.ok(!/\[.+ \/ 상황\]/.test(text), '예전처럼 문장마다 [제목 / 상황]을 붙이지 않는다');
  assert.ok(p.docs.portfolio.shape.cases >= 1);
  assert.ok(typeof p.docs.portfolio.shape.did === 'number' && typeof p.docs.portfolio.shape.result === 'number');
});
