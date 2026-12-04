import { useEffect, useState } from 'react';
import { QrCode, Smartphone, LogIn, UserPlus, Sparkles } from 'lucide-react';
import { apiFetch, setStoredToken } from '../api';
import type { Teacher } from '../types';

interface AuthScreenProps {
  onSuccess: (teacher: Teacher, redirectScanner?: boolean) => void;
}

export function AuthScreen({ onSuccess }: AuthScreenProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Auto-login if URL contains ?pair=<code> (from phone scanning laptop's pairing QR)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const pairCode = params.get('pair');
    if (!pairCode) return;

    setLoading(true);
    apiFetch<{ token: string; teacher: Teacher }>('/api/auth/pair-login', {
      method: 'POST',
      body: JSON.stringify({ code: pairCode }),
    })
      .then((res) => {
        setStoredToken(res.token);
        // Clean query param from URL
        const cleanUrl = window.location.pathname;
        window.history.replaceState({}, '', cleanUrl);
        onSuccess(res.teacher, true);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Không thể ghép nối điện thoại.');
      })
      .finally(() => setLoading(false));
  }, [onSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register';
      const body =
        mode === 'login' ? { username, password } : { username, password, displayName };
      const res = await apiFetch<{ token: string; teacher: Teacher }>(endpoint, {
        method: 'POST',
        body: JSON.stringify(body),
      });
      setStoredToken(res.token);
      onSuccess(res.teacher);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Đăng nhập thất bại.');
    } finally {
      setLoading(false);
    }
  };

  const handleDemoFill = async () => {
    setError('');
    setLoading(true);
    try {
      const res = await apiFetch<{ token: string; teacher: Teacher }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username: 'giaovien', password: '123456' }),
      });
      setStoredToken(res.token);
      onSuccess(res.teacher);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đăng nhập tài khoản mẫu.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-indigo-950 via-slate-900 to-indigo-900 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl overflow-hidden border border-white/10">
        <div className="bg-gradient-to-r from-indigo-600 to-violet-600 p-6 text-white">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-white/20 backdrop-blur flex items-center justify-center">
              <QrCode className="w-7 h-7" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">Fliker QR</h1>
              <p className="text-indigo-100 text-sm">
                Quét thẻ QR xoay 4 chiều A • B • C • D trong lớp học
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="flex rounded-xl bg-slate-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'login' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Đăng nhập Giáo viên
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError('');
              }}
              className={`flex-1 py-2 text-sm font-semibold rounded-lg transition ${
                mode === 'register' ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600'
              }`}
            >
              Tạo tài khoản mới
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                  Tên hiển thị giáo viên
                </label>
                <input
                  type="text"
                  required
                  placeholder="Ví dụ: Thầy Tuấn / Cô Lan"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                Tên đăng nhập
              </label>
              <input
                type="text"
                required
                placeholder="giaovien"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 uppercase mb-1">
                Mật khẩu
              </label>
              <input
                type="password"
                required
                placeholder="••••••"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 outline-none text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-60 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 transition cursor-pointer"
            >
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : <UserPlus className="w-4 h-4" />}
              {loading
                ? 'Đang xử lý...'
                : mode === 'login'
                ? 'Đăng nhập ngay'
                : 'Đăng ký & Bắt đầu'}
            </button>
          </form>

          <div className="mt-5 pt-5 border-t border-slate-100 space-y-3">
            <button
              type="button"
              onClick={handleDemoFill}
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 font-semibold text-sm flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-600" />
              Dùng thử nhanh tài khoản mẫu (giaovien / 123456)
            </button>

            <div className="flex items-start gap-2 text-xs text-slate-500 bg-slate-50 p-3 rounded-xl">
              <Smartphone className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
              <span>
                Mẹo: Giáo viên có thể đăng nhập trên máy tính để soạn câu hỏi, rồi quét mã liên kết
                để mở trình quét trực tiếp trên điện thoại!
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
