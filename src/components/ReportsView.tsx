import { useEffect, useState } from 'react';
import { BarChart2, Download, CheckCircle2, XCircle } from 'lucide-react';
import { apiFetch } from '../api';

interface HistoryItem {
  id: number;
  class_name: string;
  deck_title: string;
  started_at: string;
  is_active: number;
  response_count: number;
}

interface ReportDetail {
  session: {
    id: number;
    class_name: string;
    deck_title: string;
    started_at: string;
  };
  students: Array<{ id: number; card_number: number; name: string }>;
  questions: Array<{ id: number; order_index: number; prompt: string; correct_option: string }>;
  responses: Array<{
    question_id: number;
    student_id: number;
    selected_option: string;
    is_correct: number;
  }>;
}

export function ReportsView() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [report, setReport] = useState<ReportDetail | null>(null);

  useEffect(() => {
    apiFetch<{ sessions: HistoryItem[] }>('/api/live/history').then((res) => {
      setHistory(res.sessions);
      if (res.sessions[0]) setSelectedId(res.sessions[0].id);
    });
  }, []);

  useEffect(() => {
    if (!selectedId) {
      setReport(null);
      return;
    }
    apiFetch<ReportDetail>(`/api/live/${selectedId}/report`).then(setReport);
  }, [selectedId]);

  const exportCsv = () => {
    if (!report) return;
    const respMap = new Map(
      report.responses.map((r) => [`${r.student_id}:${r.question_id}`, r])
    );
    const headers = [
      'STT Thẻ',
      'Họ tên học sinh',
      ...report.questions.map((_q, i) => `Câu ${i + 1}`),
      'Tổng đúng',
    ];
    const rows = report.students.map((st) => {
      let correctCount = 0;
      const cells = report.questions.map((q) => {
        const r = respMap.get(`${st.id}:${q.id}`);
        if (!r) return '';
        if (r.is_correct) correctCount++;
        return `${r.selected_option}${q.correct_option ? (r.is_correct ? ' (Đúng)' : ' (Sai)') : ''}`;
      });
      return [st.card_number, st.name, ...cells, `${correctCount}/${report.questions.length}`];
    });

    const csv = [headers, ...rows]
      .map((line) => line.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(','))
      .join('\n');

    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bao-cao-fliker-${report.session.id}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      <div className="lg:col-span-4 bg-white rounded-2xl border border-slate-200 p-4 shadow-sm space-y-3">
        <h2 className="font-bold text-slate-900 flex items-center gap-2">
          <BarChart2 className="w-5 h-5 text-indigo-600" />
          Lịch sử các phiên đã quét
        </h2>
        {history.length === 0 ? (
          <p className="text-sm text-slate-400 py-6 text-center">Chưa có phiên quét nào.</p>
        ) : (
          <div className="space-y-2">
            {history.map((h) => (
              <div
                key={h.id}
                onClick={() => setSelectedId(h.id)}
                className={`p-3 rounded-xl border cursor-pointer transition ${
                  h.id === selectedId
                    ? 'bg-indigo-50 border-indigo-300'
                    : 'bg-slate-50 border-slate-200 hover:bg-slate-100'
                }`}
              >
                <div className="font-bold text-sm text-slate-900">{h.deck_title}</div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {h.class_name} • {h.response_count} lượt quét
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="lg:col-span-8 bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
        {!report ? (
          <div className="text-center text-slate-400 py-12 text-sm">
            Chọn một phiên ở bên trái để xem bảng thống kê chi tiết.
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h3 className="text-lg font-extrabold text-slate-900">
                  {report.session.deck_title}
                </h3>
                <p className="text-xs text-slate-500">Lớp: {report.session.class_name}</p>
              </div>
              <button
                type="button"
                onClick={exportCsv}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4" />
                Xuất file Excel (CSV)
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs text-slate-600">
                    <th className="p-2.5">Thẻ</th>
                    <th className="p-2.5">Học sinh</th>
                    {report.questions.map((q, idx) => (
                      <th key={q.id} className="p-2.5 text-center" title={q.prompt}>
                        Câu {idx + 1}
                        {q.correct_option ? (
                          <span className="block text-[10px] text-emerald-600">
                            ({q.correct_option})
                          </span>
                        ) : null}
                      </th>
                    ))}
                    <th className="p-2.5 text-right">Điểm đúng</th>
                  </tr>
                </thead>
                <tbody>
                  {report.students.map((st) => {
                    let rightCount = 0;
                    const gradable = report.questions.filter((q) => q.correct_option !== '').length;
                    return (
                      <tr key={st.id} className="border-b border-slate-100 hover:bg-slate-50/70">
                        <td className="p-2.5 font-bold text-slate-500">#{st.card_number}</td>
                        <td className="p-2.5 font-semibold text-slate-900">{st.name}</td>
                        {report.questions.map((q) => {
                          const r = report.responses.find(
                            (x) => x.student_id === st.id && x.question_id === q.id
                          );
                          if (r?.is_correct) rightCount++;
                          return (
                            <td key={q.id} className="p-2.5 text-center">
                              {!r ? (
                                <span className="text-slate-300">—</span>
                              ) : q.correct_option === '' ? (
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-bold">
                                  {r.selected_option}
                                </span>
                              ) : r.is_correct ? (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-bold">
                                  {r.selected_option}
                                  <CheckCircle2 className="w-3 h-3" />
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded bg-rose-100 text-rose-800 text-xs font-bold">
                                  {r.selected_option}
                                  <XCircle className="w-3 h-3" />
                                </span>
                              )}
                            </td>
                          );
                        })}
                        <td className="p-2.5 text-right font-extrabold text-indigo-700">
                          {gradable > 0 ? `${rightCount}/${gradable}` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
