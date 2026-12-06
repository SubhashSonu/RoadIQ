import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isVisibleDocument,
  validateEngineerPackages,
  filterConversationHistory,
  makePageChunks,
  latestApplicableCircular,
} from '../src/services/rag-utils.js';

test('page chunking keeps table content together on the same page', () => {
  const pages = [
    'Table 5: WMM\nLayer | Test frequency\nBase | 1 per 500 sqm',
    '',
  ];
  const chunks = makePageChunks(pages);
  assert.equal(chunks.length, 1);
  assert.match(chunks[0].text, /Layer \| Test frequency/);
  assert.equal(chunks[0].page, 1);
});
test('package access filter blocks documents before retrieval for another package', () => {
  const engineer = { role: 'engineer', packages: ['package-1'] };
  assert.equal(isVisibleDocument(engineer, { package_id: 'package-1' }), true);
  assert.equal(isVisibleDocument(engineer, { package_id: 'all' }), true);
  assert.equal(isVisibleDocument(engineer, { package_id: 'package-2' }), false);
  assert.equal(
    isVisibleDocument(engineer, { package_id: 'unregistered' }),
    false,
  );
  assert.equal(
    isVisibleDocument(
      { role: 'head_office', packages: [] },
      { package_id: 'package-2' },
    ),
    true,
  );
});

test('engineer package assignments accept only supported unique package IDs', () => {
  assert.equal(validateEngineerPackages(['package-1']), true);
  assert.equal(validateEngineerPackages(['package-1', 'package-2']), true);
  assert.equal(validateEngineerPackages([]), false);
  assert.equal(validateEngineerPackages(['all']), false);
  assert.equal(validateEngineerPackages(['package-3']), false);
  assert.equal(validateEngineerPackages(['package-1', 'package-1']), false);
  assert.equal(validateEngineerPackages('package-1'), false);
});

test('conversation history drops assistant answers citing packages no longer visible', () => {
  const history = [
    { role: 'user', content: 'Earlier question', citations: '[]' },
    {
      role: 'assistant',
      content: 'Package one answer',
      citations: JSON.stringify([{ documentId: 'doc-1' }]),
    },
    {
      role: 'assistant',
      content: 'Package two answer',
      citations: JSON.stringify([{ documentId: 'doc-2' }]),
    },
    { role: 'assistant', content: 'Malformed citation data', citations: '{' },
    { role: 'assistant', content: 'Uncited answer', citations: '[]' },
  ];

  assert.deepEqual(
    filterConversationHistory(history, ['doc-1']).map(
      (message) => message.content,
    ),
    ['Earlier question', 'Package one answer'],
  );
});
test('latest applicable amendment wins by effective date', () => {
  const circulars = [
    {
      amends_document: 'Technical Specs',
      amends_clause: '13.3',
      effective_date: '2025-01-01',
      id: 'old',
    },
    {
      amends_document: 'Technical Specs',
      amends_clause: '13.3',
      effective_date: '2025-06-01',
      id: 'new',
    },
    {
      amends_document: 'Technical Specs',
      amends_clause: '4.2',
      effective_date: '2025-09-01',
      id: 'other',
    },
  ];
  assert.equal(
    latestApplicableCircular(circulars, 'Technical Specs', '13.3').id,
    'new',
  );
  assert.equal(
    latestApplicableCircular(circulars, 'Technical Specs', '13.3', '2025-03-01')
      .id,
    'old',
  );
});
