/* 화면. 서버와 주고받는 형식은 docs/데이터-형식.md에 있다 */
const STEPS = ['조건', '대화', '확인', '공고', '서류'];
/* 화면이 직접 만드는 '더 말하기' 질문. 표에 없는 언어는 영어로 묻는다 */
const MORE = {
  vi: n => n ? 'Tin tuyển dụng cần: ' + n + '. Bạn có kinh nghiệm nào tương tự không? Hãy kể bạn đã làm gì và khi nào. Nếu không có thì cứ nói là không có.' : 'Bạn muốn kể thêm hoặc sửa điều gì?',
  en: n => n ? 'The posting asks for: ' + n + '. Have you done anything similar? Tell us what you did and when. If not, just say so.' : 'Is there anything you want to add or correct?'
};
const POST = '부산 화장품 회사 해외 마케팅 신입 (가상 공고)\n베트남 시장에 제품을 소개하는 콘텐츠를 기획합니다.\n베트남 고객의 문의와 의견을 정리해 팀에 전달합니다.\n4년제 대학 졸업자 또는 졸업 예정자\n한국어로 업무 대화가 가능한 분\n베트남어 가능자 우대';
const TAG = { ok: '근거 있음', ask: '직접 확인', bad: '근거 없음', mine: '내가 확인함' };
/* 맞춰 보기: 있음, 비슷함, 아직 없음 */
const LEVEL = { have: ['ok', '있음'], near: ['ask', '비슷한 경험'], none: ['bad', '아직 없음'] };
let OPT = null, MODE = '';
const fresh = () => ({ step: 0, agree: false, gloss: true, lang: '', visa: 'D-10', topik: 4, kiip: 0, nat: '', degree: '4년제 졸업', major: '경영학', school: '', cert: '', years: 0, langs: ['베트남어'], jobs: ['마케팅', '판매·상담'],
  qa: [], draft: '', facts: [], rec: null, job: null, pick: null, text: '', warn: [], fit: null, main: [], refit: false, questions: [], qs: null, sents: [], res: [], port: [], sources: {}, tab: 'letter', test: '무역회사에서 6개월 동안 인턴으로 일하며 매출을 30% 높였습니다.', tested: null, copied: '' });
let S = fresh(), busy = '', err = '', ctl = null, retry = null;

const $ = i => document.getElementById(i);
function h(t, p = {}, ...k) {
  const e = document.createElement(t);
  for (const [a, v] of Object.entries(p)) {
    if (a.startsWith('on')) e.addEventListener(a.slice(2), v);
    else if (a in e) e[a] = v; else e.setAttribute(a, v);
  }
  e.append(...k.flat(9).filter(x => x !== null && x !== undefined && x !== false && x !== ''));
  return e;
}

/* ---------- 서버 부르기 ---------- */
async function call(path, body, label, again) {
  const c = ctl = new AbortController(); busy = label; err = ''; retry = again || null; render();
  try {
    const r = await fetch('api/' + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ consent: S.agree, student: student(), ...body }), signal: c.signal });
    const v = await r.json();
    if (c.signal.aborted) return null;
    if (!r.ok) { err = v.error?.message || '서버에 문제가 생겼습니다. 다시 해 주세요.'; return null; }
    return v;
  } catch { if (!c.signal.aborted) err = '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 해 주세요.'; return null; }
  finally { if (ctl === c) { busy = ''; ctl = null; } }
}
function stop() { ctl?.abort(); ctl = null; busy = ''; render(); }
/* 학교는 보내지 않는다 */
const student = () => ({ language: S.lang, visa: S.visa, topik: S.topik, kiip: S.kiip, nationality: S.nat, degree: S.degree, major: S.major, skills: S.cert, workYears: S.years, languages: S.langs, wantedJobs: S.jobs });
const answered = () => S.qa.filter(x => x.answer).map(({ kind, question, answer, posting }) => ({ kind, question, answer, posting }));
const confirmed = () => S.facts.filter(f => f.on).map(({ id, native, ko, answer, quote, posting }) => ({ id, native, ko, answer, quote, posting }));
/* pick: 고른 공고의 번호. 'own'은 붙여 넣었지만 아직 확인하지 않은 상태. job: 우리 표에서 고른 공고 */
const chosen = () => S.pick && S.pick !== 'own';
const posting = () => (!chosen() ? undefined : S.job ? { id: S.pick } : { id: S.pick, text: S.text });
const clearDocs = () => { S.fit = null; S.main = []; S.refit = false; S.qs = null; S.sents = []; S.res = []; S.port = []; S.tested = null; S.copied = ''; };
const clearRec = () => { S.rec = null; };

