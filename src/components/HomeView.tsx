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
      {/* Clean Single-Row Top Header */}
      <header className="bg-white/95 backdrop-blur-sm border-b border-sky-100 sticky top-0 z-20">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onRefreshExams}
            className="flex items-center gap-2.5 text-left min-w-0 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-lg"
          >
            <MathBrandMark size={36} />
            <span className="font-display text-base sm:text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap truncate">
              {BRAND_NAME}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenAdmin}
            className="inline-flex items-center gap-2 px-3.5 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-sky-50 hover:text-sky-700 hover:border-sky-200 transition-colors whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            <Lock className="w-4 h-4 shrink-0" />
            <span>Quản trị (Admin)</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-10 space-y-8">
        {/* Clean Light Opening Note (no CÔ THU – THẦY BẢO | GIÁO VIÊN TOÁN heading) */}
        <section className="text-center space-y-2.5 px-2">
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl mx-auto">
            Chuyên dạy thêm, bồi dưỡng kiến thức và ôn thi tốt nghiệp THPT môn Toán. Giúp học sinh củng cố kiến thức, rèn luyện kỹ năng giải toán, luyện đề và nâng cao kết quả học tập.
          </p>
          <p className="text-sm sm:text-[15px] font-semibold text-teal-700">
            Tận tâm – Dễ hiểu – Hiệu quả.
          </p>
        </section>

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

        {/* Simple, Bright, Easy-to-Use Exam Registration Card */}
        <section>
          <form
            onSubmit={handleSubmitStart}
            className="w-full bg-white border border-sky-100 rounded-2xl overflow-hidden math-card-shadow"
          >
            <div className="px-6 sm:px-8 py-5 bg-gradient-to-r from-sky-50/90 to-blue-50/60 border-b border-sky-100 flex items-center justify-between gap-4">
              <div>
                <h1 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                  Bắt đầu làm bài thi
                </h1>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Điền Họ tên, Lớp rồi chọn khối và mã đề bên dưới.
                </p>
              </div>
              <div className="hidden sm:block text-right font-mono text-xs text-sky-800 tabular-nums shrink-0">
                <div className="font-semibold">Thang 10,0</div>
                <div className="text-slate-500">P1 · P2 · P3</div>
              </div>
            </div>

            <div className="p-6 sm:p-8 space-y-6">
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

              {/* Grade tabs */}
              <div>
                <div className="text-sm font-medium text-slate-700 mb-2">Khối lớp</div>
                <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100/90 rounded-xl">
                  {grades.map((grade) => {
                    const count = exams.filter((e) => e.grade === grade).length;
                    const active = grade === selectedGrade;
                    return (
                      <button
                        key={grade}
                        type="button"
                        onClick={() => setSelectedGrade(grade)}
                        className={`px-4 py-2 text-sm font-medium rounded-lg transition-all whitespace-nowrap shrink-0 ${
                          active
                            ? 'bg-sky-600 text-white shadow-xs'
                            : 'text-slate-600 hover:text-slate-900 hover:bg-white/60'
                        }`}
                      >
                        {grade}
                        <span
                          className={`ml-1.5 font-mono text-xs tabular-nums ${
                            active ? 'text-sky-100' : 'text-slate-400'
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
              <div className="space-y-2.5">
                <div className="text-sm font-medium text-slate-700">Chọn mã đề</div>

                {examsInGrade.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
                    Chưa có đề thi nào trong khối <strong>{selectedGrade}</strong>. Thầy/Cô có thể tải file Word (.docx) trong trang Quản trị.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {examsInGrade.map((exam) => {
                      const isSelected = exam.id === selectedExamId;
                      return (
                        <button
                          key={exam.id}
                          type="button"
                          onClick={() => setSelectedExamId(exam.id)}
                          className={`w-full text-left px-4 py-3.5 rounded-xl border flex items-center justify-between gap-4 transition-all ${
                            isSelected
                              ? 'bg-sky-50 border-sky-500 shadow-xs'
                              : 'bg-white border-slate-200 hover:border-sky-300 hover:bg-slate-50/70'
                          }`}
                        >
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                              <span
                                className={`text-sm font-semibold ${
                                  isSelected ? 'text-sky-950' : 'text-slate-900'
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
                                <span className="text-xs font-medium text-teal-700">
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
                            className={`w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
                              isSelected
                                ? 'border-sky-600 bg-sky-600 text-white'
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
                className="w-full h-12 inline-flex items-center justify-center gap-2 rounded-xl bg-sky-600 hover:bg-sky-700 disabled:bg-slate-300 text-white text-sm sm:text-base font-semibold transition-colors shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-sky-600"
              >
                <span>Bắt đầu làm bài</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </form>
        </section>

        {/* Quiet Bottom Introduction & Contact Section */}
        <section className="pt-6 border-t border-sky-200/70 grid grid-cols-1 md:grid-cols-12 gap-6 items-center">
          <div className="md:col-span-7 space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-sky-700">
                Giới thiệu hệ thống
              </p>
              <h2
                className="font-display text-xl sm:text-2xl font-bold text-slate-900 leading-snug"
                style={{ textWrap: 'balance' }}
              >
                Tư duy chặt chẽ, chinh phục điểm mười môn Toán
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Đầy đủ 3 dạng thức câu hỏi mới: trắc nghiệm nhiều lựa chọn, Đúng – Sai và trả lời ngắn. Công thức Toán hiển thị rõ nét trên cả máy tính và điện thoại.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs sm:text-sm text-slate-600">
              <span>
                <strong className="font-mono text-sky-800 tabular-nums">{exams.length}</strong> đề & ngân hàng
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                <strong className="font-mono text-sky-800 tabular-nums">{grades.length}</strong> khối lớp
              </span>
              <span aria-hidden="true" className="text-slate-300">·</span>
              <span>
                <strong className="font-mono text-sky-800 tabular-nums">3 phần</strong> chuẩn cấu trúc
              </span>
            </div>

            <div className="flex items-center justify-between gap-3 px-1 text-xs text-slate-500">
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
                className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-900 font-medium whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingExams ? 'animate-spin' : ''}`} />
                <span>Cập nhật</span>
              </button>
            </div>
          </div>

          <div className="md:col-span-5">
            <figure className="bg-white border border-sky-100 rounded-2xl overflow-hidden math-card-shadow">
              <div className="relative aspect-[16/10] bg-sky-50/40 overflow-hidden">
                {!imgFailed ? (
                  <img
                    src={HERO_MATH_IMAGE}
                    alt="Đồ thị hàm số bậc ba, tiếp tuyến và diện tích tích phân trên hệ trục tọa độ Oxy"
                    referrerPolicy="no-referrer"
                    onError={() => setImgFailed(true)}
                    className="w-full h-full object-cover"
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
              <figcaption className="px-4 py-2.5 border-t border-sky-100 bg-white flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-500">Giải tích & Hình học</span>
                <MathText
                  content="$\int_{a}^{b} f(x)\,dx = F(b) - F(a)$"
                  inline
                  className="text-xs text-sky-900 font-medium whitespace-nowrap"
                />
              </figcaption>
            </figure>
          </div>
        </section>
      </main>

      <footer className="border-t border-sky-100 bg-white/95 py-5">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600">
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
