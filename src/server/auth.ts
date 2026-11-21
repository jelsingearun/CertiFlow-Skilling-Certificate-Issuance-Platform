import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import type { DemoUser, UserRole } from '../shared/types';
import type { CacheAndBus } from './cache';

export const AUTH_COOKIE_NAME = 'certiflow_token';
const EPHEMERAL_DEV_JWT_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  const configured = process.env.JWT_SECRET;
  if (configured && configured.length >= 32) return configured;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET must be set (>= 32 chars) in production.');
  }
  return EPHEMERAL_DEV_JWT_SECRET;
}

export interface JwtClaims {
  sub: string;
  role: UserRole;
  jti: string;
  exp: number;
  iat: number;
}

export function signAuthToken(user: Pick<DemoUser, 'id' | 'role'>): string {
  const jti = crypto.randomUUID();
  return jwt.sign(
    { sub: user.id, role: user.role, jti },
    getJwtSecret(),
    { algorithm: 'HS256', expiresIn: '15m' }
  );
}

export async function verifyAuthToken(
  token: string,
  bus: CacheAndBus
): Promise<JwtClaims | null> {
  try {
    const decoded = jwt.verify(token, getJwtSecret(), {
      algorithms: ['HS256'],
    }) as JwtClaims;

    if (!decoded?.sub || !decoded?.jti) return null;
    const isRevoked = await bus.getJson<{ revoked: boolean }>(`jwt:revoked:${decoded.jti}`);
    if (isRevoked?.revoked) return null;
    return decoded;
  } catch {
    return null;
  }
}

export async function revokeAuthToken(claims: JwtClaims, bus: CacheAndBus): Promise<void> {
  const remainingSeconds = Math.max(1, claims.exp - Math.floor(Date.now() / 1000));
  await bus.setJson(`jwt:revoked:${claims.jti}`, { revoked: true }, remainingSeconds);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 12);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx > 0) {
      const k = part.slice(0, idx).trim();
      const v = decodeURIComponent(part.slice(idx + 1).trim());
      out[k] = v;
    }
  }
  return out;
}
