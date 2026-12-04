import { useCallback, useEffect, useState } from 'react';
import {
  QrCode,
  MonitorPlay,
  Camera,
  Users,
  BookOpen,
  BarChart2,
  LogOut,
  Smartphone,
} from 'lucide-react';
import { apiFetch, setStoredToken, useLiveWebSocket } from './api';
import type { LiveSession, Teacher } from './types';
import { AuthScreen } from './components/AuthScreen';
import { ClassesManager } from './components/ClassesManager';
import { DecksEditor } from './components/DecksEditor';
import { LiveProjector, PhonePairModal } from './components/LiveProjector';
import { PhoneScanner } from './components/PhoneScanner';
import { ReportsView } from './components/ReportsView';

type TabKey = 'live' | 'scanner' | 'classes' | 'decks' | 'reports';

export function App() {
  const [teacher, setTeacher] = useState<Teacher | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [tab, setTab] = useState<TabKey>(() =>
    typeof window !== 'undefined' && window.innerWidth < 768 ? 'scanner' : 'live'
  );
  const [liveSession, setLiveSession] = useState<LiveSession | null>(null);
  const [showPairModal, setShowPairModal] = useState(false);

  const loadActiveSession = useCallback(async () => {
    try {
      const res = await apiFetch<{ session: LiveSession | null }>('/api/live/active');
      setLiveSession(res.session);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('pair')) {
      // Let AuthScreen handle the pairing code login
      setCheckingAuth(false);
      return;
    }

    apiFetch<{ teacher: Teacher; token?: string }>('/api/auth/me')
      .then((res) => {
        if (res.token) setStoredToken(res.token);
        setTeacher(res.teacher);
        void loadActiveSession();
      })
      .catch(() => {
        setTeacher(null);
      })
      .finally(() => {
        setCheckingAuth(false);
      });
  }, [loadActiveSession]);

  useLiveWebSocket(Boolean(teacher), (updated) => {
    setLiveSession(updated);
  });

  const handleAuthSuccess = useCallback(
    (t: Teacher, redirectScanner?: boolean) => {
      setTeacher(t);
      if (redirectScanner || window.innerWidth < 768) {
        setTab('scanner');
      }
      void loadActiveSession();
    },
    [loadActiveSession]
  );

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setStoredToken(null);
    setTeacher(null);
    setLiveSession(null);
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm font-semibold">
        Đang khởi tạo Fliker QR...
      </div>
    );
  }

  if (!teacher) {
    return <AuthScreen onSuccess={handleAuthSuccess} />;
  }

  const navItems: Array<{ key: TabKey; label: string; shortLabel: string; icon: typeof MonitorPlay }> = [
    { key: 'live', label: 'Trình chiếu Live', shortLabel: 'Trình chiếu', icon: MonitorPlay },
    { key: 'scanner', label: 'Quét QR (ĐT)', shortLabel: 'Quét QR', icon: Camera },
    { key: 'classes', label: 'Lớp & Thẻ QR', shortLabel: 'Thẻ QR', icon: Users },
    { key: 'decks', label: 'Câu hỏi & Đáp án', shortLabel: 'Câu hỏi', icon: BookOpen },
    { key: 'reports', label: 'Báo cáo', shortLabel: 'Báo cáo', icon: BarChart2 },
  ];

  return (
    <div className="min-h-screen bg-slate-100/80 pb-20 md:pb-8">
      {/* Top Navbar */}
      <header className="no-print sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="w-9 h-9 rounded-xl bg-indigo-600 text-white flex items-center justify-center shadow-sm">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <div className="font-extrabold text-slate-900 leading-none">Fliker QR</div>
              <div className="text-[11px] text-slate-500 font-medium mt-0.5">
                GV: {teacher.display_name}
              </div>
            </div>
          </div>

          <nav className="hidden md:flex items-center gap-1 bg-slate-100 p-1 rounded-xl">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setTab(item.key)}
                  className={`px-3 py-2 rounded-lg text-xs font-bold whitespace-nowrap flex items-center gap-1.5 transition cursor-pointer ${
                    active
                      ? 'bg-white text-indigo-700 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {item.label}
                  {item.key === 'live' && liveSession && (
                    <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowPairModal(true)}
              className="px-3 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            >
              <Smartphone className="w-4 h-4" />
              <span className="hidden sm:inline">Đăng nhập ĐT</span>
            </button>
            <button
              type="button"
              onClick={handleLogout}
              className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 hover:text-rose-600 cursor-pointer"
              title="Đăng xuất"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 py-6">
        {tab === 'live' && (
          <LiveProjector
            session={liveSession}
            onSessionChange={setLiveSession}
            onGoToScanner={() => setTab('scanner')}
          />
        )}
        {tab === 'scanner' && (
          <PhoneScanner session={liveSession} onSessionChange={setLiveSession} />
        )}
        {tab === 'classes' && <ClassesManager />}
        {tab === 'decks' && <DecksEditor />}
        {tab === 'reports' && <ReportsView />}
      </main>

      {/* Mobile Bottom Nav */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200 grid grid-cols-5 px-1 py-1.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold gap-0.5 ${
                active ? 'text-indigo-700 bg-indigo-50' : 'text-slate-500'
              }`}
            >
              <Icon className="w-4 h-4" />
              {item.shortLabel}
            </button>
          );
        })}
      </nav>

      {showPairModal && <PhonePairModal onClose={() => setShowPairModal(false)} />}
    </div>
  );
}

export default App;
