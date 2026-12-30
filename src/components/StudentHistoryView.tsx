import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  CloudCheck,
  CloudOff,
  Eye,
  History,
  Home,
  Loader2,
  RotateCcw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { BRAND_NAME } from '../config/sheetConfig';
import { lookupStudentSubmissionsFromSheet } from '../services/sheetApi';
import {
  deleteStudentHistoryEntry,
  loadStudentHistoryEntries,
} from '../services/studentHistoryStorage';
import type { StudentHistoryEntry, SubmissionRecord } from '../types/exam';
import { formatDuration, formatScore } from '../utils/mathFormat';
import { ColorfulBrandName, MathBrandMark, TeacherContact } from './MathBrandMark';
import { MathText } from './MathText';

interface StudentHistoryViewProps {
  onGoHome: () => void;
  onReviewLocalEntry: (entry: StudentHistoryEntry) => void;
  onRetakeLocalEntry: (entry: StudentHistoryEntry) => void;
}

const STUDENT_PROFILE_KEY = 'tb_ct_student_profile_v1';

function formatDateTime(iso: string): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function normalizeText(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function StudentHistoryView({
  onGoHome,
  onReviewLocalEntry,
  onRetakeLocalEntry,
}: StudentHistoryViewProps) {
  const [activeTab, setActiveTab] = useState<'local' | 'online'>('local');

  // Local saved attempts (IndexedDB with full exam snapshot + images)
  const [localEntries, setLocalEntries] = useState<StudentHistoryEntry[]>([]);
  const [loadingLocal, setLoadingLocal] = useState(true);
  const [localFilter, setLocalFilter] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Online lookup (Google Sheet filtered strictly by Name + Class)
  const [lookupName, setLookupName] = useState('');
  const [lookupClass, setLookupClass] = useState('');
  const [searchingOnline, setSearchingOnline] = useState(false);
  const [onlineSearched, setOnlineSearched] = useState(false);
  const [onlineError, setOnlineError] = useState('');
  const [onlineResults, setOnlineResults] = useState<SubmissionRecord[]>([]);
  const [detailModalRecord, setDetailModalRecord] = useState<SubmissionRecord | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STUDENT_PROFILE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { fullName?: string; className?: string };
        if (parsed.fullName) setLookupName(parsed.fullName);
        if (parsed.className) setLookupClass(parsed.className);
      }
    } catch {
      // Ignore
    }

    let cancelled = false;
    void loadStudentHistoryEntries().then((list) => {
      if (!cancelled) {
        setLocalEntries(list);
        setLoadingLocal(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const filteredLocalEntries = useMemo(() => {
    const q = normalizeText(localFilter);
    if (!q) return localEntries;
    return localEntries.filter((entry) => {
      const hay = normalizeText(
        `${entry.student.fullName} ${entry.student.className} ${entry.student.grade} ${entry.student.examCode}`
      );
      return hay.includes(q);
    });
  }, [localEntries, localFilter]);

  const handleDeleteLocal = async (id: string) => {
    await deleteStudentHistoryEntry(id);
    setLocalEntries((prev) => prev.filter((e) => e.id !== id));
    setConfirmDeleteId(null);
  };

  const handleSearchOnline = async (e: React.FormEvent) => {
    e.preventDefault();
    setOnlineError('');
    setOnlineSearched(false);
    setSearchingOnline(true);
    const res = await lookupStudentSubmissionsFromSheet(lookupName, lookupClass);
    setSearchingOnline(false);
    setOnlineSearched(true);
    if (!res.ok) {
      setOnlineError(res.message || 'Không thể tra cứu lúc này.');
      setOnlineResults([]);
      return;
    }
    setOnlineResults(res.results);
  };

  // Try matching a Google Sheet row to a local full snapshot so student can review the full exam!
  const findMatchingLocalEntry = (record: SubmissionRecord): StudentHistoryEntry | undefined => {
    const rName = normalizeText(record.hoTen);
    const rClass = normalizeText(record.lop);
    const rCode = normalizeText(record.maDe);
    return localEntries.find(
      (e) =>
        normalizeText(e.student.fullName) === rName &&
        normalizeText(e.student.className) === rClass &&
        normalizeText(e.student.examCode) === rCode &&
        Math.abs(e.score.tongDiem - record.tongDiem) < 0.01
    );
  };

  return (
    <div className="min-h-screen flex flex-col math-grid-bg">
      <header className="bg-white/92 backdrop-blur-md border-b border-sky-200/70 sticky top-0 z-20">
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onGoHome}
            className="flex items-center gap-2.5 text-left min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
          >
            <MathBrandMark size={38} />
            <ColorfulBrandName
              text={BRAND_NAME}
              className="text-base sm:text-lg whitespace-nowrap truncate"
            />
          </button>

          <button
            type="button"
            onClick={onGoHome}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 rounded-xl hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Trang chủ</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-6">
        {/* Hero Card */}
        <section className="bg-white border border-sky-200/70 rounded-3xl overflow-hidden math-card-shadow">
          <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
          <div className="px-6 sm:px-8 py-6 math-hero-band text-white space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium text-sky-100">
              <History className="w-4 h-4" />
              <span>Lịch sử bài làm học sinh</span>
            </div>
            <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Tra cứu điểm & Xem lại bài cũ
            </h1>
            <p className="text-xs sm:text-sm text-sky-50/95 max-w-2xl">
              Xem lại toàn bộ câu hỏi, đáp án chuẩn và các câu đã làm sai ngay cả khi em đã thoát hoặc tải lại trang.
            </p>
          </div>

          <div className="p-4 sm:p-6">
            <div className="flex flex-wrap gap-2 p-1.5 bg-gradient-to-r from-blue-50/90 via-teal-50/80 to-amber-50/80 border border-sky-100 rounded-xl">
              <button
                type="button"
                onClick={() => setActiveTab('local')}
                className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                  activeTab === 'local'
                    ? 'bg-gradient-to-r from-blue-600 to-sky-600 text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.55)]'
                    : 'text-slate-700 hover:bg-white/80'
                }`}
              >
                <History className="w-4 h-4 shrink-0" />
                <span>Bài đã làm trên máy ({localEntries.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('online')}
                className={`flex-1 min-w-[180px] inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg transition-all whitespace-nowrap ${
                  activeTab === 'online'
                    ? 'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-[0_6px_14px_-6px_rgba(13,148,136,0.55)]'
                    : 'text-slate-700 hover:bg-white/80'
                }`}
              >
                <Search className="w-4 h-4 shrink-0" />
                <span>Tra cứu bảng điểm lớp</span>
              </button>
            </div>
          </div>
        </section>

        {/* Tab 1: Full past exams stored on this device */}
        {activeTab === 'local' && (
          <section className="space-y-4">
            {localEntries.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={localFilter}
                  onChange={(e) => setLocalFilter(e.target.value)}
                  placeholder="Lọc nhanh theo họ tên, lớp, khối hoặc mã đề..."
                  className="w-full h-11 pl-10 pr-4 rounded-xl border border-slate-200 bg-white text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            )}

            {loadingLocal ? (
              <div className="rounded-2xl border border-sky-100 bg-white p-10 text-center text-sm text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-sky-600" />
                <span>Đang tải lịch sử bài làm trên máy...</span>
              </div>
            ) : filteredLocalEntries.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-sky-200 bg-white/90 p-10 text-center space-y-3">
                <div className="text-base font-semibold text-slate-800">
                  {localEntries.length === 0
                    ? 'Chưa có bài làm nào được lưu trên thiết bị này.'
                    : 'Không tìm thấy bài làm nào khớp từ khóa.'}
                </div>
                <p className="text-sm text-slate-500 max-w-md mx-auto">
                  {localEntries.length === 0
                    ? 'Nếu em đã làm bài trên điện thoại hoặc máy tính khác, hãy chuyển sang mục "Tra cứu bảng điểm lớp" bên trên để xem điểm và chi tiết câu sai.'
                    : 'Em thử xóa bớt từ khóa tìm kiếm nhé.'}
                </p>
                {localEntries.length === 0 && (
                  <button
                    type="button"
                    onClick={() => setActiveTab('online')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold"
                  >
                    <Search className="w-4 h-4" />
                    <span>Tra cứu trên bảng điểm lớp</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {filteredLocalEntries.map((entry) => {
                  const wrongCount = entry.score.danhSachCauSai.length;
                  return (
                    <article
                      key={entry.id}
                      className="bg-white border border-sky-200/70 rounded-2xl p-5 sm:p-6 shadow-[0_6px_20px_-14px_rgba(2,132,199,0.28)] flex flex-col md:flex-row md:items-center justify-between gap-5"
                    >
                      <div className="space-y-2 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-lg font-bold text-slate-900">
                            {entry.student.examCode}
                          </span>
                          <span className="text-xs font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-md px-2 py-0.5">
                            {entry.student.grade}
                          </span>
                          {entry.syncStatus === 'synced' ? (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                              <CloudCheck className="w-3.5 h-3.5" />
                              Đã nộp giáo viên
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700">
                              <CloudOff className="w-3.5 h-3.5" />
                              Lưu trên máy
                            </span>
                          )}
                        </div>

                        <div className="text-sm text-slate-700 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <strong className="text-slate-900">{entry.student.fullName}</strong>
                          <span className="text-slate-300">·</span>
                          <span>Lớp {entry.student.className}</span>
                          <span className="text-slate-300">·</span>
                          <span className="inline-flex items-center gap-1 text-slate-500">
                            <Clock className="w-3.5 h-3.5" />
                            {formatDuration(entry.elapsedSeconds)}
                          </span>
                          <span className="text-slate-300">·</span>
                          <span className="text-slate-500">{formatDateTime(entry.submittedAt)}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums pt-0.5">
                          <span>
                            P1: <strong className="text-blue-700">{formatScore(entry.score.diemPhan1)}đ</strong> ({entry.score.p1Correct}/{entry.score.p1Total})
                          </span>
                          <span>
                            P2: <strong className="text-teal-700">{formatScore(entry.score.diemPhan2)}đ</strong> ({entry.score.p2Correct}/{entry.score.p2Total} ý)
                          </span>
                          <span>
                            P3: <strong className="text-amber-700">{formatScore(entry.score.diemPhan3)}đ</strong> ({entry.score.p3Correct}/{entry.score.p3Total})
                          </span>
                          <span className={wrongCount > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                            {wrongCount > 0 ? `Sai ${wrongCount} câu/ý` : 'Đúng hết!'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row md:flex-col items-stretch sm:items-center md:items-end justify-between gap-3 shrink-0 border-t md:border-t-0 md:border-l border-slate-100 pt-4 md:pt-0 md:pl-5">
                        <div className="flex items-baseline gap-1.5 md:justify-end">
                          <span className="text-xs text-slate-500">Tổng điểm</span>
                          <span className="font-mono text-3xl font-bold text-blue-700 tabular-nums leading-none">
                            {formatScore(entry.score.tongDiem)}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onReviewLocalEntry(entry)}
                            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold whitespace-nowrap transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Xem lại bài làm</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => onRetakeLocalEntry(entry)}
                            className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold whitespace-nowrap transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Làm lại</span>
                          </button>
                          {confirmDeleteId === entry.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleDeleteLocal(entry.id)}
                                className="px-2.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                              >
                                Xóa
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-medium"
                              >
                                Hủy
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              aria-label="Xóa bài này khỏi thiết bị"
                              onClick={() => setConfirmDeleteId(entry.id)}
                              className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition-colors"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Tab 2: Online Google Sheet lookup (strictly matching Name + Class) */}
        {activeTab === 'online' && (
          <section className="space-y-5">
            <form
              onSubmit={handleSearchOnline}
              className="bg-white border border-teal-200/80 rounded-2xl p-5 sm:p-6 space-y-4 shadow-[0_6px_20px_-14px_rgba(13,148,136,0.25)]"
            >
              <div className="space-y-1">
                <h2 className="text-base font-bold text-slate-900">
                  Nhập đúng Họ tên và Lớp để xem điểm trên hệ thống giáo viên
                </h2>
                <p className="text-xs text-slate-500">
                  Dùng khi em muốn tra cứu lại bài đã nộp từ điện thoại hoặc máy tính khác. Hệ thống chỉ hiển thị đúng bài có tên và lớp khớp với thông tin em nhập.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-6">
                  <label htmlFor="lookup-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Họ và tên <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="lookup-name"
                    type="text"
                    value={lookupName}
                    onChange={(e) => setLookupName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Minh Anh"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label htmlFor="lookup-class" className="block text-xs font-medium text-slate-700 mb-1">
                    Lớp <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="lookup-class"
                    type="text"
                    value={lookupClass}
                    onChange={(e) => setLookupClass(e.target.value)}
                    placeholder="Ví dụ: 12A1"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-500"
                  />
                </div>
                <div className="sm:col-span-3 flex items-end">
                  <button
                    type="submit"
                    disabled={searchingOnline}
                    className="w-full h-11 inline-flex items-center justify-center gap-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white text-sm font-semibold transition-colors"
                  >
                    {searchingOnline ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Search className="w-4 h-4" />
                    )}
                    <span>{searchingOnline ? 'Đang tra...' : 'Tra cứu'}</span>
                  </button>
                </div>
              </div>

              {onlineError && (
                <div className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-sm text-amber-900">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{onlineError}</span>
                </div>
              )}
            </form>

            {onlineSearched && !onlineError && onlineResults.length === 0 && (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">
                Chưa tìm thấy bài nộp nào của <strong>{lookupName}</strong> (Lớp <strong>{lookupClass}</strong>) trên bảng điểm giáo viên. Em kiểm tra lại chính tả họ tên và lớp nhé.
              </div>
            )}

            {onlineResults.length > 0 && (
              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-700">
                  Tìm thấy {onlineResults.length} bài đã nộp của <strong className="text-slate-900">{lookupName}</strong> ({lookupClass}):
                </div>
                {onlineResults.map((rec) => {
                  const localMatch = findMatchingLocalEntry(rec);
                  return (
                    <article
                      key={rec.id}
                      className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-xs"
                    >
                      <div className="space-y-1.5 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-display text-base font-bold text-slate-900">
                            {rec.maDe || 'Bài thi'}
                          </span>
                          {rec.khoi && (
                            <span className="text-xs font-medium text-teal-700 bg-teal-50 border border-teal-200 rounded-md px-2 py-0.5">
                              {rec.khoi}
                            </span>
                          )}
                        </div>
                        <div className="text-xs sm:text-sm text-slate-500 flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span>Nộp lúc: {rec.submittedAt || '—'}</span>
                          {rec.thoiGianLamBai && (
                            <>
                              <span className="text-slate-300">·</span>
                              <span>Làm bài: {rec.thoiGianLamBai}</span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                          <span>P1: <strong className="text-blue-700">{formatScore(rec.diemPhan1)}đ</strong></span>
                          <span>P2: <strong className="text-teal-700">{formatScore(rec.diemPhan2)}đ</strong></span>
                          <span>P3: <strong className="text-amber-700">{formatScore(rec.diemPhan3)}đ</strong></span>
                          <span className={rec.danhSachCauSai.length > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600 font-semibold'}>
                            {rec.danhSachCauSai.length > 0
                              ? `Sai ${rec.danhSachCauSai.length} câu/ý`
                              : 'Không có câu sai'}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-col sm:items-end gap-2.5 shrink-0">
                        <div className="flex items-baseline gap-1.5">
                          <span className="text-xs text-slate-500">Tổng điểm</span>
                          <span className="font-mono text-3xl font-bold text-teal-700 tabular-nums leading-none">
                            {formatScore(rec.tongDiem)}
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {localMatch && (
                            <button
                              type="button"
                              onClick={() => onReviewLocalEntry(localMatch)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              <span>Xem toàn bộ bài</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => setDetailModalRecord(rec)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Chi tiết câu sai</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}
      </main>

      {/* Wrong-Answer Detail Modal for Online Sheet Results */}
      {detailModalRecord && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setDetailModalRecord(null)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-2xl w-full max-h-[85vh] flex flex-col overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  Chi tiết câu sai · {detailModalRecord.maDe}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {detailModalRecord.hoTen} ({detailModalRecord.lop}) · Tổng điểm:{' '}
                  <strong className="text-blue-700">{formatScore(detailModalRecord.tongDiem)}</strong>
                </p>
              </div>
              <button
                type="button"
                aria-label="Đóng"
                onClick={() => setDetailModalRecord(null)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3 flex-1">
              {detailModalRecord.danhSachCauSai.length === 0 ? (
                <div className="flex items-center justify-center gap-2 py-8 text-emerald-700 font-semibold text-sm">
                  <CheckCircle2 className="w-5 h-5" />
                  <span>Chúc mừng! Em không làm sai câu nào trong bài này.</span>
                </div>
              ) : (
                detailModalRecord.danhSachCauSai.map((item, idx) => (
                  <div
                    key={`${item.phan}-${item.cauSo}-${idx}`}
                    className="rounded-xl border border-rose-200/80 bg-rose-50/40 p-4 space-y-2"
                  >
                    <div className="text-xs font-bold text-rose-800">
                      {item.phan} {item.cauSo ? `· ${item.cauSo}` : ''}
                    </div>
                    {item.noiDungCauHoi && (
                      <div className="text-sm text-slate-800">
                        <MathText content={item.noiDungCauHoi} />
                      </div>
                    )}
                    <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs pt-1 border-t border-rose-200/60">
                      <span className="text-rose-700">
                        Em chọn: <strong>{item.dapAnHocSinh || 'Bỏ trống'}</strong>
                      </span>
                      {item.dapAnDung && (
                        <span className="text-emerald-700">
                          Đáp án đúng: <strong>{item.dapAnDung}</strong>
                        </span>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      <footer className="bg-white/92 backdrop-blur-sm">
        <div className="h-0.5 w-full math-rainbow-bar opacity-80" aria-hidden="true" />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-5 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-medium text-slate-800">
            <MathBrandMark size={24} />
            <ColorfulBrandName text={BRAND_NAME} className="text-sm sm:text-[15px]" />
          </div>
          <TeacherContact compact />
        </div>
      </footer>
    </div>
  );
}
