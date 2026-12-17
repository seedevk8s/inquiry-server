/*
 * server.js — 화면과 AI 사이에서 요청을 전달하는 작은 서버
 *
 *   화면(브라우저 · 127.0.0.1:5500)  ──POST /api/assist { title, body }──▶  이 서버(localhost:3000)
 *                                                                           │ 키를 넣어 전달
 *                                                                           ▼
 *                                                                     AI 의 서버(api.anthropic.com)
 *
 * 키는 이 서버가 실행되는 PC 의 .env 에만 있다. 화면의 코드 · 브라우저의 Network 탭 어디에도 나오지 않는다.
 * AI 의 답은 그대로 전달하지 않는다 — 정해진 유형인지 이 서버에서 확인한 뒤 화면으로 보낸다.
 */
import express from 'express';

const KEY = process.env.ANTHROPIC_API_KEY;
const PORT = 3000;
const ORIGIN = 'http://127.0.0.1:5500';
const TYPES = ['결제', '배송', '계정', '오류', '기타'];

if (!KEY) {
  console.error('ANTHROPIC_API_KEY 가 없습니다 — .env 파일과 실행 명령(npm start)을 확인하세요.');
  process.exit(1);
}

const app = express();
app.use(express.json({ limit: '10kb' }));

// CORS — 이 주소(Live Server)에서 연 화면만 이 서버를 호출할 수 있게 허용한다
app.use((req, res, next) => {
  res.set('Access-Control-Allow-Origin', ORIGIN);
  res.set('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.get('/health', (req, res) => {
  res.json({ ok: true });
});

const SYSTEM = `당신은 쇼핑몰 고객센터의 상담 보조입니다.
고객 문의를 읽고 JSON 하나만 출력합니다. 다른 글은 출력하지 않습니다.
형식: {"type": "${TYPES.join('|')} 가운데 하나", "draft": "고객에게 보낼 답변 초안(존댓말 · 5문장 이내)"}`;

app.post('/api/assist', async (req, res) => {
  const { title, body } = req.body ?? {};
  if (typeof body !== 'string' || body.trim() === '') {
    return res.status(400).json({ error: '문의 내용이 비어 있습니다.' });
  }
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'anthropic-version': '2026-10-21',
        authorization: `Bearer ${KEY}`,
      },
      body: JSON.stringify({
        model: 'claude-haiku-5-5',
        max_tokens: 600,
        system: SYSTEM,
        messages: [{ role: 'user', content: `제목: ${title}\n내용: ${body}` }],
      }),
    });
    const data = await response.json();  
    if (!response.ok) {
      console.error('AI 호출 실패', response.status, data.error?.type);
      return res.status(502).json({ error: `AI 호출 실패 (${response.status})` });
    }
    const text = data.content?.find((block) => block.type === 'text')?.text ?? '';
    let answer;
    try {
      answer = JSON.parse(text);
    } catch {
      return res.status(502).json({ error: 'AI 의 답이 정해진 형식이 아닙니다.' });
    }
    if (!TYPES.includes(answer.type) || typeof answer.draft !== 'string') {
      return res.status(502).json({ error: 'AI 의 답이 정해진 형식이 아닙니다.' });
    }
    console.log('토큰', data.usage?.input_tokens, '→', data.usage?.output_tokens);
    res.json({ type: answer.type, draft: answer.draft });
  } catch (err) {
    console.error(err);
    res.status(502).json({ error: 'AI 의 서버에 연결하지 못했습니다.' });
  }
  
});

app.listen(PORT, () => console.log(`http://localhost:${PORT} 에서 요청을 기다립니다`));