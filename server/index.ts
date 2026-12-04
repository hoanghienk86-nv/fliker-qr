import express from 'express';
import cookieParser from 'cookie-parser';
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { WebSocketServer, WebSocket } from 'ws';
import {
  db,
  initDatabase,
  hashPassword,
  verifyPassword,
  generateQrToken,
} from './db.ts';
import {
  createSession,
  getTeacherByToken,
  requireAuth,
  SESSION_COOKIE_NAME,
  type AuthedRequest,
} from './auth.ts';
import { getLanIps, getOrCreateHttpsCreds } from './certs.ts';

initDatabase();

const app = express();
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

const isDev = process.env.NODE_ENV === 'development';
const HTTP_PORT = Number(process.env.PORT || (isDev ? 3001 : 3000));
const HTTPS_PORT = Number(process.env.HTTPS_PORT || 3443);

// Track WebSocket connections per teacherId
const teacherSockets = new Map<number, Set<WebSocket>>();

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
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

function getLiveSnapshot(teacherId: number) {
  const session = db
    .prepare(
      `SELECT ls.*, c.name as class_name, c.grade as class_grade, d.title as deck_title, d.subject as deck_subject
       FROM live_sessions ls
       JOIN classes c ON c.id = ls.class_id
       JOIN decks d ON d.id = ls.deck_id
       WHERE ls.teacher_id = ? AND ls.is_active = 1
       ORDER BY ls.id DESC LIMIT 1`
    )
    .get(teacherId) as Record<string, unknown> | undefined;

  if (!session) return null;

  const students = db
    .prepare(
      `SELECT id, class_id, card_number, name, qr_token
       FROM students WHERE class_id = ? ORDER BY card_number ASC, id ASC`
    )
    .all(session.class_id as number);

  const questions = db
    .prepare(
      `SELECT id, deck_id, order_index, prompt, option_a, option_b, option_c, option_d, correct_option
       FROM questions WHERE deck_id = ? ORDER BY order_index ASC, id ASC`
    )
    .all(session.deck_id as number);

  const qIdx = Math.max(
    0,
    Math.min(Number(session.current_question_index) || 0, Math.max(0, questions.length - 1))
  );
  const currentQuestion = questions[qIdx] as Record<string, unknown> | undefined;

  const responses = currentQuestion
    ? db
        .prepare(
          `SELECT r.*, s.name as student_name, s.card_number
           FROM responses r
           JOIN students s ON s.id = r.student_id
           WHERE r.live_session_id = ? AND r.question_id = ?`
        )
        .all(session.id as number, currentQuestion.id as number)
    : [];

  return {
    ...session,
    current_question_index: qIdx,
    students,
    questions,
    responses,
  };
}

function broadcastLiveUpdate(teacherId: number) {
  const sockets = teacherSockets.get(teacherId);
  if (!sockets || sockets.size === 0) return;
  const snapshot = getLiveSnapshot(teacherId);
  const payload = JSON.stringify({ type: 'live_update', session: snapshot });
  for (const ws of sockets) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(payload);
    }
  }
}

// ---------- SERVER INFO ----------
app.get('/api/server-info', (_req, res) => {
  res.json({
    lanIps: getLanIps(),
    httpPort: isDev ? 5173 : HTTP_PORT,
    httpsPort: HTTPS_PORT,
    isDev,
  });
});

// ---------- AUTH ROUTES ----------
app.post('/api/auth/register', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const displayName = String(req.body?.displayName || '').trim() || username;

  if (username.length < 3 || password.length < 4) {
    res.status(400).json({ error: 'Tên đăng nhập tối thiểu 3 ký tự và mật khẩu tối thiểu 4 ký tự.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM teachers WHERE username = ?').get(username);
  if (existing) {
    res.status(409).json({ error: 'Tên đăng nhập này đã được sử dụng.' });
    return;
  }

  const result = db
    .prepare('INSERT INTO teachers (username, display_name, password_hash) VALUES (?, ?, ?)')
    .run(username, displayName, hashPassword(password));
  const teacherId = Number(result.lastInsertRowid);
  const token = createSession(teacherId);

  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 14,
  });
  res.json({
    token,
    teacher: { id: teacherId, username, display_name: displayName },
  });
});

