export type AnswerOption = 'A' | 'B' | 'C' | 'D';

export interface Teacher {
  id: number;
  username: string;
  display_name: string;
}

export interface ClassItem {
  id: number;
  teacher_id: number;
  name: string;
  grade: string;
  student_count?: number;
  created_at: string;
}

export interface Student {
  id: number;
  class_id: number;
  card_number: number;
  name: string;
  qr_token: string;
  created_at: string;
}

export interface Deck {
  id: number;
  teacher_id: number;
  title: string;
  subject: string;
  question_count?: number;
  created_at: string;
  updated_at: string;
}

export interface Question {
  id: number;
  deck_id: number;
  order_index: number;
  prompt: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: AnswerOption | '';
}

export interface ResponseItem {
  id: number;
  live_session_id: number;
  question_id: number;
  student_id: number;
  student_name: string;
  card_number: number;
  selected_option: AnswerOption;
  is_correct: number;
  scanned_at: string;
}

export interface LiveSession {
  id: number;
  teacher_id: number;
  class_id: number;
  deck_id: number;
  class_name: string;
  class_grade: string;
  deck_title: string;
  deck_subject: string;
  current_question_index: number;
  show_correct: number;
  show_stats: number;
  is_active: number;
  started_at: string;
  students: Student[];
  questions: Question[];
  responses: ResponseItem[];
}

export interface ServerInfo {
  lanIps: string[];
  httpPort: number;
  httpsPort: number;
  isDev: boolean;
}
