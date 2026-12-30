import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  History,
  Layers,
  Lock,
  RefreshCw,
  Shuffle,
  WifiOff,
} from 'lucide-react';
import { BRAND_NAME, DEFAULT_GRADES, HERO_MATH_IMAGE } from '../config/sheetConfig';
import type {
  Announcement,
  BankCycleState,
  Exam,
  StudentInfo,
  SubmissionRecord,
} from '../types/exam';
import {
  getCompletedVariantIds,
  getCycleCoverageStats,
  loadOrCreateBankCycle,
  regenerateBankCycle,
} from '../utils/deckShuffle';
import { formatScore } from '../utils/mathFormat';
import { AnnouncementBoard } from './AnnouncementBoard';
import { ColorfulBrandName, MathBrandMark, TeacherContact } from './MathBrandMark';
import { MathText } from './MathText';

interface HomeViewProps {
  exams: Exam[];
  announcements: Announcement[];
  isLoadingExams: boolean;
  loadError: string | null;
  pendingSubmissions: SubmissionRecord[];
  onRefreshExams: () => void;
  onRetryPending: (record: SubmissionRecord) => Promise<void>;
  onStartExam: (exam: Exam, student: StudentInfo, sourceBankId?: string) => void;
  onOpenHistory: () => void;
  onOpenAdmin: () => void;
}

const STUDENT_PROFILE_KEY = 'tb_ct_student_profile_v1';

