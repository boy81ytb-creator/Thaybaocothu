import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FileUp,
  Home,
  KeyRound,
  Loader2,
  LogOut,
  Megaphone,
  RefreshCw,
  Save,
  Search,
  Table2,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  BRAND_NAME,
  DEFAULT_BANK_COUNTS,
  DEFAULT_DURATION_MINUTES,
  DEFAULT_GRADES,
  SCORING_PRESETS,
} from '../config/sheetConfig';
import {
  clearAllSubmissionsFromSheet,
  deleteAllExamsFromSheet,
  deleteExamFromSheet,
  saveExamToSheet,
  verifyAndFetchAdminData,
} from '../services/sheetApi';
import type {
  Announcement,
  Exam,
  ExamMode,
  ScoringConfig,
  SubmissionRecord,
  WrongQuestionStat,
} from '../types/exam';
import {
  checkGeminiAvailability,
  getSavedGeminiApiKey,
  setSavedGeminiApiKey,
} from '../services/geminiService';
import { parseDocxFile } from '../utils/docxParser';
import { parsePdfWithVisionAndCrop } from '../utils/pdfVisionParser';
import { formatScore } from '../utils/mathFormat';
import { AdminAnnouncementsTab } from './AdminAnnouncementsTab';
import { ExamEditor } from './ExamEditor';
import { ColorfulBrandName, MathBrandMark } from './MathBrandMark';
import { MathText } from './MathText';

interface AdminViewProps {
  adminPass: string;
  initialResults: SubmissionRecord[];
  exams: Exam[];
  announcements: Announcement[];
  onAnnouncementsChanged: (next: Announcement[]) => void;
  onExamsChanged: () => Promise<void>;
  onGoHome: () => void;
  onLogout: () => void;
}

type AdminTab = 'scores' | 'stats' | 'exams' | 'announcements';

