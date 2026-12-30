import { useState } from 'react';
import {
  CheckCircle2,
  CloudCheck,
  CloudOff,
  History,
  Home,
  Loader2,
  RefreshCw,
  RotateCcw,
  XCircle,
} from 'lucide-react';
import { BRAND_NAME } from '../config/sheetConfig';
import type {
  Exam,
  ScoreResult,
  StudentAnswers,
  StudentInfo,
} from '../types/exam';
import {
  formatDuration,
  formatScore,
  isShortAnswerCorrect,
} from '../utils/mathFormat';
import { ColorfulBrandName, MathBrandMark, TeacherContact } from './MathBrandMark';
import { MathText } from './MathText';
import { QuestionImages } from './QuestionImages';

interface ResultViewProps {
  exam: Exam;
  student: StudentInfo;
  answers: StudentAnswers;
  score: ScoreResult;
  elapsedSeconds: number;
  autoSubmitted: boolean;
  syncStatus: 'saving' | 'synced' | 'failed';
  syncError?: string;
  onRetrySync: () => void;
  onGoHome: () => void;
  onRetake: () => void;
  isHistoryReview?: boolean;
  submittedAt?: string;
  onBackToHistory?: () => void;
}

export function ResultView({
  exam,
  student,
  answers,
  score,
  elapsedSeconds,
  autoSubmitted,
  syncStatus,
  syncError,
  onRetrySync,
  onGoHome,
  onRetake,
  isHistoryReview = false,
  submittedAt,
  onBackToHistory,
}: ResultViewProps) {
  const [reviewFilter, setReviewFilter] = useState<'all' | 'wrong'>('all');

  const part1Review = exam.part1.filter((q) => {
    if (reviewFilter === 'all') return true;
    const chosen = answers.part1[q.id];
    return !(chosen && q.correctAnswer && chosen === q.correctAnswer);
  });

  const part2Review = exam.part2.filter((q) => {
    if (reviewFilter === 'all') return true;
    const qAns = answers.part2[q.id] || {};
    return q.statements.some((st) => qAns[st.key] !== Boolean(st.correct));
  });

  const part3Review = exam.part3.filter((q) => {
    if (reviewFilter === 'all') return true;
    return !isShortAnswerCorrect(answers.part3[q.id] || '', q.correctAnswer);
  });

  return (
    <div className="min-h-screen flex flex-col math-grid-bg">
      <header className="bg-white/92 backdrop-blur-md border-b border-sky-200/70 sticky top-0 z-20">
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="max-w-5xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <MathBrandMark size={36} />
            <div className="truncate">
              <ColorfulBrandName text={BRAND_NAME} className="text-base sm:text-lg" />
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onBackToHistory && (
              <button
                type="button"
                onClick={onBackToHistory}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-semibold text-teal-800 bg-teal-50 border border-teal-200 rounded-lg hover:bg-teal-100 whitespace-nowrap shrink-0"
              >
                <History className="w-3.5 h-3.5" />
                <span>{isHistoryReview ? 'Quay lại lịch sử' : 'Bài cũ'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRetake}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Làm lại</span>
            </button>
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Trang chủ</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Celebratory Luminous Result Summary Card */}
        <section className="bg-white border border-sky-200/70 rounded-3xl overflow-hidden math-card-shadow animate-soft-enter">
          <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
          <div className="relative math-hero-band text-white px-6 sm:px-9 py-7 sm:py-8 overflow-hidden flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <svg
              aria-hidden="true"
              viewBox="0 0 360 140"
              className="pointer-events-none select-none absolute right-0 bottom-0 h-full w-72 sm:w-96 opacity-18"
              fill="none"
            >
              <path
                d="M10 120 C75 20, 145 20, 200 72 C245 112, 295 62, 355 15"
                stroke="#FFFFFF"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <circle cx="112" cy="37" r="5" fill="#FDE047" />
              <circle cx="272" cy="85" r="3.5" fill="#5EEAD4" />
            </svg>

            <div className="relative z-10 space-y-2">
              <p className="text-xs sm:text-sm font-medium text-sky-100">
                {isHistoryReview ? 'Xem lại bài làm cũ' : 'Phiếu kết quả bài thi'}
                {submittedAt && !Number.isNaN(new Date(submittedAt).getTime())
                  ? ` · Nộp lúc ${new Date(submittedAt).toLocaleString('vi-VN', {
                      day: '2-digit',
                      month: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}`
                  : ''}
                {autoSubmitted ? ' · Tự động thu bài khi hết giờ' : ''}
              </p>
              <h1 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {student.fullName}
              </h1>
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm text-sky-100/95">
                <span>Lớp: <strong className="text-white">{student.className}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Khối: <strong className="text-white">{student.grade}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Mã đề: <strong className="text-white">{student.examCode}</strong></span>
                <span aria-hidden="true">·</span>
                <span>Thời gian làm bài: <strong className="text-white tabular-nums">{formatDuration(elapsedSeconds)}</strong></span>
              </div>
            </div>

            <div className="relative z-10 sm:text-right shrink-0 border-t border-white/20 pt-4 sm:border-t-0 sm:pt-0">
              <div className="text-xs font-medium text-sky-100">Tổng điểm (thang 10)</div>
              <div className="font-mono text-5xl sm:text-6xl font-bold text-amber-300 tabular-nums leading-tight drop-shadow-[0_2px_10px_rgba(0,0,0,0.18)]">
                {formatScore(score.tongDiem)}
              </div>
            </div>
          </div>

          <div className="p-6 sm:p-8 space-y-6">

          {/* Breakdown strip */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-50/90 to-white border border-blue-200/80">
              <div className="text-xs font-medium text-blue-800">Phần I · Trắc nghiệm 4 lựa chọn</div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-xl font-bold text-blue-700 tabular-nums">
                  {formatScore(score.diemPhan1)} điểm
                </span>
                <span className="text-xs text-slate-600 tabular-nums">
                  {score.p1Correct}/{score.p1Total} câu đúng
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-teal-50/90 to-white border border-teal-200/80">
              <div className="text-xs font-medium text-teal-800">Phần II · Đúng – Sai</div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-xl font-bold text-teal-700 tabular-nums">
                  {formatScore(score.diemPhan2)} điểm
                </span>
                <span className="text-xs text-slate-600 tabular-nums">
                  {score.p2Correct}/{score.p2Total} ý đúng
                </span>
              </div>
            </div>

            <div className="p-4 rounded-2xl bg-gradient-to-br from-amber-50/90 to-white border border-amber-200/80">
              <div className="text-xs font-medium text-amber-800">Phần III · Trả lời ngắn</div>
              <div className="mt-1 flex items-baseline justify-between gap-2">
                <span className="font-mono text-xl font-bold text-amber-700 tabular-nums">
                  {formatScore(score.diemPhan3)} điểm
                </span>
                <span className="text-xs text-slate-600 tabular-nums">
                  {score.p3Correct}/{score.p3Total} câu đúng
                </span>
              </div>
            </div>
          </div>

          {/* Sync Status Banner */}
          {syncStatus === 'saving' && (
            <div className="flex items-center gap-2.5 rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-700">
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
              <span>Đang tự động lưu kết quả lên hệ thống giáo viên...</span>
            </div>
          )}

          {syncStatus === 'synced' && (
            <div className="flex items-center gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CloudCheck className="w-4 h-4 shrink-0" />
              <span>Đã lưu kết quả thành công lên hệ thống giáo viên.</span>
            </div>
          )}

          {syncStatus === 'failed' && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
              <div className="flex items-start gap-2">
                <CloudOff className="w-4 h-4 shrink-0 mt-0.5" />
                <span>
                  Chưa gửi được kết quả lên hệ thống ({syncError || 'mất kết nối mạng'}). Bài làm đã được lưu tạm trên máy này.
                </span>
              </div>
              <button
                type="button"
                onClick={onRetrySync}
                className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Thử lưu lại kết quả</span>
              </button>
            </div>
          )}
          </div>
        </section>

        {/* Detailed Review Section */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-slate-900">Xem lại bài làm & đáp án chuẩn</h2>

            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start">
              <button
                type="button"
                onClick={() => setReviewFilter('all')}
                className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  reviewFilter === 'all'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Tất cả câu
              </button>
              <button
                type="button"
                onClick={() => setReviewFilter('wrong')}
                className={`px-3.5 py-1.5 text-xs sm:text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  reviewFilter === 'wrong'
                    ? 'bg-white text-rose-700 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Chỉ câu/ý sai ({score.danhSachCauSai.length})
              </button>
            </div>
          </div>

          {reviewFilter === 'wrong' && score.danhSachCauSai.length === 0 && (
            <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-8 text-center">
              <CheckCircle2 className="w-10 h-10 text-emerald-600 mx-auto mb-2" />
              <div className="font-bold text-emerald-900">Xuất sắc! Em trả lời đúng toàn bộ bài thi.</div>
            </div>
          )}

          {/* Review Part I */}
          {part1Review.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-800">Phần I. Trắc nghiệm nhiều lựa chọn</h3>
              {part1Review.map((q) => {
                const chosen = answers.part1[q.id];
                const isCorrect = Boolean(chosen && q.correctAnswer && chosen === q.correctAnswer);
                return (
                  <article
                    key={q.id}
                    className={`bg-white border rounded-xl p-4 sm:p-5 space-y-3 ${
                      isCorrect ? 'border-emerald-200' : 'border-rose-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span className="font-bold text-slate-900 text-sm shrink-0 pt-0.5 tabular-nums">
                          Câu {q.number}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <MathText content={q.content} className="text-sm sm:text-[15px] text-slate-900" />
                          <QuestionImages images={q.images} altPrefix={`Hình minh họa Câu ${q.number}`} />
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${
                          isCorrect ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {isCorrect ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                        {isCorrect ? 'Đúng' : chosen ? 'Sai' : 'Bỏ trống'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {q.options.map((opt) => {
                        const isRightOpt = opt.key === q.correctAnswer;
                        const isStudentOpt = opt.key === chosen;
                        let style = 'bg-slate-50 border-slate-200 text-slate-700';
                        if (isRightOpt) style = 'bg-emerald-50 border-emerald-400 text-emerald-950 font-medium';
                        else if (isStudentOpt && !isRightOpt) style = 'bg-rose-50 border-rose-400 text-rose-950';

                        return (
                          <div
                            key={opt.id || opt.key}
                            className={`px-3 py-2 rounded-lg border text-sm flex items-start gap-2 ${style}`}
                          >
                            <span className="font-bold shrink-0">{opt.key}.</span>
                            <div className="min-w-0 flex-1">
                              <MathText content={opt.text} inline />
                              {opt.images && opt.images.length > 0 && (
                                <QuestionImages images={opt.images} altPrefix={`Phương án ${opt.key}`} compact />
                              )}
                            </div>
                            {isRightOpt && (
                              <span className="text-xs font-semibold text-emerald-700 shrink-0">Đáp án</span>
                            )}
                            {isStudentOpt && !isRightOpt && (
                              <span className="text-xs font-semibold text-rose-700 shrink-0">Em chọn</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          {/* Review Part II */}
          {part2Review.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-800">Phần II. Đúng – Sai</h3>
              {part2Review.map((q) => {
                const qAns = answers.part2[q.id] || {};
                return (
                  <article key={q.id} className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-3">
                    <div className="flex items-start gap-2">
                      <span className="font-bold text-slate-900 text-sm shrink-0 pt-0.5 tabular-nums">
                        Câu {q.number}.
                      </span>
                      <div className="min-w-0 flex-1">
                        <MathText content={q.content} className="text-sm sm:text-[15px] text-slate-900" />
                        <QuestionImages images={q.images} altPrefix={`Hình minh họa Phần II Câu ${q.number}`} />
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden">
                      {q.statements.map((st) => {
                        const studentVal = qAns[st.key];
                        const expected = Boolean(st.correct);
                        const ok = typeof studentVal === 'boolean' && studentVal === expected;
                        return (
                          <div
                            key={st.key}
                            className={`p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-sm ${
                              ok ? 'bg-emerald-50/50' : 'bg-rose-50/50'
                            }`}
                          >
                            <div className="flex items-start gap-2 min-w-0 flex-1">
                              <span className="font-bold shrink-0">{st.key})</span>
                              <div className="min-w-0 flex-1">
                                <MathText content={st.text} inline className="text-slate-800" />
                                {st.images && st.images.length > 0 && (
                                  <QuestionImages images={st.images} altPrefix={`Ý ${st.key})`} compact />
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                              <span className="text-slate-600">
                                Em chọn:{' '}
                                <strong className={ok ? 'text-emerald-700' : 'text-rose-700'}>
                                  {typeof studentVal === 'boolean' ? (studentVal ? 'Đúng' : 'Sai') : 'Bỏ trống'}
                                </strong>
                              </span>
                              <span className="text-slate-600">
                                Đáp án:{' '}
                                <strong className="text-emerald-700">{expected ? 'Đúng' : 'Sai'}</strong>
                              </span>
                              {ok ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                              ) : (
                                <XCircle className="w-4 h-4 text-rose-600" />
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
          )}

          {/* Review Part III */}
          {part3Review.length > 0 && (
            <div className="space-y-3">
              <h3 className="text-base font-bold text-slate-800">Phần III. Trả lời ngắn</h3>
              {part3Review.map((q) => {
                const studentVal = (answers.part3[q.id] || '').trim();
                const ok = isShortAnswerCorrect(studentVal, q.correctAnswer);
                return (
                  <article
                    key={q.id}
                    className={`bg-white border rounded-xl p-4 sm:p-5 space-y-3 ${
                      ok ? 'border-emerald-200' : 'border-rose-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span className="font-bold text-slate-900 text-sm shrink-0 pt-0.5 tabular-nums">
                          Câu {q.number}.
                        </span>
                        <div className="min-w-0 flex-1">
                          <MathText content={q.content} className="text-sm sm:text-[15px] text-slate-900" />
                          <QuestionImages images={q.images} altPrefix={`Hình minh họa Phần III Câu ${q.number}`} />
                        </div>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 whitespace-nowrap ${
                          ok ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {ok ? <CheckCircle2 className="w-4 h-4" /> : <XCircle className="w-4 h-4" />}
                        {ok ? 'Đúng' : studentVal ? 'Sai' : 'Bỏ trống'}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm bg-slate-50 rounded-lg p-3 border border-slate-200">
                      <span>
                        Em trả lời:{' '}
                        <strong className={`font-mono ${ok ? 'text-emerald-700' : 'text-rose-700'}`}>
                          {studentVal || 'Bỏ trống'}
                        </strong>
                      </span>
                      <span>
                        Đáp án chuẩn:{' '}
                        <strong className="font-mono text-emerald-700">
                          {q.correctAnswer || 'Chưa có'}
                        </strong>
                      </span>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </main>

      <footer className="border-t border-slate-200/90 bg-white/95 py-5 mt-8">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-2.5 text-xs text-slate-600">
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
