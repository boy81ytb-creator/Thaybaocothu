import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Clock,
  Grid2x2,
  Send,
  X,
} from 'lucide-react';
import { BRAND_NAME } from '../config/sheetConfig';
import type {
  Exam,
  OptionKey,
  StatementKey,
  StudentAnswers,
  StudentInfo,
} from '../types/exam';
import { countAnsweredProgress, formatCountdown, formatScore } from '../utils/mathFormat';
import { ColorfulBrandName, MathBrandMark } from './MathBrandMark';
import { MathText } from './MathText';
import { QuestionImages } from './QuestionImages';

interface ExamTakingViewProps {
  exam: Exam;
  student: StudentInfo;
  onSubmitExam: (answers: StudentAnswers, elapsedSeconds: number, autoSubmitted: boolean) => void;
}

export function ExamTakingView({ exam, student, onSubmitExam }: ExamTakingViewProps) {
  const totalSeconds = Math.max(60, Math.round((exam.durationMinutes || 45) * 60));
  const [secondsLeft, setSecondsLeft] = useState(totalSeconds);
  const startTimeRef = useRef<number>(Date.now());
  const submittedRef = useRef(false);

  const [answers, setAnswers] = useState<StudentAnswers>({
    part1: {},
    part2: {},
    part3: {},
  });
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  const progress = useMemo(() => countAnsweredProgress(exam, answers), [exam, answers]);

  const doSubmit = (autoSubmitted: boolean) => {
    if (submittedRef.current) return;
    submittedRef.current = true;
    const elapsed = Math.min(
      totalSeconds,
      Math.max(1, Math.round((Date.now() - startTimeRef.current) / 1000))
    );
    onSubmitExam(answers, elapsed, autoSubmitted);
  };

  useEffect(() => {
    startTimeRef.current = Date.now();
    submittedRef.current = false;
    setSecondsLeft(totalSeconds);

    const timer = window.setInterval(() => {
      const elapsed = Math.floor((Date.now() - startTimeRef.current) / 1000);
      const remaining = Math.max(0, totalSeconds - elapsed);
      setSecondsLeft(remaining);
      if (remaining === 0) {
        window.clearInterval(timer);
        doSubmit(true);
      }
    }, 500);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [exam.id, totalSeconds]);

  const handleSelectPart1 = (qId: string, key: OptionKey) => {
    setAnswers((prev) => ({
      ...prev,
      part1: { ...prev.part1, [qId]: key },
    }));
  };

  const handleSelectPart2 = (qId: string, stmtKey: StatementKey, value: boolean) => {
    setAnswers((prev) => ({
      ...prev,
      part2: {
        ...prev.part2,
        [qId]: {
          ...(prev.part2[qId] || {}),
          [stmtKey]: value,
        },
      },
    }));
  };

  const handleChangePart3 = (qId: string, value: string) => {
    setAnswers((prev) => ({
      ...prev,
      part3: { ...prev.part3, [qId]: value },
    }));
  };

  const jumpToQuestion = (domId: string) => {
    setMobileNavOpen(false);
    const el = document.getElementById(domId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleClickSubmit = () => {
    setShowConfirmModal(true);
  };

  const isCritical = secondsLeft <= 60;
  const isWarning = secondsLeft > 60 && secondsLeft <= 300;

  const timerClass = isCritical
    ? 'bg-rose-600 text-white animate-urgent'
    : isWarning
      ? 'bg-amber-500 text-white'
      : 'bg-slate-900 text-white';

  const renderNavigatorContent = () => (
    <div className="space-y-5">
      <div>
        <div className="flex items-center justify-between text-xs text-slate-600 mb-1.5 tabular-nums">
          <span className="font-medium">Tiến độ làm bài</span>
          <span className="font-semibold text-slate-900">
            {progress.answered}/{progress.total} mục
          </span>
        </div>
        <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
          <div
            className="h-full bg-sky-600 transition-all duration-200"
            style={{
              width: `${progress.total > 0 ? Math.round((progress.answered / progress.total) * 100) : 0}%`,
            }}
          />
        </div>
      </div>

      {exam.part1.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Phần I ({exam.part1.length} câu)
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {exam.part1.map((q) => {
              const chosen = answers.part1[q.id];
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jumpToQuestion(`q_p1_${q.id}`)}
                  className={`h-9 rounded-md text-xs font-semibold tabular-nums border transition-colors ${
                    chosen
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                  }`}
                >
                  {q.number}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {exam.part2.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Phần II ({exam.part2.length} câu Đúng/Sai)
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {exam.part2.map((q) => {
              const qAns = answers.part2[q.id] || {};
              const doneCount = q.statements.filter((s) => typeof qAns[s.key] === 'boolean').length;
              const allDone = doneCount === q.statements.length && doneCount > 0;
              const partial = doneCount > 0 && !allDone;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jumpToQuestion(`q_p2_${q.id}`)}
                  className={`h-9 rounded-md text-xs font-semibold tabular-nums border transition-colors ${
                    allDone
                      ? 'bg-sky-600 text-white border-sky-600'
                      : partial
                        ? 'bg-amber-50 text-amber-900 border-amber-300'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                  }`}
                >
                  {q.number} ({doneCount}/{q.statements.length})
                </button>
              );
            })}
          </div>
        </div>
      )}

      {exam.part3.length > 0 && (
        <div>
          <div className="text-xs font-semibold text-slate-700 mb-2">
            Phần III ({exam.part3.length} câu trả lời ngắn)
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {exam.part3.map((q) => {
              const filled = (answers.part3[q.id] || '').trim().length > 0;
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => jumpToQuestion(`q_p3_${q.id}`)}
                  className={`h-9 rounded-md text-xs font-semibold tabular-nums border transition-colors ${
                    filled
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                  }`}
                >
                  {q.number}
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-slate-200 flex items-center gap-4 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-sky-600" />
          Đã làm
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded border border-slate-300 bg-white" />
          Chưa làm
        </span>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen math-dot-bg pb-12">
      {/* Pinned compact exam header with live progress hairline */}
      <header className="sticky top-0 z-30 bg-white/92 backdrop-blur-md border-b border-sky-200/70 shadow-[0_2px_12px_-6px_rgba(3,105,161,0.14)]">
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <MathBrandMark size={36} />
            <div className="min-w-0 flex-1">
              <div className="truncate">
                <ColorfulBrandName text={BRAND_NAME} className="text-sm sm:text-base" />
              </div>
              <div className="text-xs text-slate-500 truncate">
                <span className="font-medium text-slate-700">{student.fullName}</span>
                <span className="mx-1.5">·</span>
                <span>{student.className}</span>
                <span className="mx-1.5">·</span>
                <span>{student.examCode}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3.5 h-9 sm:h-10 rounded-xl font-mono text-sm sm:text-base font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors ${timerClass}`}
              aria-live="polite"
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span>{formatCountdown(secondsLeft)}</span>
            </div>

            <button
              type="button"
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-xl border border-slate-200 text-slate-700 bg-white hover:bg-sky-50 hover:border-sky-300 shrink-0"
              aria-label="Mở bảng câu hỏi"
            >
              <Grid2x2 className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={handleClickSubmit}
              className="inline-flex items-center gap-1.5 px-3 sm:px-4 h-9 sm:h-10 rounded-xl math-btn-primary text-white text-sm font-semibold whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Nộp bài</span>
            </button>
          </div>
        </div>
        {/* Hairline live progress indicator */}
        <div className="h-0.5 w-full bg-sky-100/80">
          <div
            className="h-full bg-gradient-to-r from-sky-600 to-teal-500 transition-all duration-300"
            style={{
              width: `${progress.total > 0 ? Math.round((progress.answered / progress.total) * 100) : 0}%`,
            }}
          />
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-3 sm:px-6 pt-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Main questions column */}
        <div className="lg:col-span-9 space-y-8">
          {/* Part I */}
          {exam.part1.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-300">
                <h2 className="text-lg font-bold text-slate-900">
                  Phần I. Trắc nghiệm nhiều phương án lựa chọn
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {exam.part1.length} câu · Tổng {formatScore(exam.scoring.part1Total)} điểm
                </span>
              </div>

              <div className="space-y-4">
                {exam.part1.map((q) => {
                  const chosen = answers.part1[q.id];
                  return (
                    <article
                      key={q.id}
                      id={`q_p1_${q.id}`}
                      className="bg-white border border-sky-100 rounded-2xl p-5 sm:p-6 space-y-4 scroll-mt-24 math-card-soft"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="text-sm font-bold text-sky-700 whitespace-nowrap shrink-0 pt-0.5 tabular-nums">
                          Câu {q.number}.
                        </span>
                        <div className="flex-1 min-w-0">
                          <MathText
                            content={q.content}
                            className="text-slate-900 text-[15px] sm:text-base"
                          />
                          <QuestionImages
                            images={q.images}
                            altPrefix={`Hình minh họa Câu ${q.number}`}
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {q.options.map((opt) => {
                          const isActive = chosen === opt.key;
                          return (
                            <div
                              key={opt.id || opt.key}
                              role="button"
                              tabIndex={0}
                              onClick={() => handleSelectPart1(q.id, opt.key)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault();
                                  handleSelectPart1(q.id, opt.key);
                                }
                              }}
                              className={`w-full min-h-[48px] text-left px-3.5 py-2.5 rounded-xl border flex items-start gap-2.5 transition-all duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-sky-500 ${
                                isActive
                                  ? 'bg-sky-50/90 border-sky-500 text-sky-950 shadow-[0_4px_12px_-6px_rgba(2,132,199,0.4)]'
                                  : 'bg-slate-50/40 border-slate-200 hover:border-sky-300 hover:bg-sky-50/30 text-slate-800'
                              }`}
                            >
                              <span
                                className={`w-6 h-6 rounded-full text-xs font-bold flex items-center justify-center shrink-0 mt-0.5 border transition-colors ${
                                  isActive
                                    ? 'bg-sky-600 text-white border-sky-600'
                                    : 'bg-white text-slate-700 border-slate-300'
                                }`}
                              >
                                {opt.key}
                              </span>
                              <div className="min-w-0 flex-1 pt-0.5">
                                <MathText
                                  content={opt.text}
                                  inline
                                  className="text-sm sm:text-[15px]"
                                />
                                {opt.images && opt.images.length > 0 && (
                                  <div onClick={(e) => e.stopPropagation()}>
                                    <QuestionImages
                                      images={opt.images}
                                      altPrefix={`Phương án ${opt.key}`}
                                      compact
                                    />
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Part II */}
          {exam.part2.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-300">
                <h2 className="text-lg font-bold text-slate-900">
                  Phần II. Trắc nghiệm Đúng – Sai
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {exam.part2.length} câu · {formatScore(exam.scoring.part2PerItem)} điểm mỗi ý đúng
                </span>
              </div>

              <div className="space-y-4">
                {exam.part2.map((q) => {
                  const qAns = answers.part2[q.id] || {};
                  return (
                    <article
                      key={q.id}
                      id={`q_p2_${q.id}`}
                      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 scroll-mt-24"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="text-sm font-bold text-sky-600 whitespace-nowrap shrink-0 pt-0.5 tabular-nums">
                          Câu {q.number}.
                        </span>
                        <div className="flex-1 min-w-0">
                          <MathText
                            content={q.content}
                            className="text-slate-900 text-[15px] sm:text-base"
                          />
                          <QuestionImages
                            images={q.images}
                            altPrefix={`Hình minh họa Phần II Câu ${q.number}`}
                          />
                        </div>
                      </div>

                      <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                        {q.statements.map((st) => {
                          const val = qAns[st.key];
                          return (
                            <div
                              key={st.key}
                              className="p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white"
                            >
                              <div className="flex items-start gap-2 min-w-0 flex-1">
                                <span className="text-sm font-bold text-slate-700 shrink-0 pt-0.5">
                                  {st.key})
                                </span>
                                <div className="min-w-0 flex-1">
                                  <MathText
                                    content={st.text}
                                    inline
                                    className="text-sm sm:text-[15px] text-slate-800"
                                  />
                                  {st.images && st.images.length > 0 && (
                                    <QuestionImages
                                      images={st.images}
                                      altPrefix={`Ý ${st.key})`}
                                      compact
                                    />
                                  )}
                                </div>
                              </div>

                              <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                                <button
                                  type="button"
                                  onClick={() => handleSelectPart2(q.id, st.key, true)}
                                  className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                                    val === true
                                      ? 'bg-emerald-600 text-white border-emerald-600'
                                      : 'bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                                  }`}
                                >
                                  {val === true && <Check className="w-3.5 h-3.5" />}
                                  <span>Đúng</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleSelectPart2(q.id, st.key, false)}
                                  className={`h-9 px-3.5 rounded-lg text-xs sm:text-sm font-semibold border transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1 ${
                                    val === false
                                      ? 'bg-rose-600 text-white border-rose-600'
                                      : 'bg-white text-slate-700 border-slate-300 hover:border-rose-500 hover:text-rose-700'
                                  }`}
                                >
                                  {val === false && <X className="w-3.5 h-3.5" />}
                                  <span>Sai</span>
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Part III */}
          {exam.part3.length > 0 && (
            <section className="space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-slate-300">
                <h2 className="text-lg font-bold text-slate-900">
                  Phần III. Trắc nghiệm trả lời ngắn
                </h2>
                <span className="text-xs text-slate-500 tabular-nums">
                  {exam.part3.length} câu · Tổng {formatScore(exam.scoring.part3Total)} điểm
                </span>
              </div>

              <div className="space-y-4">
                {exam.part3.map((q) => {
                  const val = answers.part3[q.id] || '';
                  return (
                    <article
                      key={q.id}
                      id={`q_p3_${q.id}`}
                      className="bg-white border border-slate-200 rounded-xl p-4 sm:p-6 space-y-4 scroll-mt-24"
                    >
                      <div className="flex items-start gap-2.5">
                        <span className="text-sm font-bold text-sky-600 whitespace-nowrap shrink-0 pt-0.5 tabular-nums">
                          Câu {q.number}.
                        </span>
                        <div className="flex-1 min-w-0">
                          <MathText
                            content={q.content}
                            className="text-slate-900 text-[15px] sm:text-base"
                          />
                          <QuestionImages
                            images={q.images}
                            altPrefix={`Hình minh họa Phần III Câu ${q.number}`}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 pt-1">
                        <label
                          htmlFor={`input_p3_${q.id}`}
                          className="text-sm font-medium text-slate-700 whitespace-nowrap"
                        >
                          Đáp số của em:
                        </label>
                        <input
                          id={`input_p3_${q.id}`}
                          type="text"
                          value={val}
                          onChange={(e) => handleChangePart3(q.id, e.target.value)}
                          placeholder="Nhập đáp số (vd: 1,4 hoặc 1.4)"
                          className="w-full sm:w-64 h-11 px-3.5 rounded-lg border border-slate-300 bg-white font-mono text-sm text-slate-900 placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-600 focus:border-sky-600"
                        />
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          )}

          {/* Bottom submit button */}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              onClick={handleClickSubmit}
              className="inline-flex items-center justify-center gap-2 px-7 h-12 rounded-2xl math-btn-primary text-white text-sm sm:text-base font-semibold"
            >
              <Send className="w-4 h-4" />
              <span>Nộp bài & xem kết quả</span>
            </button>
          </div>
        </div>

        {/* Sticky Desktop Sidebar Navigator */}
        <aside className="hidden lg:block lg:col-span-3 sticky top-24">
          <div className="bg-white border border-sky-100 rounded-2xl p-5 math-card-soft">
            <div className="text-sm font-bold text-slate-900 mb-4">Bảng điều hướng câu hỏi</div>
            {renderNavigatorContent()}
          </div>
        </aside>
      </div>

      {/* Mobile Slide-Over Navigator Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex justify-end">
          <div
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="relative w-80 max-w-[85vw] bg-white h-full shadow-xl flex flex-col">
            <div className="px-4 h-14 border-b border-slate-200 flex items-center justify-between">
              <span className="font-bold text-slate-900 text-sm">Bảng câu hỏi</span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-4 overflow-y-auto flex-1">{renderNavigatorContent()}</div>
          </div>
        </div>
      )}

      {/* Submit confirmation modal with warning for unanswered items */}
      {showConfirmModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/45"
            onClick={() => setShowConfirmModal(false)}
          />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            {progress.missingLabels.length > 0 ? (
              <>
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-full bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                    <AlertTriangle className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-slate-900">Vẫn còn câu chưa làm</h3>
                    <p className="text-sm text-slate-600 mt-1">
                      Em đã hoàn thành <strong>{progress.answered}/{progress.total}</strong> mục. Còn{' '}
                      <strong className="text-amber-700">{progress.missingLabels.length}</strong> câu/ý đang bỏ trống.
                    </p>
                  </div>
                </div>
                <div className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900 max-h-28 overflow-y-auto font-mono leading-relaxed">
                  Chưa làm: {progress.missingLabels.join(', ')}
                </div>
              </>
            ) : (
              <div>
                <h3 className="text-lg font-bold text-slate-900">Xác nhận nộp bài?</h3>
                <p className="text-sm text-slate-600 mt-1">
                  Em đã trả lời đầy đủ tất cả <strong>{progress.total}</strong> mục. Sau khi nộp, bài làm sẽ được khóa và chấm điểm tự động.
                </p>
              </div>
            )}

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-medium text-slate-700"
              >
                Quay lại làm tiếp
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowConfirmModal(false);
                  doSubmit(false);
                }}
                className="px-4 h-10 rounded-lg bg-sky-600 hover:bg-sky-700 text-sm font-semibold text-white"
              >
                Vẫn nộp bài
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