async function next() {
  const last = S.qa.at(-1), after = !!last?.posting || S.asking, r = await call('interview/next', { qa: answered(), posting: after ? posting() : undefined }, '다음 질문을 만들고 있습니다', next);
  if (!r) return render();
  if (r.done) { if (r.lang) S.lang = r.lang; S.asking = false; return organize(); }
  /* 학생이 쓴 언어는 서버가 답변에서 알아내 알려 준다 */
  if (r.lang || r.question?.lang) S.lang = r.question?.lang || r.lang;
  S.qa.push({ kind: r.question.kind, question: r.question.text, ko: r.question.ko, about: r.question.about, posting: r.question.posting, answer: '' });
  S.step = 1; render(); focusDraft();
}
async function answer() {
  const t = S.draft.trim();
  if (!t) return;
  const q = S.qa.at(-1); q.answer = t; S.draft = '';
  await next();
  /* 개인정보가 들어 있어 서버가 돌려보냈으면 답을 다시 고치게 한다 */
  if (err && S.qa.at(-1) === q && /로 보이는 내용/.test(err)) { q.answer = ''; S.draft = t; render(); focusDraft(); }
}
async function organize() {
  if (S.qa.at(-1) && !S.qa.at(-1).answer) S.qa.pop();
  const r = await call('facts', { qa: answered() }, '말한 경험을 정리하고 있습니다', organize);
  if (!r) return render();
  if (!r.facts.length) { err = '정리할 경험을 찾지 못했습니다. 조금 더 자세히 말해 주세요.'; return render(); }
  if (r.lang) S.lang = r.lang;
  const off = new Set(S.facts.filter(f => !f.on).map(f => f.quote)), fixed = new Map(S.facts.filter(f => f.edited).map(f => [f.quote, f.ko]));
  /* 학생이 고친 한국어 문장은 다시 정리해도 지키고, 그 문장을 근거로 쓴다 */
  S.facts = r.facts.map(f => ({ ...f, on: f.found && !off.has(f.quote), ...(fixed.has(f.quote) ? { ko: fixed.get(f.quote), edited: true } : {}) }));
  clearDocs(); S.asking = false; S.step = 2; render(true);
}
/* 규칙으로 고른 공고를 먼저 보여 주고, 경험과 이어지는 점은 뒤이어 채운다 */
async function showJobs() {
  S.step = 3; S.rec = await call('jobs/recommend', { facts: [] }, '맞는 공고를 찾고 있습니다', showJobs);
  if (S.rec && S.job && !S.rec.jobs.some(j => j.job.id === S.pick)) { S.pick = S.job = null; clearDocs(); }
  render(true);
}
async function linkUp() {
  const r = await call('jobs/recommend', { facts: confirmed() }, '내 경험과 이어지는 점을 찾고 있습니다', linkUp);
  if (r) { S.rec = r; if (r.link === 'failed') err = '이어지는 점을 찾지 못했습니다. 다시 해 주세요. 추천 공고는 그대로 쓸 수 있습니다.'; }
  render();
}
function choose(id, text = '') {
  S.qa = S.qa.filter(x => x.answer); S.pick = id; S.job = S.rec?.jobs.find(j => j.job.id === id)?.job || null; S.text = text; S.warn = []; S.questions = []; S.asking = false; clearDocs(); err = ''; render();
  const e = $('post') || $('picked'); e?.scrollIntoView({ block: 'center' }); if ($('post')) $('post').focus({ preventScroll: true });
}
async function checkPost() {
  if (!S.text.trim()) { err = '채용공고를 넣어 주세요.'; return render(); }
  const r = await call('postings/check', { text: S.text }, '공고를 확인하고 있습니다', checkPost);
  if (r) { S.pick = r.id; S.text = r.text; S.warn = r.warnings; }
  render();
}
async function askForPost() { S.asking = true; S.step = 1; await next(); }
const hasLetter = () => S.sents.length > 0 || !!S.qs;
/* 서류를 쓰기 전에 공고가 원하는 것과 내 경험을 맞춰 본다 */
async function compare() {
  const r = await call('fit', { facts: confirmed(), posting: posting() }, '공고가 원하는 것과 내 경험을 맞춰 보고 있습니다', compare);
  if (!r) return render();
  S.fit = r; S.main = r.main; S.refit = hasLetter(); S.step = 4; render(true);
}
/* 비슷한 경험이 있으면 더 말하게 한다. need가 없으면 자유롭게 말한다 */
function tellMore(need, q) {
  if (S.qa.at(-1) && !S.qa.at(-1).answer) S.qa.pop();
  const ko = need ? '공고에서 원하는 것: ' + need.need + '. 이것과 비슷한 경험이 있나요? 언제, 무엇을 했는지 말해 주세요. 없으면 없다고 해도 됩니다.' : '더 말하거나 고치고 싶은 내용이 있나요?';
  const say = (MORE[S.lang] || MORE.en)(need && (need.needNative || need.need)), native = S.lang === 'ko' ? ko : say;
  S.asking = false; S.qa.push({ kind: 'basic', question: q ? (S.lang !== 'ko' && q.askNative) || q.ask : native, ko: q ? q.ask : ko, about: '', posting: '', answer: '', extra: true });
  go(1)(); focusDraft();
}
/* 회사 문항. 비어 있는 칸은 보내지 않는다 */
const readQuestions = () => S.questions.filter(q => q.text.trim()).map(q => ({ text: q.text.trim(), limit: q.limit.trim() ? Number(q.limit) : null }));
async function write(type) {
  const questions = type === 'letter' ? readQuestions() : undefined;
  if (questions?.some(q => q.limit !== null && !(Number.isInteger(q.limit) && q.limit >= 100 && q.limit <= 3000))) { err = '글자 수는 100부터 3000까지의 숫자로 적어 주세요. 제한이 없으면 비워 두세요.'; return render(); }
  const go = () => write(type), r = await call('documents', { type, facts: confirmed(), posting: posting(), main: S.main, questions }, type === 'letter' ? '자기소개서를 쓰고 문장마다 근거를 확인하고 있습니다. 30초쯤 걸립니다' : type === 'portfolio' ? '포트폴리오를 쓰고 근거를 확인하고 있습니다. 30초쯤 걸립니다' : '이력서를 쓰고 근거를 확인하고 있습니다', go);
  if (!r) return render();
  if (!r.sentences.length && !r.questions) { err = '글을 만들지 못했습니다. 다시 해 주세요.'; return render(); }
  S.sources = r.sources; S.copied = ''; S.tested = null; S.refit = false;
  if (type === 'letter') { S.sents = r.sentences; S.qs = r.questions || null; S.res = []; S.port = []; S.tab = 'letter'; } else if (type === 'portfolio') S.port = r.sentences; else S.res = r.sentences;
  const moved = S.step !== 4 || type === 'letter'; S.step = 4; render(moved);
}
const verifyOne = (s, label, again) => call('documents/verify', { facts: confirmed(), posting: posting(), sentences: [s] }, label, again).then(r => r && { ...r.sentences[0], refs: [] });
async function saveEdit(s) {
  const ko = s.edit.trim();
  if (!ko) return;
  const r = await verifyOne({ section: s.section, ko, kind: s.kind, refs: [], period: s.period }, '고친 문장을 확인하고 있습니다', () => saveEdit(s));
  if (r) { if (ko !== s.ko) s.native = ''; Object.assign(s, { ko, status: r.status, reason: r.reason, refs: [], edited: true, keep: undefined }); delete s.edit; }
  render();
}
async function runTest() {
  S.tested = await verifyOne({ ko: S.test.trim(), kind: 'fact', refs: [] }, '문장과 근거를 대조하고 있습니다', runTest); render();
}

