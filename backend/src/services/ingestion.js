import fs from 'node:fs/promises';
import path from 'node:path';
import { v4 as uuid } from 'uuid';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import { createCanvas } from '@napi-rs/canvas';
import { createWorker } from 'tesseract.js';
import { db } from '../db.js';
import { embedText } from './openai.js';
import { makePageChunks } from './rag-utils.js';

/** Extract each PDF page, OCR image-only pages, and index page-level chunks. */
export async function indexDocument(documentId) {
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ?')
    .get(documentId);

  if (!document) return;

  db.prepare(
    "UPDATE documents SET status = 'processing', error = NULL WHERE id = ?",
  ).run(documentId);

  let ocrWorker;

  try {
    const uploadDirectory = process.env.UPLOAD_DIR || './data/uploads';
    const fileBuffer = await fs.readFile(
      path.join(uploadDirectory, document.stored_name),
    );
    const pdf = await getDocument({
      data: new Uint8Array(fileBuffer),
      useSystemFonts: true,
    }).promise;
    const pageTexts = [];

    for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
      const page = await pdf.getPage(pageNumber);
      const content = await page.getTextContent();
      let text = content.items
        .map((item) => item.str)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim();

      // OCR is run only when the page has little or no extractable text.
      if (text.length < 35) {
        if (!ocrWorker) ocrWorker = await createWorker('eng');

        const viewport = page.getViewport({ scale: 2 });
        const canvas = createCanvas(
          Math.ceil(viewport.width),
          Math.ceil(viewport.height),
        );
        const context = canvas.getContext('2d');

        await page.render({ canvasContext: context, viewport }).promise;
        const result = await ocrWorker.recognize(canvas.toBuffer('image/png'));
        text = (result.data.text || '').trim();
      }

      pageTexts.push(text);
    }

    const rows = [];
    for (const chunk of makePageChunks(pageTexts)) {
      const embedding = await embedText(chunk.text.slice(0, 8_000));
      rows.push({
        id: uuid(),
        page: chunk.page,
        text: chunk.text.slice(0, 18_000),
        embedding: JSON.stringify(embedding),
      });
    }

    if (rows.length === 0) {
      throw new Error(
        'No readable text found, including OCR. Check whether the PDF is valid.',
      );
    }

    const insertChunk = db.prepare(
      `INSERT INTO chunks(id, document_id, page, text, embedding, metadata)
      VALUES (?, ?, ?, ?, ?, ?)`,
    );
    const replaceChunks = db.transaction((items) => {
      db.prepare('DELETE FROM chunks WHERE document_id = ?').run(documentId);

      for (const row of items) {
        insertChunk.run(
          row.id,
          documentId,
          row.page,
          row.text,
          row.embedding,
          JSON.stringify({ package: document.package_id, type: document.type }),
        );
      }
    });

    replaceChunks(rows);
    db.prepare(
      "UPDATE documents SET status = 'ready', error = NULL WHERE id = ?",
    ).run(documentId);
  } catch (error) {
    db.prepare(
      "UPDATE documents SET status = 'failed', error = ? WHERE id = ?",
    ).run(String(error.message || error).slice(0, 500), documentId);
  } finally {
    if (ocrWorker) await ocrWorker.terminate();
  }
}
