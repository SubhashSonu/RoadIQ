import Database from 'better-sqlite3';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import fs from 'node:fs';

const databasePath = process.env.DATABASE_PATH || './data/roadiq.sqlite';
fs.mkdirSync(path.dirname(databasePath), { recursive: true });

export const db = new Database(databasePath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK(role IN ('admin', 'engineer', 'head_office')),
    packages TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS documents (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    filename TEXT NOT NULL,
    stored_name TEXT NOT NULL,
    type TEXT NOT NULL,
    issue_date TEXT,
    effective_date TEXT,
    package_id TEXT NOT NULL DEFAULT 'all',
    amends_document TEXT,
    amends_clause TEXT,
    status TEXT NOT NULL DEFAULT 'queued',
    error TEXT,
    version INTEGER NOT NULL DEFAULT 1,
    uploaded_by TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(uploaded_by) REFERENCES users(id)
  );

  CREATE TABLE IF NOT EXISTS chunks (
    id TEXT PRIMARY KEY,
    document_id TEXT NOT NULL,
    page INTEGER NOT NULL,
    text TEXT NOT NULL,
    embedding TEXT,
    metadata TEXT DEFAULT '{}',
    FOREIGN KEY(document_id) REFERENCES documents(id) ON DELETE CASCADE
  );

  CREATE INDEX IF NOT EXISTS idx_chunks_doc ON chunks(document_id);

  CREATE TABLE IF NOT EXISTS feedback (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    question TEXT,
    answer TEXT,
    rating INTEGER,
    comment TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS conversations (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );

  CREATE TABLE IF NOT EXISTS messages (
    id TEXT PRIMARY KEY,
    conversation_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    citations TEXT DEFAULT '[]',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
`);

const adminEmail = (
  process.env.SEED_ADMIN_EMAIL || 'admin@roadiq.local'
).toLowerCase();
const existingAdmin = db
  .prepare('SELECT id FROM users WHERE email = ?')
  .get(adminEmail);

if (!existingAdmin) {
  const passwordHash = bcrypt.hashSync(
    process.env.SEED_ADMIN_PASSWORD || 'ChangeMe123!',
    12,
  );

  db.prepare(
    'INSERT INTO users(id, email, name, password_hash, role, packages) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(
    'seed-admin',
    adminEmail,
    'RoadIQ Administrator',
    passwordHash,
    'admin',
    '["all"]',
  );
}

export function userPublic(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    packages: JSON.parse(user.packages || '[]'),
  };
}