/* ---------- 화면 ---------- */
const used = s => s.keep ?? s.status === 'ok';
const topikText = () => (S.topik ? 'TOPIK ' + S.topik + '급' : 'TOPIK 없음');
/* 자격증 이름이 없으면 "자격과 도구" 대신 "사용 기술"로 적는다(서버 skillsLabel과 같은 규칙) */
const CERT = /(기사|기능사|기능장|산업기사|자격증|면허|자격|컴퓨터활용능력|컴활|워드프로세서|한국사능력검정|TOEIC|토익|OPIc|오픽|토플|TOEFL|IELTS|MOS)/i;
const skillsLabel = s => (!s ? '' : CERT.test(s) ? '자격과 도구' : '사용 기술');
const answerOf = q => S.sents.filter(s => s.section === q.section && used(s)).map(s => s.ko).join(' ');
const letter = () => S.qs ? S.qs.map((q, i) => { const x = answerOf(q); return x && (i + 1) + '. ' + q.text + '\n' + x; }).filter(Boolean).join('\n\n') : [...new Set(S.sents.map(s => s.section))].map(t => { const x = S.sents.filter(s => s.section === t && used(s)).map(s => s.ko).join(' '); return x && t + '\n' + x; }).filter(Boolean).join('\n\n');
const resume = () => [['이름', '(직접 적으세요)'], ['학력', [S.school, S.major, S.degree].map(x => x.trim()).filter(Boolean).join(' · ')], ['비자', S.visa], ['한국어', topikText() + (S.kiip ? ', 사회통합프로그램 ' + S.kiip + '단계' : '')], ['언어', S.langs.join(', ')], [skillsLabel(S.cert.trim()), S.cert.trim()], ['회사 경력', S.years ? S.years + '년' : '']].filter(x => x[1]).map(x => x[0] + ': ' + x[1]).join('\n') + '\n\n경험\n' + resumeGroups();
/* 이력서 경험: 같은 곳의 일은 묶음 제목(기간) 아래에 모은다. 기간은 묶음의 첫 항목에 적는다 */
const resumeGroups = () => [...new Set(S.res.filter(used).map(s => s.section))].map(t => { const rows = S.res.filter(s => s.section === t && used(s)), when = S.res.find(s => s.section === t && s.period)?.period;
  return '■ ' + t + (when ? ' (' + when + ')' : '') + '\n' + rows.map(s => '- ' + s.ko).join('\n'); }).join('\n');
/* 포트폴리오: 사례마다 제목, 그 아래 상황, 한 일, 결과, 이어지는 점 */
const portfolio = () => [...new Set(S.port.map(s => s.section))].map(t => { const rows = S.port.filter(s => s.section === t && used(s)); if (!rows.length) return '';
  return '■ ' + t + '\n' + [...new Set(rows.map(s => s.part))].map(p => '- ' + p + ': ' + rows.filter(s => s.part === p).map(s => s.ko).join(' ')).join('\n'); }).filter(Boolean).join('\n\n');
