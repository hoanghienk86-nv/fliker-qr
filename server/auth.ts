import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { db } from './db.ts';

export interface AuthTeacher {
  id: number;
  username: string;
  display_name: string;
}

export interface AuthedRequest extends Request {
  teacher?: AuthTeacher;
  sessionToken?: string;
}

const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 14; // 14 days
export const SESSION_COOKIE_NAME = 'fliker_session';

export function createSession(teacherId: number): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.prepare('INSERT INTO sessions (token, teacher_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    teacherId,
    expiresAt
  );
  return token;
}

export function getTeacherByToken(token: string | undefined): AuthTeacher | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT t.id, t.username, t.display_name, s.expires_at
       FROM sessions s
       JOIN teachers t ON t.id = s.teacher_id
       WHERE s.token = ?`
    )
    .get(token) as (AuthTeacher & { expires_at: number }) | undefined;
  if (!row) return null;
  if (row.expires_at < Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
    return null;
  }
  return { id: row.id, username: row.username, display_name: row.display_name };
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : undefined;
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const token = bearerToken || cookieToken;
  const teacher = getTeacherByToken(token);
  if (!teacher) {
    res.status(401).json({ error: 'Vui lòng đăng nhập tài khoản giáo viên.' });
    return;
  }
  req.teacher = teacher;
  req.sessionToken = token;
  next();
}
