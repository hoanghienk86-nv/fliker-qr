import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CameraOff,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
  Upload,
  CheckCircle2,
  SwitchCamera,
} from 'lucide-react';
import { apiFetch } from '../api';
import { scanMultipleQrCards, type DetectedQrCard } from '../utils/qrOrientation';
import type { AnswerOption, ClassItem, Deck, LiveSession } from '../types';

interface PhoneScannerProps {
  session: LiveSession | null;
  onSessionChange: (session: LiveSession | null) => void;
}

const OPTION_COLORS: Record<AnswerOption, string> = {
  A: '#4f46e5',
  B: '#059669',
  C: '#d97706',
  D: '#e11d48',
};

function playBeep() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.12);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
  } catch {
    // ignore audio restrictions
  }
}

export function PhoneScanner({ session, onSessionChange }: PhoneScannerProps) {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [decks, setDecks] = useState<Deck[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number>(0);
  const [selectedDeckId, setSelectedDeckId] = useState<number>(0);

  const [cameraActive, setCameraActive] = useState(false);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState('');
  const [soundOn, setSoundOn] = useState(true);
  const [lastScannedBanner, setLastScannedBanner] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Track already-sent (questionId:studentId -> option) to avoid redundant API calls
  const sentMapRef = useRef<Map<string, AnswerOption>>(new Map());
  const sessionRef = useRef<LiveSession | null>(session);
  sessionRef.current = session;
  const soundRef = useRef(soundOn);
  soundRef.current = soundOn;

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

  // Sync sentMapRef with server responses for current question
  useEffect(() => {
    if (!session) return;
    const q = session.questions[session.current_question_index];
    if (!q) return;
    const nextMap = new Map<string, AnswerOption>();
    for (const r of session.responses) {
      nextMap.set(`${q.id}:${r.student_id}`, r.selected_option);
    }
    sentMapRef.current = nextMap;
  }, [session]);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async (mode: 'environment' | 'user' = facingMode) => {
    setCameraError('');
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        'Trình duyệt không hỗ trợ mở camera trực tiếp trên địa chỉ HTTP thường. Vui lòng dùng link HTTPS (cổng 3443) hoặc dùng nút "Chụp ảnh thẻ QR" bên dưới.'
      );
      return;
    }
    try {
      stopCamera();
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: mode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setCameraError(
        `Không thể mở camera (${msg}). Nếu đang mở bằng điện thoại qua Wi-Fi, hãy dùng đường dẫn HTTPS (cổng 3443) hoặc bấm "Chụp ảnh thẻ QR" bên dưới.`
      );
      setCameraActive(false);
    }
  }, [facingMode, stopCamera]);

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  const submitDetectedCards = useCallback(
    async (cards: DetectedQrCard[]) => {
      const cur = sessionRef.current;
      if (!cur || cards.length === 0) return;
      const q = cur.questions[cur.current_question_index];
      if (!q) return;

      const tokenToStudent = new Map(cur.students.map((s) => [s.qr_token, s]));
      const pendingScans: Array<{ studentId: number; option: AnswerOption; name: string }> = [];

      for (const card of cards) {
        const student = tokenToStudent.get(card.token);
        if (!student) continue;
        const key = `${q.id}:${student.id}`;
        if (sentMapRef.current.get(key) === card.option) continue;
        sentMapRef.current.set(key, card.option);
        pendingScans.push({
          studentId: student.id,
          option: card.option,
          name: student.name,
        });
      }

      if (pendingScans.length === 0) return;

      if (soundRef.current) playBeep();
      try {
        navigator.vibrate?.(40);
      } catch {
        // ignore
      }

      setLastScannedBanner(
        pendingScans.map((p) => `${p.name}: ${p.option}`).join(' • ')
      );

      try {
        const res = await apiFetch<{ session: LiveSession }>(`/api/live/${cur.id}/scan`, {
          method: 'POST',
          body: JSON.stringify({
            questionId: q.id,
            scans: pendingScans.map((p) => ({ studentId: p.studentId, option: p.option })),
          }),
        });
        onSessionChange(res.session);
      } catch {
        // allow retry on next frame
        for (const p of pendingScans) {
          sentMapRef.current.delete(`${q.id}:${p.studentId}`);
        }
      }
    },
    [onSessionChange]
  );

  // Continuous scanning loop when camera is active
  useEffect(() => {
    if (!cameraActive) return;

    let timerId: number | null = null;
    let running = true;

    const scanFrame = () => {
      if (!running) return;
      const video = videoRef.current;
      const overlay = overlayCanvasRef.current;
      if (!video || !overlay || video.readyState < 2 || video.videoWidth === 0) {
        timerId = window.setTimeout(scanFrame, 150);
        return;
      }

      if (!scratchCanvasRef.current) {
        scratchCanvasRef.current = document.createElement('canvas');
      }
      const scratch = scratchCanvasRef.current;

      // Scale frame to max 860px wide for fast multi-QR decoding on phones
      const scale = Math.min(1, 860 / video.videoWidth);
      const w = Math.round(video.videoWidth * scale);
      const h = Math.round(video.videoHeight * scale);
      if (scratch.width !== w || scratch.height !== h) {
        scratch.width = w;
        scratch.height = h;
      }
      if (overlay.width !== w || overlay.height !== h) {
        overlay.width = w;
        overlay.height = h;
      }

      const sCtx = scratch.getContext('2d', { willReadFrequently: true });
      const oCtx = overlay.getContext('2d');
      if (sCtx && oCtx) {
        sCtx.drawImage(video, 0, 0, w, h);
        const detected = scanMultipleQrCards(scratch, 8);

        oCtx.clearRect(0, 0, w, h);
        const cur = sessionRef.current;
        const tokenToStudent = new Map(
          (cur?.students || []).map((s) => [s.qr_token, s])
        );

        for (const card of detected) {
          const student = tokenToStudent.get(card.token);
          const color = student ? OPTION_COLORS[card.option] : '#64748b';
          const [tl, tr, br, bl] = card.corners;

          oCtx.strokeStyle = color;
          oCtx.lineWidth = 4;
          oCtx.beginPath();
          oCtx.moveTo(tl.x, tl.y);
          oCtx.lineTo(tr.x, tr.y);
          oCtx.lineTo(br.x, br.y);
          oCtx.lineTo(bl.x, bl.y);
          oCtx.closePath();
          oCtx.stroke();

          // Highlight top edge (chosen answer side)
          const label = student
            ? `#${student.card_number} ${student.name} → ${card.option}`
            : `QR lạ: ${card.token} (${card.option})`;
          oCtx.font = 'bold 14px sans-serif';
          const textW = oCtx.measureText(label).width + 16;
          const bx = Math.max(4, Math.min(w - textW - 4, card.center.x - textW / 2));
          const by = Math.max(4, Math.min(tl.y, tr.y, br.y, bl.y) - 30);

          oCtx.fillStyle = color;
          oCtx.beginPath();
          oCtx.roundRect(bx, by, textW, 24, 6);
          oCtx.fill();

          oCtx.fillStyle = '#ffffff';
          oCtx.fillText(label, bx + 8, by + 17);
        }

        if (detected.length > 0) {
          void submitDetectedCards(detected);
        }
      }

      timerId = window.setTimeout(scanFrame, 160);
    };

    timerId = window.setTimeout(scanFrame, 100);
    return () => {
      running = false;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [cameraActive, submitDetectedCards]);

  // Photo upload / native camera capture fallback
  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const scale = Math.min(1, 1280 / img.width);
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const detected = scanMultipleQrCards(canvas, 12);
        if (detected.length === 0) {
          setLastScannedBanner('Không phát hiện thấy mã QR nào trong ảnh vừa chụp.');
        } else {
          void submitDetectedCards(detected);
        }
      }
      URL.revokeObjectURL(img.src);
    };
    img.src = URL.createObjectURL(file);
    e.target.value = '';
  };

  const handleStartLive = async () => {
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
    sentMapRef.current.clear();
    const res = await apiFetch<{ session: LiveSession }>(`/api/live/${session.id}/clear-question`, {
      method: 'POST',
      body: JSON.stringify({ questionId: q.id }),
    });
    onSessionChange(res.session);
  };

  const handleManualPick = async (studentId: number, option: AnswerOption) => {
    if (!session) return;
    const q = session.questions[session.current_question_index];
    if (!q) return;
    const res = await apiFetch<{ session: LiveSession }>(`/api/live/${session.id}/scan`, {
      method: 'POST',
      body: JSON.stringify({ questionId: q.id, scans: [{ studentId, option }] }),
    });
    onSessionChange(res.session);
  };

  if (!session) {
    return (
      <div className="max-w-lg mx-auto bg-white rounded-3xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-indigo-100 text-indigo-700 flex items-center justify-center">
            <Camera className="w-6 h-6" />
          </div>
          <div>
            <h2 className="font-extrabold text-lg text-slate-900">Bắt đầu phiên quét trên điện thoại</h2>
            <p className="text-xs text-slate-500">
              Chọn lớp học và bộ câu hỏi (hoặc mở sẵn trên máy tính để đồng bộ tự động)
            </p>
          </div>
        </div>

        <div className="space-y-3">
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Chọn lớp học</label>
            <select
              value={selectedClassId}
              onChange={(e) => setSelectedClassId(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {classes.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.student_count ?? 0} HS)
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-slate-600 mb-1">Chọn bộ câu hỏi</label>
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
            onClick={handleStartLive}
            className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            Bắt đầu phiên quét ngay
          </button>
        </div>
      </div>
    );
  }

  const q = session.questions[session.current_question_index];
  const responseByStudent = new Map(session.responses.map((r) => [r.student_id, r]));

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {/* Remote control header */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-bold text-indigo-600 uppercase">
              {session.class_name} • {session.deck_title}
            </div>
            <div className="font-extrabold text-slate-900 text-base truncate">
              {q
                ? `Câu ${session.current_question_index + 1}/${session.questions.length}: ${q.prompt}`
                : 'Bộ câu hỏi chưa có câu nào'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSoundOn(!soundOn)}
            className="p-2 rounded-xl bg-slate-100 text-slate-700 shrink-0 cursor-pointer"
            title={soundOn ? 'Tắt âm báo' : 'Bật âm báo'}
          >
            {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={session.current_question_index <= 0}
            onClick={() =>
              updateState({
                currentQuestionIndex: session.current_question_index - 1,
                showCorrect: false,
              })
            }
            className="px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 disabled:opacity-40 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer"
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
            className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-40 text-white text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            Câu tiếp <ChevronRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => updateState({ showCorrect: !session.show_correct })}
            className={`px-3 py-2 rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer ${
              session.show_correct
                ? 'bg-emerald-600 text-white'
                : 'bg-emerald-50 text-emerald-800 border border-emerald-200'
            }`}
          >
            {session.show_correct ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            {session.show_correct ? 'Ẩn đáp án' : 'Hiện đáp án'}
          </button>

          <button
            type="button"
            onClick={handleClearCurrent}
            className="px-3 py-2 rounded-xl bg-rose-50 text-rose-700 border border-rose-200 text-xs font-bold flex items-center gap-1 cursor-pointer ml-auto"
          >
            <RotateCcw className="w-3.5 h-3.5" /> Quét lại câu này
          </button>
        </div>
      </div>

      {/* Camera viewfinder */}
      <div className="bg-slate-950 rounded-3xl overflow-hidden shadow-xl border border-slate-800 relative">
        <div className="relative aspect-[4/3] w-full bg-slate-900 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
          />
          <canvas
            ref={overlayCanvasRef}
            className={`absolute inset-0 w-full h-full object-cover pointer-events-none ${
              cameraActive ? 'block' : 'hidden'
            }`}
          />

          {!cameraActive && (
            <div className="p-6 text-center space-y-4 max-w-sm">
              <div className="w-16 h-16 rounded-full bg-indigo-500/20 text-indigo-400 flex items-center justify-center mx-auto">
                <Camera className="w-8 h-8" />
              </div>
              <p className="text-slate-300 text-sm">
                Bật camera để quét thẻ QR của cả lớp. Camera sẽ tự nhận diện đáp án{' '}
                <b className="text-white">A, B, C, D</b> theo chiều xoay của từng thẻ.
              </p>
              {cameraError && (
                <div className="p-3 rounded-xl bg-rose-950/80 border border-rose-700 text-rose-200 text-xs text-left">
                  {cameraError}
                </div>
              )}
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => startCamera(facingMode)}
                  className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  Mở Camera quét ngay
                </button>
                <label className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer">
                  <Upload className="w-4 h-4" />
                  Chụp ảnh / Tải ảnh thẻ QR
                  <input
                    type="file"
                    accept="image/*"
                    capture="environment"
                    onChange={handlePhotoCapture}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {cameraActive && (
            <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none">
              <span className="px-3 py-1 rounded-full bg-black/60 backdrop-blur text-white text-xs font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                Đang quét ({session.responses.length}/{session.students.length} HS)
              </span>
              <div className="flex gap-2 pointer-events-auto">
                <button
                  type="button"
                  onClick={() => {
                    const next = facingMode === 'environment' ? 'user' : 'environment';
                    setFacingMode(next);
                    startCamera(next);
                  }}
                  className="p-2 rounded-full bg-black/60 text-white hover:bg-black/80 cursor-pointer"
                  title="Đổi camera trước/sau"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="p-2 rounded-full bg-rose-600/90 text-white hover:bg-rose-600 cursor-pointer"
                  title="Tắt camera"
                >
                  <CameraOff className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </div>

        {lastScannedBanner && (
          <div className="bg-emerald-600 text-white px-4 py-2 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">Đã ghi nhận: {lastScannedBanner}</span>
          </div>
        )}
      </div>

      {/* Live scanned student roster */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
        <div className="flex items-center justify-between mb-3">
          <h3 className="font-bold text-slate-900 text-sm">
            Trạng thái học sinh ({session.responses.length}/{session.students.length} đã trả lời)
          </h3>
          <span className="text-[11px] text-slate-400">Chạm A/B/C/D nếu muốn chỉnh tay</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          {session.students.map((st) => {
            const resp = responseByStudent.get(st.id);
            return (
              <div
                key={st.id}
                className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 ${
                  resp ? 'bg-emerald-50/60 border-emerald-200' : 'bg-slate-50 border-slate-200'
                }`}
              >
                <div className="min-w-0 flex items-center gap-2">
                  <span className="px-1.5 py-0.5 rounded bg-slate-200 text-slate-800 text-[11px] font-extrabold">
                    #{st.card_number}
                  </span>
                  <span className="text-xs font-bold text-slate-800 truncate">{st.name}</span>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {(['A', 'B', 'C', 'D'] as AnswerOption[]).map((opt) => {
                    const selected = resp?.selected_option === opt;
                    return (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => handleManualPick(st.id, opt)}
                        className={`w-6 h-6 rounded-md text-[11px] font-extrabold transition cursor-pointer ${
                          selected
                            ? 'text-white shadow-sm'
                            : 'bg-white border border-slate-200 text-slate-400 hover:text-slate-700'
                        }`}
                        style={selected ? { backgroundColor: OPTION_COLORS[opt] } : undefined}
                      >
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
