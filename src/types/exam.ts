export type OptionKey = 'A' | 'B' | 'C' | 'D';
export type StatementKey = 'a' | 'b' | 'c' | 'd';
export type ExamMode = 'fixed' | 'bank';

export interface Part1Option {
  id?: string;
  key: OptionKey;
  text: string;
  images?: string[];
}

export interface Part1Question {
  id: string;
  number: number;
  content: string;
  images?: string[];
  options: Part1Option[];
  correctAnswer: OptionKey | '';
  correctOptionId?: string;
  warning?: boolean;
  warningReason?: string;
  aiSuggested?: boolean;
}

export interface Part2Statement {
  key: StatementKey;
  text: string;
  images?: string[];
  correct: boolean | null;
  aiSuggested?: boolean;
}

export interface Part2Question {
  id: string;
  number: number;
  content: string;
  images?: string[];
  statements: Part2Statement[];
  warning?: boolean;
  warningReason?: string;
  aiSuggested?: boolean;
}

export interface Part3Question {
  id: string;
  number: number;
  content: string;
  images?: string[];
  correctAnswer: string;
  warning?: boolean;
  warningReason?: string;
  aiSuggested?: boolean;
}

export interface ScoringConfig {
  part1Total: number;
  part2PerItem: number;
  part3Total: number;
}

export interface BankConfig {
  part1Count: number;
  part2Count: number;
  part3Count: number;
}

export interface Exam {
  id: string;
  grade: string;
  code: string;
  title: string;
  mode: ExamMode;
  durationMinutes: number;
  scoring: ScoringConfig;
  bankConfig?: BankConfig;
  part1: Part1Question[];
  part2: Part2Question[];
  part3: Part3Question[];
  isSample?: boolean;
  createdAt?: string;
  updatedAt?: string;
}

export interface StudentInfo {
  fullName: string;
  className: string;
  grade: string;
  examId: string;
  examCode: string;
  variantLabel?: string;
}

export interface StudentAnswers {
  part1: Record<string, OptionKey>;
  part2: Record<string, Partial<Record<StatementKey, boolean>>>;
  part3: Record<string, string>;
}

export interface WrongAnswerItem {
  phan: string;
  cauSo: string;
  noiDungCauHoi: string;
  dapAnHocSinh: string;
  dapAnDung: string;
}

export interface ScoreResult {
  diemPhan1: number;
  diemPhan2: number;
  diemPhan3: number;
  tongDiem: number;
  p1Correct: number;
  p1Total: number;
  p2Correct: number;
  p2Total: number;
  p3Correct: number;
  p3Total: number;
  danhSachCauSai: WrongAnswerItem[];
}

export interface SubmissionRecord {
  id: string;
  submittedAt: string;
  khoi: string;
  maDe: string;
  hoTen: string;
  lop: string;
  thoiGianLamBai: string;
  durationSeconds?: number;
  diemPhan1: number;
  diemPhan2: number;
  diemPhan3: number;
  tongDiem: number;
  danhSachCauSai: WrongAnswerItem[];
  syncStatus?: 'synced' | 'pending' | 'failed';
}

export interface BankCycleState {
  bankId: string;
  cycleNumber: number;
  sourceSignature: string;
  variants: Exam[];
  usedP1Ids: string[];
  usedP2Ids: string[];
  usedP3Ids: string[];
  totalP1: number;
  totalP2: number;
  totalP3: number;
  createdAt: string;
}

export interface WrongQuestionStat {
  key: string;
  khoi: string;
  maDe: string;
  phan: string;
  cauSo: string;
  noiDungCauHoi: string;
  dapAnDung: string;
  wrongCount: number;
  studentNames: string[];
  commonWrongAnswers: Array<{ answer: string; count: number }>;
}

export type AnnouncementType = 'info' | 'important' | 'schedule';

export interface ScheduleAttachment {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  dataUrl?: string;
  storedLocallyOnly?: boolean;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  type: AnnouncementType;
  pinned: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  externalUrl?: string;
  attachment?: ScheduleAttachment;
  syncScope?: 'sheet' | 'local';
  deleted?: boolean;
}

export interface StudentHistoryEntry {
  id: string;
  submittedAt: string;
  student: StudentInfo;
  examSnapshot: Exam;
  answers: StudentAnswers;
  score: ScoreResult;
  elapsedSeconds: number;
  autoSubmitted: boolean;
  syncStatus: 'saving' | 'synced' | 'failed';
  sourceBankId?: string;
}

export type AppView = 'home' | 'exam' | 'result' | 'admin' | 'history';
