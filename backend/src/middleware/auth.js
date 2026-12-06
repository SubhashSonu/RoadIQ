import jwt from 'jsonwebtoken';
import { db, userPublic } from '../db.js';
import { isVisibleDocument } from '../services/rag-utils.js';
import { jwtSecret } from './jwt-secret.js';

export function auth(req, res, next) {
  try {
    const authorization = req.headers.authorization || '';
    const token = authorization.startsWith('Bearer ')
      ? authorization.slice(7)
      : null;

    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const payload = jwt.verify(token, jwtSecret());
    const user = db
      .prepare('SELECT * FROM users WHERE id = ? AND active = 1')
      .get(payload.sub);

    if (!user) {
      return res.status(401).json({ error: 'Account unavailable' });
    }

    req.user = userPublic(user);
    return next();
  } catch {
    return res.status(401).json({ error: 'Invalid or expired session' });
  }
}

export const roles =
  (...allowedRoles) =>
  (req, res, next) => {
    if (!allowedRoles.includes(req.user?.role)) {
      return res.status(403).json({
        error: 'You do not have permission to perform this action',
      });
    }

    return next();
  };

export function canSeePackage(user, packageId) {
  return isVisibleDocument(user, { package_id: packageId });
}