app.post('/api/auth/login', (req, res) => {
  const username = String(req.body?.username || '').trim().toLowerCase();
  const password = String(req.body?.password || '');

  const teacher = db
    .prepare('SELECT id, username, display_name, password_hash FROM teachers WHERE username = ?')
    .get(username) as
    | { id: number; username: string; display_name: string; password_hash: string }
    | undefined;

  if (!teacher || !verifyPassword(password, teacher.password_hash)) {
    res.status(401).json({ error: 'Sai tên đăng nhập hoặc mật khẩu.' });
    return;
  }

  const token = createSession(teacher.id);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 14,
  });
  res.json({
    token,
    teacher: { id: teacher.id, username: teacher.username, display_name: teacher.display_name },
  });
});

app.post('/api/auth/logout', (req, res) => {
  const cookieToken = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (cookieToken) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(cookieToken);
  }
  res.clearCookie(SESSION_COOKIE_NAME);
  res.json({ ok: true });
});

app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ teacher: req.teacher, token: req.sessionToken });
});

app.post('/api/auth/pair-code', requireAuth, (req: AuthedRequest, res) => {
  const teacherId = req.teacher!.id;
  // Clean expired codes
  db.prepare('DELETE FROM phone_pair_codes WHERE expires_at < ?').run(Date.now());
  const code = crypto.randomBytes(6).toString('hex');
  const expiresAt = Date.now() + 1000 * 60 * 15; // 15 minutes
  db.prepare('INSERT INTO phone_pair_codes (code, teacher_id, expires_at) VALUES (?, ?, ?)').run(
    code,
    teacherId,
    expiresAt
  );
  res.json({
    code,
    expiresAt,
    lanIps: getLanIps(),
    httpsPort: HTTPS_PORT,
    httpPort: isDev ? 5173 : HTTP_PORT,
  });
});

app.post('/api/auth/pair-login', (req, res) => {
  const code = String(req.body?.code || '').trim();
  const row = db
    .prepare(
      `SELECT p.code, p.expires_at, t.id, t.username, t.display_name
       FROM phone_pair_codes p
       JOIN teachers t ON t.id = p.teacher_id
       WHERE p.code = ?`
    )
    .get(code) as
    | { code: string; expires_at: number; id: number; username: string; display_name: string }
    | undefined;

  if (!row || row.expires_at < Date.now()) {
    res.status(401).json({ error: 'Mã liên kết điện thoại không hợp lệ hoặc đã hết hạn.' });
    return;
  }

  const token = createSession(row.id);
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    maxAge: 1000 * 60 * 60 * 24 * 14,
  });
  res.json({
    token,
    teacher: { id: row.id, username: row.username, display_name: row.display_name },
  });
});

