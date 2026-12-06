import { randomBytes } from 'node:crypto';

const developmentSecret = randomBytes(48).toString('base64url');
const knownWeakSecrets = new Set([
  'development-only-change-this-secret',
  'replace-with-a-long-random-secret',
]);

export function jwtSecret() {
  const configuredSecret = process.env.JWT_SECRET;
  if (configuredSecret) {
    if (
      configuredSecret.length < 32 ||
      knownWeakSecrets.has(configuredSecret)
    ) {
      throw new Error('JWT_SECRET must be a unique secret of at least 32 characters');
    }
    return configuredSecret;
  }

  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be configured in production');
  }

  return developmentSecret;
}
