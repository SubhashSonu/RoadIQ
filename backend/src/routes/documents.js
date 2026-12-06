import { Router } from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import { v4 as uuid } from 'uuid';
import { db } from '../db.js';
import { auth, roles, canSeePackage } from '../middleware/auth.js';
import { indexDocument } from '../services/ingestion.js';
import { isValidPackageId } from '../services/rag-utils.js';

const router = Router();
const uploadDirectory = process.env.UPLOAD_DIR || './data/uploads';
fs.mkdirSync(uploadDirectory, { recursive: true });

const storage = multer.diskStorage({
  destination: uploadDirectory,
  filename: (req, file, callback) => {
    callback(null, `${uuid()}${path.extname(file.originalname).toLowerCase()}`);
  },
});

const upload = multer({
  storage,
  limits: {
    fileSize: Number(process.env.MAX_FILE_SIZE_MB || 50) * 1024 * 1024,
  },
  fileFilter: (req, file, callback) => {
    const isPdf =
      file.mimetype === 'application/pdf' ||
      path.extname(file.originalname).toLowerCase() === '.pdf';
    callback(isPdf ? null : new Error('Only PDF files are accepted'), isPdf);
  },
});

router.get('/', auth, (req, res) => {
  const documents = db
    .prepare(
      `SELECT id, title, filename, type, issue_date, effective_date,
        package_id, amends_document, amends_clause, status, error,
        version, created_at
      FROM documents
      ORDER BY created_at DESC`,
    )
    .all()
    .filter((document) => canSeePackage(req.user, document.package_id));

  return res.json({ documents });
});

router.post('/', auth, roles('admin'), upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Choose a PDF file' });

  const body = req.body;
  const id = uuid();
  const type = body.type || 'specification';
  const packageId = body.package_id || 'all';

  if (!isValidPackageId(packageId)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({ error: 'Invalid package' });
  }

  if (type === 'circular' && (!body.amends_document || !body.amends_clause)) {
    fs.unlinkSync(req.file.path);
    return res.status(400).json({
      error: 'Circulars must identify the document and clause they amend',
    });
  }

  db.prepare(
    `INSERT INTO documents(
      id, title, filename, stored_name, type, issue_date, effective_date,
      package_id, amends_document, amends_clause, status, uploaded_by
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    body.title || req.file.originalname,
    req.file.originalname,
    req.file.filename,
    type,
    body.issue_date || null,
    body.effective_date || null,
    packageId,
    body.amends_document || null,
    body.amends_clause || null,
    'queued',
    req.user.id,
  );

  res.status(202).json({
    document: { id, status: 'queued' },
    message: 'Upload accepted; indexing started',
  });

  setImmediate(() => indexDocument(id));
});

router.post(
  '/:id/replace',
  auth,
  roles('admin'),
  upload.single('file'),
  (req, res) => {
    const existingDocument = db
      .prepare('SELECT * FROM documents WHERE id = ?')
      .get(req.params.id);

    if (!existingDocument) {
      return res.status(404).json({ error: 'Document not found' });
    }
    if (!req.file) {
      return res.status(400).json({ error: 'Choose a replacement PDF' });
    }

    const previousFile = path.join(
      uploadDirectory,
      existingDocument.stored_name,
    );

    // Purge old passages before returning success or starting new indexing.
    db.prepare('DELETE FROM chunks WHERE document_id = ?').run(
      existingDocument.id,
    );
    db.prepare(
      `UPDATE documents
      SET filename = ?, stored_name = ?, version = version + 1,
        status = 'queued', error = NULL
      WHERE id = ?`,
    ).run(req.file.originalname, req.file.filename, existingDocument.id);

    res.status(202).json({
      message: 'Old passages were removed. Replacement indexing started.',
      version: existingDocument.version + 1,
    });

    setImmediate(async () => {
      await indexDocument(existingDocument.id);
      try {
        fs.unlinkSync(previousFile);
      } catch {
        // The old file may already have been removed.
      }
    });
  },
);

router.get('/:id/file', auth, (req, res) => {
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ?')
    .get(req.params.id);

  if (!document || !canSeePackage(req.user, document.package_id)) {
    return res.status(404).json({ error: 'Document not found' });
  }

  const filePath = path.join(uploadDirectory, document.stored_name);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'PDF file is unavailable' });
  }

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader(
    'Content-Disposition',
    `inline; filename="${encodeURIComponent(document.filename)}"`,
  );
  return fs.createReadStream(filePath).pipe(res);
});

router.get('/:id/pages/:page', auth, (req, res) => {
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ?')
    .get(req.params.id);

  if (!document || !canSeePackage(req.user, document.package_id)) {
    return res.status(404).json({ error: 'Document not found' });
  }

  const pageNumber = Number(req.params.page);
  const passage = db
    .prepare('SELECT text FROM chunks WHERE document_id = ? AND page = ?')
    .get(document.id, pageNumber);

  return res.json({
    document: document.title,
    page: pageNumber,
    text: passage?.text || '',
  });
});

router.delete('/:id', auth, roles('admin'), (req, res) => {
  const document = db
    .prepare('SELECT * FROM documents WHERE id = ?')
    .get(req.params.id);

  if (!document) return res.status(404).json({ error: 'Document not found' });

  db.prepare('DELETE FROM documents WHERE id = ?').run(document.id);
  try {
    fs.unlinkSync(path.join(uploadDirectory, document.stored_name));
  } catch {
    // The file may already have been removed.
  }

  return res.json({ ok: true });
});

export default router;