// ---------- CLASSES & STUDENTS ----------
app.get('/api/classes', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT c.*, (SELECT COUNT(*) FROM students s WHERE s.class_id = c.id) as student_count
       FROM classes c
       WHERE c.teacher_id = ?
       ORDER BY c.id DESC`
    )
    .all(req.teacher!.id);
  res.json({ classes: rows });
});

app.post('/api/classes', requireAuth, (req: AuthedRequest, res) => {
  const name = String(req.body?.name || '').trim();
  const grade = String(req.body?.grade || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Tên lớp học không được để trống.' });
    return;
  }
  const result = db
    .prepare('INSERT INTO classes (teacher_id, name, grade) VALUES (?, ?, ?)')
    .run(req.teacher!.id, name, grade);
  const created = db.prepare('SELECT * FROM classes WHERE id = ?').get(Number(result.lastInsertRowid));
  res.json({ classItem: created });
});

app.put('/api/classes/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  const name = String(req.body?.name || '').trim();
  const grade = String(req.body?.grade || '').trim();
  if (!name) {
    res.status(400).json({ error: 'Tên lớp học không được để trống.' });
    return;
  }
  const result = db
    .prepare('UPDATE classes SET name = ?, grade = ? WHERE id = ? AND teacher_id = ?')
    .run(name, grade, id, req.teacher!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy lớp học.' });
    return;
  }
  const updated = db.prepare('SELECT * FROM classes WHERE id = ?').get(id);
  res.json({ classItem: updated });
});

app.delete('/api/classes/:id', requireAuth, (req: AuthedRequest, res) => {
  const id = Number(req.params.id);
  db.prepare('DELETE FROM classes WHERE id = ? AND teacher_id = ?').run(id, req.teacher!.id);
  res.json({ ok: true });
});

app.get('/api/classes/:id/students', requireAuth, (req: AuthedRequest, res) => {
  const classId = Number(req.params.id);
  const cls = db
    .prepare('SELECT * FROM classes WHERE id = ? AND teacher_id = ?')
    .get(classId, req.teacher!.id);
  if (!cls) {
    res.status(404).json({ error: 'Không tìm thấy lớp học.' });
    return;
  }
  const students = db
    .prepare('SELECT * FROM students WHERE class_id = ? ORDER BY card_number ASC, id ASC')
    .all(classId);
  res.json({ classItem: cls, students });
});

app.post('/api/classes/:id/students', requireAuth, (req: AuthedRequest, res) => {
  const classId = Number(req.params.id);
  const cls = db
    .prepare('SELECT * FROM classes WHERE id = ? AND teacher_id = ?')
    .get(classId, req.teacher!.id);
  if (!cls) {
    res.status(404).json({ error: 'Không tìm thấy lớp học.' });
    return;
  }

  const namesInput: string[] = Array.isArray(req.body?.names)
    ? req.body.names.map((n: unknown) => String(n || '').trim()).filter(Boolean)
    : [String(req.body?.name || '').trim()].filter(Boolean);

  if (namesInput.length === 0) {
    res.status(400).json({ error: 'Vui lòng nhập tên học sinh.' });
    return;
  }

  const maxRow = db
    .prepare('SELECT COALESCE(MAX(card_number), 0) as max_num FROM students WHERE class_id = ?')
    .get(classId) as { max_num: number };
  let nextCard = maxRow.max_num + 1;

  const insert = db.prepare(
    'INSERT INTO students (class_id, card_number, name, qr_token) VALUES (?, ?, ?, ?)'
  );
  const insertedIds: number[] = [];
  for (const name of namesInput) {
    const token = generateQrToken(classId, nextCard);
    const r = insert.run(classId, nextCard, name, token);
    insertedIds.push(Number(r.lastInsertRowid));
    nextCard++;
  }

  const students = db
    .prepare('SELECT * FROM students WHERE class_id = ? ORDER BY card_number ASC, id ASC')
    .all(classId);
  res.json({ students, addedCount: insertedIds.length });
});

app.put('/api/students/:id', requireAuth, (req: AuthedRequest, res) => {
  const studentId = Number(req.params.id);
  const existing = db
    .prepare(
      `SELECT s.*, c.teacher_id FROM students s
       JOIN classes c ON c.id = s.class_id
       WHERE s.id = ?`
    )
    .get(studentId) as { id: number; class_id: number; card_number: number; name: string; qr_token: string; teacher_id: number } | undefined;

  if (!existing || existing.teacher_id !== req.teacher!.id) {
    res.status(404).json({ error: 'Không tìm thấy học sinh.' });
    return;
  }

  const name = String(req.body?.name ?? existing.name).trim() || existing.name;
  const cardNumber = Number(req.body?.cardNumber ?? existing.card_number) || existing.card_number;
  const qrToken = req.body?.regenerateQr
    ? generateQrToken(existing.class_id, cardNumber)
    : existing.qr_token;

  db.prepare('UPDATE students SET name = ?, card_number = ?, qr_token = ? WHERE id = ?').run(
    name,
    cardNumber,
    qrToken,
    studentId
  );

  const updated = db.prepare('SELECT * FROM students WHERE id = ?').get(studentId);
  res.json({ student: updated });
});

app.delete('/api/students/:id', requireAuth, (req: AuthedRequest, res) => {
  const studentId = Number(req.params.id);
  const existing = db
    .prepare(
      `SELECT s.id, c.teacher_id FROM students s
       JOIN classes c ON c.id = s.class_id
       WHERE s.id = ?`
    )
    .get(studentId) as { id: number; teacher_id: number } | undefined;
  if (!existing || existing.teacher_id !== req.teacher!.id) {
    res.status(404).json({ error: 'Không tìm thấy học sinh.' });
    return;
  }
  db.prepare('DELETE FROM students WHERE id = ?').run(studentId);
  res.json({ ok: true });
});

// ---------- DECKS & QUESTIONS ----------
app.get('/api/decks', requireAuth, (req: AuthedRequest, res) => {
  const decks = db
    .prepare(
      `SELECT d.*, (SELECT COUNT(*) FROM questions q WHERE q.deck_id = d.id) as question_count
       FROM decks d
       WHERE d.teacher_id = ?
       ORDER BY d.updated_at DESC, d.id DESC`
    )
    .all(req.teacher!.id);
  res.json({ decks });
});

app.post('/api/decks', requireAuth, (req: AuthedRequest, res) => {
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Tên bộ câu hỏi không được để trống.' });
    return;
  }
  const result = db
    .prepare('INSERT INTO decks (teacher_id, title, subject) VALUES (?, ?, ?)')
    .run(req.teacher!.id, title, subject);
  const deck = db.prepare('SELECT * FROM decks WHERE id = ?').get(Number(result.lastInsertRowid));
  res.json({ deck });
});

app.put('/api/decks/:id', requireAuth, (req: AuthedRequest, res) => {
  const deckId = Number(req.params.id);
  const title = String(req.body?.title || '').trim();
  const subject = String(req.body?.subject || '').trim();
  if (!title) {
    res.status(400).json({ error: 'Tên bộ câu hỏi không được để trống.' });
    return;
  }
  const result = db
    .prepare(
      'UPDATE decks SET title = ?, subject = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND teacher_id = ?'
    )
    .run(title, subject, deckId, req.teacher!.id);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  const deck = db.prepare('SELECT * FROM decks WHERE id = ?').get(deckId);
  res.json({ deck });
});

app.delete('/api/decks/:id', requireAuth, (req: AuthedRequest, res) => {
  const deckId = Number(req.params.id);
  db.prepare('DELETE FROM decks WHERE id = ? AND teacher_id = ?').run(deckId, req.teacher!.id);
  res.json({ ok: true });
});

app.get('/api/decks/:id', requireAuth, (req: AuthedRequest, res) => {
  const deckId = Number(req.params.id);
  const deck = db
    .prepare('SELECT * FROM decks WHERE id = ? AND teacher_id = ?')
    .get(deckId, req.teacher!.id);
  if (!deck) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  const questions = db
    .prepare('SELECT * FROM questions WHERE deck_id = ? ORDER BY order_index ASC, id ASC')
    .all(deckId);
  res.json({ deck, questions });
});

app.post('/api/decks/:id/questions', requireAuth, (req: AuthedRequest, res) => {
  const deckId = Number(req.params.id);
  const deck = db
    .prepare('SELECT * FROM decks WHERE id = ? AND teacher_id = ?')
    .get(deckId, req.teacher!.id);
  if (!deck) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }

  const prompt = String(req.body?.prompt || '').trim();
  const optionA = String(req.body?.option_a || '').trim();
  const optionB = String(req.body?.option_b || '').trim();
  const optionC = String(req.body?.option_c || '').trim();
  const optionD = String(req.body?.option_d || '').trim();
  const correctOption = ['A', 'B', 'C', 'D', ''].includes(String(req.body?.correct_option ?? 'A'))
    ? String(req.body?.correct_option ?? 'A')
    : 'A';

  if (!prompt || !optionA || !optionB || !optionC || !optionD) {
    res.status(400).json({ error: 'Vui lòng nhập đầy đủ câu hỏi và cả 4 đáp án A, B, C, D.' });
    return;
  }

  const maxRow = db
    .prepare('SELECT COALESCE(MAX(order_index), -1) as max_idx FROM questions WHERE deck_id = ?')
    .get(deckId) as { max_idx: number };

  const result = db
    .prepare(
      `INSERT INTO questions (deck_id, order_index, prompt, option_a, option_b, option_c, option_d, correct_option)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(deckId, maxRow.max_idx + 1, prompt, optionA, optionB, optionC, optionD, correctOption);

  db.prepare('UPDATE decks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(deckId);
  const question = db.prepare('SELECT * FROM questions WHERE id = ?').get(Number(result.lastInsertRowid));
  res.json({ question });
});

