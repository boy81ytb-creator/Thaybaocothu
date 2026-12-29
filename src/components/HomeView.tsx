import { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  Layers,
  Lock,
  RefreshCw,
  Shuffle,
  WifiOff,
} from 'lucide-react';
import { BRAND_NAME, DEFAULT_GRADES, HERO_MATH_IMAGE } from '../config/sheetConfig';
import type { BankCycleState, Exam, StudentInfo, SubmissionRecord } from '../types/exam';
import {
  getCompletedVariantIds,
  getCycleCoverageStats,
  loadOrCreateBankCycle,
  regenerateBankCycle,
} from '../utils/deckShuffle';
import { formatScore } from '../utils/mathFormat';
import { MathBrandMark, TeacherContact } from './MathBrandMark';
import { MathText } from './MathText';

interface HomeViewProps {
  exams: Exam[];
  isLoadingExams: boolean;
  loadError: string | null;
  pendingSubmissions: SubmissionRecord[];
  onRefreshExams: () => void;
  onRetryPending: (record: SubmissionRecord) => Promise<void>;
  onStartExam: (exam: Exam, student: StudentInfo, sourceBankId?: string) => void;
  onOpenAdmin: () => void;
}

const STUDENT_PROFILE_KEY = 'tb_ct_student_profile_v1';