export function AdminView({
  adminPass,
  initialResults,
  exams,
  announcements,
  onAnnouncementsChanged,
  onExamsChanged,
  onGoHome,
  onLogout,
}: AdminViewProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('scores');

  // Results state (Tab 1 & 2)
  const [results, setResults] = useState<SubmissionRecord[]>(initialResults);
  const [loadingResults, setLoadingResults] = useState(false);
  const [resultsError, setResultsError] = useState('');

  // Filters for Tab 1
  const [filterGrade, setFilterGrade] = useState('ALL');
  const [filterClass, setFilterClass] = useState('ALL');
  const [filterCode, setFilterCode] = useState('ALL');
  const [searchName, setSearchName] = useState('');
  const [detailModalRecord, setDetailModalRecord] = useState<SubmissionRecord | null>(null);

  // Filters for Tab 2
  const [statsGrade, setStatsGrade] = useState('ALL');
  const [statsCode, setStatsCode] = useState('ALL');

  // Tab 3: Docx Upload & Exam Manager config
  const [configGrade, setConfigGrade] = useState<string>('Toán 12');
  const [customGrade, setCustomGrade] = useState('');
  const [configMode, setConfigMode] = useState<ExamMode>('fixed');
  const [bankCounts, setBankCounts] = useState(DEFAULT_BANK_COUNTS);
  const [configDuration, setConfigDuration] = useState<number>(DEFAULT_DURATION_MINUTES);
  const [configScoring, setConfigScoring] = useState<ScoringConfig>({
    part1Total: SCORING_PRESETS[0].part1Total,
    part2PerItem: SCORING_PRESETS[0].part2PerItem,
    part3Total: SCORING_PRESETS[0].part3Total,
  });

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [parsingType, setParsingType] = useState<'docx' | 'pdf'>('docx');
  const [parseProgress, setParseProgress] = useState('');
  const [parseError, setParseError] = useState('');
  const [parseNote, setParseNote] = useState('');
  const [parseWarnings, setParseWarnings] = useState<string[]>([]);
  const [specialOrangeWarning, setSpecialOrangeWarning] = useState('');
  const [parsedPdfPages, setParsedPdfPages] = useState<string[]>([]);

  // Gemini API Key settings (stored in localStorage for external static deploys)
  const [geminiKeyInput, setGeminiKeyInput] = useState(() => getSavedGeminiApiKey());
  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [geminiServerKeyActive, setGeminiServerKeyActive] = useState(false);
  const [geminiKeySavedNotice, setGeminiKeySavedNotice] = useState('');

  const [parsedExams, setParsedExams] = useState<Exam[]>([]);
  const [activePreviewIdx, setActivePreviewIdx] = useState(0);
  const [savingExams, setSavingExams] = useState(false);
  const [saveMessage, setSaveMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Edit existing saved exam modal & delete confirmation modals
  const [editingSavedExam, setEditingSavedExam] = useState<Exam | null>(null);
  const [confirmDeleteExam, setConfirmDeleteExam] = useState<Exam | null>(null);
  const [confirmDeleteAllExams, setConfirmDeleteAllExams] = useState(false);
  const [deletingAllExams, setDeletingAllExams] = useState(false);
  const [confirmClearResults, setConfirmClearResults] = useState(false);
  const [clearingResults, setClearingResults] = useState(false);
  const [resultsNotice, setResultsNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [savingEdited, setSavingEdited] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const effectiveGrade = customGrade.trim() || configGrade;

  // Keep synced when parent passes updated results
  useEffect(() => {
    setResults(initialResults);
  }, [initialResults]);

  // Always refresh latest scores from Google Sheet when Admin opens (avoids stale empty view)
  useEffect(() => {
    let cancelled = false;
    const syncLatest = async () => {
      setLoadingResults(true);
      setResultsError('');
      const res = await verifyAndFetchAdminData(adminPass);
      if (cancelled) return;
      setLoadingResults(false);
      if (res.ok) {
        setResults(res.results);
      } else if (res.message) {
        setResultsError(res.message);
      }
    };
    void syncLatest();
    void checkGeminiAvailability().then((status) => {
      if (!cancelled) setGeminiServerKeyActive(status.hasServerKey);
    });
    return () => {
      cancelled = true;
    };
  }, [adminPass]);

  const handleRefreshResults = async () => {
    setLoadingResults(true);
    setResultsError('');
    const res = await verifyAndFetchAdminData(adminPass);
    setLoadingResults(false);
    if (!res.ok) {
      setResultsError(res.message || 'Không thể tải lại bảng điểm.');
      return;
    }
    setResults(res.results);
  };

  // Tab 1 derived lists
  const resultGrades = useMemo(
    () => Array.from(new Set(results.map((r) => r.khoi).filter(Boolean))),
    [results]
  );
  const resultClasses = useMemo(
    () => Array.from(new Set(results.map((r) => r.lop).filter(Boolean))),
    [results]
  );
  const resultCodes = useMemo(
    () => Array.from(new Set(results.map((r) => r.maDe).filter(Boolean))),
    [results]
  );

  const filteredResults = useMemo(() => {
    const q = searchName.trim().toLowerCase();
    return results.filter((r) => {
      if (filterGrade !== 'ALL' && r.khoi !== filterGrade) return false;
      if (filterClass !== 'ALL' && r.lop !== filterClass) return false;
      if (filterCode !== 'ALL' && r.maDe !== filterCode) return false;
      if (q && !r.hoTen.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [results, filterGrade, filterClass, filterCode, searchName]);

  const summaryStats = useMemo(() => {
    if (filteredResults.length === 0) {
      return { count: 0, avg: 0, max: 0 };
    }
    const sum = filteredResults.reduce((acc, r) => acc + r.tongDiem, 0);
    const max = filteredResults.reduce((m, r) => Math.max(m, r.tongDiem), 0);
    return {
      count: filteredResults.length,
      avg: sum / filteredResults.length,
      max,
    };
  }, [filteredResults]);

  // Tab 2 derived most-missed questions
  const wrongStats = useMemo<WrongQuestionStat[]>(() => {
    const map = new Map<
      string,
      {
        stat: WrongQuestionStat;
        wrongAnsMap: Map<string, number>;
      }
    >();

    for (const r of results) {
      if (statsGrade !== 'ALL' && r.khoi !== statsGrade) continue;
      if (statsCode !== 'ALL' && r.maDe !== statsCode) continue;

      for (const w of r.danhSachCauSai || []) {
        const key = `${r.khoi}|${r.maDe}|${w.phan}|${w.cauSo}`;
        let entry = map.get(key);
        if (!entry) {
          entry = {
            stat: {
              key,
              khoi: r.khoi,
              maDe: r.maDe,
              phan: w.phan,
              cauSo: w.cauSo,
              noiDungCauHoi: w.noiDungCauHoi,
              dapAnDung: w.dapAnDung,
              wrongCount: 0,
              studentNames: [],
              commonWrongAnswers: [],
            },
            wrongAnsMap: new Map(),
          };
          map.set(key, entry);
        }
        entry.stat.wrongCount += 1;
        if (r.hoTen && !entry.stat.studentNames.includes(r.hoTen)) {
          entry.stat.studentNames.push(r.hoTen);
        }
        const ansKey = w.dapAnHocSinh || 'Bỏ trống';
        entry.wrongAnsMap.set(ansKey, (entry.wrongAnsMap.get(ansKey) || 0) + 1);
      }
    }

    return Array.from(map.values())
      .map(({ stat, wrongAnsMap }) => ({
        ...stat,
        commonWrongAnswers: Array.from(wrongAnsMap.entries())
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([answer, count]) => ({ answer, count })),
      }))
      .sort((a, b) => b.wrongCount - a.wrongCount);
  }, [results, statsGrade, statsCode]);

  const maxWrongCount = wrongStats[0]?.wrongCount || 1;

  // Handle .docx / .pdf file upload & parse
  const handleProcessFile = async (file: File) => {
    setParseError('');
    setParseNote('');
    setParseWarnings([]);
    setSpecialOrangeWarning('');
    setParseProgress('');
    setParsedPdfPages([]);
    setSaveMessage(null);

    const lowerName = file.name.toLowerCase();
    const isDocx = lowerName.endsWith('.docx');
    const isPdf = lowerName.endsWith('.pdf');

    if (!isDocx && !isPdf) {
      setParseError('Vui lòng chọn file Microsoft Word (.docx) hoặc PDF (.pdf).');
      return;
    }

    setParsingType(isPdf ? 'pdf' : 'docx');
    setParsing(true);
    try {
      const opts = {
        grade: effectiveGrade,
        mode: configMode,
        durationMinutes: Math.max(1, Number(configDuration) || 45),
        scoring: { ...configScoring },
        bankConfig: configMode === 'bank' ? { ...bankCounts } : undefined,
      };
      const res = isPdf
        ? await parsePdfWithVisionAndCrop(file, opts, (msg) => setParseProgress(msg))
        : await parseDocxFile(file, opts);
      setParsedExams(res.exams);
      setParsedPdfPages(res.pdfPages || []);
      setActivePreviewIdx(0);
      setParseWarnings(res.warnings || []);
      setSpecialOrangeWarning(res.specialWarning || '');
      const aiTag = isPdf ? (res.usedAiVision ? ' (AI Vision)' : ' (Chế độ cơ bản)') : '';
      setParseNote(
        `Đã đọc thành công ${res.exams.length} đề từ file ${isPdf ? 'PDF' : 'Word'}${aiTag} "${file.name}"` +
          (res.imageCount > 0 ? ` (đã cắt/nén ${res.imageCount} hình vẽ & đồ thị).` : '.')
      );
    } catch (err) {
      setParseError(
        err instanceof Error
          ? err.message
          : `Không thể đọc file ${isPdf ? '.pdf' : '.docx'}. Vui lòng thử lại.`
      );
      setParsedExams([]);
      setParsedPdfPages([]);
    } finally {
      setParsing(false);
      setParseProgress('');
    }
  };

  const handleSaveParsedExams = async () => {
    if (parsedExams.length === 0) return;
    setSavingExams(true);
    setSaveMessage(null);

    let successCount = 0;
    const errors: string[] = [];

    for (const ex of parsedExams) {
      const res = await saveExamToSheet(adminPass, {
        ...ex,
        mode: configMode,
        bankConfig: configMode === 'bank' ? { ...bankCounts } : undefined,
        scoring: { ...configScoring },
      });
      if (res.ok) {
        successCount += 1;
      } else {
        errors.push(`${ex.code}: ${res.message || 'Lỗi lưu'}`);
      }
    }

    setSavingExams(false);
    await onExamsChanged();

    if (errors.length === 0) {
      setSaveMessage({
        type: 'ok',
        text: `Đã lưu vĩnh viễn thành công ${successCount} đề lên Google Sheet!`,
      });
      setParsedExams([]);
      setParsedPdfPages([]);
    } else {
      setSaveMessage({
        type: 'err',
        text: `Lưu được ${successCount}/${parsedExams.length} đề. Lỗi: ${errors.join('; ')}`,
      });
    }
  };

  const handleSaveEditedExam = async () => {
    if (!editingSavedExam) return;
    setSavingEdited(true);
    const res = await saveExamToSheet(adminPass, editingSavedExam);
    setSavingEdited(false);
    if (res.ok) {
      await onExamsChanged();
      setEditingSavedExam(null);
      setSaveMessage({
        type: 'ok',
        text: `Đã cập nhật đề "${editingSavedExam.code}" thành công.`,
      });
    } else {
      setSaveMessage({
        type: 'err',
        text: res.message || 'Không thể lưu thay đổi lên Google Sheet.',
      });
    }
  };

  const handleDeleteExam = (exam: Exam) => {
    setConfirmDeleteExam(exam);
  };

  const confirmDeleteAction = async () => {
    if (!confirmDeleteExam) return;
    const exam = confirmDeleteExam;
    setConfirmDeleteExam(null);

    setDeletingId(exam.id);
    const res = await deleteExamFromSheet(adminPass, exam);
    setDeletingId(null);

    if (res.ok) {
      await onExamsChanged();
      setSaveMessage({
        type: 'ok',
        text: exam.isSample
          ? `Đã ẩn đề mẫu "${exam.code}".`
          : `Đã xóa vĩnh viễn đề "${exam.code}".`,
      });
    } else {
      setSaveMessage({
        type: 'err',
        text: res.message || 'Xóa đề thất bại.',
      });
    }
  };

  const confirmDeleteAllExamsAction = async () => {
    setConfirmDeleteAllExams(false);
    setDeletingAllExams(true);
    setSaveMessage(null);

    const res = await deleteAllExamsFromSheet(adminPass, exams);
    setDeletingAllExams(false);
    await onExamsChanged();

    if (res.ok) {
      setSaveMessage({
        type: 'ok',
        text: `Đã xóa toàn bộ ${res.deletedCount} đề thi trên Google Sheet.`,
      });
    } else {
      setSaveMessage({
        type: 'err',
        text: res.message || 'Chưa thể xóa toàn bộ đề thi.',
      });
    }
  };

  const confirmClearResultsAction = async () => {
    setConfirmClearResults(false);
    setClearingResults(true);
    setResultsNotice(null);
    setResultsError('');

    const res = await clearAllSubmissionsFromSheet(adminPass);
    setClearingResults(false);

    if (res.ok) {
      setResults([]);
      setResultsNotice({
        type: 'ok',
        text: 'Đã xóa toàn bộ bảng điểm và chi tiết bài làm trên Google Sheet.',
      });
    } else {
      setResultsNotice({
        type: 'err',
        text: res.message || 'Không thể xóa toàn bộ bảng điểm.',
      });
    }
  };

  const activeParsedExam = parsedExams[activePreviewIdx] || null;

  return (
    <div className="min-h-screen math-dot-bg pb-14">
      {/* Admin Header */}
      <header className="bg-white/92 backdrop-blur-md border-b border-sky-200/70 sticky top-0 z-30">
        <div className="h-1 w-full math-rainbow-bar" aria-hidden="true" />
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 min-w-0">
            <MathBrandMark size={36} />
            <div className="text-base font-bold truncate">
              <ColorfulBrandName text={BRAND_NAME} />
              <span className="text-slate-400 font-normal"> · </span>
              <span className="font-display text-slate-700">Quản trị</span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onGoHome}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 whitespace-nowrap shrink-0"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Trang chủ</span>
            </button>

            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs sm:text-sm font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50 whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Đăng xuất</span>
            </button>
          </div>
        </div>

        {/* 3 Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-slate-100">
          <button
            type="button"
            onClick={() => setActiveTab('scores')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'scores'
                ? 'border-sky-600 text-sky-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Table2 className="w-4 h-4" />
            <span>Bảng điểm & Chi tiết câu sai</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('stats')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'stats'
                ? 'border-sky-600 text-sky-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <BarChart3 className="w-4 h-4" />
            <span>Thống kê câu hay sai nhất</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('exams')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'exams'
                ? 'border-sky-600 text-sky-600'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="w-4 h-4" />
            <span>Tải file đề & Kho đề</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('announcements')}
            className={`inline-flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 ${
              activeTab === 'announcements'
                ? 'border-teal-600 text-teal-700'
                : 'border-transparent text-slate-600 hover:text-slate-900'
            }`}
          >
            <Megaphone className="w-4 h-4" />
            <span>Thông báo & Lịch học</span>
            {announcements.filter((a) => a.active).length > 0 && (
              <span className="font-mono text-xs tabular-nums text-teal-700">
                ({announcements.filter((a) => a.active).length})
              </span>
            )}
          </button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {activeTab === 'announcements' && (
          <AdminAnnouncementsTab
            adminPass={adminPass}
            announcements={announcements}
            onAnnouncementsChanged={onAnnouncementsChanged}
          />
        )}

        {/* TAB 1: SCORES & WRONG ANSWERS */}
        {activeTab === 'scores' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  Bảng điểm học sinh
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Dữ liệu đồng bộ trực tiếp từ Google Sheet của Thầy/Cô.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefreshResults}
                  disabled={loadingResults}
                  className="inline-flex items-center gap-2 px-4 h-10 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-sm font-medium text-slate-700"
                >
                  <RefreshCw className={`w-4 h-4 ${loadingResults ? 'animate-spin' : ''}`} />
                  <span>Làm mới</span>
                </button>
                {results.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setConfirmClearResults(true)}
                    disabled={clearingResults}
                    className="inline-flex items-center gap-2 px-4 h-10 rounded-lg bg-white border border-rose-200 hover:bg-rose-50 text-sm font-medium text-rose-700"
                  >
                    {clearingResults ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Trash2 className="w-4 h-4" />
                    )}
                    <span>Xóa toàn bộ bài làm</span>
                  </button>
                )}
              </div>
            </div>

            {resultsNotice && (
              <div
                className={`flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-sm ${
                  resultsNotice.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {resultsNotice.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{resultsNotice.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setResultsNotice(null)}
                  className="p-1 opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {resultsError && (
              <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{resultsError}</span>
              </div>
            )}

            {/* Summary KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="bg-white border border-sky-100 rounded-2xl p-5 math-card-soft">
                <div className="text-xs font-medium text-slate-500">Tổng lượt thi</div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-slate-900 tabular-nums mt-1.5">
                  {summaryStats.count}
                </div>
              </div>
              <div className="bg-gradient-to-br from-sky-50/80 via-white to-white border border-sky-200/80 rounded-2xl p-5 math-card-soft">
                <div className="text-xs font-medium text-sky-800">Điểm trung bình</div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-sky-700 tabular-nums mt-1.5">
                  {formatScore(summaryStats.avg)}
                </div>
              </div>
              <div className="bg-gradient-to-br from-teal-50/80 via-white to-white border border-teal-200/80 rounded-2xl p-5 math-card-soft">
                <div className="text-xs font-medium text-teal-800">Điểm cao nhất</div>
                <div className="font-mono text-3xl sm:text-4xl font-bold text-teal-700 tabular-nums mt-1.5">
                  {formatScore(summaryStats.max)}
                </div>
              </div>
            </div>

            {/* Filters Bar */}
            <div className="bg-white border border-sky-100 rounded-2xl p-4 math-card-soft grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchName}
                  onChange={(e) => setSearchName(e.target.value)}
                  placeholder="Tìm theo tên học sinh..."
                  className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                />
              </div>

              <select
                value={filterGrade}
                onChange={(e) => setFilterGrade(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="ALL">Tất cả khối</option>
                {resultGrades.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>

              <select
                value={filterClass}
                onChange={(e) => setFilterClass(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="ALL">Tất cả lớp</option>
                {resultClasses.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>

              <select
                value={filterCode}
                onChange={(e) => setFilterCode(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
              >
                <option value="ALL">Tất cả mã đề</option>
                {resultCodes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {/* Scores Table */}
            <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                      <th className="px-4 py-3 whitespace-nowrap">Họ và tên</th>
                      <th className="px-4 py-3 whitespace-nowrap">Lớp</th>
                      <th className="px-4 py-3 whitespace-nowrap">Khối / Mã đề</th>
                      <th className="px-4 py-3 whitespace-nowrap">Thời gian</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">P1</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">P2</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">P3</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Tổng</th>
                      <th className="px-4 py-3 text-right whitespace-nowrap">Chi tiết</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredResults.length === 0 ? (
                      <tr>
                        <td colSpan={9} className="px-4 py-10 text-center text-slate-500">
                          Chưa có lượt nộp bài phù hợp với bộ lọc.
                        </td>
                      </tr>
                    ) : (
                      filteredResults.map((row) => (
                        <tr key={row.id} className="hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900 whitespace-nowrap">
                            {row.hoTen || '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700 whitespace-nowrap">
                            {row.lop || '—'}
                          </td>
                          <td className="px-4 py-3 text-slate-700">
                            <span className="font-medium">{row.khoi}</span>
                            <span className="mx-1 text-slate-400">·</span>
                            <span className="text-slate-600">{row.maDe}</span>
                          </td>
                          <td className="px-4 py-3 text-slate-600 whitespace-nowrap tabular-nums">
                            {row.thoiGianLamBai || '—'}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(row.diemPhan1)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(row.diemPhan2)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono tabular-nums text-slate-700">
                            {formatScore(row.diemPhan3)}
                          </td>
                          <td className="px-4 py-3 text-right font-mono font-bold tabular-nums text-sky-600">
                            {formatScore(row.tongDiem)}
                          </td>
                          <td className="px-4 py-3 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => setDetailModalRecord(row)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:border-sky-400 hover:text-sky-600 text-xs font-medium text-slate-700"
                            >
                              <span>Xem câu sai ({row.danhSachCauSai.length})</span>
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: MOST MISSED QUESTIONS */}
        {activeTab === 'stats' && (
          <div className="space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
                  Thống kê câu hay sai nhất
                </h1>
                <p className="text-sm text-slate-500 mt-0.5">
                  Tổng hợp số lượt học sinh làm sai theo từng câu hỏi để Thầy/Cô dễ dàng chữa đề.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRefreshResults}
                disabled={loadingResults}
                className="inline-flex items-center gap-2 px-4 h-10 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-sm font-medium text-slate-700"
              >
                <RefreshCw className={`w-4 h-4 ${loadingResults ? 'animate-spin' : ''}`} />
                <span>Làm mới</span>
              </button>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-xl">
              <select
                value={statsGrade}
                onChange={(e) => setStatsGrade(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Tất cả khối</option>
                {resultGrades.map((g) => (
                  <option key={g} value={g}>{g}</option>
                ))}
              </select>

              <select
                value={statsCode}
                onChange={(e) => setStatsCode(e.target.value)}
                className="h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ALL">Tất cả mã đề</option>
                {resultCodes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            {wrongStats.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
                Chưa có dữ liệu câu sai để thống kê.
              </div>
            ) : (
              <div className="space-y-3">
                {wrongStats.slice(0, 30).map((item, idx) => {
                  const pct = Math.max(6, Math.round((item.wrongCount / maxWrongCount) * 100));
                  return (
                    <article
                      key={item.key}
                      className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="text-sm font-semibold text-slate-900">
                          <span className="font-mono text-rose-700 mr-2">#{idx + 1}</span>
                          <span>{item.phan} · {item.cauSo}</span>
                          <span className="mx-2 text-slate-300">|</span>
                          <span className="text-slate-600 font-normal">
                            {item.khoi} · {item.maDe}
                          </span>
                        </div>
                        <span className="font-mono text-sm font-bold text-rose-700 tabular-nums whitespace-nowrap">
                          {item.wrongCount} lượt sai
                        </span>
                      </div>

                      <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-rose-500 rounded-full"
                          style={{ width: `${pct}%` }}
                        />
                      </div>

                      <MathText
                        content={item.noiDungCauHoi}
                        className="text-sm text-slate-800 bg-slate-50 border border-slate-100 rounded-lg p-3"
                      />

                      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
                        <span className="text-emerald-700">
                          Đáp án đúng:{' '}
                          <strong className="font-medium">
                            <MathText content={item.dapAnDung} inline />
                          </strong>
                        </span>
                        {item.commonWrongAnswers.length > 0 && (
                          <span className="text-slate-600">
                            Hay chọn nhầm:{' '}
                            {item.commonWrongAnswers.map((cw, i) => (
                              <span key={i} className="mr-2">
                                <span className="text-rose-700 font-medium">
                                  <MathText content={cw.answer} inline />
                                </span>{' '}
                                ({cw.count} lượt)
                              </span>
                            ))}
                          </span>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: DOCX UPLOADER & PERMANENT EXAM BANK */}
        {activeTab === 'exams' && (
          <div className="space-y-8">
            {saveMessage && (
              <div
                className={`flex items-center justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
                  saveMessage.type === 'ok'
                    ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                    : 'border-rose-200 bg-rose-50 text-rose-800'
                }`}
              >
                <div className="flex items-center gap-2">
                  {saveMessage.type === 'ok' ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  )}
                  <span>{saveMessage.text}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setSaveMessage(null)}
                  className="p-1 opacity-70 hover:opacity-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Configuration + Dropzone */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
              <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
                <div>
                  <h1 className="text-xl font-bold text-slate-900">
                    Tải đề từ file Word (.docx) hoặc PDF (.pdf)
                  </h1>
                  <p className="text-sm text-slate-500 mt-1">
                    Hỗ trợ đọc AI Vision cho PDF (công thức LaTeX, bảng số liệu HTML, tự động cắt đồ thị & bảng biến thiên), đọc nâng cao Word (.docx), nhập nhanh khóa đáp án và cắt ảnh trực tiếp.
                  </p>
                </div>
              </div>

              {/* Gemini API Key Settings Card */}
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/55 p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-sm font-bold text-indigo-950">
                    <KeyRound className="w-4 h-4 text-indigo-600" />
                    <span>Cài đặt Gemini API Key (đọc PDF AI Vision & gợi ý đáp án)</span>
                  </div>
                  <span className="text-xs font-medium text-indigo-700">
                    {geminiServerKeyActive
                      ? 'Máy chủ đã có sẵn Key'
                      : geminiKeyInput.trim()
                        ? 'Đang dùng Key lưu trên trình duyệt'
                        : 'Chưa có Key'}
                  </span>
                </div>
                <div className="flex flex-col sm:flex-row gap-2">
                  <div className="relative flex-1">
                    <input
                      type={showGeminiKey ? 'text' : 'password'}
                      value={geminiKeyInput}
                      onChange={(e) => setGeminiKeyInput(e.target.value)}
                      placeholder="Nhập Gemini API Key của Thầy/Cô (lưu cục bộ trên trình duyệt này)..."
                      className="w-full h-9 pl-3 pr-9 rounded-lg border border-indigo-200 bg-white text-xs font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={() => setShowGeminiKey((v) => !v)}
                      aria-label="Hiện/ẩn key"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
                    >
                      {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSavedGeminiApiKey(geminiKeyInput);
                        setGeminiKeySavedNotice(
                          geminiKeyInput.trim()
                            ? 'Đã lưu Gemini API Key trên trình duyệt này.'
                            : 'Đã xóa Key cục bộ.'
                        );
                        window.setTimeout(() => setGeminiKeySavedNotice(''), 2800);
                      }}
                      className="px-3.5 h-9 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold"
                    >
                      Lưu Key
                    </button>
                    {geminiKeyInput && (
                      <button
                        type="button"
                        onClick={() => {
                          setGeminiKeyInput('');
                          setSavedGeminiApiKey('');
                          setGeminiKeySavedNotice('Đã xóa Key khỏi trình duyệt.');
                          window.setTimeout(() => setGeminiKeySavedNotice(''), 2500);
                        }}
                        className="px-3 h-9 rounded-lg border border-indigo-200 bg-white hover:bg-indigo-50 text-xs font-medium text-indigo-800"
                      >
                        Xóa
                      </button>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                  <a
                    href="https://aistudio.google.com/app/api-keys"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-indigo-300 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70 hover:text-indigo-900 transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                    <span>Lấy API Key miễn phí tại Google AI Studio</span>
                  </a>
                  <span className="text-[11px] text-indigo-800/80">
                    Mở liên kết → bấm <strong>Create API key</strong> → dán vào ô trên và bấm <strong>Lưu Key</strong>.
                  </span>
                </div>
                <p className="text-[11px] text-indigo-800/80">
                  Ưu tiên sử dụng khóa hệ thống (<code className="font-mono">GEMINI_API_KEY</code>) nếu có. Key nhập tại đây chỉ lưu trong trình duyệt (<code className="font-mono">localStorage</code>) để đảm bảo đọc PDF thông minh hoạt động ngay cả khi deploy ra web ngoài.
                </p>
                {geminiKeySavedNotice && (
                  <p className="text-xs font-semibold text-emerald-700">{geminiKeySavedNotice}</p>
                )}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Grade & Mode & Duration */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      1. Khối lớp
                    </label>
                    <div className="flex flex-wrap gap-2 mb-2">
                      {DEFAULT_GRADES.map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => {
                            setConfigGrade(g);
                            setCustomGrade('');
                          }}
                          className={`px-3.5 py-2 text-xs sm:text-sm font-medium rounded-lg border transition-colors ${
                            !customGrade.trim() && configGrade === g
                              ? 'bg-sky-600 text-white border-sky-600'
                              : 'bg-white text-slate-700 border-slate-300 hover:border-sky-400'
                          }`}
                        >
                          {g}
                        </button>
                      ))}
                    </div>
                    <input
                      type="text"
                      value={customGrade}
                      onChange={(e) => setCustomGrade(e.target.value)}
                      placeholder="Hoặc tự gõ tên khối / môn mới (vd: Ôn thi THPT)"
                      className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      2. Chế độ đề
                    </label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setConfigMode('fixed')}
                        className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                          configMode === 'fixed'
                            ? 'bg-sky-50 border-sky-600 text-sky-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Đề thi cố định
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfigMode('bank')}
                        className={`px-3 py-2.5 text-sm font-medium rounded-lg border transition-colors ${
                          configMode === 'bank'
                            ? 'bg-sky-50 border-sky-600 text-sky-800'
                            : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        Ngân hàng ngẫu nhiên
                      </button>
                    </div>

                    {configMode === 'bank' && (
                      <div className="mt-3 grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Số câu P1</label>
                          <input
                            type="number"
                            min={0}
                            value={bankCounts.part1Count}
                            onChange={(e) =>
                              setBankCounts((c) => ({ ...c, part1Count: Math.max(0, Number(e.target.value) || 0) }))
                            }
                            className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Số câu P2</label>
                          <input
                            type="number"
                            min={0}
                            value={bankCounts.part2Count}
                            onChange={(e) =>
                              setBankCounts((c) => ({ ...c, part2Count: Math.max(0, Number(e.target.value) || 0) }))
                            }
                            className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                          />
                        </div>
                        <div>
                          <label className="block text-xs text-slate-600 mb-1">Số câu P3</label>
                          <input
                            type="number"
                            min={0}
                            value={bankCounts.part3Count}
                            onChange={(e) =>
                              setBankCounts((c) => ({ ...c, part3Count: Math.max(0, Number(e.target.value) || 0) }))
                            }
                            className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                          />
                        </div>
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-1.5">
                      3. Thời gian làm bài (phút)
                    </label>
                    <input
                      type="number"
                      min={1}
                      value={configDuration}
                      onChange={(e) => setConfigDuration(Math.max(1, Number(e.target.value) || 45))}
                      className="w-40 h-10 px-3 rounded-lg border border-slate-300 font-mono text-sm focus:outline-none focus:ring-2 focus:ring-sky-600"
                    />
                  </div>
                </div>

                {/* Scoring presets + custom inputs */}
                <div className="space-y-4">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 mb-2">
                      4. Thang điểm (tổng 10,0 điểm)
                    </label>
                    <div className="space-y-2 mb-3">
                      {SCORING_PRESETS.map((preset) => {
                        const isMatch =
                          configScoring.part1Total === preset.part1Total &&
                          configScoring.part2PerItem === preset.part2PerItem &&
                          configScoring.part3Total === preset.part3Total;
                        return (
                          <button
                            key={preset.id}
                            type="button"
                            onClick={() =>
                              setConfigScoring({
                                part1Total: preset.part1Total,
                                part2PerItem: preset.part2PerItem,
                                part3Total: preset.part3Total,
                              })
                            }
                            className={`w-full text-left px-3.5 py-2.5 rounded-lg border flex flex-col sm:flex-row sm:items-center justify-between gap-1 transition-colors ${
                              isMatch
                                ? 'bg-sky-50 border-sky-600 text-sky-950'
                                : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-700'
                            }`}
                          >
                            <span className="text-sm font-semibold">{preset.label}</span>
                            <span className="text-xs font-mono text-slate-600">{preset.summary}</span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tổng P1 (đ)</label>
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          value={configScoring.part1Total}
                          onChange={(e) =>
                            setConfigScoring((s) => ({ ...s, part1Total: Math.max(0, Number(e.target.value) || 0) }))
                          }
                          className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">P2 / ý (đ)</label>
                        <input
                          type="number"
                          step="0.05"
                          min={0}
                          value={configScoring.part2PerItem}
                          onChange={(e) =>
                            setConfigScoring((s) => ({ ...s, part2PerItem: Math.max(0, Number(e.target.value) || 0) }))
                          }
                          className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs text-slate-600 mb-1">Tổng P3 (đ)</label>
                        <input
                          type="number"
                          step="0.25"
                          min={0}
                          value={configScoring.part3Total}
                          onChange={(e) =>
                            setConfigScoring((s) => ({ ...s, part3Total: Math.max(0, Number(e.target.value) || 0) }))
                          }
                          className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white font-mono text-sm"
                        />
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Dropzone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) handleProcessFile(file);
                }}
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-2xl p-9 text-center cursor-pointer transition-all duration-150 ${
                  isDragging
                    ? 'border-sky-600 bg-sky-50 scale-[1.01]'
                    : 'border-sky-200 bg-gradient-to-b from-sky-50/50 to-slate-50/50 hover:border-sky-400 hover:bg-sky-50/60'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".docx,.pdf"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleProcessFile(file);
                    e.target.value = '';
                  }}
                />
                {parsing ? (
                  <div className="space-y-2 text-sky-600">
                    <Loader2 className="w-8 h-8 mx-auto animate-spin" />
                    <div className="text-sm font-semibold">
                      {parseProgress ||
                        (parsingType === 'pdf'
                          ? 'Đang xử lý PDF (render ảnh nét cao, AI Vision & tự động cắt đồ thị)...'
                          : 'Đang giải nén & đọc file Word...')}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    <div className="w-12 h-12 mx-auto rounded-2xl bg-white border border-sky-200 shadow-xs flex items-center justify-center text-sky-600">
                      <FileUp className="w-6 h-6" />
                    </div>
                    <div className="text-sm font-semibold text-slate-900">
                      Kéo thả file Word (.docx) hoặc PDF (.pdf) vào đây hoặc bấm để chọn file
                    </div>
                    <div className="text-xs text-slate-500">
                      Khối lưu: <strong>{effectiveGrade}</strong> · Chế độ:{' '}
                      <strong>{configMode === 'bank' ? 'Ngân hàng ngẫu nhiên' : 'Đề cố định'}</strong> ·{' '}
                      {configDuration} phút
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Với file PDF: tự động trích xuất biểu đồ, đồ thị, hình vẽ, bảng biến thiên và bảng số liệu chuẩn xác; câu nào thiếu đáp án sẽ được tô vàng để Thầy/Cô chọn tay nhanh.
                    </div>
                  </div>
                )}
              </div>

              {parseError && (
                <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{parseError}</span>
                </div>
              )}

              {parseNote && (
                <div className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{parseNote}</span>
                </div>
              )}

              {specialOrangeWarning && (
                <div className="rounded-xl border-2 border-orange-400 bg-orange-50 px-4 py-3.5 text-sm text-orange-950 flex items-start gap-2.5">
                  <AlertTriangle className="w-5 h-5 shrink-0 text-orange-600 mt-0.5" />
                  <span className="font-medium leading-relaxed">{specialOrangeWarning}</span>
                </div>
              )}

              {parseWarnings.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-900 space-y-1">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                    <span>Lưu ý kiểm tra trước khi lưu:</span>
                  </div>
                  <ul className="list-disc pl-5 space-y-0.5 text-amber-800">
                    {parseWarnings.map((w, idx) => (
                      <li key={idx}>{w}</li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            {/* Preview & Quick Edit Screen */}
            {parsedExams.length > 0 && activeParsedExam && (
              <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <h2 className="text-lg font-bold text-slate-900">
                      Xem trước & chỉnh sửa nhanh trước khi lưu
                    </h2>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Các dấu gạch chân đánh dấu đáp án đã được làm sạch khỏi nội dung hiển thị cho học sinh.
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setParsedExams([]);
                        setParsedPdfPages([]);
                        setSpecialOrangeWarning('');
                      }}
                      className="px-3.5 h-10 rounded-lg border border-slate-300 text-sm font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Hủy bản nháp
                    </button>
                    <button
                      type="button"
                      disabled={savingExams}
                      onClick={handleSaveParsedExams}
                      className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-sm font-semibold text-white whitespace-nowrap"
                    >
                      {savingExams ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : (
                        <Save className="w-4 h-4" />
                      )}
                      <span>
                        {parsedExams.length > 1
                          ? `Lưu tất cả ${parsedExams.length} đề`
                          : 'Lưu đề vĩnh viễn'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Multi-exam switcher if 1 file contained multiple exam codes */}
                {parsedExams.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 p-1 bg-slate-100 rounded-lg">
                    {parsedExams.map((ex, i) => (
                      <button
                        key={ex.id}
                        type="button"
                        onClick={() => setActivePreviewIdx(i)}
                        className={`px-3.5 py-2 text-sm font-medium rounded-md transition-colors ${
                          i === activePreviewIdx
                            ? 'bg-white text-sky-600 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {ex.code}
                      </button>
                    ))}
                  </div>
                )}

                <ExamEditor
                  exam={activeParsedExam}
                  pdfPages={parsedPdfPages}
                  onChange={(updated) => {
                    setParsedExams((prev) =>
                      prev.map((item, i) => (i === activePreviewIdx ? updated : item))
                    );
                  }}
                />
              </section>
            )}

            {/* List of permanently saved exams */}
            <section className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-slate-900">
                    Danh sách đề đã lưu ({exams.length})
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Toàn bộ đề vĩnh viễn trên Google Sheet và các đề mẫu kiểm tra.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => onExamsChanged()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Đồng bộ lại</span>
                  </button>
                  {exams.length > 0 && (
                    <button
                      type="button"
                      disabled={deletingAllExams}
                      onClick={() => setConfirmDeleteAllExams(true)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50"
                    >
                      {deletingAllExams ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="w-3.5 h-3.5" />
                      )}
                      <span>Xóa toàn bộ bài thi</span>
                    </button>
                  )}
                </div>
              </div>

              {exams.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  Chưa có đề nào trong kho.
                </div>
              ) : (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-xl overflow-hidden">
                  {exams.map((exam) => (
                    <div
                      key={exam.id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-50"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span className="font-semibold text-sm text-slate-900">{exam.code}</span>
                          <span className="text-xs text-slate-500">· {exam.grade}</span>
                          <span className="text-xs text-sky-600">
                            · {exam.mode === 'bank' ? 'Ngân hàng ngẫu nhiên' : 'Đề cố định'}
                          </span>
                          {exam.isSample && (
                            <span className="text-xs text-amber-700 font-medium">· Đề mẫu</span>
                          )}
                        </div>
                        <div className="text-xs text-slate-500 tabular-nums">
                          {exam.durationMinutes} phút · P1: {exam.part1.length} · P2: {exam.part2.length} · P3: {exam.part3.length} · Thang P1 {formatScore(exam.scoring.part1Total)}đ / P2 {formatScore(exam.scoring.part2PerItem)}đ/ý / P3 {formatScore(exam.scoring.part3Total)}đ
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingSavedExam(structuredClone(exam))}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:border-sky-400 hover:text-sky-600"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Chỉnh sửa</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingId === exam.id}
                          onClick={() => handleDeleteExam(exam)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-white border border-rose-200 rounded-lg hover:bg-rose-50"
                        >
                          {deletingId === exam.id ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Trash2 className="w-3.5 h-3.5" />
                          )}
                          <span>{exam.isSample ? 'Ẩn mẫu' : 'Xóa vĩnh viễn'}</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
      </main>

      {/* Modal: Wrong Answers Detail for a Student Submission */}
      {detailModalRecord && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setDetailModalRecord(null)}
          />
          <div className="relative bg-white rounded-2xl max-w-3xl w-full max-h-[85vh] flex flex-col shadow-xl border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Chi tiết câu sai · {detailModalRecord.hoTen}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                  {detailModalRecord.lop} · {detailModalRecord.khoi} · {detailModalRecord.maDe} · Tổng điểm:{' '}
                  <strong className="text-sky-600">{formatScore(detailModalRecord.tongDiem)}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailModalRecord(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-3 flex-1">
              {detailModalRecord.danhSachCauSai.length === 0 ? (
                <div className="py-10 text-center text-emerald-700 font-medium">
                  Học sinh làm đúng toàn bộ bài thi.
                </div>
              ) : (
                detailModalRecord.danhSachCauSai.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded-xl border border-slate-200 p-4 space-y-2.5 bg-white"
                  >
                    <div className="text-sm font-bold text-slate-900">
                      {item.phan}
                      {item.cauSo ? ` · ${item.cauSo}` : ''}
                    </div>
                    {item.noiDungCauHoi && (
                      <MathText
                        content={item.noiDungCauHoi}
                        className="text-sm text-slate-800 bg-slate-50 border border-slate-100 rounded-lg p-3"
                      />
                    )}
                    {(item.dapAnHocSinh || item.dapAnDung) && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm">
                        <div className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-rose-900">
                          <div className="text-xs font-medium text-rose-700 mb-0.5">Học sinh chọn</div>
                          <MathText content={item.dapAnHocSinh || 'Bỏ trống'} inline />
                        </div>
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-emerald-900">
                          <div className="text-xs font-medium text-emerald-700 mb-0.5">Đáp án đúng</div>
                          <MathText content={item.dapAnDung || '—'} inline />
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Saved Exam */}
      {editingSavedExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setEditingSavedExam(null)}
          />
          <div className="relative bg-white rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-xl border border-slate-200">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
              <h3 className="text-lg font-bold text-slate-900">
                Chỉnh sửa đề: {editingSavedExam.code}
              </h3>
              <button
                type="button"
                onClick={() => setEditingSavedExam(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 overflow-y-auto flex-1">
              <ExamEditor exam={editingSavedExam} onChange={setEditingSavedExam} />
            </div>
            <div className="px-6 py-4 border-t border-slate-200 flex items-center justify-end gap-2.5 bg-slate-50 rounded-b-2xl">
              <button
                type="button"
                onClick={() => setEditingSavedExam(null)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={savingEdited}
                onClick={handleSaveEditedExam}
                className="inline-flex items-center gap-2 px-5 h-10 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:bg-sky-400 text-sm font-semibold text-white"
              >
                {savingEdited ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Lưu cập nhật vĩnh viễn</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete Exam */}
      {confirmDeleteExam && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setConfirmDeleteExam(null)}
          />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  {confirmDeleteExam.isSample ? 'Ẩn đề mẫu?' : 'Xóa vĩnh viễn đề thi?'}
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  {confirmDeleteExam.isSample
                    ? `Đề mẫu "${confirmDeleteExam.code}" sẽ được ẩn khỏi danh sách trên thiết bị này.`
                    : `Đề "${confirmDeleteExam.code}" (${confirmDeleteExam.grade}) sẽ bị xóa vĩnh viễn khỏi Google Sheet. Thao tác này không thể hoàn tác.`}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteExam(null)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteAction()}
                className="px-4 h-10 rounded-lg bg-rose-700 hover:bg-rose-800 text-sm font-semibold text-white"
              >
                {confirmDeleteExam.isSample ? 'Ẩn đề mẫu' : 'Xóa vĩnh viễn'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Delete ALL Exams */}
      {confirmDeleteAllExams && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setConfirmDeleteAllExams(false)}
          />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Xóa toàn bộ bài thi ({exams.length} đề)?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Tất cả đề thi đã lưu trên Google Sheet sẽ bị xóa sạch tự động và không thể hoàn tác. Thầy/Cô có chắc chắn muốn tiếp tục?
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteAllExams(false)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void confirmDeleteAllExamsAction()}
                className="px-4 h-10 rounded-lg bg-rose-700 hover:bg-rose-800 text-sm font-semibold text-white"
              >
                Xóa tất cả trên Google Sheet
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Confirm Clear ALL Submissions */}
      {confirmClearResults && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="absolute inset-0 bg-slate-900/50"
            onClick={() => setConfirmClearResults(false)}
          />
          <div className="relative bg-white rounded-2xl max-w-md w-full p-6 shadow-xl border border-slate-200 space-y-4">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-100 text-rose-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Xóa toàn bộ bảng điểm ({results.length} lượt)?
                </h3>
                <p className="text-sm text-slate-600 mt-1">
                  Toàn bộ điểm thi và chi tiết câu sai của học sinh trên Google Sheet sẽ bị xóa sạch. Thao tác này không thể hoàn tác.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearResults(false)}
                className="px-4 h-10 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void confirmClearResultsAction()}
                className="px-4 h-10 rounded-lg bg-rose-700 hover:bg-rose-800 text-sm font-semibold text-white"
              >
                Xóa sạch bảng điểm
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