function focusDraft() { const e = $('draft'); if (e) { e.focus({ preventScroll: true }); e.scrollIntoView({ block: 'center' }); } }
const field = (id, name, el) => h('div', {}, h('label', { for: id }, name), el);
const status = () => [busy && h('div', { class: 'busy', role: 'status' }, h('span', {}, busy + '…'), h('button', { class: 'small', type: 'button', onclick: stop }, '멈추기')), err && h('div', { class: 'err', role: 'alert' }, err)];
const btn = (t, f, main, off) => h('button', { type: 'button', class: main ? 'main' : '', disabled: !!busy || !!off, onclick: () => f() }, t);
const small = (t, f) => h('button', { type: 'button', class: 'small', disabled: !!busy, onclick: f }, t);
const go = n => () => { S.step = n; err = ''; render(true); };
const sel = (id, name, opts, cb) => field(id, name, h('select', { id, onchange: e => { cb ? cb(e.target.value) : S[id] = e.target.value; clearRec(); } }, opts.map(([v, n = v]) => h('option', { value: v, selected: String(S[id]) === String(v) }, n))));
const text = (id, name, ph) => field(id, name, h('input', { id, value: S[id], placeholder: ph || '', oninput: e => { S[id] = e.target.value; clearRec(); } }));
const picks = (key, name, opts) => h('fieldset', {}, h('legend', {}, name), h('div', { class: 'chips' }, opts.map((o, i) => h('label', { for: key + i }, h('input', { type: 'checkbox', id: key + i, checked: S[key].includes(o), onchange: e => { S[key] = opts.filter(x => x === o ? e.target.checked : S[key].includes(x)); clearRec(); } }), o))));
const list = (cls, name, items) => items.length > 0 && [h('span', { class: 'tag ' + cls }, name), h('ul', {}, items.map(x => h('li', {}, x)))];
const ends = d => (!d ? '마감일 확인 필요' : d === '상시' ? '상시 채용' : Number(d.slice(5, 7)) + '월 ' + Number(d.slice(8)) + '일 마감');
const quote = f => f && h('p', { class: 'src' }, h('b', {}, '내 답변 ' + f.answer + ' '), '“' + f.quote + '”');

function card(m) {
  const p = m.job, l = m.link;
  return h('div', { class: 'job' }, h('h3', {}, p.title), h('p', { class: 'mute' }, [p.company, p.area, p.employment, p.salary && '연봉 ' + p.salary, ends(p.deadline)].filter(Boolean).join(' · ')), p.duties && h('p', {}, p.duties),
    m.recheck && h('p', { class: 'note' }, h('b', {}, '다시 확인 필요. '), '팀이 확인한 지 오래된 공고입니다. 아직 모집 중인지 원래 공고에서 먼저 보세요.'),
    list('ok', '맞는 점', m.good), list('bad', '부족한 점', m.lacking), list('ask', '회사에 물어볼 것', m.ask),
    l ? [h('p', {}, h('b', {}, '내 경험과 이어지는 점: '), l.ko), S.lang !== 'ko' && h('p', { class: 'src', lang: S.lang }, l.native), l.refs.map(k => quote(S.facts.find(f => f.id === k)))]
      : S.rec.link === 'done' && h('p', { class: 'mute' }, '이어지는 경험을 찾지 못했습니다. 경험을 더 말해 보세요.'),
    p.documents && h('p', { class: 'src' }, '제출 서류: ' + p.documents),
    h('div', { class: 'row' }, btn(S.pick === p.id ? '고른 공고' : '이 공고 고르기', () => choose(p.id), S.pick !== p.id), h('a', { href: p.url, target: '_blank', rel: 'noopener', style: 'align-self:center' }, '원래 공고 보기')), h('p', { class: 'src' }, p.checkedOn + '에 확인한 내용입니다. 지원하기 전에 원래 공고를 다시 보세요.'));
}
const askedPost = () => S.qa.some(x => x.kind === 'plan' && x.answer && x.posting === S.pick);
const postButtons = () => { const done = askedPost(); return h('div', { class: 'row' }, !done && btn('공고에 맞는 질문 받기', askForPost, true), btn('이 공고와 맞춰 보기', compare, done)); };

