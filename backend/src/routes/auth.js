import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { v4 as uuid } from 'uuid';
import { db, userPublic } from '../db.js';
import { auth, roles } from '../middleware/auth.js';
import { jwtSecret } from '../middleware/jwt-secret.js';
import { validateEngineerPackages } from '../services/rag-utils.js';

const router = Router();

function signToken(user) {
  return jwt.sign(
    { sub: user.id },
    jwtSecret(),
    { expiresIn: '8h' },
  );
}

router.post('/login', (req, res) => {
  const { email, password } = req.body || {};
  const user = db
    .prepare('SELECT * FROM users WHERE email = ? AND active = 1')
    .get(String(email || '').toLowerCase());

  if (!user || !bcrypt.compareSync(password || '', user.password_hash)) {
    return res.status(401).json({ error: 'Email or password is incorrect' });
  }

  return res.json({ token: signToken(user), user: userPublic(user) });
});

router.get('/me', auth, (req, res) => {
  res.json({ user: req.user });
});

router.post('/users', auth, roles('admin'), (req, res) => {
  const {
    name,
    email,
    password,
    role = 'engineer',
    packages = [],
  } = req.body || {};

  if (!name || !email || !password || password.length < 10) {
    return res.status(400).json({
      error:
        'Name, email and a password of at least 10 characters are required',
    });
  }

  if (!['engineer', 'head_office', 'admin'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  if (role === 'engineer' && !validateEngineerPackages(packages)) {
    return res.status(400).json({
      error: 'Assign one or more valid packages to an engineer',
    });
  }

  try {
    const id = uuid();
    const normalizedEmail = email.toLowerCase();
    const assignedPackages =
      role === 'head_office' || role === 'admin' ? ['all'] : packages;

    db.prepare(
      'INSERT INTO users(id, email, name, password_hash, role, packages) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      id,
      normalizedEmail,
      name,
      bcrypt.hashSync(password, 12),
      role,
      JSON.stringify(assignedPackages),
    );

    return res.status(201).json({
      user: {
        id,
        email: normalizedEmail,
        name,
        role,
        packages: assignedPackages,
      },
    });
  } catch {
    return res
      .status(409)
      .json({ error: 'An account with this email already exists' });
  }
});

router.get('/users', auth, roles('admin'), (req, res) => {
  const users = db
    .prepare(
      'SELECT id, email, name, role, packages, active, created_at FROM users ORDER BY created_at DESC',
    )
    .all()
    .map((user) => ({
      ...user,
      packages: JSON.parse(user.packages || '[]'),
    }));

  return res.json({ users });
});

router.patch('/users/:id', auth, roles('admin'), (req, res) => {
  const { active, packages, role } = req.body || {};
  const user = db
    .prepare('SELECT * FROM users WHERE id = ?')
    .get(req.params.id);

  if (!user) return res.status(404).json({ error: 'User not found' });

  if (role && !['admin', 'engineer', 'head_office'].includes(role)) {
    return res.status(400).json({ error: 'Invalid role' });
  }

  if (packages !== undefined && !Array.isArray(packages)) {
    return res.status(400).json({ error: 'Packages must be an array' });
  }

  const nextRole = role || user.role;
  let nextPackages;
  if (nextRole === 'admin' || nextRole === 'head_office') {
    nextPackages = ['all'];
  } else {
    nextPackages =
      packages === undefined ? JSON.parse(user.packages || '[]') : packages;
    if (!validateEngineerPackages(nextPackages)) {
      return res.status(400).json({
        error: 'Assign one or more valid packages to an engineer',
      });
    }
  }

  db.prepare(
    'UPDATE users SET active = COALESCE(?, active), packages = ?, role = ? WHERE id = ?',
  ).run(
    active === undefined ? null : Number(active),
    JSON.stringify(nextPackages),
    nextRole,
    user.id,
  );

  return res.json({ ok: true });
});

export default router;
