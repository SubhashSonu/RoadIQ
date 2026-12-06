import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs/promises';
import { createServer } from 'node:http';
import express from 'express';
import jwt from 'jsonwebtoken';

const testDirectory = await fs.mkdtemp(
  path.join(os.tmpdir(), 'roadiq-access-'),
);
process.env.DATABASE_PATH = path.join(testDirectory, 'roadiq.sqlite');
process.env.UPLOAD_DIR = path.join(testDirectory, 'uploads');
process.env.JWT_SECRET = 'package-access-integration-test-secret';
await fs.mkdir(process.env.UPLOAD_DIR, { recursive: true });

const { db } = await import('../src/db.js');
const { default: documentRoutes } = await import('../src/routes/documents.js');
const { default: chatRoutes } = await import('../src/routes/chat.js');

const engineerId = 'package-one-engineer';
const inaccessibleDocumentId = 'package-two-document';
const inaccessibleFile = 'package-two.pdf';
await fs.writeFile(
  path.join(process.env.UPLOAD_DIR, inaccessibleFile),
  'private pdf',
);
db.prepare(
  `INSERT INTO users(id, email, name, password_hash, role, packages)
   VALUES (?, ?, ?, ?, ?, ?)`,
).run(
  engineerId,
  'engineer@example.test',
  'Package One Engineer',
  'unused',
  'engineer',
  JSON.stringify(['package-1']),
);
db.prepare(
  `INSERT INTO documents(id, title, filename, stored_name, type, package_id, status)
   VALUES (?, ?, ?, ?, ?, ?, ?)`,
).run(
  inaccessibleDocumentId,
  'Package Two Confidential',
  inaccessibleFile,
  inaccessibleFile,
  'specification',
  'package-2',
  'ready',
);
db.prepare(
  `INSERT INTO chunks(id, document_id, page, text, embedding)
   VALUES (?, ?, ?, ?, ?)`,
).run(
  'package-two-chunk',
  inaccessibleDocumentId,
  1,
  'Secret package two clause 9.9 requirements',
  '[]',
);

const app = express();
app.use(express.json());
app.use('/api/documents', documentRoutes);
app.use('/api/chat', chatRoutes);
const server = await new Promise((resolve) => {
  const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
});
const baseUrl = `http://127.0.0.1:${server.address().port}/api`;
const token = jwt.sign({ sub: engineerId }, process.env.JWT_SECRET);
const headers = {
  Authorization: `Bearer ${token}`,
  'Content-Type': 'application/json',
};
let aiServer;

after(async () => {
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  if (aiServer) {
    await new Promise((resolve, reject) =>
      aiServer.close((error) => (error ? reject(error) : resolve())),
    );
  }
  db.close();
  await fs.rm(testDirectory, { recursive: true, force: true });
});

test('direct document APIs do not disclose another package document', async () => {
  const listed = await fetch(`${baseUrl}/documents`, { headers });
  assert.equal(listed.status, 200);
  assert.deepEqual((await listed.json()).documents, []);

  const preview = await fetch(
    `${baseUrl}/documents/${inaccessibleDocumentId}/pages/1`,
    { headers },
  );
  assert.equal(preview.status, 404);

  const download = await fetch(
    `${baseUrl}/documents/${inaccessibleDocumentId}/file`,
    { headers },
  );
  assert.equal(download.status, 404);
});

test('a token forged with the former default JWT secret cannot impersonate admin', async () => {
  const forgedToken = jwt.sign(
    { sub: 'seed-admin' },
    'development-only-change-this-secret',
  );
  const response = await fetch(`${baseUrl}/documents`, {
    headers: { Authorization: `Bearer ${forgedToken}` },
  });
  assert.equal(response.status, 401);
});