app.put('/api/questions/:id', requireAuth, (req: AuthedRequest, res) => {
  const questionId = Number(req.params.id);
  const existing = db
    .prepare(
      `SELECT q.*, d.teacher_id FROM questions q
       JOIN decks d ON d.id = q.deck_id
       WHERE q.id = ?`
    )
    .get(questionId) as
    | {
        id: number;
        deck_id: number;
        teacher_id: number;
        prompt: string;
        option_a: string;
        option_b: string;
        option_c: string;
        option_d: string;
        correct_option: string;
        order_index: number;
      }
    | undefined;

  if (!existing || existing.teacher_id !== req.teacher!.id) {
    res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
    return;
  }

  const prompt = String(req.body?.prompt ?? existing.prompt).trim();
  const optionA = String(req.body?.option_a ?? existing.option_a).trim();
  const optionB = String(req.body?.option_b ?? existing.option_b).trim();
  const optionC = String(req.body?.option_c ?? existing.option_c).trim();
  const optionD = String(req.body?.option_d ?? existing.option_d).trim();
  const correctOption = ['A', 'B', 'C', 'D', ''].includes(
    String(req.body?.correct_option ?? existing.correct_option)
  )
    ? String(req.body?.correct_option ?? existing.correct_option)
    : existing.correct_option;

  if (!prompt || !optionA || !optionB || !optionC || !optionD) {
    res.status(400).json({ error: 'Câu hỏi và 4 đáp án A, B, C, D không được để trống.' });
    return;
  }

  db.prepare(
    `UPDATE questions
     SET prompt = ?, option_a = ?, option_b = ?, option_c = ?, option_d = ?, correct_option = ?
     WHERE id = ?`
  ).run(prompt, optionA, optionB, optionC, optionD, correctOption, questionId);

  db.prepare('UPDATE decks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(existing.deck_id);
  broadcastLiveUpdate(req.teacher!.id);

  const updated = db.prepare('SELECT * FROM questions WHERE id = ?').get(questionId);
  res.json({ question: updated });
});

app.post('/api/decks/:id/reorder', requireAuth, (req: AuthedRequest, res) => {
  const deckId = Number(req.params.id);
  const deck = db
    .prepare('SELECT * FROM decks WHERE id = ? AND teacher_id = ?')
    .get(deckId, req.teacher!.id);
  if (!deck) {
    res.status(404).json({ error: 'Không tìm thấy bộ câu hỏi.' });
    return;
  }
  const questionIds = Array.isArray(req.body?.questionIds)
    ? req.body.questionIds.map((x: unknown) => Number(x))
    : [];
  const update = db.prepare('UPDATE questions SET order_index = ? WHERE id = ? AND deck_id = ?');
  questionIds.forEach((qid: number, idx: number) => {
    update.run(idx, qid, deckId);
  });
  db.prepare('UPDATE decks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(deckId);
  const questions = db
    .prepare('SELECT * FROM questions WHERE deck_id = ? ORDER BY order_index ASC, id ASC')
    .all(deckId);
  res.json({ questions });
});

app.delete('/api/questions/:id', requireAuth, (req: AuthedRequest, res) => {
  const questionId = Number(req.params.id);
  const existing = db
    .prepare(
      `SELECT q.id, q.deck_id, d.teacher_id FROM questions q
       JOIN decks d ON d.id = q.deck_id
       WHERE q.id = ?`
    )
    .get(questionId) as { id: number; deck_id: number; teacher_id: number } | undefined;

  if (!existing || existing.teacher_id !== req.teacher!.id) {
    res.status(404).json({ error: 'Không tìm thấy câu hỏi.' });
    return;
  }
  db.prepare('DELETE FROM questions WHERE id = ?').run(questionId);
  db.prepare('UPDATE decks SET updated_at = CURRENT_TIMESTAMP WHERE id = ?').run(existing.deck_id);
  res.json({ ok: true });
});

// ---------- LIVE SESSION & SCANNING ----------
app.get('/api/live/active', requireAuth, (req: AuthedRequest, res) => {
  res.json({ session: getLiveSnapshot(req.teacher!.id) });
});

app.post('/api/live/start', requireAuth, (req: AuthedRequest, res) => {
  const classId = Number(req.body?.classId);
  const deckId = Number(req.body?.deckId);
  const teacherId = req.teacher!.id;

  const cls = db
    .prepare('SELECT id FROM classes WHERE id = ? AND teacher_id = ?')
    .get(classId, teacherId);
  const deck = db
    .prepare('SELECT id FROM decks WHERE id = ? AND teacher_id = ?')
    .get(deckId, teacherId);

  if (!cls || !deck) {
    res.status(400).json({ error: 'Vui lòng chọn lớp học và bộ câu hỏi hợp lệ.' });
    return;
  }

  db.prepare('UPDATE live_sessions SET is_active = 0 WHERE teacher_id = ?').run(teacherId);
  db.prepare(
    `INSERT INTO live_sessions (teacher_id, class_id, deck_id, current_question_index, show_correct, show_stats, is_active)
     VALUES (?, ?, ?, 0, 0, 1, 1)`
  ).run(teacherId, classId, deckId);

  const snapshot = getLiveSnapshot(teacherId);
  broadcastLiveUpdate(teacherId);
  res.json({ session: snapshot });
});

app.post('/api/live/:id/state', requireAuth, (req: AuthedRequest, res) => {
  const liveId = Number(req.params.id);
  const teacherId = req.teacher!.id;
  const existing = db
    .prepare('SELECT * FROM live_sessions WHERE id = ? AND teacher_id = ?')
    .get(liveId, teacherId) as
    | {
        id: number;
        current_question_index: number;
        show_correct: number;
        show_stats: number;
        is_active: number;
      }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy phiên trình chiếu.' });
    return;
  }

  const nextIdx =
    req.body?.currentQuestionIndex !== undefined
      ? Number(req.body.currentQuestionIndex)
      : existing.current_question_index;
  const showCorrect =
    req.body?.showCorrect !== undefined ? (req.body.showCorrect ? 1 : 0) : existing.show_correct;
  const showStats =
    req.body?.showStats !== undefined ? (req.body.showStats ? 1 : 0) : existing.show_stats;
  const isActive =
    req.body?.isActive !== undefined ? (req.body.isActive ? 1 : 0) : existing.is_active;

  db.prepare(
    `UPDATE live_sessions
     SET current_question_index = ?, show_correct = ?, show_stats = ?, is_active = ?
     WHERE id = ?`
  ).run(nextIdx, showCorrect, showStats, isActive, liveId);

  const snapshot = getLiveSnapshot(teacherId);
  broadcastLiveUpdate(teacherId);
  res.json({ session: snapshot });
});

app.post('/api/live/:id/clear-question', requireAuth, (req: AuthedRequest, res) => {
  const liveId = Number(req.params.id);
  const questionId = Number(req.body?.questionId);
  const teacherId = req.teacher!.id;
  const existing = db
    .prepare('SELECT id FROM live_sessions WHERE id = ? AND teacher_id = ?')
    .get(liveId, teacherId);
  if (!existing) {
    res.status(404).json({ error: 'Không tìm thấy phiên trình chiếu.' });
    return;
  }
  db.prepare('DELETE FROM responses WHERE live_session_id = ? AND question_id = ?').run(
    liveId,
    questionId
  );
  const snapshot = getLiveSnapshot(teacherId);
  broadcastLiveUpdate(teacherId);
  res.json({ session: snapshot });
});

app.post('/api/live/:id/scan', requireAuth, (req: AuthedRequest, res) => {
  const liveId = Number(req.params.id);
  const questionId = Number(req.body?.questionId);
  const scans = Array.isArray(req.body?.scans) ? req.body.scans : [];
  const teacherId = req.teacher!.id;

  const session = db
    .prepare('SELECT * FROM live_sessions WHERE id = ? AND teacher_id = ?')
    .get(liveId, teacherId) as { id: number; class_id: number; deck_id: number } | undefined;

  if (!session) {
    res.status(404).json({ error: 'Không tìm thấy phiên trình chiếu.' });
    return;
  }

  const question = db
    .prepare('SELECT * FROM questions WHERE id = ? AND deck_id = ?')
    .get(questionId, session.deck_id) as { id: number; correct_option: string } | undefined;

  if (!question) {
    res.status(404).json({ error: 'Không tìm thấy câu hỏi hiện tại.' });
    return;
  }

  const upsert = db.prepare(`
    INSERT INTO responses (live_session_id, question_id, student_id, selected_option, is_correct, scanned_at)
    VALUES (?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
    ON CONFLICT (live_session_id, question_id, student_id)
    DO UPDATE SET selected_option = excluded.selected_option,
                  is_correct = excluded.is_correct,
                  scanned_at = CURRENT_TIMESTAMP
  `);

  const recorded: Array<{ studentId: number; name: string; cardNumber: number; option: string }> = [];

  for (const item of scans) {
    const option = String(item?.option || '').toUpperCase();
    if (!['A', 'B', 'C', 'D'].includes(option)) continue;

    let student:
      | { id: number; name: string; card_number: number }
      | undefined;

    if (item?.studentId) {
      student = db
        .prepare('SELECT id, name, card_number FROM students WHERE id = ? AND class_id = ?')
        .get(Number(item.studentId), session.class_id) as
        | { id: number; name: string; card_number: number }
        | undefined;
    } else if (item?.qrToken) {
      student = db
        .prepare('SELECT id, name, card_number FROM students WHERE qr_token = ? AND class_id = ?')
        .get(String(item.qrToken).trim(), session.class_id) as
        | { id: number; name: string; card_number: number }
        | undefined;
    }

    if (!student) continue;

    const isCorrect = question.correct_option === option ? 1 : 0;
    upsert.run(liveId, questionId, student.id, option, isCorrect);
    recorded.push({
      studentId: student.id,
      name: student.name,
      cardNumber: student.card_number,
      option,
    });
  }

  if (recorded.length > 0) {
    broadcastLiveUpdate(teacherId);
  }

  res.json({
    recorded,
    session: getLiveSnapshot(teacherId),
  });
});

// ---------- REPORTS ----------
app.get('/api/live/history', requireAuth, (req: AuthedRequest, res) => {
  const rows = db
    .prepare(
      `SELECT ls.*, c.name as class_name, d.title as deck_title,
              (SELECT COUNT(*) FROM responses r WHERE r.live_session_id = ls.id) as response_count
       FROM live_sessions ls
       JOIN classes c ON c.id = ls.class_id
       JOIN decks d ON d.id = ls.deck_id
       WHERE ls.teacher_id = ?
       ORDER BY ls.id DESC
       LIMIT 30`
    )
    .all(req.teacher!.id);
  res.json({ sessions: rows });
});

app.get('/api/live/:id/report', requireAuth, (req: AuthedRequest, res) => {
  const liveId = Number(req.params.id);
  const session = db
    .prepare(
      `SELECT ls.*, c.name as class_name, d.title as deck_title
       FROM live_sessions ls
       JOIN classes c ON c.id = ls.class_id
       JOIN decks d ON d.id = ls.deck_id
       WHERE ls.id = ? AND ls.teacher_id = ?`
    )
    .get(liveId, req.teacher!.id) as Record<string, unknown> | undefined;

  if (!session) {
    res.status(404).json({ error: 'Không tìm thấy phiên báo cáo.' });
    return;
  }

  const students = db
    .prepare('SELECT id, card_number, name FROM students WHERE class_id = ? ORDER BY card_number ASC')
    .all(session.class_id as number);
  const questions = db
    .prepare(
      'SELECT id, order_index, prompt, correct_option FROM questions WHERE deck_id = ? ORDER BY order_index ASC, id ASC'
    )
    .all(session.deck_id as number);
  const responses = db
    .prepare('SELECT question_id, student_id, selected_option, is_correct FROM responses WHERE live_session_id = ?')
    .all(liveId);

  res.json({ session, students, questions, responses });
});

// ---------- SERVE FRONTEND (PRODUCTION / BUILT) ----------
const distDir = path.resolve(process.cwd(), 'dist');
if (!isDev && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('/{*splat}', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/ws')) {
      next();
      return;
    }
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

function attachWebSocket(server: http.Server | https.Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });
  wss.on('connection', (ws, req) => {
    const url = new URL(req.url || '/ws', 'http://localhost');
    const queryToken = url.searchParams.get('token') || undefined;
    const cookies = parseCookies(req.headers.cookie);
    const token = queryToken || cookies[SESSION_COOKIE_NAME];
    const teacher = getTeacherByToken(token);

    if (!teacher) {
      ws.close(1008, 'Unauthorized');
      return;
    }

    let set = teacherSockets.get(teacher.id);
    if (!set) {
      set = new Set();
      teacherSockets.set(teacher.id, set);
    }
    set.add(ws);

    ws.send(JSON.stringify({ type: 'live_update', session: getLiveSnapshot(teacher.id) }));

    ws.on('close', () => {
      set?.delete(ws);
      if (set && set.size === 0) {
        teacherSockets.delete(teacher.id);
      }
    });
  });
}