export function HomeView({
  exams,
  isLoadingExams,
  loadError,
  pendingSubmissions,
  onRefreshExams,
  onRetryPending,
  onStartExam,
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
      {/* Top Bar Contract: Brand wordmark — clean spacing — 1 primary Admin button */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-slate-200/90 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onRefreshExams}
            className="flex items-center gap-3 text-left min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700 rounded-lg"
          >
            <MathBrandMark size={38} />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              {BRAND_NAME}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-blue-50 hover:text-blue-800 hover:border-blue-300 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-700"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>Quản trị (Admin)</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {/* Pending offline submissions alert */}
        {pendingSubmissions.length > 0 && (
          <div className="mb-8 rounded-xl border border-amber-300 bg-amber-50 p-4 sm:p-5">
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
                    <span className="font-mono font-semibold text-blue-800 tabular-nums">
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

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-stretch">
          {/* Left Mathematical Showcase & Contact */}
          <div className="lg:col-span-5 flex flex-col justify-between gap-6">
            <div className="space-y-5">
              <div className="space-y-3">
                <p className="text-xs sm:text-sm font-semibold text-blue-800 tracking-wide">
                  Hệ thống thi & luyện đề Toán trực tuyến
                </p>
                <h1
                  className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-950 leading-[1.2]"
                  style={{ textWrap: 'balance' }}
                >
                  Tư duy chặt chẽ, chinh phục điểm mười môn Toán
                </h1>
                <p className="text-[15px] text-slate-600 leading-relaxed max-w-[46ch]">
                  Đầy đủ 3 dạng thức câu hỏi mới: trắc nghiệm nhiều lựa chọn, Đúng – Sai và trả lời ngắn. Công thức hiển thị sắc nét như sách in trên máy tính lẫn điện thoại.
                </p>
              </div>

              {/* Bespoke Mathematical Illustration Card */}
              <figure className="bg-white border border-slate-200 rounded-2xl overflow-hidden math-card-shadow">
                <div className="relative aspect-[16/9] bg-slate-50 overflow-hidden">
                  {!imgFailed ? (
                    <img
                      src={HERO_MATH_IMAGE}
                      alt="Đồ thị hàm số bậc ba, tiếp tuyến và diện tích tích phân trên hệ trục tọa độ Oxy"
                      referrerPolicy="no-referrer"
                      onError={() => setImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-blue-50 via-white to-indigo-50">
                      <MathText
                        content="$$\int_{a}^{b} f(x)\,dx = F(b) - F(a)$$"
                        className="text-blue-900 text-lg"
                      />
                    </div>
                  )}
                </div>
                <figcaption className="px-4 py-3 border-t border-slate-200/80 bg-white flex items-center justify-between gap-3">
                  <div className="text-xs text-slate-500">Minh họa Giải tích & Hình học</div>
                  <MathText
                    content="$\int_{a}^{b} f(x)\,dx = F(b) - F(a)$"
                    inline
                    className="text-xs sm:text-[13px] text-blue-950 font-medium whitespace-nowrap"
                  />
                </figcaption>
              </figure>

              {/* Quiet academic metrics row */}
              <div className="grid grid-cols-3 gap-3 bg-white/90 border border-slate-200 rounded-xl p-4">
                <div>
                  <div className="font-mono text-xl font-semibold text-blue-950 tabular-nums">
                    {exams.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Đề & ngân hàng</div>
                </div>
                <div className="border-l border-slate-200 pl-3">
                  <div className="font-mono text-xl font-semibold text-blue-950 tabular-nums">
                    {grades.length}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Khối lớp</div>
                </div>
                <div className="border-l border-slate-200 pl-3">
                  <div className="font-mono text-xl font-semibold text-blue-950 tabular-nums">
                    3 phần
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">Chuẩn cấu trúc</div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              {/* Prominent Teacher Contact Card */}
              <TeacherContact />

              <div className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500">
                <span>
                  {isLoadingExams
                    ? 'Đang cập nhật kho đề từ giáo viên...'
                    : loadError
                      ? 'Đang dùng bản lưu trên máy (kiểm tra mạng nếu thiếu đề mới)'
                      : 'Kho đề đã đồng bộ và sẵn sàng'}
                </span>
                <button
                  type="button"
                  onClick={onRefreshExams}
                  disabled={isLoadingExams}
                  className="inline-flex items-center gap-1 text-blue-800 hover:text-blue-950 font-medium whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isLoadingExams ? 'animate-spin' : ''}`} />
                  <span>Cập nhật</span>
                </button>
              </div>
            </div>
          </div>

          {/* Right Exam Selection Sheet */}
          <div className="lg:col-span-7 flex">
            <form
              onSubmit={handleSubmitStart}
              className="w-full bg-white border border-slate-200 rounded-2xl overflow-hidden math-card-shadow flex flex-col"
            >
              {/* Deep Blueprint Navy Card Header */}
              <div className="bg-blue-950 px-6 sm:px-8 py-5 text-white flex items-center justify-between gap-4">
                <div>
                  <h2 className="font-display text-xl font-bold tracking-tight">
                    Phiếu đăng ký làm bài
                  </h2>
                  <p className="text-xs sm:text-sm text-blue-200 mt-0.5">
                    Nhập đầy đủ Họ tên và Lớp để hệ thống chấm điểm & ghi nhận kết quả.
                  </p>
                </div>
                <div className="hidden sm:block text-right font-mono text-xs text-blue-200/90 tabular-nums shrink-0">
                  <div className="text-amber-300 font-semibold">Thang 10,0</div>
                  <div>P1 · P2 · P3</div>
                </div>
              </div>

              <div className="p-6 sm:p-8 space-y-6 flex-1 flex flex-col">
                {/* Student identity inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="sm:col-span-2">
                    <label htmlFor="student-name" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Họ và tên <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="student-name"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ví dụ: Nguyễn Minh Anh"
                      className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="student-class" className="block text-sm font-medium text-slate-700 mb-1.5">
                      Lớp <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="student-class"
                      type="text"
                      value={className}
                      onChange={(e) => setClassName(e.target.value)}
                      placeholder="Ví dụ: 12A1"
                      className="w-full h-11 px-3.5 rounded-lg border border-slate-300 bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-700 focus:border-blue-700 text-sm"
                    />
                  </div>
                </div>

                {/* Grade tabs */}
                <div>
                  <div className="text-sm font-medium text-slate-700 mb-2">Chọn khối lớp</div>
                  <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
                    {grades.map((grade) => {
                      const count = exams.filter((e) => e.grade === grade).length;
                      const active = grade === selectedGrade;
                      return (
                        <button
                          key={grade}
                          type="button"
                          onClick={() => setSelectedGrade(grade)}
                          className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                            active
                              ? 'bg-white text-blue-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {grade}
                          <span
                            className={`ml-1.5 font-mono text-xs tabular-nums ${
                              active ? 'text-blue-600' : 'text-slate-400'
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
                <div className="space-y-2.5 flex-1">
                  <div className="text-sm font-medium text-slate-700">Chọn mã đề</div>

                  {examsInGrade.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                      Chưa có đề thi nào trong khối <strong>{selectedGrade}</strong>. Thầy/Cô có thể tải file Word (.docx) trong trang Quản trị.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                      {examsInGrade.map((exam) => {
                        const isSelected = exam.id === selectedExamId;
                        return (
                          <button
                            key={exam.id}
                            type="button"
                            onClick={() => setSelectedExamId(exam.id)}
                            className={`w-full text-left px-4 py-3.5 flex items-start justify-between gap-4 transition-colors ${
                              isSelected ? 'bg-blue-50/80' : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span
                                  className={`text-sm font-semibold ${
                                    isSelected ? 'text-blue-950' : 'text-slate-900'
                                  }`}
                                >
                                  {exam.code}
                                </span>
                                {exam.isSample && (
                                  <span className="text-xs font-medium text-amber-700">
                                    · Đề mẫu
                                  </span>
                                )}
                                {exam.mode === 'bank' && (
                                  <span className="text-xs font-medium text-blue-700">
                                    · Ngân hàng ngẫu nhiên
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5" />
                                  {exam.durationMinutes} phút
                                </span>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1">
                                  <Layers className="w-3.5 h-3.5" />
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
                              className={`mt-0.5 w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                                isSelected
                                  ? 'border-blue-800 bg-blue-800 text-white'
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

                {/* Deck/Bag Shuffle panel when a bank exam is selected */}
                {selectedExam && selectedExam.mode === 'bank' && bankCycle && coverage && (
                  <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold text-slate-900">
                          Bộ đề chu kỳ {bankCycle.cycleNumber} (phủ kín đề cương)
                        </div>
                        <div className="text-xs text-slate-600 mt-0.5 tabular-nums">
                          Định mức mỗi đề: {Math.min(selectedExam.bankConfig?.part1Count ?? 18, selectedExam.part1.length)} câu P1 ·{' '}
                          {Math.min(selectedExam.bankConfig?.part2Count ?? 2, selectedExam.part2.length)} câu P2 ·{' '}
                          {Math.min(selectedExam.bankConfig?.part3Count ?? 4, selectedExam.part3.length)} câu P3
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRegenerateCycle}
                        className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-blue-800 bg-white border border-blue-200 rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
                      >
                        <Shuffle className="w-3.5 h-3.5" />
                        <span>Tạo bộ đề ngẫu nhiên mới</span>
                      </button>
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs text-slate-600 tabular-nums">
                        <span>Tiến độ phủ kín ngân hàng câu hỏi</span>
                        <span className="font-semibold text-slate-900">
                          {coverage.usedTotal}/{coverage.bankTotal} câu ({coverage.percent}%)
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-blue-700 rounded-full transition-all duration-300"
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
                            className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-lg border transition-colors whitespace-nowrap shrink-0 ${
                              active
                                ? 'bg-blue-900 text-white border-blue-900'
                                : 'bg-white text-slate-700 border-slate-300 hover:border-blue-400 hover:text-blue-800'
                            }`}
                          >
                            <span>Đề {idx + 1}</span>
                            {done && (
                              <CheckCircle2
                                className={`w-3.5 h-3.5 ${active ? 'text-blue-200' : 'text-emerald-600'}`}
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
                  <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{formError}</span>
                  </div>
                )}

                <button
                  type="submit"
                  disabled={!selectedExam}
                  className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-blue-800 hover:bg-blue-900 disabled:bg-slate-300 text-white text-sm sm:text-base font-semibold transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-blue-800"
                >
                  <span>Bắt đầu làm bài</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </form>
          </div>
        </div>
      </main>

      <footer className="border-t border-slate-200/90 bg-white/95 py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600">
          <div className="flex items-center gap-2 font-medium text-slate-800">
            <MathBrandMark size={22} />
            <span className="font-display font-bold">{BRAND_NAME}</span>
          </div>
          <TeacherContact compact />
        </div>
      </footer>
    </div>
  );
}
