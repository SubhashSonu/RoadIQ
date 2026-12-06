import fs from 'node:fs/promises';
const base = process.env.ROADIQ_API || 'http://localhost:4000/api';
const token = process.env.ROADIQ_TOKEN;
if (!token) {
  console.error(
    'Set ROADIQ_TOKEN to a valid admin or head-office bearer token.',
  );
  process.exit(1);
}
const qs = JSON.parse(
  await fs.readFile(new URL('./questions.json', import.meta.url), 'utf8'),
);
let hits = 0,
  eligible = 0,
  cited = 0,
  citationEligible = 0,
  noAnswerCorrect = 0;
const rows = [];
async function post(path, body) {
  const res = await fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
  return res;
}
for (const q of qs) {
  try {
    const retrieval = await post('/chat/retrieve', { question: q.question });
    const data = await retrieval.json();
    const top = (data.passages || []).slice(0, 5);
    if (q.expected_document === 'NO_ANSWER') {
      const response = await post('/chat', { question: q.question });
      const answer = await response.json();
      const ok =
        /could not find/i.test(answer.answer || '') &&
        (answer.citations || []).length === 0;
      if (ok) noAnswerCorrect++;
      rows.push({
        id: q.id,
        hitAt5: null,
        citationCorrect: null,
        noAnswerCorrect: ok,
        top: top.map((p) => `${p.document} p.${p.page}`),
      });
      continue;
    }
    eligible++;
    const hit = top.some(
      (p) =>
        p.document.toLowerCase().includes(q.expected_document.toLowerCase()) &&
        Number(p.page) === Number(q.expected_page),
    );
    if (hit) hits++;
    const response = await post('/chat', { question: q.question });
    let answerText = '',
      done = null;
    const raw = await response.text();
    for (const line of raw.split('\n')) {
      if (!line.startsWith('data: ')) continue;
      try {
        const event = JSON.parse(line.slice(6));
        if (event.type === 'token') answerText += event.content;
        if (event.type === 'done') done = event;
      } catch {}
    }
    citationEligible++;
    const citationCorrect = (done?.citations || []).some(
      (c) =>
        c.document.toLowerCase().includes(q.expected_document.toLowerCase()) &&
        Number(c.page) === Number(q.expected_page),
    );
    if (citationCorrect) cited++;
    rows.push({
      id: q.id,
      hitAt5: hit,
      citationCorrect,
      expected: `${q.expected_document} p.${q.expected_page}`,
      top: top.map((p) => `${p.document} p.${p.page}`),
      answer: answerText.slice(0, 180),
    });
  } catch (e) {
    rows.push({ id: q.id, error: e.message });
  }
}
console.log(
  JSON.stringify(
    {
      questions: qs.length,
      retrievalScored: eligible,
      hitAt5: hits,
      hitAt5Rate: eligible ? `${((hits / eligible) * 100).toFixed(1)}%` : 'n/a',
      citationScored: citationEligible,
      correctCitations: cited,
      citationAccuracy: citationEligible
        ? `${((cited / citationEligible) * 100).toFixed(1)}%`
        : 'n/a',
      noAnswerCases: qs.length - eligible,
      noAnswerCorrect,
      results: rows,
    },
    null,
    2,
  ),
);
