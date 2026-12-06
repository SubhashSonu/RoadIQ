import { Router } from 'express';
import { v4 as uuid } from 'uuid';
import { db } from '../db.js';
import { auth, canSeePackage } from '../middleware/auth.js';
import {
  ai,
  chatModel,
  cosineSimilarity,
  embedText,
} from '../services/openai.js';
import {
  filterConversationHistory,
  latestApplicableCircular,
} from '../services/rag-utils.js';

const router = Router();

async function retrieve(question, user) {
  // Apply the package filter before loading passages for ranking or prompting.
  const visibleDocuments = db
    .prepare("SELECT * FROM documents WHERE status = 'ready'")
    .all()
    .filter((document) => canSeePackage(user, document.package_id));

  if (visibleDocuments.length === 0) return [];

  const documentIds = visibleDocuments.map((document) => document.id);
  const placeholders = documentIds.map(() => '?').join(', ');
  const passages = db
    .prepare(
      `SELECT
        chunks.*,
        documents.title,
        documents.type,
        documents.issue_date,
        documents.effective_date,
        documents.package_id,
        documents.amends_document,
        documents.amends_clause,
        documents.version
      FROM chunks
      JOIN documents ON documents.id = chunks.document_id
      WHERE chunks.document_id IN (${placeholders})`,
    )
    .all(...documentIds);

  const clauses = [
    ...question.matchAll(/(?:clause\s*)?(\d{1,3}(?:\.\d{1,3}){1,3})/gi),
  ].map((match) => match[1]);
  const terms = question.toLowerCase().match(/[a-z0-9.]+/g) || [];

  let questionEmbedding = null;
  try {
    questionEmbedding = await embedText(question);
  } catch (error) {
    console.error('Question embedding failed:', error.message);
  }

  const ranked = passages
    .map((passage) => {
      const body = passage.text.toLowerCase();
      const keywordHits = terms.filter(
        (term) => term.length > 2 && body.includes(term),
      ).length;
      const exactClause = clauses.some((clause) => body.includes(clause));

      let vectorScore = 0;
      try {
        if (questionEmbedding && passage.embedding) {
          vectorScore = cosineSimilarity(
            questionEmbedding,
            JSON.parse(passage.embedding),
          );
        }
      } catch {
        vectorScore = 0;
      }

      const keywordScore = keywordHits / (terms.length || 1);
      const score =
        keywordScore * 0.65 + vectorScore * 0.8 + (exactClause ? 4 : 0);

      return { ...passage, score };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);

  // Pair retrieved clauses with the latest applicable circular visible to the user.
  const circulars = visibleDocuments.filter(
    (document) => document.type === 'circular',
  );
  const paired = [];

  for (const hit of ranked) {
    paired.push(hit);

    const clause =
      clauses[0] ||
      hit.text.match(/\b\d{1,3}(?:\.\d{1,3}){1,3}\b/)?.[0] ||
      null;
    const amendment = latestApplicableCircular(circulars, hit.title, clause);

    if (!amendment) continue;

    const amendmentPassages = db
      .prepare(
        `SELECT chunks.*, documents.title, documents.type,
          documents.issue_date, documents.effective_date,
          documents.package_id, documents.version
        FROM chunks
        JOIN documents ON documents.id = chunks.document_id
        WHERE chunks.document_id = ?
        ORDER BY chunks.page`,
      )
      .all(amendment.id);

    const amendmentPassage =
      amendmentPassages.find(
        (passage) =>
          !amendment.amends_clause ||
          passage.text.includes(amendment.amends_clause),
      ) || amendmentPassages[0];

    if (
      amendmentPassage &&
      !paired.some((passage) => passage.id === amendmentPassage.id)
    ) {
      paired.push({
        ...amendmentPassage,
        score: hit.score + 2,
        is_amendment: true,
      });
    }
  }

  return paired.slice(0, 10).map((passage, index) => ({
    ...passage,
    source: `S${index + 1}`,
  }));
}

router.post('/retrieve', auth, async (req, res) => {
  const { question } = req.body || {};
  if (!question?.trim()) {
    return res.status(400).json({ error: 'Enter a question' });
  }

  const passages = await retrieve(question, req.user);
  return res.json({
    passages: passages.slice(0, 5).map((passage) => ({
      document: passage.title,
      page: passage.page,
      score: passage.score,
      source: passage.source,
    })),
  });
});

router.post('/', auth, async (req, res) => {
  const { question, conversationId } = req.body || {};
  if (!question?.trim()) {
    return res.status(400).json({ error: 'Enter a question' });
  }

  const passages = await retrieve(question, req.user);
  let activeConversationId = conversationId;

  if (!activeConversationId) {
    activeConversationId = uuid();
    db.prepare(
      'INSERT INTO conversations(id, user_id, title) VALUES (?, ?, ?)',
    ).run(activeConversationId, req.user.id, question.slice(0, 80));
  } else {
    const ownedConversation = db
      .prepare('SELECT id FROM conversations WHERE id = ? AND user_id = ?')
      .get(activeConversationId, req.user.id);

    if (!ownedConversation) {
      return res.status(404).json({ error: 'Conversation not found' });
    }
  }

  if (passages.length === 0 || passages[0].score < 0.12) {
    const answer =
      'I could not find an answer in the project documents available to you. The closest retrieved passages did not provide sufficient evidence.';

    db.prepare(
      'INSERT INTO messages(id, conversation_id, role, content, citations) VALUES (?, ?, ?, ?, ?)',
    ).run(uuid(), activeConversationId, 'user', question, '[]');
    db.prepare(
      'INSERT INTO messages(id, conversation_id, role, content, citations) VALUES (?, ?, ?, ?, ?)',
    ).run(uuid(), activeConversationId, 'assistant', answer, '[]');

    return res.json({
      answer,
      conversationId: activeConversationId,
      citations: [],
      closest: passages.slice(0, 4).map((passage) => ({
        document: passage.title,
        page: passage.page,
        excerpt: passage.text.slice(0, 260),
      })),
    });
  }

  const history = db
    .prepare(
      'SELECT role, content, citations FROM messages WHERE conversation_id = ? ORDER BY created_at DESC LIMIT 8',
    )
    .all(activeConversationId)
    .reverse();
  const visibleDocumentIds = db
    .prepare('SELECT id, package_id FROM documents')
    .all()
    .filter((document) => canSeePackage(req.user, document.package_id))
    .map((document) => document.id);
  const safeHistory = filterConversationHistory(history, visibleDocumentIds);

  const sourceText = passages
    .map(
      (passage) =>
        `[${passage.source}] ${passage.title}, page ${passage.page}, ` +
        `type ${passage.type}, effective ${passage.effective_date || 'unknown'}` +
        `${passage.is_amendment ? ' (AMENDING CIRCULAR)' : ''}\n${passage.text}`,
    )
    .join('\n\n');

  const systemPrompt = `You are RoadIQ, a project-document assistant for road engineers.
Answer ONLY from the supplied source passages. Never use outside knowledge.
If the sources do not support the answer, say that you could not find it in the
available project documents and mention the closest passages. Cite every factual
claim with source tokens such as [S1]. Only use tokens supplied below. Never invent
a document, page, clause, date or citation. If a circular amends a clause, explain
the change and cite both the original clause and the circular. Respect effective
dates; if uncertain, state uncertainty. Keep table row and column values together
and identify them.

SOURCES:
${sourceText}`;

  try {
    const stream = await ai().chat.completions.create({
      model: chatModel(),
      temperature: 0.1,
      stream: true,
      messages: [
        { role: 'system', content: systemPrompt },
        ...safeHistory.map((message) => ({
          role: message.role === 'assistant' ? 'assistant' : 'user',
          content: String(message.content).slice(0, 4_000),
        })),
        { role: 'user', content: question },
      ],
    });

    let answer = '';
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    for await (const chunk of stream) {
      const delta = chunk.choices?.[0]?.delta?.content || '';
      if (!delta) continue;

      answer += delta;
      res.write(
        `data: ${JSON.stringify({ type: 'token', content: delta })}\n\n`,
      );
    }

    const allowedSources = new Set(passages.map((passage) => passage.source));
    const citedSources = [
      ...new Set(
        [...answer.matchAll(/\[(S\d+)\]/g)]
          .map((match) => match[1])
          .filter((source) => allowedSources.has(source)),
      ),
    ];
    const citations = passages
      .filter((passage) => citedSources.includes(passage.source))
      .map((passage) => ({
        source: passage.source,
        documentId: passage.document_id,
        document: passage.title,
        page: passage.page,
        excerpt: passage.text.slice(0, 500),
        amendment: Boolean(passage.is_amendment),
      }));

    db.prepare(
      'INSERT INTO messages(id, conversation_id, role, content, citations) VALUES (?, ?, ?, ?, ?)',
    ).run(uuid(), activeConversationId, 'user', question, '[]');
    db.prepare(
      'INSERT INTO messages(id, conversation_id, role, content, citations) VALUES (?, ?, ?, ?, ?)',
    ).run(
      uuid(),
      activeConversationId,
      'assistant',
      answer,
      JSON.stringify(citations),
    );

    res.write(
      `data: ${JSON.stringify({
        type: 'done',
        conversationId: activeConversationId,
        citations,
        closest: passages.slice(0, 4).map((passage) => ({
          document: passage.title,
          page: passage.page,
          excerpt: passage.text.slice(0, 260),
        })),
      })}\n\n`,
    );
    return res.end();
  } catch (error) {
    if (!res.headersSent) {
      return res.status(500).json({ error: error.message });
    }

    res.write(
      `data: ${JSON.stringify({ type: 'error', message: error.message })}\n\n`,
    );
    return res.end();
  }
});

router.post('/feedback', auth, (req, res) => {
  const { question, answer, rating, comment } = req.body || {};

  if (![1, -1].includes(Number(rating))) {
    return res.status(400).json({ error: 'Rating must be 1 or -1' });
  }

  db.prepare(
    'INSERT INTO feedback(id, user_id, question, answer, rating, comment) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    uuid(),
    req.user.id,
    question || '',
    answer || '',
    Number(rating),
    comment || '',
  );

  return res.status(201).json({ ok: true });
});

router.get('/feedback', auth, (req, res) => {
  if (req.user.role !== 'admin') {
    return res.status(403).json({ error: 'Admin only' });
  }

  const feedback = db
    .prepare(
      `SELECT feedback.*, users.name
      FROM feedback
      LEFT JOIN users ON users.id = feedback.user_id
      ORDER BY feedback.created_at DESC`,
    )
    .all();

  return res.json({ feedback });
});

export default router;