const postName = () => (S.job ? S.job.company + ' ' + S.job.title : S.text.split('\n')[0]);
function needRow(n, more) {
  const [cls, name] = LEVEL[n.level];
  return h('div', { class: 'fact' }, h('span', { class: 'tag ' + cls }, name), h('p', { class: 'txt' }, n.need), S.lang !== 'ko' && n.needNative && h('p', { class: 'src', lang: S.lang }, n.needNative),
    h('p', { class: 'src' }, h('b', {}, '공고 '), '“' + S.fit.sources[n.source].text + '”'), n.refs.map(r => h('p', { class: 'src' }, h('b', {}, S.fit.sources[r].label + ' '), '“' + S.fit.sources[r].text + '”')),
    n.ko && h('p', {}, S.lang !== 'ko' && n.native ? h('span', { lang: S.lang }, n.native) : n.ko, S.lang !== 'ko' && n.native && h('span', { class: 'ko' }, n.ko)), more && n.level !== 'have' && small('비슷한 경험 말하기', () => tellMore(n)));
}
function fitView() {
  const { needs } = S.fit, count = k => needs.filter(n => n.level === k).length, facts = confirmed().filter(f => !f.posting), full = S.main.length >= 2;
  return [h('h2', {}, '공고가 원하는 것과 내 경험'), h('p', { class: 'mute' }, '지원할 공고: ' + postName()),
    needs.length ? [h('p', { class: 'sum' }, '공고가 원하는 것 ' + needs.length + '개: 있음 ' + count('have') + ', 비슷한 경험 ' + count('near') + ', 아직 없음 ' + count('none')),
      h('p', { class: 'mute' }, 'AI가 맞춰 본 결과라 틀릴 수 있습니다. 합격 가능성을 뜻하지 않습니다. 빠진 경험이 있으면 더 말해 주세요.'),
      count('none') * 2 > needs.length && h('p', { class: 'note' }, '이 공고가 원하는 것의 절반 이상과 이어지는 경험을 찾지 못했습니다. 비슷한 경험을 더 말하거나 다른 공고도 살펴보세요.'), needs.map(n => needRow(n, true))] : h('p', { class: 'note' }, '공고에서 업무나 조건을 찾지 못했습니다. 공고 내용을 더 자세히 넣으면 맞춰 볼 수 있습니다.'),
    facts.length > 0 && [h('h3', {}, '어떤 경험을 중심으로 쓸까요?'), h('p', { class: 'mute' }, '이 공고와 가까운 경험을 먼저 골라 두었습니다. 최대 2개까지 바꿀 수 있습니다.'),
      facts.map(f => h('div', { class: 'fact' }, h('label', { class: 'tick', for: 'm' + f.id }, h('input', { type: 'checkbox', id: 'm' + f.id, checked: S.main.includes(f.id), disabled: full && !S.main.includes(f.id), onchange: e => { S.main = e.target.checked ? [...S.main, f.id] : S.main.filter(x => x !== f.id); render(); } }), h('span', {}, h('span', { lang: S.lang }, f.native || f.ko), S.lang !== 'ko' && h('span', { class: 'ko' }, f.ko)))))],
    h('h3', {}, '회사가 정한 자기소개서 문항이 있나요?'), h('p', { class: 'mute' }, '공고나 지원 화면에 있는 문항을 그대로 넣으세요. 없으면 지원 동기, 관련 경험, 입사 후 할 일로 씁니다.'),
    S.questions.map((q, i) => h('div', { class: 'fact' }, field('q' + i, '문항 ' + (i + 1), h('textarea', { id: 'q' + i, rows: 2, value: q.text, maxLength: 500, placeholder: '예: 지원 동기와 입사 후 포부를 적어 주세요.', oninput: e => q.text = e.target.value })),
      field('l' + i, '최대 글자 수, 공백 포함 (선택)', h('input', { id: 'l' + i, value: q.limit, inputMode: 'numeric', placeholder: '예: 500', oninput: e => q.limit = e.target.value })), h('div', { class: 'row' }, small('문항 ' + (i + 1) + ' 지우기', () => { S.questions.splice(i, 1); render(); })))),
    S.questions.length < 5 && h('div', { class: 'row' }, btn(S.questions.length ? '문항 더 넣기' : '회사 문항 넣기', () => { S.questions.push({ text: '', limit: '' }); render(); $('q' + (S.questions.length - 1)).focus(); })),
    status(),
    h('div', { class: 'row' }, btn('자기소개서 쓰기', () => write('letter'), true, facts.length > 0 && !S.main.length), S.refit && btn('쓰던 서류로 돌아가기', () => { S.refit = false; render(true); }), btn('경험 확인으로 돌아가기', go(2)))];
}