test('retrieval and streamed follow-up expose only currently visible sources', async () => {
  const visibleDocumentId = 'package-one-document';
  db.prepare(
    `INSERT INTO documents(id, title, filename, stored_name, type, package_id, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    visibleDocumentId,
    'Package One Handbook',
    'package-one.pdf',
    'package-one.pdf',
    'specification',
    'package-1',
    'ready',
  );
  db.prepare(
    `INSERT INTO chunks(id, document_id, page, text, embedding)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    'package-one-chunk',
    visibleDocumentId,
    1,
    'Traffic signs must be installed at each site entrance.',
    JSON.stringify([1, 0]),
  );

  const conversationId = 'existing-package-one-conversation';
  db.prepare('INSERT INTO conversations(id, user_id, title) VALUES (?, ?, ?)').run(
    conversationId,
    engineerId,
    'Follow-up test',
  );
  db.prepare(
    `INSERT INTO messages(id, conversation_id, role, content, citations)
     VALUES (?, ?, ?, ?, ?)`,
  ).run('old-user-message', conversationId, 'user', 'Old question', '[]');
  db.prepare(
    `INSERT INTO messages(id, conversation_id, role, content, citations)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    'old-inaccessible-answer',
    conversationId,
    'assistant',
    'Secret package two answer that must not reach the model',
    JSON.stringify([{ documentId: inaccessibleDocumentId }]),
  );

  const modelRequests = [];
  aiServer = createServer(async (request, response) => {
    const body = await new Promise((resolve, reject) => {
      const chunks = [];
      request.on('data', (chunk) => chunks.push(chunk));
      request.on('end', () => resolve(Buffer.concat(chunks).toString()));
      request.on('error', reject);
    });
    if (request.url.endsWith('/embeddings')) {
      response.writeHead(200, { 'Content-Type': 'application/json' });
      response.end(JSON.stringify({ data: [{ embedding: [1, 0] }] }));
      return;
    }
    if (request.url.endsWith('/chat/completions')) {
      modelRequests.push(JSON.parse(body));
      const events = [
        {
          id: 'test-chat',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'test-model',
          choices: [
            {
              index: 0,
              delta: { content: 'Traffic signs are required. [S1]' },
              finish_reason: null,
            },
          ],
        },
        {
          id: 'test-chat',
          object: 'chat.completion.chunk',
          created: 1,
          model: 'test-model',
          choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
        },
      ];
      response.writeHead(200, { 'Content-Type': 'text/event-stream' });
      response.end(
        events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join('') +
          'data: [DONE]\n\n',
      );
      return;
    }
    response.writeHead(404);
    response.end();
  });
  await new Promise((resolve) => aiServer.listen(0, '127.0.0.1', resolve));
  process.env.AI_BASE_URL = `http://127.0.0.1:${aiServer.address().port}/v1`;

  const retrieval = await fetch(`${baseUrl}/chat/retrieve`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ question: 'What does clause 9.9 require?' }),
  });
  assert.equal(retrieval.status, 200);
  const retrievedPassages = (await retrieval.json()).passages;
  assert.deepEqual(retrievedPassages.map((passage) => passage.document), [
    'Package One Handbook',
  ]);

  const response = await fetch(`${baseUrl}/chat`, {
    method: 'POST',
    headers,
    body: JSON.stringify({ question: 'Where are traffic signs required?', conversationId }),
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  const events = (await response.text())
    .split('\n\n')
    .filter((event) => event.startsWith('data: '))
    .map((event) => JSON.parse(event.slice(6)));
  const done = events.find((event) => event.type === 'done');
  assert.ok(done);
  assert.deepEqual(done.citations.map((citation) => citation.document), [
    'Package One Handbook',
  ]);
  assert.deepEqual(done.closest.map((passage) => passage.document), [
    'Package One Handbook',
  ]);
  assert.equal(modelRequests.length, 1);
  assert.doesNotMatch(
    JSON.stringify(modelRequests[0].messages),
    /Secret package two answer|Package Two Confidential/,
  );
});
