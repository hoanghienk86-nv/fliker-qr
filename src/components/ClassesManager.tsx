import { useEffect, useState } from 'react';
import {
  Users,
  Plus,
  Trash2,
  Printer,
  RotateCw,
  Edit3,
  RefreshCw,
  UserPlus,
  Check,
  X,
  Eye,
} from 'lucide-react';
import { apiFetch } from '../api';
import type { ClassItem, Student } from '../types';
import { QrStudentCard } from './QrStudentCard';

export function ClassesManager() {
  const [classes, setClasses] = useState<ClassItem[]>([]);
  const [selectedClassId, setSelectedClassId] = useState<number | null>(null);
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);

  // Create class form
  const [newClassName, setNewClassName] = useState('');
  const [newClassGrade, setNewClassGrade] = useState('');

  // Add student(s)
  const [singleName, setSingleName] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkNames, setBulkNames] = useState('');

  // Edit student
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editName, setEditName] = useState('');
  const [editCardNo, setEditCardNo] = useState(1);

  // Preview card modal & rotation test
  const [previewStudent, setPreviewStudent] = useState<Student | null>(null);
  const [previewRotation, setPreviewRotation] = useState<number>(0);

  // Print all mode
  const [printMode, setPrintMode] = useState(false);

  const loadClasses = async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ classes: ClassItem[] }>('/api/classes');
      setClasses(res.classes);
      if (res.classes.length > 0 && !selectedClassId) {
        setSelectedClassId(res.classes[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  const loadStudents = async (classId: number) => {
    const res = await apiFetch<{ classItem: ClassItem; students: Student[] }>(
      `/api/classes/${classId}/students`
    );
    setStudents(res.students);
  };

  useEffect(() => {
    loadClasses();
  }, []);

  useEffect(() => {
    if (selectedClassId) {
      loadStudents(selectedClassId);
    } else {
      setStudents([]);
    }
  }, [selectedClassId]);

  const activeClass = classes.find((c) => c.id === selectedClassId) || null;

  const handleCreateClass = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClassName.trim()) return;
    const res = await apiFetch<{ classItem: ClassItem }>('/api/classes', {
      method: 'POST',
      body: JSON.stringify({ name: newClassName.trim(), grade: newClassGrade.trim() }),
    });
    setNewClassName('');
    setNewClassGrade('');
    await loadClasses();
    setSelectedClassId(res.classItem.id);
  };

  const handleDeleteClass = async (id: number) => {
    if (!confirm('Xóa lớp học này và toàn bộ danh sách thẻ QR của lớp?')) return;
    await apiFetch(`/api/classes/${id}`, { method: 'DELETE' });
    const next = classes.filter((c) => c.id !== id);
    setClasses(next);
    setSelectedClassId(next[0]?.id ?? null);
  };

  const handleAddStudents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedClassId) return;
    const payload = bulkMode
      ? {
          names: bulkNames
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
        }
      : { name: singleName.trim() };

    await apiFetch(`/api/classes/${selectedClassId}/students`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setSingleName('');
    setBulkNames('');
    setBulkMode(false);
    await loadStudents(selectedClassId);
    await loadClasses();
  };

  const handleSaveStudent = async (studentId: number) => {
    await apiFetch(`/api/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify({ name: editName, cardNumber: editCardNo }),
    });
    setEditingId(null);
    if (selectedClassId) await loadStudents(selectedClassId);
  };

  const handleRegenerateQr = async (studentId: number) => {
    await apiFetch(`/api/students/${studentId}`, {
      method: 'PUT',
      body: JSON.stringify({ regenerateQr: true }),
    });
    if (selectedClassId) await loadStudents(selectedClassId);
  };

  const handleDeleteStudent = async (studentId: number) => {
    await apiFetch(`/api/students/${studentId}`, { method: 'DELETE' });
    if (selectedClassId) {
      await loadStudents(selectedClassId);
      await loadClasses();
    }
  };

  const handlePrintAll = () => {
    setPrintMode(true);
    setTimeout(() => {
      window.print();
    }, 300);
  };

  if (printMode && activeClass) {
    return (
      <div className="bg-white min-h-screen p-4">
        <div className="no-print mb-6 flex items-center justify-between bg-indigo-50 border border-indigo-200 p-4 rounded-2xl">
          <div>
            <h2 className="font-bold text-indigo-950 text-lg">
              Bản in thẻ QR — {activeClass.name} ({students.length} học sinh)
            </h2>
            <p className="text-sm text-indigo-700">
              Hướng dẫn học sinh: Muốn chọn đáp án nào (A, B, C, D), hãy xoay cạnh có chữ cái đó lên
              phía trên rồi giơ về phía camera của giáo viên.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => window.print()}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold text-sm flex items-center gap-2 cursor-pointer"
            >
              <Printer className="w-4 h-4" />
              In / Lưu PDF
            </button>
            <button
              onClick={() => setPrintMode(false)}
              className="px-4 py-2 rounded-xl bg-white border border-slate-300 text-slate-700 font-semibold text-sm cursor-pointer"
            >
              Quay lại
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 justify-items-center">
          {students.map((st) => (
            <QrStudentCard
              key={st.id}
              studentName={st.name}
              cardNumber={st.card_number}
              className={activeClass.name}
              qrToken={st.qr_token}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
      {/* Left: Classes sidebar */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm">
          <h2 className="font-bold text-slate-900 flex items-center gap-2 mb-3">
            <Users className="w-5 h-5 text-indigo-600" />
            Danh sách Lớp học
          </h2>

          <form onSubmit={handleCreateClass} className="space-y-2 mb-4">
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="Tên lớp (VD: Lớp 7B)"
                value={newClassName}
                onChange={(e) => setNewClassName(e.target.value)}
                className="flex-1 px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-indigo-500 outline-none"
              />
              <input
                type="text"
                placeholder="Khối"
                value={newClassGrade}
                onChange={(e) => setNewClassGrade(e.target.value)}
                className="w-20 px-3 py-2 rounded-xl border border-slate-300 text-sm focus:border-indigo-500 outline-none"
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm flex items-center justify-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Tạo lớp mới
            </button>
          </form>

          {loading ? (
            <p className="text-sm text-slate-400 py-4 text-center">Đang tải...</p>
          ) : classes.length === 0 ? (
            <p className="text-sm text-slate-400 py-4 text-center">Chưa có lớp học nào.</p>
          ) : (
            <div className="space-y-2">
              {classes.map((cls) => (
                <div
                  key={cls.id}
                  onClick={() => setSelectedClassId(cls.id)}
                  className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition ${
                    cls.id === selectedClassId
                      ? 'bg-indigo-50 border-indigo-300 text-indigo-950'
                      : 'bg-slate-50/70 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <div>
                    <div className="font-bold text-sm">{cls.name}</div>
                    <div className="text-xs text-slate-500">
                      {cls.grade ? `${cls.grade} • ` : ''}
                      {cls.student_count ?? 0} học sinh
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteClass(cls.id);
                    }}
                    className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg"
                    title="Xóa lớp"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Instruction card */}
        <div className="bg-gradient-to-br from-indigo-600 to-violet-700 rounded-2xl p-4 text-white shadow-sm">
          <h3 className="font-bold text-sm mb-1.5">Cách hoạt động thẻ QR xoay 4 chiều</h3>
          <ul className="text-xs text-indigo-100 space-y-1.5 list-disc pl-4">
            <li>Mỗi học sinh có một mã QR định danh riêng kèm số thẻ (#1, #2...).</li>
            <li>4 cạnh xung quanh mã QR in chữ cái <b>A, B, C, D</b> theo 4 hướng xoay.</li>
            <li>
              Học sinh chọn đáp án nào chỉ cần <b>xoay cạnh có chữ đó lên trên</b> rồi giơ lên.
            </li>
            <li>Camera điện thoại của giáo viên quét cùng lúc nhiều thẻ và tự nhận biết hướng xoay!</li>
          </ul>
        </div>
      </div>

      {/* Right: Students & QR cards */}
      <div className="lg:col-span-8">
        {!activeClass ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
            Chọn hoặc tạo một lớp học ở bên trái để quản lý học sinh và tạo thẻ QR.
          </div>
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-xl font-extrabold text-slate-900">{activeClass.name}</h2>
                <p className="text-sm text-slate-500">
                  {students.length} học sinh • Mỗi em có 1 thẻ QR riêng không trùng lặp
                </p>
              </div>
              <button
                type="button"
                disabled={students.length === 0}
                onClick={handlePrintAll}
                className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-bold text-sm flex items-center gap-2 shadow-sm cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                In tất cả thẻ QR (A4)
              </button>
            </div>

            {/* Add student form */}
            <form onSubmit={handleAddStudents} className="bg-slate-50 p-4 rounded-2xl space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                  <UserPlus className="w-4 h-4 text-indigo-600" />
                  Thêm học sinh & tự tạo mã QR
                </span>
                <button
                  type="button"
                  onClick={() => setBulkMode(!bulkMode)}
                  className="text-xs font-semibold text-indigo-600 hover:underline cursor-pointer"
                >
                  {bulkMode ? 'Nhập từng em' : 'Nhập nhanh nhiều em (dán danh sách)'}
                </button>
              </div>

              {bulkMode ? (
                <div className="space-y-2">
                  <textarea
                    rows={4}
                    placeholder={'Mỗi dòng 1 họ tên học sinh, ví dụ:\nNguyễn Văn An\nTrần Thị Bình\nLê Hoàng Cường'}
                    value={bulkNames}
                    onChange={(e) => setBulkNames(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:border-indigo-500 outline-none"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm cursor-pointer"
                  >
                    Thêm danh sách & Tạo QR
                  </button>
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Nhập họ tên học sinh..."
                    value={singleName}
                    onChange={(e) => setSingleName(e.target.value)}
                    className="flex-1 px-3.5 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:border-indigo-500 outline-none"
                  />
                  <button
                    type="submit"
                    className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm cursor-pointer"
                  >
                    Thêm học sinh
                  </button>
                </div>
              )}
            </form>

            {/* Student cards grid */}
            {students.length === 0 ? (
              <div className="text-center py-10 text-slate-400 text-sm">
                Lớp chưa có học sinh nào. Hãy thêm học sinh ở trên để tạo mã QR.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {students.map((st) => (
                  <div
                    key={st.id}
                    className="border border-slate-200 rounded-2xl p-3.5 flex items-center justify-between gap-3 hover:border-indigo-200 transition bg-white"
                  >
                    <div className="min-w-0 flex-1">
                      {editingId === st.id ? (
                        <div className="space-y-2">
                          <div className="flex gap-2">
                            <input
                              type="number"
                              min={1}
                              value={editCardNo}
                              onChange={(e) => setEditCardNo(Number(e.target.value))}
                              className="w-16 px-2 py-1 rounded-lg border border-slate-300 text-sm"
                            />
                            <input
                              type="text"
                              value={editName}
                              onChange={(e) => setEditName(e.target.value)}
                              className="flex-1 px-2 py-1 rounded-lg border border-slate-300 text-sm"
                            />
                          </div>
                          <div className="flex gap-1.5">
                            <button
                              type="button"
                              onClick={() => handleSaveStudent(st.id)}
                              className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Lưu
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingId(null)}
                              className="px-2.5 py-1 rounded-lg bg-slate-200 text-slate-700 text-xs font-semibold flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Hủy
                            </button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 text-xs font-extrabold">
                              #{st.card_number}
                            </span>
                            <span className="font-bold text-slate-900 truncate">{st.name}</span>
                          </div>
                          <div className="text-xs font-mono text-slate-400 mt-1">
                            Mã QR: {st.qr_token}
                          </div>
                        </>
                      )}
                    </div>

                    {editingId !== st.id && (
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewStudent(st);
                            setPreviewRotation(0);
                          }}
                          className="p-2 rounded-xl bg-indigo-50 text-indigo-700 hover:bg-indigo-100 cursor-pointer"
                          title="Xem thẻ QR & xoay thử"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(st.id);
                            setEditName(st.name);
                            setEditCardNo(st.card_number);
                          }}
                          className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Sửa tên / số thẻ"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleRegenerateQr(st.id)}
                          className="p-2 rounded-xl text-slate-500 hover:bg-slate-100 cursor-pointer"
                          title="Đổi mã QR mới"
                        >
                          <RefreshCw className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteStudent(st.id)}
                          className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                          title="Xóa học sinh"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Card Preview & Rotation Tester Modal */}
      {previewStudent && activeClass && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-5">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-extrabold text-lg text-slate-900">
                  Thẻ QR của {previewStudent.name}
                </h3>
                <p className="text-xs text-slate-500">
                  Thử xoay thẻ để xem học sinh chọn A, B, C, D như thế nào
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewStudent(null)}
                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex justify-center items-center py-10 min-h-[300px] bg-slate-100 rounded-2xl overflow-hidden">
              <QrStudentCard
                studentName={previewStudent.name}
                cardNumber={previewStudent.card_number}
                className={activeClass.name}
                qrToken={previewStudent.qr_token}
                compact
                rotationDeg={previewRotation}
              />
            </div>

            <div className="space-y-2">
              <div className="text-xs font-semibold text-slate-600 text-center">
                Xoay thử chiều giơ đáp án (hướng chữ đang quay lên trên):
              </div>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { label: 'Chọn A', deg: 0, color: 'bg-indigo-600' },
                  { label: 'Chọn B', deg: -90, color: 'bg-emerald-600' },
                  { label: 'Chọn C', deg: 180, color: 'bg-amber-600' },
                  { label: 'Chọn D', deg: 90, color: 'bg-rose-600' },
                ].map((btn) => (
                  <button
                    key={btn.label}
                    type="button"
                    onClick={() => setPreviewRotation(btn.deg)}
                    className={`py-2 rounded-xl text-xs font-bold text-white flex items-center justify-center gap-1 cursor-pointer transition ${
                      previewRotation === btn.deg
                        ? `${btn.color} ring-2 ring-offset-2 ring-slate-400`
                        : 'bg-slate-700 hover:bg-slate-800'
                    }`}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    {btn.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
