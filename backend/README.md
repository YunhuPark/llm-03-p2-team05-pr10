# 부산취업짝꿍 서버

학생의 답변을 받아 다음 질문, 경험 정리, 공고 추천, 공고와 맞춰 보기, 서류 작성, 근거 확인을 해 준다. 직접 눌러 볼 수 있는 화면도 들어 있다. 화면과 주고받는 형식은 [데이터 형식](docs/데이터-형식.md)에 있다.

## 켜기 (키 없이)

Node.js 22.9 이상이 필요하다. 설치할 라이브러리는 없다.

```
npm start
```

브라우저에서 `http://localhost:8787`을 열면 화면이 나온다. 가짜 AI로 켜진다. 답은 정해져 있지만 형식은 실제와 같아서 화면을 만들 때 쓰면 된다. 일부러 근거 없는 문장도 섞여 나온다.

## 실제 AI로 켜기

1. `npm install @anthropic-ai/sdk`
2. `.env.example`을 `.env`로 복사하고 `AI=claude`로 바꾼다.
3. 로그인한다: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`

키는 `.env`에만 적는다. 화면 코드나 저장소에 올리지 않는다.

## 확인

```
npm test
```

서버의 답 형식을 바꿨다면 `npm run examples`로 예시를 다시 만든다.

근거 대조 결과는 요청한 문장의 정수 번호와 일대일로 연결한다. 번호가 중복되거나 결과가 누락되고, `ok`·`opinion`이 불리언이 아니거나 `problem`이 문자열이 아니면 해당 문장은 `ask`(직접 확인)로 남긴다. 잘못된 최상위 응답도 대조 완료로 표시하지 않는다. 코드 검사에서 거부한 문장을 AI가 승인할 수는 없다. 근거: `src/agent.js`의 `verify()` 및 `test/verification-results.test.js`.

GitHub CI는 API 키 없이 전체 테스트와 예시 일치 검사를 실행한다. 테스트는 가짜 AI를 사용하며 실제 모델의 판단 품질을 검증하지 않는다.

## 파일

| 파일 | 하는 일 |
|---|---|
| `public/index.html` | 화면의 뼈대와 모양 |
| `public/app.js` | 화면의 다섯 단계와 서버 부르기 |
| `src/server.js` | 설정을 읽고 서버를 켠다 |
| `src/app.js` | 주소, 보낸 값 검사, 동의 확인, 오류 |
| `src/agent.js` | 질문, 경험 정리, 서류, 근거 확인에 쓰는 AI 지시문과 순서 |
| `src/jobs.js` | 공고 표 읽기와 추천 규칙 (AI를 쓰지 않는다) |
| `src/evidence.js` | 근거 번호, 숫자, 개인정보 검사 (AI를 쓰지 않는다) |
| `src/ai.js` | AI를 부르는 유일한 곳. 다른 AI로 바꾸려면 여기만 고친다 |

## 휴대폰에서 열기

처음에는 켠 컴퓨터에서만 열린다. 같은 와이파이의 휴대폰에서 보려면 `.env`에 `HOST=0.0.0.0`을 적고 다시 켠 뒤, 휴대폰에서 `http://컴퓨터의 IP 주소:8787`을 연다. 같은 와이파이에 있는 다른 사람도 열 수 있으니 시험이 끝나면 `localhost`로 되돌린다.

실제 공고를 모은 `data/jobs.csv`는 저장소가 공개라 올라가지 않게 막아 두었다. 팀에서 따로 주고받는다. `.env`의 `JOBS_FILE`을 `data/jobs.csv`로 바꾸면 이 표를 쓰고, 파일을 바꾸면 서버를 끄지 않아도 반영된다.
