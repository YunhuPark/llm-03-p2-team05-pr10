import test from 'node:test';
import assert from 'node:assert/strict';
import { startApp, students } from './helper.js';
import { fakeAI } from '../src/ai.js';

const { student } = students[0];
const facts = [{ id: 'F1', answer: 1, ko: '매장에서 문의를 설명했습니다.', native: '', quote: '매장에서 문의를 설명했습니다.' }];
const sentence = (extra = {}) => ({ ko: '문의 내용을 설명했습니다.', kind: 'fact', refs: ['F1'], ...extra });
const result = (i = 0, extra = {}) => ({ i, ok: true, opinion: false, problem: '', ...extra });

async function check(reply, sentences = [sentence()]) {
  const app = await startApp({ ai: (task, input, signal) => task === 'verify' ? reply : fakeAI(task, input, signal) });
  try {
    const response = await app.call('/api/documents/verify', { consent: true, student, facts, posting: { id: 'ex01' }, sentences });
    assert.equal(response.status, 200);
    return response.body.sentences;
  } finally { await app.close(); }
}

test('AI 문장 번호는 강제 변환하지 않고 정수만 받는다', async () => {
  for (const i of [null, false, true, '', '0', '1', 0.5, -1, 99]) {
    const sentences = await check({ results: [result(i)] });
    assert.equal(sentences[0].status, 'ask', String(i));
  }
});

test('중복된 문장 번호는 순서와 판정에 관계없이 직접 확인으로 남긴다', async () => {
  for (const values of [[false, true], [true, false], [true, true]]) {
    const sentences = await check({ results: values.map(ok => result(0, { ok })) });
    assert.equal(sentences[0].status, 'ask');
  }
});

test('잘못된 필수 필드가 있으면 ok true로 표시하지 않는다', async () => {
  for (const extra of [{ ok: 'true' }, { ok: 1 }, { opinion: 'false' }, { opinion: null },
    { opinion: undefined }, { problem: null }, { problem: 42 }, { problem: undefined }]) {
    const sentences = await check({ results: [result(0, extra)] });
    assert.equal(sentences[0].status, 'ask', JSON.stringify(extra));
  }
});

test('형식이 잘못된 중복 항목도 정상 항목을 덮어써 승인할 수 없다', async () => {
  for (const results of [[result(0, { opinion: null }), result()], [result(), result(0, { problem: null })]]) {
    assert.equal((await check({ results }))[0].status, 'ask');
  }
});

test('비어 있거나 잘못된 최상위 응답은 500 대신 직접 확인으로 남긴다', async () => {
  for (const reply of [null, false, 42, 'text', [], {}, { results: null }, { results: {} }]) {
    const sentences = await check(reply);
    assert.equal(sentences[0].status, 'ask');
  }
});

test('null 결과 항목은 다른 문장의 유효한 판정을 망가뜨리지 않는다', async () => {
  const sentences = await check({ results: [null, false, 'text', result()] });
  assert.equal(sentences[0].status, 'ok');
});

test('빠진 결과는 직접 확인으로 남기고 있는 결과만 해당 문장에 연결한다', async () => {
  const sentences = await check({ results: [result(1)] }, [sentence(), sentence()]);
  assert.deepEqual(sentences.map(s => s.status), ['ask', 'ok']);
});

test('정상 정수 번호는 응답 순서와 무관하게 문장에 연결한다', async () => {
  const sentences = await check({ results: [result(1, { ok: false, problem: '근거에 없는 행동' }), result(0)] }, [sentence(), sentence()]);
  assert.deepEqual(sentences.map(s => s.status), ['ok', 'bad']);
  assert.match(sentences[1].reason, /근거에 없는 행동/);
});

test('중복 결과는 그 문장만 직접 확인으로 남긴다', async () => {
  const sentences = await check({ results: [result(0), result(1), result(0)] }, [sentence(), sentence()]);
  assert.deepEqual(sentences.map(s => s.status), ['ask', 'ok']);
});

test('코드가 거부한 문장은 AI의 긍정 판정으로 승인하지 않는다', async () => {
  const sentences = await check({ results: [result(0), result(1)] }, [sentence({ ko: '매출을 999% 높였습니다.' }), sentence()]);
  assert.deepEqual(sentences.map(s => s.status), ['bad', 'ok']);
});

test('생각 확인이 필요한 문장은 정상 응답에서도 기존 ask 상태를 유지한다', async () => {
  const sentences = await check({ results: [result()] }, [sentence({ kind: 'wish', ko: '공고의 업무를 배우고 싶습니다.', refs: ['P1'] })]);
  assert.equal(sentences[0].status, 'ask');
});

test('사실이 아닌 학생의 생각은 기존 직접 확인 동작을 유지한다', async () => {
  const sentences = await check({ results: [result(0, { ok: false, opinion: true, problem: '학생의 생각' })] });
  assert.equal(sentences[0].status, 'ask');
});

test('AI 대조에는 코드 검사를 통과한 문장 번호만 보낸다', async () => {
  let sent;
  const app = await startApp({ ai: async (task, input) => {
    assert.equal(task, 'verify'); sent = input.input.sentences;
    return { results: [result(0)] };
  } });
  try {
    const response = await app.call('/api/documents/verify', { consent: true, student, facts,
      sentences: [sentence({ ko: '999% 개선했습니다.' }), sentence()] });
    assert.equal(response.status, 200);
    assert.deepEqual(sent.map(s => s.i), [1]);
    assert.deepEqual(response.body.sentences.map(s => s.status), ['bad', 'ask']);
  } finally { await app.close(); }
});

test('이력서와 자기소개서 생성에도 같은 잘못된 AI 대조 응답 처리를 적용한다', async () => {
  const app = await startApp({ ai: (task, input, signal) => task === 'verify' ? null : fakeAI(task, input, signal) });
  try {
    for (const type of ['letter', 'resume']) {
      const response = await app.call('/api/documents', { consent: true, type, student, facts, posting: { id: 'ex01' } });
      assert.equal(response.status, 200);
      assert.ok(response.body.sentences.some(s => s.status === 'ask'));
      assert.ok(response.body.sentences.every(s => s.status !== 'ok'));
    }
  } finally { await app.close(); }
});
