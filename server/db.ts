import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const DATA_DIR = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'fliker.db');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA foreign_keys = ON;');
db.exec('PRAGMA journal_mode = WAL;');

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, key] = stored.split(':');
  if (!salt || !key) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function generateQrToken(classId: number, cardNumber: number): string {
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `F${classId.toString(36).toUpperCase()}-${cardNumber.toString(36).toUpperCase()}-${rand}`;
}

export function initDatabase() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS teachers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS phone_pair_codes (
      code TEXT PRIMARY KEY,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS classes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      grade TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS students (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      card_number INTEGER NOT NULL,
      name TEXT NOT NULL,
      qr_token TEXT UNIQUE NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS decks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      subject TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
      order_index INTEGER NOT NULL,
      prompt TEXT NOT NULL,
      option_a TEXT NOT NULL,
      option_b TEXT NOT NULL,
      option_c TEXT NOT NULL,
      option_d TEXT NOT NULL,
      correct_option TEXT NOT NULL DEFAULT 'A' CHECK (correct_option IN ('A', 'B', 'C', 'D', '')),
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS live_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_id INTEGER NOT NULL REFERENCES teachers(id) ON DELETE CASCADE,
      class_id INTEGER NOT NULL REFERENCES classes(id) ON DELETE CASCADE,
      deck_id INTEGER NOT NULL REFERENCES decks(id) ON DELETE CASCADE,
      current_question_index INTEGER NOT NULL DEFAULT 0,
      show_correct INTEGER NOT NULL DEFAULT 0,
      show_stats INTEGER NOT NULL DEFAULT 1,
      is_active INTEGER NOT NULL DEFAULT 1,
      started_at TEXT DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS responses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      live_session_id INTEGER NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
      question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      selected_option TEXT NOT NULL CHECK (selected_option IN ('A', 'B', 'C', 'D')),
      is_correct INTEGER NOT NULL DEFAULT 0,
      scanned_at TEXT DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (live_session_id, question_id, student_id)
    );
  `);

  // Seed default demo account and sample data if database has no teachers
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM teachers').get() as { cnt: number };
  if (countRow.cnt === 0) {
    const teacherRes = db
      .prepare('INSERT INTO teachers (username, display_name, password_hash) VALUES (?, ?, ?)')
      .run('giaovien', 'Cô Phạm Thị Hà', hashPassword('123456'));
    const teacherId = Number(teacherRes.lastInsertRowid);

    const classRes = db
      .prepare('INSERT INTO classes (teacher_id, name, grade) VALUES (?, ?, ?)')
      .run(teacherId, 'Lớp 6A1', 'Khối 6');
    const classId = Number(classRes.lastInsertRowid);

    const sampleStudents = [
      'Nguyễn Minh An',
      'Trần Bảo Châu',
      'Lê Hoàng Dũng',
      'Phạm Ngọc Hân',
      'Hoàng Gia Huy',
      'Vũ Thảo Linh',
      'Đặng Quốc Nam',
      'Bùi Khánh Vy',
    ];
    const insertStudent = db.prepare(
      'INSERT INTO students (class_id, card_number, name, qr_token) VALUES (?, ?, ?, ?)'
    );
    sampleStudents.forEach((name, idx) => {
      const cardNo = idx + 1;
      insertStudent.run(classId, cardNo, name, generateQrToken(classId, cardNo));
    });

    const deckRes = db
      .prepare('INSERT INTO decks (teacher_id, title, subject) VALUES (?, ?, ?)')
      .run(teacherId, 'Âm thanh trong cuộc sống', 'Khoa học');
    const deckId = Number(deckRes.lastInsertRowid);

    const insertQuestion = db.prepare(
      `INSERT INTO questions (deck_id, order_index, prompt, option_a, option_b, option_c, option_d, correct_option)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertQuestion.run(
      deckId,
      0,
      'Âm thanh trong trường hợp nào dưới đây có vai trò báo hiệu?',
      'Cô giáo giảng bài, học sinh trao đổi trên lớp.',
      'Biểu diễn cồng chiêng, nghe tiếng chim hót.',
      'Cảnh sát giao thông thổi còi hoặc còi xe cấp cứu vang lên trên đường.',
      'Trò chuyện vui vẻ cùng người thân, bạn bè.',
      'C'
    );
    insertQuestion.run(
      deckId,
      1,
      'Khi gặp người khiếm thính trong cuộc sống hoặc dùng công cụ chuyển lời nói thành chữ viết để hỗ trợ họ, em nên làm gì?',
      'Nói thật to và thật nhanh về phía họ.',
      'Nói rõ ràng, chậm rãi, nhìn vào họ khi nói; dùng cử chỉ, viết giấy hoặc công cụ chuyển lời nói thành chữ viết (có kiểm tra lại chữ hiển thị).',
      'Không quan tâm, không trò chuyện để tránh ngại ngùng.',
      'Chỉ nhờ thầy cô hỗ trợ.',
      'B'
    );
    insertQuestion.run(
      deckId,
      2,
      'Khi gõ vào mặt trống, gảy dây đàn hoặc thổi sáo, nhạc cụ phát ra âm thanh là do đâu?',
      'Do một bộ phận của nhạc cụ (mặt trống, dây đàn, không khí trong ống nhạc cụ) rung động.',
      'Do dùi trống, tay gảy hoặc luồng hơi tự phát ra tiếng mà không có bộ phận nào rung động.',
      'Do nhạc cụ đổi màu sắc khi được tác động.',
      'Do các bộ phận của nhạc cụ đứng yên hoàn toàn.',
      'A'
    );
    insertQuestion.run(
      deckId,
      3,
      'Nhóm nhạc cụ nào dưới đây đều thuộc nhạc cụ hơi (phát ra âm thanh nhờ làm rung động cột không khí bên trong ống)?',
      'Đàn ghi-ta, đàn bầu, đàn tranh.',
      'Trống, thanh la, cồng chiêng.',
      'Sáo trúc, kèn, khèn.',
      'Đàn nhị, trống, sáo trúc.',
      'C'
    );
  }
}
