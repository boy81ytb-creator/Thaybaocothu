import { useCallback, useEffect, useState } from 'react';
import { AdminLoginModal } from './components/AdminLoginModal';
import { AdminView } from './components/AdminView';
import { ExamTakingView } from './components/ExamTakingView';
import { HomeView } from './components/HomeView';
import { ResultView } from './components/ResultView';
import {
  fetchExamsFromSheet,
  getCachedAnnouncements,
  getCachedExams,
  getPendingSubmissions,
  submitExamResultToSheet,
} from './services/sheetApi';
import type {
  Announcement,
  AppView,
  Exam,
  ScoreResult,
  StudentAnswers,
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
    void refreshExams();
  }, [refreshExams]);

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
    setSyncStatus('saving');
    setSyncError('');
    setView('result');
    window.scrollTo({ top: 0, behavior: 'auto' });

    const res = await submitExamResultToSheet(record);
    if (res.ok) {
      setSyncStatus('synced');
    } else {
      setSyncStatus('failed');
      setSyncError(res.message || 'Mất kết nối mạng');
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
    } else {
      setSyncStatus('failed');
      setSyncError(res.message || 'Mất kết nối mạng');
    }
    setPendingSubmissions(getPendingSubmissions());
  };

  const handleRetryPendingSubmission = async (record: SubmissionRecord) => {
    await submitExamResultToSheet(record);
    setPendingSubmissions(getPendingSubmissions());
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
    setView('home');
    setPendingSubmissions(getPendingSubmissions());
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const handleRetake = () => {
    if (!activeExam || !studentInfo) {
      handleGoHome();
      return;
    }
    setLastAnswers(null);
    setLastScore(null);
    setLastSubmissionRecord(null);
    setView('exam');
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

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
          onOpenAdmin={handleOpenAdmin}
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
