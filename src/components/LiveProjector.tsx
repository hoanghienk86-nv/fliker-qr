import { useEffect, useState } from 'react';
import {
  MonitorPlay,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  BarChart3,
  Smartphone,
  Play,
  Square,
  CheckCircle2,
  RotateCcw,
  QrCode,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import { apiFetch } from '../api';
import type { AnswerOption, ClassItem, Deck, LiveSession } from '../types';

interface LiveProjectorProps {
  session: LiveSession | null;
  onSessionChange: (session: LiveSession | null) => void;
  onGoToScanner: () => void;
}

export function PhonePairModal({ onClose }: { onClose: () => void }) {
  const [pairUrl, setPairUrl] = useState('');
  const [qrSvg, setQrSvg] = useState('');
  const [ips, setIps] = useState<string[]>([]);
  const [selectedIp, setSelectedIp] = useState('');
  const [httpsPort, setHttpsPort] = useState(3443);
  const [pairCode, setPairCode] = useState('');

  useEffect(() => {
    apiFetch<{
      code: string;
      lanIps: string[];
      httpsPort: number;
      httpPort: number;
    }>('/api/auth/pair-code', { method: 'POST' }).then((res) => {
      setPairCode(res.code);
      setIps(res.lanIps);
      setHttpsPort(res.httpsPort);
      const preferredIp =
        res.lanIps.find((ip) => ip.startsWith('192.168.')) || res.lanIps[0] || 'localhost';
      setSelectedIp(preferredIp);
    });
  }, []);

  const isHostedHttps =
    window.location.protocol === 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1' &&
    window.location.port !== String(httpsPort);

  useEffect(() => {
    if (!pairCode) return;
    const url = isHostedHttps
      ? `${window.location.origin}/?pair=${pairCode}`
      : selectedIp
      ? `https://${selectedIp}:${httpsPort}/?pair=${pairCode}`
      : '';
    if (!url) return;
    setPairUrl(url);
    QRCode.toString(url, { type: 'svg', margin: 2, width: 220 }).then(setQrSvg);
  }, [pairCode, selectedIp, httpsPort, isHostedHttps]);

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Smartphone className="w-5 h-5 text-indigo-600" />
            <h3 className="font-extrabold text-lg text-slate-900">
              Đăng nhập bằng điện thoại để quét
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-xl bg-slate-100 text-slate-600 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-xs text-slate-600 leading-relaxed">
          {isHostedHttps ? (
            <>
              Mở Camera điện thoại (hoặc Zalo/trình quét QR) quét mã dưới đây để tự động đăng nhập
              vào màn hình quét trên điện thoại:
            </>
          ) : (
            <>
              Đảm bảo điện thoại và máy tính dùng <b>chung mạng Wi-Fi</b>. Mở Camera điện thoại (hoặc
              Zalo/trình quét QR) quét mã dưới đây để tự động đăng nhập vào màn hình quét:
            </>
          )}
        </p>

        {!isHostedHttps && ips.length > 1 && (
          <div>
            <label className="block text-[11px] font-bold text-slate-500 mb-1">
              Chọn IP mạng Wi-Fi LAN:
            </label>
            <select
              value={selectedIp}
              onChange={(e) => setSelectedIp(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
            >
              {ips.map((ip) => (
                <option key={ip} value={ip}>
                  {ip}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex justify-center bg-slate-50 p-4 rounded-2xl border border-slate-200">
          {qrSvg ? (
            <div className="w-52 h-52" dangerouslySetInnerHTML={{ __html: qrSvg }} />
          ) : (
            <div className="w-52 h-52 flex items-center justify-center text-xs text-slate-400">
              Đang tạo mã ghép nối...
            </div>
          )}
        </div>

        {pairUrl && (
          <div className="bg-slate-100 p-2.5 rounded-xl text-[11px] font-mono text-slate-700 break-all text-center">
            {pairUrl}
          </div>
        )}

        {!isHostedHttps && (
          <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 p-3 rounded-xl">
            <b>Lưu ý:</b> Vì máy chủ chạy HTTPS nội bộ để trình duyệt cho phép mở Camera, lần đầu mở
            trên điện thoại nếu thấy cảnh báo chứng chỉ bảo mật, hãy chọn{' '}
            <b>Nâng cao (Advanced) → Tiếp tục truy cập</b>. Hoặc giáo viên có thể tự nhập địa chỉ
            trên và đăng nhập bằng tài khoản mật khẩu bình thường.
          </div>
        )}
      </div>
    </div>
  );
}

export function LiveProjector({
  session,
  onSessionChange,
  onGoToScanner,
}: LiveProjectorProps) {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selectedClassId, setSelectedClassId] = useState(0);
  const [selectedDeckId, setSelectedDeckId] = useState(0);
  const [showPairModal, setShowPairModal] = useState(false);

  useEffect(() => {
    if (!session) {
      Promise.all([
        apiFetch<{ classes: ClassItem[] }>('/api/classes'),
        apiFetch<{ decks: Deck[] }>('/api/decks'),
      ]).then(([cRes, dRes]) => {
        setClasses(cRes.classes);
        setDecks(dRes.decks);
        if (cRes.classes[0]) setSelectedClassId(cRes.classes[0].id);
        if (dRes.decks[0]) setSelectedDeckId(dRes.decks[0].id);
      });
    }
  }, [session]);

  const handleStart = async () => {
    if (!selectedClassId || !selectedDeckId) return;
    const res = await apiFetch<{ session: LiveSession }>('/api/live/start', {
      method: 'POST',
      body: JSON.stringify({ classId: selectedClassId, deckId: selectedDeckId }),
    });
    onSessionChange(res.session);
  };

  const updateState = async (patch: Record<string, unknown>) => {
    if (!session) return;
    const res = await apiFetch<{ session: LiveSession }>(`/api/live/${session.id}/state`, {
      method: 'POST',
      body: JSON.stringify(patch),
    });
    onSessionChange(res.session);
  };

  const handleClearCurrent = async () => {
    if (!session) return;
    const q = session.questions[session.current_question_index];
    if (!q) return;
    const res = await apiFetch<{ session: LiveSession }>(`/api/live/${session.id}/clear-question`, {
      method: 'POST',
      body: JSON.stringify({ questionId: q.id }),
    });
    onSessionChange(res.session);
  };

  if (!session) {
    return (
      <div className="max-w-xl mx-auto bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-5">
        <div className="flex items-center gap-3">
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
            <MonitorPlay className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-xl font-extrabold text-slate-900">Trình chiếu câu hỏi trên lớp</h2>
            <p className="text-sm text-slate-500">
              Chọn lớp và bộ câu hỏi, sau đó dùng điện thoại quét thẻ QR của học sinh
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Lớp học</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.student_count ?? 0} học sinh)
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Bộ câu hỏi</label>
            <select
              value={selectedDeckId}
              onChange={(e) => setSelectedDeckId(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.title} ({d.question_count ?? 0} câu)
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            disabled={!selectedClassId || !selectedDeckId}
            onClick={handleStart}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Bắt đầu trình chiếu Live
          </button>
        </div>

        <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
          <span className="text-xs text-slate-500">Muốn quét thẻ bằng điện thoại?</span>
          <button
            type="button"
            onClick={() => setShowPairModal(true)}
            className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <QrCode className="w-4 h-4 text-indigo-600" />
            Lấy mã QR đăng nhập điện thoại
          </button>
        </div>

        {showPairModal && <PhonePairModal onClose={() => setShowPairModal(false)} />}
      </div>
    );
  }

  const q = session.questions[session.current_question_index];
  const counts: Record<AnswerOption, number> = { A: 0, B: 0, C: 0, D: 0 };
  for (const r of session.responses) {
    counts[r.selected_option]++;
  }
  const totalResponses = session.responses.length;
  const totalStudents = session.students.length;
  const answeredSet = new Set(session.responses.map((r) => r.student_id));

  const optionConfig: Array<{
    opt: AnswerOption;
    text: string;
    bg: string;
    bar: string;
  }> = [
    { opt: 'A', text: q?.option_a || '', bg: 'bg-indigo-600', bar: 'bg-indigo-500' },
    { opt: 'B', text: q?.option_b || '', bg: 'bg-emerald-600', bar: 'bg-emerald-500' },
    { opt: 'C', text: q?.option_c || '', bg: 'bg-amber-500', bar: 'bg-amber-500' },
    { opt: 'D', text: q?.option_d || '', bg: 'bg-rose-600', bar: 'bg-rose-500' },
  ];

  return (
    <div className="space-y-5">
      {/* Control bar */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold text-indigo-600 uppercase">
            Đang trình chiếu • {session.class_name}
          </span>
          <h2 className="font-extrabold text-slate-900">{session.deck_title}</h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPairModal(true)}
            className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
          >
            <Smartphone className="w-4 h-4" />
            Quét bằng điện thoại
          </button>
          <button
            type="button"
            onClick={onGoToScanner}
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
          >
            Mở trình quét tại đây
          </button>
          <button
            type="button"
            onClick={() => updateState({ isActive: false })}
            className="px-3 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <Square className="w-3.5 h-3.5 fill-current" />
            Kết thúc phiên
          </button>
        </div>
      </div>

      {/* Main Projector Canvas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-slate-900 text-white rounded-3xl p-6 shadow-xl space-y-6">
          <div className="flex items-center justify-between">
            <span className="px-3 py-1 rounded-full bg-white/10 text-indigo-200 text-xs font-bold">
              Câu {session.current_question_index + 1} / {session.questions.length}
            </span>
            <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">
              Đã quét: {totalResponses}/{totalStudents} học sinh
            </span>
          </div>

          {q ? (
            <>
              <h3 className="text-2xl sm:text-3xl font-extrabold leading-snug">{q.prompt}</h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                {optionConfig.map(({ opt, text, bg, bar }) => {
                  const isCorrect = Boolean(session.show_correct) && q.correct_option === opt;
                  const dimmed =
                    Boolean(session.show_correct) && q.correct_option !== '' && !isCorrect;
                  const count = counts[opt];
                  const pct = totalResponses > 0 ? Math.round((count / totalResponses) * 100) : 0;

                  return (
                    <div
                      key={opt}
                      className={`relative rounded-2xl p-4 border-2 transition overflow-hidden ${
                        isCorrect
                          ? 'bg-emerald-900/50 border-emerald-400 ring-2 ring-emerald-400/50'
                          : dimmed
                          ? 'bg-slate-800/40 border-slate-700/50 opacity-50'
                          : 'bg-slate-800/80 border-slate-700'
                      }`}
                    >
                      {Boolean(session.show_stats) && (
                        <div
                          className={`absolute inset-y-0 left-0 opacity-20 transition-all duration-500 ${bar}`}
                          style={{ width: `${pct}%` }}
                        />
                      )}
                      <div className="relative flex items-center justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`w-10 h-10 rounded-xl font-black text-lg flex items-center justify-center shrink-0 ${bg}`}
                          >
                            {opt}
                          </span>
                          <span className="font-bold text-lg leading-snug">{text}</span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {Boolean(session.show_stats) && (
                            <span className="text-sm font-extrabold text-slate-200 bg-black/30 px-2.5 py-1 rounded-lg">
                              {count} ({pct}%)
                            </span>
                          )}
                          {isCorrect && <CheckCircle2 className="w-6 h-6 text-emerald-400" />}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <p className="text-slate-400 py-8 text-center">
              Bộ câu hỏi này chưa có câu hỏi nào.
            </p>
          )}

          {/* Bottom projector navigation */}
          <div className="pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-2">
              <button
                type="button"
                disabled={session.current_question_index <= 0}
                onClick={() =>
                  updateState({
                    currentQuestionIndex: session.current_question_index - 1,
                    showCorrect: false,
                  })
                }
                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-30 text-sm font-bold flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" /> Câu trước
              </button>
              <button
                type="button"
                disabled={session.current_question_index >= session.questions.length - 1}
                onClick={() =>
                  updateState({
                    currentQuestionIndex: session.current_question_index + 1,
                    showCorrect: false,
                  })
                }
                className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-30 text-sm font-bold flex items-center gap-1 cursor-pointer"
              >
                Câu tiếp <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => updateState({ showStats: !session.show_stats })}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  session.show_stats ? 'bg-indigo-500/30 text-indigo-200' : 'bg-white/10 text-slate-300'
                }`}
              >
                <BarChart3 className="w-4 h-4" />
                {session.show_stats ? 'Ẩn biểu đồ' : 'Hiện biểu đồ'}
              </button>
              <button
                type="button"
                onClick={() => updateState({ showCorrect: !session.show_correct })}
                className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                  session.show_correct
                    ? 'bg-emerald-500 text-white'
                    : 'bg-white/10 text-slate-200 hover:bg-white/20'
                }`}
              >
                {session.show_correct ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                {session.show_correct ? 'Ẩn đáp án đúng' : 'Hiện đáp án đúng'}
              </button>
              <button
                type="button"
                onClick={handleClearCurrent}
                className="px-3 py-2 rounded-xl bg-white/10 hover:bg-rose-600/80 text-xs font-bold flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Xóa lượt quét
              </button>
            </div>
          </div>
        </div>

        {/* Right: Student check-in grid */}
        <div className="lg:col-span-4 bg-white rounded-3xl border border-slate-200 p-4 shadow-sm">
          <h3 className="font-extrabold text-slate-900 text-sm mb-3">
            Danh sách lớp ({totalResponses}/{totalStudents} đã quét)
          </h3>
          <div className="grid grid-cols-2 gap-2 max-h-[440px] overflow-y-auto pr-1">
            {session.students.map((st) => {
              const resp = session.responses.find((r) => r.student_id === st.id);
              const done = answeredSet.has(st.id);
              return (
                <div
                  key={st.id}
                  className={`px-2.5 py-2 rounded-xl border text-xs flex items-center justify-between gap-1.5 ${
                    done
                      ? 'bg-emerald-50 border-emerald-300 text-emerald-950 font-bold'
                      : 'bg-slate-50 border-slate-200 text-slate-500'
                  }`}
                >
                  <span className="truncate">
                    #{st.card_number} {st.name}
                  </span>
                  {done && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-600 text-white text-[10px] font-black shrink-0">
                      {session.show_correct ? resp?.selected_option : '✓'}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {showPairModal && <PhonePairModal onClose={() => setShowPairModal(false)} />}
    </div>
  );
}