export function HomeView({
  exams,
  announcements,
  isLoadingExams,
  loadError,
  pendingSubmissions,
  onRefreshExams,
  onRetryPending,
  onStartExam,
  onOpenHistory,
  onOpenAdmin,
}: HomeViewProps) {
  const [fullName, setFullName] = useState('');
  const [className, setClassName] = useState('');
  const [formError, setFormError] = useState('');
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

  const grades = useMemo(() => {
    const list = [...DEFAULT_GRADES];
    for (const ex of exams) {
      const g = ex.grade.trim();
      if (g && !list.includes(g)) list.push(g);
    }
    return list;
  }, [exams]);

  const [selectedGrade, setSelectedGrade] = useState<string>(DEFAULT_GRADES[0]);
  const [selectedExamId, setSelectedExamId] = useState<string>('');
  const [bankCycle, setBankCycle] = useState<BankCycleState | null>(null);
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [completedVariants, setCompletedVariants] = useState<string[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(STUDENT_PROFILE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { fullName?: string; className?: string; grade?: string };
        if (parsed.fullName) setFullName(parsed.fullName);
        if (parsed.className) setClassName(parsed.className);
        if (parsed.grade && grades.includes(parsed.grade)) setSelectedGrade(parsed.grade);
      }
    } catch {
      // Ignore
    }
  }, [grades]);

  const examsInGrade = useMemo(
    () => exams.filter((e) => e.grade === selectedGrade),
    [exams, selectedGrade]
  );

  useEffect(() => {
    if (examsInGrade.length === 0) {
      setSelectedExamId('');
      return;
    }
    const stillExists = examsInGrade.some((e) => e.id === selectedExamId);
    if (!stillExists) {
      setSelectedExamId(examsInGrade[0].id);
    }
  }, [examsInGrade, selectedExamId]);

  const selectedExam = useMemo(
    () => examsInGrade.find((e) => e.id === selectedExamId) ?? null,
    [examsInGrade, selectedExamId]
  );

  useEffect(() => {
    if (selectedExam && selectedExam.mode === 'bank') {
      const cycle = loadOrCreateBankCycle(selectedExam);
      setBankCycle(cycle);
      setSelectedVariantId(cycle.variants[0]?.id ?? '');
      setCompletedVariants(getCompletedVariantIds(selectedExam.id));
    } else {
      setBankCycle(null);
      setSelectedVariantId('');
      setCompletedVariants([]);
    }
  }, [selectedExam]);

  const handleRegenerateCycle = () => {
    if (!selectedExam || selectedExam.mode !== 'bank') return;
    const next = regenerateBankCycle(selectedExam, bankCycle?.cycleNumber ?? 1);
    setBankCycle(next);
    setSelectedVariantId(next.variants[0]?.id ?? '');
  };

  const handleSubmitStart = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const cleanName = fullName.trim();
    const cleanClass = className.trim();

    if (!cleanName) {
      setFormError('Vui lòng nhập Họ và tên học sinh.');
      return;
    }
    if (!cleanClass) {
      setFormError('Vui lòng nhập Lớp (ví dụ: 12A1).');
      return;
    }
    if (!selectedExam) {
      setFormError('Vui lòng chọn đề thi để bắt đầu.');
      return;
    }

    try {
      localStorage.setItem(
        STUDENT_PROFILE_KEY,
        JSON.stringify({ fullName: cleanName, className: cleanClass, grade: selectedGrade })
      );
    } catch {
      // Ignore
    }

    if (selectedExam.mode === 'bank') {
      const variant =
        bankCycle?.variants.find((v) => v.id === selectedVariantId) ??
        bankCycle?.variants[0];
      if (!variant) {
        setFormError('Chưa tạo được đề ngẫu nhiên từ ngân hàng. Vui lòng thử lại.');
        return;
      }
      onStartExam(
        variant,
        {
          fullName: cleanName,
          className: cleanClass,
          grade: selectedGrade,
          examId: variant.id,
          examCode: variant.code,
          variantLabel: variant.title,
        },
        selectedExam.id
      );
      return;
    }

    onStartExam(selectedExam, {
      fullName: cleanName,
      className: cleanClass,
      grade: selectedGrade,
      examId: selectedExam.id,
      examCode: selectedExam.code,
    });
  };

  const coverage = bankCycle ? getCycleCoverageStats(bankCycle) : null;
  const activeVariant =
    selectedExam?.mode === 'bank'
      ? bankCycle?.variants.find((v) => v.id === selectedVariantId) ?? null
      : null;

  return (
    <div className="min-h-screen flex flex-col math-grid-bg">
      {/* Crisp Colorful Single-Row Top Header */}
      <header className="bg-white/90 backdrop-blur-md border-b border-sky-200/70 sticky top-0 z-20">
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onRefreshExams}
            className="flex items-center gap-2.5 text-left min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded-lg"
          >
            <MathBrandMark size={40} />
            <ColorfulBrandName
              text={BRAND_NAME}
              className="text-base sm:text-[19px] whitespace-nowrap truncate"
            />
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenHistory}
              className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-teal-800 bg-gradient-to-r from-teal-50 to-emerald-50 border border-teal-200/90 rounded-xl hover:from-teal-100 hover:to-emerald-100 hover:border-teal-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-500"
            >
              <History className="w-4 h-4 shrink-0 text-teal-600" />
              <span className="hidden sm:inline">Tra cứu điểm</span>
              <span className="sm:hidden">Bài cũ</span>
            </button>
            <button
              type="button"
              onClick={onOpenAdmin}
              className="inline-flex items-center gap-1.5 sm:gap-2 px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-blue-800 bg-gradient-to-r from-blue-50 to-teal-50 border border-blue-200/90 rounded-xl hover:from-blue-100 hover:to-teal-100 hover:border-blue-300 transition-colors whitespace-nowrap shrink-0 shadow-[0_2px_8px_-4px_rgba(37,99,235,0.22)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              <Lock className="w-4 h-4 shrink-0 text-blue-600" />
              <span>Quản trị</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-9">
        {/* Vibrant Google-Style Multicolor Brand Centerpiece & Opening Note */}
        <section className="text-center space-y-4 px-2 animate-soft-enter">
          <h1
            className="text-3xl sm:text-5xl md:text-[54px] leading-[1.16] py-1 drop-shadow-[0_3px_10px_rgba(26,115,232,0.12)]"
            style={{ textWrap: 'balance' }}
          >
            <ColorfulBrandName text={BRAND_NAME} />
          </h1>
          <p className="text-sm sm:text-[16px] text-slate-700 leading-relaxed max-w-2xl mx-auto">
            Chuyên dạy thêm, bồi dưỡng kiến thức và ôn thi tốt nghiệp THPT môn Toán. Giúp học sinh củng cố kiến thức, rèn luyện kỹ năng giải toán, luyện đề và nâng cao kết quả học tập.
          </p>
          <div className="flex items-center justify-center gap-3 pt-1">
            <span className="h-0.5 w-10 rounded-full bg-gradient-to-r from-transparent to-blue-400" aria-hidden="true" />
            <p className="text-sm sm:text-[16px] font-bold motto-gradient-text tracking-wide">
              Tận tâm – Dễ hiểu – Hiệu quả.
            </p>
            <span className="h-0.5 w-10 rounded-full bg-gradient-to-l from-transparent to-rose-400" aria-hidden="true" />
          </div>
        </section>

        {/* Student Notice & Schedule Board (auto-hidden when empty) */}
        <AnnouncementBoard announcements={announcements} />

        {/* Pending offline submissions alert */}
        {pendingSubmissions.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
            <div className="flex items-center gap-2 text-amber-900 font-semibold text-sm mb-3">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Có {pendingSubmissions.length} bài làm chưa đồng bộ được lên hệ thống giáo viên</span>
            </div>
            <div className="space-y-2">
              {pendingSubmissions.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-amber-200 rounded-lg px-3.5 py-2.5 text-sm"
                >
                  <div className="text-slate-700">
                    <span className="font-semibold text-slate-900">{item.hoTen}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span>{item.lop}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span>{item.maDe}</span>
                    <span className="mx-1.5 text-slate-400">·</span>
                    <span className="font-mono font-semibold text-sky-700 tabular-nums">
                      {formatScore(item.tongDiem)} điểm
                    </span>
                  </div>
                  <button
                    type="button"
                    disabled={retryingId === item.id}
                    onClick={async () => {
                      setRetryingId(item.id);
                      await onRetryPending(item);
                      setRetryingId(null);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-amber-900 bg-amber-100 hover:bg-amber-200 rounded-md transition-colors whitespace-nowrap shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${retryingId === item.id ? 'animate-spin' : ''}`} />
                    <span>{retryingId === item.id ? 'Đang gửi...' : 'Thử lưu lại kết quả'}</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Luminous Focal Exam Registration Card */}
        <section className="animate-soft-enter">
          <form
            onSubmit={handleSubmitStart}
            className="w-full bg-white border border-sky-200/70 rounded-3xl overflow-hidden math-card-shadow"
          >
            <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
            <div className="relative px-6 sm:px-9 py-6 sm:py-7 math-hero-band text-white overflow-hidden flex items-center justify-between gap-6">
              {/* Colorful geometric mathematical curve decoration on the right */}
              <svg
                aria-hidden="true"
                viewBox="0 0 380 124"
                className="pointer-events-none select-none absolute right-0 top-0 h-full w-64 sm:w-96 opacity-30"
                fill="none"
              >
                <path d="M0 98 H380" stroke="#BAE6FD" strokeWidth="1" strokeDasharray="4 4" />
                <path d="M48 124 V0" stroke="#BAE6FD" strokeWidth="1" strokeDasharray="4 4" />
                <path
                  d="M140 98 C165 36, 212 36, 254 98 Z"
                  fill="#FDE047"
                  fillOpacity="0.28"
                />
                <path
                  d="M20 102 C88 12, 150 12, 204 68 C250 114, 298 64, 360 14"
                  stroke="#FFFFFF"
                  strokeWidth="2.8"
                  strokeLinecap="round"
                />
                <circle cx="116" cy="34" r="5" fill="#FDE047" />
                <circle cx="272" cy="84" r="4.5" fill="#FB7185" />
                <circle cx="348" cy="22" r="3.5" fill="#6EE7B7" />
                <polygon
                  points="300,104 336,48 364,98"
                  stroke="#FDE68A"
                  strokeWidth="1.4"
                  fill="#F59E0B"
                  fillOpacity="0.16"
                />
              </svg>

              <div className="relative z-10 space-y-1">
                <h2
                  className="font-display text-2xl sm:text-[28px] font-bold tracking-tight text-white leading-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Bắt đầu làm bài thi
                </h2>
                <p className="text-xs sm:text-sm text-sky-50/95">
                  Điền Họ tên, Lớp rồi chọn khối và mã đề bên dưới.
                </p>
              </div>
              <div className="relative z-10 hidden sm:block text-right font-mono text-xs tabular-nums shrink-0 text-sky-50">
                <div className="text-2xl font-bold text-amber-300 leading-none drop-shadow-[0_2px_6px_rgba(0,0,0,0.2)]">
                  10,0
                </div>
                <div className="mt-1 opacity-95">P1 · P2 · P3</div>
              </div>
            </div>

            <div className="p-6 sm:p-9 space-y-7">
              {/* Student inputs */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="sm:col-span-2">
                  <label htmlFor="student-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Họ và tên <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="student-name"
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ví dụ: Nguyễn Minh Anh"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 text-sm transition-shadow"
                  />
                </div>
                <div>
                  <label htmlFor="student-class" className="block text-sm font-medium text-slate-700 mb-1.5">
                    Lớp <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="student-class"
                    type="text"
                    value={className}
                    onChange={(e) => setClassName(e.target.value)}
                    placeholder="Ví dụ: 12A1"
                    className="w-full h-11 px-3.5 rounded-xl border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 text-sm transition-shadow"
                  />
                </div>
              </div>

              {/* Colorful Grade tabs */}
              <div>
                <div className="text-sm font-semibold text-slate-800 mb-2">Khối lớp</div>
                <div className="flex flex-wrap gap-1.5 p-1.5 bg-gradient-to-r from-blue-50/90 via-teal-50/80 to-amber-50/80 border border-sky-100 rounded-xl">
                  {grades.map((grade, idx) => {
                    const count = exams.filter((e) => e.grade === grade).length;
                    const active = grade === selectedGrade;
                    const activePalettes = [
                      'bg-gradient-to-r from-blue-600 to-sky-600 text-white shadow-[0_6px_14px_-6px_rgba(37,99,235,0.65)]',
                      'bg-gradient-to-r from-teal-600 to-emerald-600 text-white shadow-[0_6px_14px_-6px_rgba(13,148,136,0.65)]',
                      'bg-gradient-to-r from-amber-500 to-orange-500 text-white shadow-[0_6px_14px_-6px_rgba(245,158,11,0.65)]',
                      'bg-gradient-to-r from-rose-500 to-pink-600 text-white shadow-[0_6px_14px_-6px_rgba(244,63,94,0.65)]',
                    ];
                    const activeStyle = activePalettes[idx % activePalettes.length];
                    return (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => setSelectedGrade(grade)}
                        className={`px-4 py-2 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 ${
                          active
                            ? activeStyle
                            : 'text-slate-700 hover:text-slate-950 hover:bg-white/80'
                        }`}
                      >
                        {grade}
                        <span
                          className={`ml-1.5 font-mono text-xs tabular-nums ${
                            active ? 'text-white/90' : 'text-slate-400'
                          }`}
                        >
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Exam selection list */}
              <div className="space-y-3">
                <div className="text-sm font-semibold text-slate-800">Chọn mã đề</div>

                {examsInGrade.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-sky-200 bg-sky-50/40 p-7 text-center text-sm text-slate-600">
                    Chưa có đề thi nào trong khối <strong>{selectedGrade}</strong>. Thầy/Cô có thể tải file Word (.docx) hoặc PDF (.pdf) trong trang Quản trị.
                  </div>
                ) : (
                  <div
                    className={`grid gap-3 ${
                      examsInGrade.length >= 2 ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'
                    }`}
                  >
                    {examsInGrade.map((exam, idx) => {
                      const isSelected = exam.id === selectedExamId;
                      const cardStripes = [
                        'from-blue-500 to-sky-400',
                        'from-teal-500 to-emerald-400',
                        'from-amber-400 to-orange-500',
                        'from-rose-500 to-pink-400',
                      ];
                      const stripe = cardStripes[idx % cardStripes.length];
                      return (
                        <button
                          key={exam.id}
                          type="button"
                          onClick={() => setSelectedExamId(exam.id)}
                          className={`group relative overflow-hidden w-full text-left px-4 sm:px-5 pt-5 pb-4 rounded-2xl border flex items-center justify-between gap-4 transition-all duration-150 ${
                            isSelected
                              ? 'bg-gradient-to-br from-blue-50/90 via-white to-emerald-50/75 border-blue-500 shadow-[0_8px_22px_-10px_rgba(37,99,235,0.42)]'
                              : 'bg-white border-slate-200/90 hover:border-sky-300 hover:-translate-y-0.5 hover:shadow-[0_8px_20px_-12px_rgba(2,132,199,0.28)]'
                          }`}
                        >
                          <span
                            aria-hidden="true"
                            className={`absolute top-0 left-0 right-0 h-1 bg-gradient-to-r ${stripe} ${
                              isSelected ? 'opacity-100' : 'opacity-65 group-hover:opacity-100'
                            } transition-opacity`}
                          />
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={`text-sm font-bold ${
                                  isSelected ? 'text-blue-950' : 'text-slate-900'
                                }`}
                              >
                                {exam.code}
                              </span>
                              {exam.isSample && (
                                <span className="text-xs font-semibold text-amber-600">
                                  · Đề mẫu
                                </span>
                              )}
                              {exam.mode === 'bank' && (
                                <span className="text-xs font-semibold text-teal-700">
                                  · Ngân hàng ngẫu nhiên
                                </span>
                              )}
                            </div>
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600 tabular-nums">
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-sky-600" />
                                {exam.durationMinutes} phút
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="inline-flex items-center gap-1">
                                <Layers className="w-3.5 h-3.5 text-teal-600" />
                                {exam.mode === 'bank'
                                  ? `Ngân hàng ${exam.part1.length}/${exam.part2.length}/${exam.part3.length} câu`
                                  : `P1: ${exam.part1.length} · P2: ${exam.part2.length} · P3: ${exam.part3.length}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                P1 {formatScore(exam.scoring.part1Total)}đ · P2 {formatScore(exam.scoring.part2PerItem)}đ/ý · P3 {formatScore(exam.scoring.part3Total)}đ
                              </span>
                            </div>
                          </div>

                          <div
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-blue-600 bg-gradient-to-br from-blue-600 to-teal-500 text-white'
                                : 'border-slate-300 bg-white'
                            }`}
                          >
                            {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Deck/Bag Shuffle panel */}
              {selectedExam && selectedExam.mode === 'bank' && bankCycle && coverage && (
                <div className="rounded-xl bg-teal-50/50 border border-teal-200/80 p-4 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        Bộ đề chu kỳ {bankCycle.cycleNumber} (phủ kín đề cương)
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                        Mỗi đề gồm: {Math.min(selectedExam.bankConfig?.part1Count ?? 18, selectedExam.part1.length)} P1 ·{' '}
                        {Math.min(selectedExam.bankConfig?.part2Count ?? 2, selectedExam.part2.length)} P2 ·{' '}
                        {Math.min(selectedExam.bankConfig?.part3Count ?? 4, selectedExam.part3.length)} P3
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={handleRegenerateCycle}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-teal-800 bg-white border border-teal-200 rounded-lg hover:bg-teal-50 transition-colors whitespace-nowrap shrink-0"
                    >
                      <Shuffle className="w-3.5 h-3.5" />
                      <span>Tạo bộ đề ngẫu nhiên mới</span>
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                      <span>Tiến độ phủ kín ngân hàng câu hỏi</span>
                      <span className="font-semibold text-teal-800">
                        {coverage.usedTotal}/{coverage.bankTotal} câu ({coverage.percent}%)
                      </span>
                    </div>
                    <div className="h-2 w-full bg-teal-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-teal-600 rounded-full transition-all duration-300"
                        style={{ width: `${coverage.percent}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {bankCycle.variants.map((variant, idx) => {
                      const active = variant.id === selectedVariantId;
                      const done = completedVariants.includes(variant.id);
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          onClick={() => setSelectedVariantId(variant.id)}
                          className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-teal-700 text-white border-teal-700'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-teal-400 hover:text-teal-800'
                          }`}
                        >
                          <span>Đề {idx + 1}</span>
                          {done && (
                            <CheckCircle2
                              className={`w-3.5 h-3.5 ${active ? 'text-teal-200' : 'text-emerald-600'}`}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>

                  {activeVariant && (
                    <div className="text-xs text-slate-500">
                      Đang chọn: <strong className="text-slate-800">{activeVariant.code}</strong> · Đã xáo trộn ngẫu nhiên thứ tự phương án A/B/C/D.
                    </div>
                  )}
                </div>
              )}

              {formError && (
                <div className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{formError}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={!selectedExam}
                className="group w-full h-13 inline-flex items-center justify-center gap-2.5 rounded-2xl math-btn-primary text-white text-sm sm:text-base font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-600"
              >
                <span>Bắt đầu làm bài</span>
                <ArrowRight className="w-4.5 h-4.5 transition-transform duration-150 group-hover:translate-x-1" />
              </button>

              <div className="text-center pt-0.5">
                <button
                  type="button"
                  onClick={onOpenHistory}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-teal-700 hover:text-teal-900 underline-offset-4 hover:underline transition-colors"
                >
                  <History className="w-4 h-4 shrink-0" />
                  <span>Đã làm bài trước đó? Tra cứu điểm & xem lại bài cũ</span>
                </button>
              </div>
            </div>
          </form>
        </section>

        {/* Quiet Bottom Introduction & Bespoke Artwork */}
        <section className="pt-8 border-t border-sky-200/70 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
          <div className="md:col-span-6 space-y-5">
            <div className="space-y-2.5">
              <p className="text-xs font-bold tracking-wide motto-gradient-text inline-block">
                Giới thiệu hệ thống
              </p>
              <h2
                className="font-display text-2xl sm:text-[26px] font-bold text-slate-900 leading-snug"
                style={{ textWrap: 'balance' }}
              >
                Tư duy chặt chẽ, chinh phục điểm mười môn Toán
              </h2>
              <p className="text-sm sm:text-[15px] text-slate-600 leading-relaxed max-w-prose">
                Đầy đủ 3 dạng thức câu hỏi mới: trắc nghiệm nhiều lựa chọn, Đúng – Sai và trả lời ngắn. Công thức Toán hiển thị rõ nét trên cả máy tính và điện thoại.
              </p>
            </div>

            <div className="grid grid-cols-3 gap-4 pt-3 border-t border-sky-200/80 max-w-md">
              <div>
                <div className="font-mono text-2xl font-bold text-blue-600 tabular-nums leading-tight">
                  {exams.length}
                </div>
                <div className="text-xs font-medium text-slate-500 mt-0.5">Đề & ngân hàng</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-emerald-600 tabular-nums leading-tight">
                  {grades.length}
                </div>
                <div className="text-xs font-medium text-slate-500 mt-0.5">Khối lớp</div>
              </div>
              <div>
                <div className="font-mono text-2xl font-bold text-amber-600 tabular-nums leading-tight">
                  3
                </div>
                <div className="text-xs font-medium text-slate-500 mt-0.5">Phần chuẩn</div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-1 text-xs text-slate-500 max-w-md">
              <span>
                {isLoadingExams
                  ? 'Đang cập nhật kho đề từ giáo viên...'
                  : loadError
                    ? 'Đang dùng bản lưu trên máy'
                    : 'Kho đề đã đồng bộ'}
              </span>
              <button
                type="button"
                onClick={onRefreshExams}
                disabled={isLoadingExams}
                className="inline-flex items-center gap-1.5 text-sky-700 hover:text-sky-900 font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingExams ? 'animate-spin' : ''}`} />
                <span>Cập nhật</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-6">
            <figure className="bg-white border border-sky-100 rounded-3xl overflow-hidden math-card-shadow">
              <div className="relative aspect-[16/10] bg-white overflow-hidden">
                {!imgFailed ? (
                  <img
                    src={HERO_MATH_IMAGE}
                    alt="Đồ thị hàm số bậc ba, tiếp tuyến, hình chóp và tích phân trên hệ trục tọa độ Oxy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover object-center scale-[1.16]"
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-sky-50 via-white to-teal-50">
                    <MathText
                      content="$$\int_{a}^{b} f(x)\,dx = F(b) - F(a)$$"
                      className="text-sky-800 text-base"
                    />
                  </div>
                )}
              </div>
              <figcaption className="px-5 py-3 border-t border-sky-100 bg-gradient-to-r from-blue-50/80 via-teal-50/70 to-amber-50/70 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-blue-900">Giải tích & Hình học</span>
                <MathText
                  content="$\int_{a}^{b} f(x)\,dx = F(b) - F(a)$"
                  inline
                  className="text-xs text-teal-800 font-medium whitespace-nowrap"
                />
              </figcaption>
            </figure>
          </div>
        </section>
      </main>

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
