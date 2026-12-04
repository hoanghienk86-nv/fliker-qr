import { useEffect, useState } from 'react';
import {
  BookOpen,
  Plus,
  Trash2,
  Edit3,
  CheckCircle2,
  ArrowUp,
  ArrowDown,
  Save,
  X,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { AnswerOption, Deck, Question } from '../types';

interface QuestionFormState {
  prompt: string;
  option_a: string;
  option_b: string;
  option_c: string;
  option_d: string;
  correct_option: AnswerOption | '';
}

const EMPTY_FORM: QuestionFormState = {
  prompt: '',
  option_a: '',
  option_b: '',
  option_c: '',
  option_d: '',
  correct_option: 'A',
};

export function DecksEditor() {
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selectedDeckId, setSelectedDeckId] = useState<number | null>(null);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [loading, setLoading] = useState(true);

  // Create deck
  const [newTitle, setNewTitle] = useState('');
  const [newSubject, setNewSubject] = useState('');

  // Question editor modal / inline state
  const [editingQuestionId, setEditingQuestionId] = useState<number | 'new' | null>(null);
  const [form, setForm] = useState<QuestionFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState('');

  const loadDecks = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ decks: Deck[] }>('/api/decks');
      setDecks(res.decks);
      if (res.decks.length > 0 && !selectedDeckId) {
        setSelectedDeckId(res.decks[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadQuestions = async (deckId: number) => {
    const res = await apiFetch<{ deck: Deck; questions: Question[] }>(`/api/decks/${deckId}`);
    setQuestions(res.questions);
  };

  useEffect(() => {
    loadDecks();
  }, []);

  useEffect(() => {
    if (selectedDeckId) {
      loadQuestions(selectedDeckId);
    } else {
      setQuestions([]);
    }
    setEditingQuestionId(null);
  }, [selectedDeckId]);

  const activeDeck = decks.find((d) => d.id === selectedDeckId) || null;

  const handleCreateDeck = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    const res = await apiFetch<{ deck: Deck }>('/api/decks', {
      method: 'POST',
      body: JSON.stringify({ title: newTitle.trim(), subject: newSubject.trim() }),
    });
    setNewTitle('');
    setNewSubject('');
    await loadDecks();
    setSelectedDeckId(res.deck.id);
  };

  const handleDeleteDeck = async (deckId: number) => {
    if (!confirm('Xóa bộ câu hỏi này và toàn bộ câu hỏi bên trong?')) return;
    await apiFetch(`/api/decks/${deckId}`, { method: 'DELETE' });
    const next = decks.filter((d) => d.id !== deckId);
    setDecks(next);
    setSelectedDeckId(next[0]?.id ?? null);
  };

  const openNewQuestion = () => {
    setForm(EMPTY_FORM);
    setFormError('');
    setEditingQuestionId('new');
  };

  const openEditQuestion = (q: Question) => {
    setForm({
      prompt: q.prompt,
      option_a: q.option_a,
      option_b: q.option_b,
      option_c: q.option_c,
      option_d: q.option_d,
      correct_option: q.correct_option,
    });
    setFormError('');
    setEditingQuestionId(q.id);
  };

  const handleSaveQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDeckId) return;
    setFormError('');
    try {
      if (editingQuestionId === 'new') {
        await apiFetch(`/api/decks/${selectedDeckId}/questions`, {
          method: 'POST',
          body: JSON.stringify(form),
        });
      } else if (typeof editingQuestionId === 'number') {
        await apiFetch(`/api/questions/${editingQuestionId}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
      }
      setEditingQuestionId(null);
      await loadQuestions(selectedDeckId);
      await loadDecks();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Lỗi lưu câu hỏi.');
    }
  };

  const handleDeleteQuestion = async (questionId: number) => {
    if (!selectedDeckId) return;
    await apiFetch(`/api/questions/${questionId}`, { method: 'DELETE' });
    await loadQuestions(selectedDeckId);
    await loadDecks();
  };

  const handleMoveQuestion = async (index: number, direction: -1 | 1) => {
    if (!selectedDeckId) return;
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= questions.length) return;
    const reordered = [...questions];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    setQuestions(reordered);
    await apiFetch(`/api/decks/${selectedDeckId}/reorder`, {
      method: 'POST',
      body: JSON.stringify({ questionIds: reordered.map((q) => q.id) }),
    });
  };

  const optionStyles: Record<AnswerOption, { badge: string; label: string }> = {
    A: { badge: 'bg-indigo-100 text-indigo-800 border-indigo-200', label: 'A' },
    B: { badge: 'bg-emerald-100 text-emerald-800 border-emerald-200', label: 'B' },
    C: { badge: 'bg-amber-100 text-amber-800 border-amber-200', label: 'C' },
    D: { badge: 'bg-rose-100 text-rose-800 border-rose-200', label: 'D' },
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Deck list */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
            <BookOpen className="w-5 h-5 text-indigo-600" />
            Bộ câu hỏi trắc nghiệm
          </h2>

          <form onSubmit={handleCreateDeck} className="space-y-2 mb-4">
            <input
              type="text"
              placeholder="Tên bộ câu hỏi (VD: Kiểm tra 15p Toán)"
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-indigo-500 outline-none"
            />
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Môn học (tùy chọn)"
                value={newSubject}
                onChange={(e) => setNewSubject(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-indigo-500 outline-none"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Tạo
              </button>
            </div>
          </form>

          {loading ? (
            <p className="text-sm text-slate-400 text-center py-4">Đang tải...</p>
          ) : decks.length === 0 ? (
            <p className="text-sm text-slate-400 text-center py-4">Chưa có bộ câu hỏi nào.</p>
          ) : (
            <div className="space-y-2">
              {decks.map((d) => (
                <div
                  key={d.id}
                  onClick={() => setSelectedDeckId(d.id)}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                    d.id === selectedDeckId
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{d.title}</div>
                    <div className="text-xs text-slate-500">
                      {d.subject ? `${d.subject} • ` : ''}
                      {d.question_count ?? 0} câu hỏi
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteDeck(d.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                    title="Xóa bộ câu hỏi"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Right: Questions & Editor */}
      <div className="lg:col-span-8">
        {!activeDeck ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
            Chọn hoặc tạo một bộ câu hỏi ở bên trái để thêm và chỉnh sửa câu hỏi.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">{activeDeck.title}</h2>
                <p className="text-sm text-slate-500">
                  {activeDeck.subject || 'Trắc nghiệm 4 đáp án A, B, C, D'} • {questions.length} câu
                  hỏi
                </p>
              </div>
              <button
                type="button"
                onClick={openNewQuestion}
                className="px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Thêm câu hỏi mới
              </button>
            </div>

            {/* Form when adding or editing */}
            {editingQuestionId !== null && (
              <form
                onSubmit={handleSaveQuestion}
                className="bg-indigo-50/60 border-2 border-indigo-200 rounded-2xl p-4 space-y-4"
              >
                <div className="flex items-center justify-between">
                  <h3 className="font-extrabold text-indigo-950">
                    {editingQuestionId === 'new' ? 'Thêm câu hỏi mới' : 'Chỉnh sửa câu hỏi'}
                  </h3>
                  <button
                    type="button"
                    onClick={() => setEditingQuestionId(null)}
                    className="p-1.5 rounded-lg bg-white text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {formError && (
                  <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
                    {formError}
                  </div>
                )}

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    Nội dung câu hỏi
                  </label>
                  <textarea
                    rows={2}
                    required
                    placeholder="Nhập nội dung câu hỏi..."
                    value={form.prompt}
                    onChange={(e) => setForm({ ...form, prompt: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 bg-white text-sm focus:border-indigo-500 outline-none"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(['A', 'B', 'C', 'D'] as AnswerOption[]).map((opt) => {
                    const fieldKey = `option_${opt.toLowerCase()}` as
                      | 'option_a'
                      | 'option_b'
                      | 'option_c'
                      | 'option_d';
                    const isCorrect = form.correct_option === opt;
                    return (
                      <div
                        key={opt}
                        className={`p-3 rounded-xl border-2 transition bg-white ${
                          isCorrect ? 'border-emerald-500 ring-2 ring-emerald-100' : 'border-slate-200'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-xs font-extrabold border ${optionStyles[opt].badge}`}
                          >
                            Đáp án {opt}
                          </span>
                          <label className="flex items-center gap-1.5 text-xs font-semibold cursor-pointer text-slate-700">
                            <input
                              type="radio"
                              name="correct_option"
                              checked={isCorrect}
                              onChange={() => setForm({ ...form, correct_option: opt })}
                              className="accent-emerald-600"
                            />
                            Đáp án đúng
                          </label>
                        </div>
                        <input
                          type="text"
                          required
                          placeholder={`Nhập nội dung đáp án ${opt}...`}
                          value={form[fieldKey]}
                          onChange={(e) => setForm({ ...form, [fieldKey]: e.target.value })}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 text-sm focus:border-indigo-500 outline-none"
                        />
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between flex-wrap gap-2">
                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.correct_option === ''}
                      onChange={(e) =>
                        setForm({ ...form, correct_option: e.target.checked ? '' : 'A' })
                      }
                      className="accent-indigo-600"
                    />
                    Câu hỏi khảo sát (không chấm đúng/sai)
                  </label>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setEditingQuestionId(null)}
                      className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 text-sm font-semibold cursor-pointer"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Save className="w-4 h-4" />
                      Lưu câu hỏi
                    </button>
                  </div>
                </div>
              </form>
            )}

            {/* Question list */}
            {questions.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-sm">
                Bộ câu hỏi chưa có câu nào. Nhấn <b>"Thêm câu hỏi mới"</b> để bắt đầu soạn!
              </div>
            ) : (
              <div className="space-y-3">
                {questions.map((q, idx) => (
                  <div
                    key={q.id}
                    className="border border-slate-200 rounded-2xl p-4 bg-white hover:border-indigo-200 transition space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <span className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-xs font-extrabold shrink-0">
                          Câu {idx + 1}
                        </span>
                        <p className="font-bold text-slate-900 text-base leading-snug">{q.prompt}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveQuestion(idx, -1)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="Đưa lên"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === questions.length - 1}
                          onClick={() => handleMoveQuestion(idx, 1)}
                          className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-30 cursor-pointer"
                          title="Đưa xuống"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditQuestion(q)}
                          className="p-1.5 rounded-lg text-indigo-600 hover:bg-indigo-50 cursor-pointer"
                          title="Chỉnh sửa câu hỏi"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteQuestion(q.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Xóa câu hỏi"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {(
                        [
                          ['A', q.option_a],
                          ['B', q.option_b],
                          ['C', q.option_c],
                          ['D', q.option_d],
                        ] as Array<[AnswerOption, string]>
                      ).map(([opt, text]) => {
                        const isRight = q.correct_option === opt;
                        return (
                          <div
                            key={opt}
                            className={`px-3 py-2 rounded-xl border text-sm flex items-center justify-between gap-2 ${
                              isRight
                                ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-semibold'
                                : 'bg-slate-50 border-slate-200 text-slate-700'
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className={`w-6 h-6 rounded-md text-xs font-extrabold flex items-center justify-center shrink-0 border ${optionStyles[opt].badge}`}
                              >
                                {opt}
                              </span>
                              <span className="truncate">{text}</span>
                            </div>
                            {isRight && (
                              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