async function start() {
  const httpServer = http.createServer(app);
  attachWebSocket(httpServer);

  httpServer.listen(HTTP_PORT, '0.0.0.0', () => {
    console.log(`[Fliker API/HTTP] Listening on http://0.0.0.0:${HTTP_PORT}`);
  });

  const isCloudPlatform = Boolean(
    process.env.RENDER ||
      process.env.RAILWAY_ENVIRONMENT ||
      process.env.FLY_APP_NAME ||
      process.env.DISABLE_LOCAL_HTTPS === 'true'
  );

  // Also launch local HTTPS server in LAN mode so mobile phones on Wi-Fi can access camera via getUserMedia
  if (!isCloudPlatform) {
    try {
      const creds = await getOrCreateHttpsCreds();
      const httpsServer = https.createServer(creds, app);
      attachWebSocket(httpsServer);
      httpsServer.listen(HTTPS_PORT, '0.0.0.0', () => {
        const ips = getLanIps();
        console.log(`[Fliker HTTPS] Mobile Scanner ready at:`);
        for (const ip of ips) {
          console.log(`   -> https://${ip}:${HTTPS_PORT}`);
        }
      });
    } catch (err) {
      console.warn('[Fliker HTTPS] Could not start HTTPS server:', err);
    }
  }
}

start();
