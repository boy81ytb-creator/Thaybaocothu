import { useCallback, useEffect, useState } from 'react';
import { ENTRY_NOTICE_IMAGE, SHOW_ENTRY_NOTICE } from './config/sheetConfig';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminView } from './components/AdminView';
import { ExamTakingView } from './components/ExamTakingView';
import { HomeView } from './components/HomeView';
import { ResultView } from './components/ResultView';
import { StudentHistoryView } from './components/StudentHistoryView';
import {
  fetchExamsFromSheet,
  getCachedAnnouncements,
  getCachedExams,
  getPendingSubmissions,
  submitExamResultToSheet,
} from './services/sheetApi';
import {
  saveStudentHistoryEntry,
  updateStudentHistorySyncStatus,
} from './services/studentHistoryStorage';
import type {
  Announcement,
  AppView,
  Exam,
  ScoreResult,
  StudentAnswers,
  StudentHistoryEntry,
  StudentInfo,
  SubmissionRecord,
} from './types/exam';
import { markVariantCompleted } from './utils/deckShuffle';
import { formatDuration, generateUid, gradeExam } from './utils/mathFormat';

export default function App() {
  const [view, setView] = useState<AppView>('home');

  // Exam & announcement repository (loaded immediately from cache + background synced with Google Sheet)
  const [exams, setExams] = useState<Exam[]>(() => getCachedExams());
  const [announcements, setAnnouncements] = useState<Announcement[]>(() =>
    getCachedAnnouncements()
  );
  const [isLoadingExams, setIsLoadingExams] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingSubmissions, setPendingSubmissions] = useState<SubmissionRecord[]>(() =>
    getPendingSubmissions()
  );

  // Active exam session state
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [activeSourceBankId, setActiveSourceBankId] = useState<string | undefined>(undefined);
  const [studentInfo, setStudentInfo] = useState<StudentInfo | null>(null);
  const [lastAnswers, setLastAnswers] = useState<StudentAnswers | null>(null);
  const [lastScore, setLastScore] = useState<ScoreResult | null>(null);
  const [lastElapsedSeconds, setLastElapsedSeconds] = useState<number>(0);
  const [lastAutoSubmitted, setLastAutoSubmitted] = useState<boolean>(false);
  const [lastSubmissionRecord, setLastSubmissionRecord] = useState<SubmissionRecord | null>(null);
  const [lastSubmittedAt, setLastSubmittedAt] = useState<string>('');
  const [isHistoryReview, setIsHistoryReview] = useState<boolean>(false);
  const [syncStatus, setSyncStatus] = useState<'saving' | 'synced' | 'failed'>('saving');
  const [syncError, setSyncError] = useState<string>('');

  // Admin state
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminPass, setAdminPass] = useState<string | null>(null);
  const [adminResults, setAdminResults] = useState<SubmissionRecord[]>([]);

  const refreshExams = useCallback(async () => {
    setIsLoadingExams(true);
    setLoadError(null);
    const res = await fetchExamsFromSheet();
    setExams(res.exams);
    setAnnouncements(res.announcements);
    if (res.error) setLoadError(res.error);
    setIsLoadingExams(false);
  }, []);

  useEffect(() => {
    if (SHOW_ENTRY_NOTICE) return;
    void refreshExams();
  }, [refreshExams]);

  // Keep open tabs on other browsers in sync when announcements/exams are deleted or updated
  useEffect(() => {
    if (SHOW_ENTRY_NOTICE) return;
    let lastSyncAt = Date.now();
    const syncIfStale = () => {
      if (document.visibilityState !== 'visible') return;
      if (view === 'exam') return;
      const now = Date.now();
      if (now - lastSyncAt < 20000) return;
      lastSyncAt = now;
      void refreshExams();
    };
    document.addEventListener('visibilitychange', syncIfStale);
    window.addEventListener('focus', syncIfStale);
    return () => {
      document.removeEventListener('visibilitychange', syncIfStale);
      window.removeEventListener('focus', syncIfStale);
    };
  }, [refreshExams, view]);

  const handleStartExam = (exam: Exam, student: StudentInfo, sourceBankId?: string) => {
    setActiveExam(exam);
    setActiveSourceBankId(sourceBankId);
    setStudentInfo(student);
    setLastAnswers(null);
    setLastScore(null);
    setLastSubmissionRecord(null);
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleSubmitExam = async (
    answers: StudentAnswers,
    elapsedSeconds: number,
    autoSubmitted: boolean
  ) => {
    if (!activeExam || !studentInfo) return;

    const score = gradeExam(activeExam, answers);
    const record: SubmissionRecord = {
      id: generateUid('sub'),
      submittedAt: new Date().toISOString(),
      khoi: studentInfo.grade,
      maDe: studentInfo.examCode,
      hoTen: studentInfo.fullName,
      lop: studentInfo.className,
      thoiGianLamBai: formatDuration(elapsedSeconds),
      durationSeconds: elapsedSeconds,
      diemPhan1: score.diemPhan1,
      diemPhan2: score.diemPhan2,
      diemPhan3: score.diemPhan3,
      tongDiem: score.tongDiem,
      danhSachCauSai: score.danhSachCauSai,
      syncStatus: 'pending',
    };

    if (activeSourceBankId) {
      markVariantCompleted(activeSourceBankId, activeExam.id);
    }

    setLastAnswers(answers);
    setLastScore(score);
    setLastElapsedSeconds(elapsedSeconds);
    setLastAutoSubmitted(autoSubmitted);
    setLastSubmissionRecord(record);
    setLastSubmittedAt(record.submittedAt);
    setIsHistoryReview(false);
    setSyncStatus('saving');
    setSyncError('');
    setView('result');
    window.scrollTo({ top: 0, behavior: 'auto' });

    // Save complete attempt snapshot locally (IndexedDB) so students can review full exam after exiting
    const historyEntry: StudentHistoryEntry = {
      id: record.id,
      submittedAt: record.submittedAt,
      student: studentInfo,
      examSnapshot: activeExam,
      answers,
      score,
      elapsedSeconds,
      autoSubmitted,
      syncStatus: 'saving',
      sourceBankId: activeSourceBankId,
    };
    void saveStudentHistoryEntry(historyEntry);

    const res = await submitExamResultToSheet(record);
    if (res.ok) {
      setSyncStatus('synced');
      void updateStudentHistorySyncStatus(record.id, 'synced');
    } else {
      setSyncStatus('failed');
      setSyncError(res.message || 'Mất kết nối mạng');
      void updateStudentHistorySyncStatus(record.id, 'failed');
    }
    setPendingSubmissions(getPendingSubmissions());
  };

  const handleRetryCurrentSync = async () => {
    if (!lastSubmissionRecord) return;
    setSyncStatus('saving');
    setSyncError('');
    const res = await submitExamResultToSheet(lastSubmissionRecord);
    if (res.ok) {
      setSyncStatus('synced');
      void updateStudentHistorySyncStatus(lastSubmissionRecord.id, 'synced');
    } else {
      setSyncStatus('failed');
      setSyncError(res.message || 'Mất kết nối mạng');
      void updateStudentHistorySyncStatus(lastSubmissionRecord.id, 'failed');
    }
    setPendingSubmissions(getPendingSubmissions());
  };

  const handleRetryPendingSubmission = async (record: SubmissionRecord) => {
    const res = await submitExamResultToSheet(record);
    if (res.ok) {
      void updateStudentHistorySyncStatus(record.id, 'synced');
    }
    setPendingSubmissions(getPendingSubmissions());
  };

  const handleOpenHistory = () => {
    setView('history');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleReviewHistoryEntry = (entry: StudentHistoryEntry) => {
    const rebuiltRecord: SubmissionRecord = {
      id: entry.id,
      submittedAt: entry.submittedAt,
      khoi: entry.student.grade,
      maDe: entry.student.examCode,
      hoTen: entry.student.fullName,
      lop: entry.student.className,
      thoiGianLamBai: formatDuration(entry.elapsedSeconds),
      durationSeconds: entry.elapsedSeconds,
      diemPhan1: entry.score.diemPhan1,
      diemPhan2: entry.score.diemPhan2,
      diemPhan3: entry.score.diemPhan3,
      tongDiem: entry.score.tongDiem,
      danhSachCauSai: entry.score.danhSachCauSai,
      syncStatus: entry.syncStatus === 'synced' ? 'synced' : 'failed',
    };
    setActiveExam(entry.examSnapshot);
    setActiveSourceBankId(entry.sourceBankId);
    setStudentInfo(entry.student);
    setLastAnswers(entry.answers);
    setLastScore(entry.score);
    setLastElapsedSeconds(entry.elapsedSeconds);
    setLastAutoSubmitted(entry.autoSubmitted);
    setLastSubmissionRecord(rebuiltRecord);
    setLastSubmittedAt(entry.submittedAt);
    setIsHistoryReview(true);
    setSyncStatus(entry.syncStatus === 'synced' ? 'synced' : 'failed');
    setSyncError('');
    setView('result');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRetakeHistoryEntry = (entry: StudentHistoryEntry) => {
    setIsHistoryReview(false);
    handleStartExam(entry.examSnapshot, entry.student, entry.sourceBankId);
  };

  const handleOpenAdmin = () => {
    if (adminPass) {
      setView('admin');
      window.scrollTo({ top: 0, behavior: 'auto' });
    } else {
      setShowAdminLogin(true);
    }
  };

  const handleAdminLoginSuccess = (pass: string, results: SubmissionRecord[]) => {
    setAdminPass(pass);
    setAdminResults(results);
    setShowAdminLogin(false);
    setView('admin');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleAdminLogout = () => {
    setAdminPass(null);
    setAdminResults([]);
    setView('home');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleGoHome = () => {
    setIsHistoryReview(false);
    setView('home');
    setPendingSubmissions(getPendingSubmissions());
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRetake = () => {
    if (!activeExam || !studentInfo) {
      handleGoHome();
      return;
    }
    setIsHistoryReview(false);
    setLastAnswers(null);
    setLastScore(null);
    setLastSubmissionRecord(null);
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  if (SHOW_ENTRY_NOTICE) {
    return (
      <div className="min-h-screen w-full bg-[#0a0a0a] flex items-center justify-center p-4">
        <img
          src={ENTRY_NOTICE_IMAGE}
          alt="This page doesn't exist"
          className="w-full max-w-3xl h-auto object-contain select-none"
        />
      </div>
    );
  }

  return (
    <>
      {view === 'home' && (
        <HomeView
          exams={exams}
          announcements={announcements}
          isLoadingExams={isLoadingExams}
          loadError={loadError}
          pendingSubmissions={pendingSubmissions}
          onRefreshExams={() => void refreshExams()}
          onRetryPending={handleRetryPendingSubmission}
          onStartExam={handleStartExam}
          onOpenHistory={handleOpenHistory}
          onOpenAdmin={handleOpenAdmin}
        />
      )}

      {view === 'history' && (
        <StudentHistoryView
          onGoHome={handleGoHome}
          onReviewLocalEntry={handleReviewHistoryEntry}
          onRetakeLocalEntry={handleRetakeHistoryEntry}
        />
      )}

      {view === 'exam' && activeExam && studentInfo && (
        <ExamTakingView
          exam={activeExam}
          student={studentInfo}
          onSubmitExam={handleSubmitExam}
        />
      )}

      {view === 'result' && activeExam && studentInfo && lastAnswers && lastScore && (
        <ResultView
          exam={activeExam}
          student={studentInfo}
          answers={lastAnswers}
          score={lastScore}
          elapsedSeconds={lastElapsedSeconds}
          autoSubmitted={lastAutoSubmitted}
          syncStatus={syncStatus}
          syncError={syncError}
          onRetrySync={() => void handleRetryCurrentSync()}
          onGoHome={handleGoHome}
          onRetake={handleRetake}
          isHistoryReview={isHistoryReview}
          submittedAt={lastSubmittedAt}
          onBackToHistory={handleOpenHistory}
        />
      )}

      {view === 'admin' && adminPass && (
        <AdminView
          adminPass={adminPass}
          initialResults={adminResults}
          exams={exams}
          announcements={announcements}
          onAnnouncementsChanged={setAnnouncements}
          onExamsChanged={refreshExams}
          onGoHome={handleGoHome}
          onLogout={handleAdminLogout}
        />
      )}

      {showAdminLogin && (
        <AdminLoginModal
          onClose={() => setShowAdminLogin(false)}
          onSuccess={handleAdminLoginSuccess}
        />
      )}
    </>
  );
}