const VIEW = [
  () => [h('h2', {}, '내 조건을 알려 주세요'),
    h('p', { class: 'mute' }, '바로 시험할 수 있게 가상의 학생 조건을 넣어 두었습니다. 내 조건으로 바꿔도 됩니다.'),
    h('div', { class: 'grid' },
      sel('visa', '지금 비자', OPT.visas.map(x => [x])),
      sel('topik', '한국어 수준', [[0, '없음'], ...[1, 2, 3, 4, 5, 6].map(n => [n, 'TOPIK ' + n + '급'])], v => S.topik = Number(v)),
      sel('kiip', '사회통합프로그램 (선택)', [[0, '없음'], ...Array.from({ length: OPT.kiipMax }, (_, i) => [i + 1, i + 1 + '단계'])], v => S.kiip = Number(v)),
      sel('nat', '국적 (선택, 공고의 국적 조건 비교에만 씀)', [['', '선택 안 함'], ...OPT.nationalities.map(x => [x])]),
      sel('degree', '학위', OPT.degrees.map(x => [x])),
      sel('years', '회사에서 일한 기간', [[0, '없음 또는 1년 미만'], ...Array.from({ length: 10 }, (_, i) => [i + 1, i + 1 + '년' + (i === 9 ? ' 이상' : '')])], v => S.years = Number(v)),
      text('major', '전공'), text('school', '학교 (선택)', '서버와 AI로 보내지 않습니다'), text('cert', '자격증, 쓸 수 있는 도구 (선택)', '예: 컴퓨터활용능력 2급')),
    picks('jobs', '하고 싶은 일', OPT.categories), picks('langs', '할 수 있는 언어', OPT.spokenLanguages),
    h('label', { class: 'tick', for: 'agree' }, h('input', { type: 'checkbox', id: 'agree', checked: S.agree, onchange: e => { S.agree = e.target.checked; render(); } }), h('span', {}, '글을 만들기 위해 내 조건과 답변, 고른 공고가 외부 AI로 전송되고 AI 회사가 일정 기간 보관할 수 있다는 데 동의합니다. 이름, 연락처, 외국인등록번호는 적지 않겠습니다.')),
    status(),
    h('div', { class: 'row' }, btn(S.qa.length ? '대화 이어 가기' : '대화 시작하기', () => { if (!S.jobs.length) { err = '하고 싶은 일을 하나 이상 골라 주세요.'; return render(); } if (S.qa.length) return go(1)(); return next().then(() => S.step === 1 && render(true)); }, true, !S.agree))],
  () => {
    const last = S.qa.at(-1), open = last && !last.answer, n = answered().length;
    return [h('h2', {}, S.pick && (S.asking || last?.posting) ? '고른 공고에 맞춰 더 물어볼게요' : '경험을 편하게 말해 주세요'),
      h('p', { class: 'mute' }, '편한 언어로 답하면 다음 질문도 그 언어로 바뀝니다. 짧게 답해도 됩니다. 없거나 모르면 그렇게 말해 주세요. 공고를 고르기 전 최대 4개, 고른 뒤 최대 4개를 묻습니다.'),
      S.lang !== 'ko' && h('label', { class: 'tick', for: 'gloss' }, h('input', { type: 'checkbox', id: 'gloss', checked: S.gloss, onchange: e => { S.gloss = e.target.checked; render(); } }), h('span', {}, '질문의 한국어 뜻도 보기')),
      S.qa.map((x, i) => [h('div', { class: 'q', lang: S.lang }, x.about && h('b', { class: 'ko', lang: 'ko' }, '공고에서: ' + x.about), x.question, S.lang !== 'ko' && S.gloss && x.ko && h('span', { class: 'ko', lang: 'ko' }, x.ko)),
        x.answer && h('div', { class: 'a', lang: S.lang }, h('b', { lang: 'ko' }, '내 답변 ' + (i + 1)), x.answer)]),
      status(),
      open && !busy && [h('label', { for: 'draft' }, '내 답변'), h('textarea', { id: 'draft', rows: 3, lang: S.lang, value: S.draft, maxLength: 2000, oninput: e => S.draft = e.target.value }), h('div', { class: 'row' }, btn('답변 보내기', answer, true))],
      !open && !busy && h('div', { class: 'row' }, btn('다시 시도하기', () => (retry || next)(), true), S.facts.length > 0 && btn('정리한 경험 보기', go(2))),
      h('div', { class: 'row' }, btn('조건으로 돌아가기', go(0)), n > 0 && open && btn('질문 그만 받고 정리하기', organize))];
  },
  () => [h('h2', {}, '내가 말한 내용이 맞나요?'),
    h('p', { class: 'mute' }, '맞는 것만 남겨 주세요. 서류는 체크한 경험의 한국어 문장만 근거로 씁니다. 한국어 뜻이 내 말과 다르면 고치거나 체크를 빼 주세요.'),
    S.facts.map((f, i) => h('div', { class: 'fact' }, h('label', { class: 'tick', for: 'f' + i }, h('input', { type: 'checkbox', id: 'f' + i, checked: f.on, onchange: e => { f.on = e.target.checked; clearRec(); clearDocs(); render(); } }),
      h('span', {}, S.lang !== 'ko' && h('span', { lang: S.lang }, f.native), h('span', { class: S.lang !== 'ko' ? 'ko' : '' }, h('b', { lang: 'ko' }, S.lang !== 'ko' ? '한국어로 이렇게 이해했어요: ' : ''), f.ko), f.edited && h('span', { class: 'tag ok' }, '내가 고침'),
        h('span', { class: 'src', style: 'display:block' }, h('b', {}, '내 답변 ' + f.answer + ' '), '“' + f.quote + '”'), !f.found && h('span', { class: 'tag bad' }, '답변에서 이 말을 찾지 못했습니다'))),
      f.edit !== undefined
        ? [field('k' + i, '한국어 문장 고치기', h('textarea', { id: 'k' + i, rows: 2, lang: 'ko', value: f.edit, maxLength: 1000, oninput: e => f.edit = e.target.value })),
          h('div', { class: 'row' }, small('저장', () => { const ko = f.edit.trim(); if (ko) { if (ko !== f.ko) { f.ko = ko; f.edited = true; clearRec(); clearDocs(); } } delete f.edit; render(); }), small('취소', () => { delete f.edit; render(); }))]
        : h('div', { class: 'row' }, small('한국어 고치기', () => { f.edit = f.ko; render(); $('k' + i)?.focus(); })))),
    status(),
    h('div', { class: 'row' }, chosen() && btn('고른 공고와 맞춰 보기', compare, true, !confirmed().length), btn('맞는 부산 공고 보기', showJobs, !chosen(), !confirmed().length), btn('더 말하기', () => tellMore()))],
  () => {
    const r = S.rec;
    if (!r) return [h('h2', {}, '맞는 부산 공고'), status(), !busy && h('div', { class: 'row' }, btn('공고 다시 찾기', showJobs, true), btn('경험 확인으로 돌아가기', go(2)))];
    const listed = !!S.job;
    return [h('h2', {}, r.jobs.length ? '조건에 맞는 부산 공고 ' + r.jobs.length + '개를 골랐습니다' : '지금 조건에 맞는 공고가 없습니다'),
      h('p', { class: 'mute' }, '모아 둔 공고 ' + r.total + '건 중 ' + r.fit + '건이 조건과 부딪치지 않습니다. 합격이나 비자 허가를 뜻하지 않습니다.'),
      r.jobs.map(m => [card(m), listed && S.pick === m.job.id && h('div', { id: 'picked' }, h('p', { class: 'note' }, '이 공고에 맞는 질문을 몇 개 더 받으면 지원 이유와 하고 싶은 일이 글에 들어갑니다.'), status(), postButtons())]),
      r.near.length > 0 && h('details', {}, h('summary', {}, '조건 하나가 달라 빠진 공고 ' + r.near.length + '개'), h('ul', {}, r.near.map(m => h('li', {}, m.company + ' ' + m.title + ': ' + m.reason)))),
      !listed && !S.pick && status(),
      h('div', { class: 'row' }, r.jobs.length > 0 && r.link !== 'done' && btn('내 경험과 이어지는 점 보기', linkUp), btn('조건 바꾸기', go(0)), btn('경험 확인으로 돌아가기', go(2))),
      h('h3', {}, '다른 공고로 쓰기'),
      h('div', { class: 'row' }, btn('찾은 공고 붙여넣기', () => choose('own')), btn('가상 공고로 시연하기', () => choose('own', POST))),
      S.pick && !listed && [h('label', { for: 'post' }, '채용공고를 붙여 넣으세요'),
        h('textarea', { id: 'post', rows: 8, value: S.text, maxLength: 8000, oninput: e => { S.text = e.target.value; if (S.pick !== 'own') { S.pick = 'own'; S.warn = []; } } }),
        S.warn.map(x => h('p', { class: 'err' }, x)), h('p', { class: 'src' }, '공고에 있는 전화번호와 이메일은 AI로 보내기 전에 지웁니다.'), status(),
        chosen() ? postButtons() : h('div', { class: 'row' }, btn('이 공고 확인하기', checkPost, true))]];
  },
  () => {
    if (S.fit && (!hasLetter() || S.refit)) return fitView();
    const cv = S.tab === 'resume', pf = S.tab === 'portfolio', items = cv ? S.res : pf ? S.port : S.sents, count = k => items.filter(s => s.status === k).length, out = cv ? resume() : pf ? portfolio() : letter();
    const tab = (k, n) => h('button', { type: 'button', id: 'tab-' + k, 'aria-pressed': String(S.tab === k), onclick: () => { S.tab = k; S.copied = ''; err = ''; render(); } }, n);
    const copy = async t => {
      try { await navigator.clipboard.writeText(t); S.copied = '복사했습니다.'; render(); }
      catch { S.copied = '자동 복사가 막혔습니다. 선택된 글을 직접 복사해 주세요.'; render(); $('final').focus(); $('final').select(); }
    };
    /* 문항이 있으면 문항마다 글자 수를 세어 보여 준다. 문장을 빼거나 고치면 다시 센다 */
    const question = (q, i) => {
      const mine = items.filter(s => s.section === q.section), text = answerOf(q), size = [...text].length, over = q.limit && size > q.limit;
      return [h('h3', {}, (i + 1) + '. ' + q.text), h('p', {}, h('span', { class: 'tag ' + (over ? 'bad' : 'ok') }, size + (q.limit ? ' / ' + q.limit : '') + '자'), over ? ' ' + (size - q.limit) + '자를 줄여야 합니다. 덜 중요한 문장을 빼거나 고치세요.' : ' 공백 포함'),
        q.ask && h('div', { class: 'note' }, h('b', {}, mine.length ? '더 말하면 좋은 내용: ' : '아직 말한 내용이 없어 비워 두었습니다. '), (S.lang !== 'ko' && q.askNative) || q.ask, S.lang !== 'ko' && q.askNative && h('span', { class: 'ko' }, q.ask), h('div', { class: 'row' }, small((i + 1) + '번 문항에 대해 더 말하기', () => tellMore(null, q)))),
        mine.map(s => sentence(s, items.indexOf(s), false)), text && h('div', { class: 'row' }, small((i + 1) + '번 답 복사하기', () => copy(text)))];
    };
    let sec = '';
    return [h('h2', {}, '문장마다 근거를 확인하세요'),
      h('p', { class: 'mute' }, '지원할 공고: ' + postName()),
      S.fit && h('details', {}, h('summary', {}, '공고와 맞춰 본 표 보기'), S.fit.needs.map(n => needRow(n))),
      h('div', { class: 'row' }, tab('letter', '자기소개서'), tab('resume', '이력서'), tab('portfolio', '포트폴리오')),
      cv && !items.length && [h('p', {}, '확인한 경험을 짧은 이력서 항목으로 바꿉니다. 학교는 AI로 보내지 않고 그대로 넣습니다.'), h('div', { class: 'row' }, btn('이력서 만들기', () => write('resume'), true))],
      pf && !items.length && [h('p', {}, '경험 하나를 사례 하나로, 상황과 한 일, 결과, 이 공고와 이어지는 점 순서로 정리합니다. 근거가 없는 문장은 빠집니다.'), h('div', { class: 'row' }, btn('포트폴리오 만들기', () => write('portfolio'), true))],
      items.length > 0 && [h('p', { class: 'sum' }, '문장 ' + items.length + '개: 근거 있음 ' + count('ok') + ', 직접 확인 ' + count('ask') + ', 근거 없음 ' + count('bad')),
        h('p', { class: 'mute' }, '줄이 그어진 문장은 완성된 글에 들어가지 않습니다.'),
        (cv || pf || !S.qs) && items.map((s, i) => [s.section !== sec && h('h3', {}, sec = s.section), sentence(s, i, cv)])],
      !cv && !pf && S.qs && S.qs.map(question),
      status(),
      items.length > 0 && [h('h3', {}, cv ? '완성된 이력서' : pf ? '완성된 포트폴리오' : '완성된 자기소개서'), cv && h('p', { class: 'mute' }, '이름은 복사한 뒤 직접 적으세요. 비어 있는 기간은 위에서 적으면 들어갑니다.'),
        h('textarea', { id: 'final', readOnly: true, rows: 10, value: out, 'aria-label': '완성된 글' }),
        h('div', { class: 'row' }, btn('글 복사하기', () => copy(cv ? resume() : pf ? portfolio() : letter()), true, !out), btn('다시 쓰기', () => write(S.tab)))],
      S.fit && h('div', { class: 'row' }, btn('중심 경험이나 문항 바꾸기', () => { S.refit = true; render(true); })),
      h('div', { class: 'row' }, btn('다른 공고 고르기', () => (S.rec ? go(3)() : showJobs()))),
      S.copied && h('p', { role: 'status' }, S.copied),
      h('div', { class: 'test' }, h('h3', {}, '지어낸 문장을 걸러 내는지 시험하기'), h('p', { class: 'mute' }, '말하지 않은 경력을 넣어 보세요. 확인한 경험과 대조합니다.'),
        h('textarea', { id: 'test', rows: 2, 'aria-label': '시험할 문장', value: S.test, oninput: e => S.test = e.target.value }), h('div', { class: 'row' }, btn('이 문장 검사하기', () => S.test.trim() && runTest())),
        S.tested && h('div', { role: 'status' }, h('span', { class: 'tag ' + S.tested.status }, TAG[S.tested.status]), h('p', { class: 'txt' }, S.tested.ko), S.tested.reason && h('p', { class: 'src' }, S.tested.reason))),
      h('div', { class: 'row' }, btn('처음부터 다시', () => { S = fresh(); err = ''; render(true); }))];
  }
];
function sentence(s, i, cv) {
  const on = used(s), mine = s.keep && s.status !== 'ok';
  if (s.edit !== undefined) return h('div', { class: 'sent' }, h('label', { for: 'e' + i }, '문장 고치기'), h('textarea', { id: 'e' + i, rows: 3, value: s.edit, oninput: e => s.edit = e.target.value }), h('div', { class: 'row' }, btn('저장하고 근거 확인하기', () => saveEdit(s), true), btn('취소', () => { delete s.edit; render(); })));
  return h('div', { class: 'sent' + (on ? '' : ' out') }, h('span', { class: 'tag ' + (mine ? 'ok' : s.status) }, mine ? TAG.mine : TAG[s.status]), s.part && h('b', { class: 'mute' }, ' ' + s.part), h('p', { class: 'txt' }, s.ko),
    S.lang !== 'ko' && s.native && h('p', { class: 'src', lang: S.lang }, s.native), s.reason && !mine && h('p', { class: 'src' }, h('b', {}, s.reason)),
    s.refs.filter(r => S.sources[r]).map(r => h('p', { class: 'src' }, h('b', {}, S.sources[r].label + ' '), '“' + S.sources[r].text + '”')),
    cv && on && S.res.find(x => x.section === s.section) === s && field('p' + i, s.section + ' 기간', h('input', { id: 'p' + i, value: s.period || '', maxLength: 100, placeholder: '예: 2026년 3월부터 5개월', oninput: e => { s.period = e.target.value; $('final').value = resume(); } })),
    h('div', { class: 'row' }, !on && (s.status === 'ask' || s.edited || s.keep === false) && small(s.status === 'ok' ? '다시 넣기' : '내가 확인했어요, 넣기', () => { s.keep = true; render(); }), on && small('빼기', () => { s.keep = false; render(); }), small('고치기', () => { s.edit = s.ko; render(); $('e' + i).focus(); })));
}
function render(top) {
  const f = document.activeElement?.id;
  $('steps').replaceChildren(...STEPS.map((t, i) => h('li', { class: i === S.step ? 'on' : i < S.step ? 'done' : '', ...(i === S.step ? { 'aria-current': 'step' } : {}) }, t)));
  $('app').replaceChildren(...[MODE === 'fake' && h('p', { class: 'note' }, '가짜 AI로 연결되어 있습니다. 질문과 글은 정해진 예시입니다.'), VIEW[S.step]()].flat(9).filter(Boolean));
  if (top === true) { const t = $('app').querySelector('h2'); t.tabIndex = -1; t.style.outline = 'none'; t.focus({ preventScroll: true }); $('steps').scrollIntoView(); }
  else if (f && $(f)) $(f).focus({ preventScroll: true });
}
Promise.all(['options', 'health'].map(p => fetch('api/' + p).then(r => r.json()))).then(([o, x]) => { OPT = o; MODE = x.ai; render(); })
  .catch(() => $('app').replaceChildren(h('p', { class: 'err' }, '서버에 연결하지 못했습니다. 서버를 켠 뒤 새로고침해 주세요.')));
