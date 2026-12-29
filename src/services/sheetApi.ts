import { GOOGLE_SCRIPT_URL } from '../config/sheetConfig';
import { SAMPLE_EXAMS } from '../data/sampleExams';
import type { Exam, SubmissionRecord, WrongAnswerItem } from '../types/exam';

const CACHE_EXAMS_KEY = 'tb_ct_cached_exams_v1';
const HIDDEN_SAMPLES_KEY = 'tb_ct_hidden_samples_v1';
const PENDING_SUBMISSIONS_KEY = 'tb_ct_pending_submissions_v1';
const LOCAL_SUBMISSIONS_KEY = 'tb_ct_local_submissions_v1';

function parseMaybeJson<T>(val: unknown, fallback: T): T {
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  if (val !== undefined && val !== null) return val as T;
  return fallback;
}

function normalizeRemoteExam(raw: Record<string, unknown>): Exam | null {
  try {
    // Handle case where GAS stores exam payload inside an `exam` or `data` JSON string field
    const candidate =
      raw.exam && typeof raw.exam === 'object'
        ? (raw.exam as Record<string, unknown>)
        : raw.examJson
          ? parseMaybeJson<Record<string, unknown>>(raw.examJson, raw)
          : raw;

    const part1 = parseMaybeJson(candidate.part1 ?? candidate.phan1, []);
    const part2 = parseMaybeJson(candidate.part2 ?? candidate.phan2, []);
    const part3 = parseMaybeJson(candidate.part3 ?? candidate.phan3, []);

    if (!Array.isArray(part1) && !Array.isArray(part2) && !Array.isArray(part3)) {
      return null;
    }

    const scoringRaw = parseMaybeJson<Record<string, unknown>>(
      candidate.scoring ?? candidate.thangDiem,
      {}
    );
    const bankRaw = parseMaybeJson<Record<string, unknown> | undefined>(
      candidate.bankConfig ?? candidate.cauHinhNganHang,
      undefined
    );

    const id = String(candidate.id ?? raw.id ?? `remote_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`);
    const grade = String(candidate.grade ?? candidate.khoi ?? raw.khoi ?? 'Toán 12');
    const code = String(candidate.code ?? candidate.maDe ?? raw.maDe ?? candidate.title ?? 'Đề thi');
    const title = String(candidate.title ?? candidate.tenDe ?? code);
    const mode = String(candidate.mode ?? candidate.cheDo ?? 'fixed') === 'bank' ? 'bank' : 'fixed';
    const durationMinutes = Number(candidate.durationMinutes ?? candidate.thoiGian ?? 45) || 45;

    return {
      id,
      grade,
      code,
      title,
      mode,
      durationMinutes,
      scoring: {
        part1Total: Number(scoringRaw.part1Total ?? scoringRaw.diemPhan1 ?? 4.5),
        part2PerItem: Number(scoringRaw.part2PerItem ?? scoringRaw.diemMoiYPhan2 ?? 0.25),
        part3Total: Number(scoringRaw.part3Total ?? scoringRaw.diemPhan3 ?? 1.5),
      },
      bankConfig:
        mode === 'bank'
          ? {
              part1Count: Number(bankRaw?.part1Count ?? bankRaw?.soCauP1 ?? 18) || 18,
              part2Count: Number(bankRaw?.part2Count ?? bankRaw?.soCauP2 ?? 2) || 2,
              part3Count: Number(bankRaw?.part3Count ?? bankRaw?.soCauP3 ?? 4) || 4,
            }
          : undefined,
      part1: Array.isArray(part1) ? part1 : [],
      part2: Array.isArray(part2) ? part2 : [],
      part3: Array.isArray(part3) ? part3 : [],
      createdAt: String(candidate.createdAt ?? raw.createdAt ?? ''),
      updatedAt: String(candidate.updatedAt ?? raw.updatedAt ?? ''),
      isSample: Boolean(candidate.isSample),
    };
  } catch {
    return null;
  }
}

export function getHiddenSampleIds(): string[] {
  try {
    const raw = localStorage.getItem(HIDDEN_SAMPLES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function hideSampleExam(sampleId: string): void {
  try {
    const existing = new Set(getHiddenSampleIds());
    existing.add(sampleId);
    localStorage.setItem(HIDDEN_SAMPLES_KEY, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore
  }
}

export function mergeWithSamples(remoteExams: Exam[]): Exam[] {
  const hidden = new Set(getHiddenSampleIds());
  const remoteIds = new Set(remoteExams.map((e) => e.id));
  const samples = SAMPLE_EXAMS.filter((s) => !hidden.has(s.id) && !remoteIds.has(s.id));
  return [...remoteExams, ...samples];
}

export function getCachedExams(): Exam[] {
  try {
    const raw = localStorage.getItem(CACHE_EXAMS_KEY);
    if (!raw) return mergeWithSamples([]);
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return mergeWithSamples(parsed);
    }
  } catch {
    // Ignore
  }
  return mergeWithSamples([]);
}

export function saveCachedExams(remoteExams: Exam[]): void {
  try {
    const nonSamples = remoteExams.filter((e) => !e.isSample);
    localStorage.setItem(CACHE_EXAMS_KEY, JSON.stringify(nonSamples));
  } catch {
    // Ignore quota overflow (e.g. if many large images)
  }
}

export async function fetchExamsFromSheet(): Promise<{
  exams: Exam[];
  remoteCount: number;
  error?: string;
}> {
  try {
    const url = `${GOOGLE_SCRIPT_URL}?action=get_exams&_t=${Date.now()}`;
    const res = await fetch(url, { method: 'GET', redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    const text = await res.text();
    const json = JSON.parse(text);

    let rawList: unknown[] = [];
    if (Array.isArray(json)) {
      rawList = json;
    } else if (json && Array.isArray(json.exams)) {
      rawList = json.exams;
    } else if (json && Array.isArray(json.data)) {
      rawList = json.data;
    } else if (json && Array.isArray(json.items)) {
      rawList = json.items;
    }

    const parsed: Exam[] = [];
    for (const item of rawList) {
      if (item && typeof item === 'object') {
        const normalized = normalizeRemoteExam(item as Record<string, unknown>);
        if (normalized) parsed.push(normalized);
      }
    }

    saveCachedExams(parsed);
    return {
      exams: mergeWithSamples(parsed),
      remoteCount: parsed.length,
    };
  } catch (err) {
    return {
      exams: getCachedExams(),
      remoteCount: 0,
      error: err instanceof Error ? err.message : 'Không thể kết nối kho đề trực tuyến',
    };
  }
}

function normalizeWrongList(raw: unknown): WrongAnswerItem[] {
  const arr = parseMaybeJson<unknown[]>(raw, []);
  if (!Array.isArray(arr)) return [];
  return arr
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      phan: String(item.phan ?? item.part ?? ''),
      cauSo: String(item.cauSo ?? item.questionNumber ?? ''),
      noiDungCauHoi: String(item.noiDungCauHoi ?? item.content ?? ''),
      dapAnHocSinh: String(item.dapAnHocSinh ?? item.studentAnswer ?? 'Bỏ trống'),
      dapAnDung: String(item.dapAnDung ?? item.correctAnswer ?? ''),
    }));
}

function normalizeSubmissionRow(raw: Record<string, unknown>, idx: number): SubmissionRecord {
  const diemP1 = Number(String(raw.diemPhan1 ?? raw['Điểm P1'] ?? raw.p1 ?? 0).replace(',', '.')) || 0;
  const diemP2 = Number(String(raw.diemPhan2 ?? raw['Điểm P2'] ?? raw.p2 ?? 0).replace(',', '.')) || 0;
  const diemP3 = Number(String(raw.diemPhan3 ?? raw['Điểm P3'] ?? raw.p3 ?? 0).replace(',', '.')) || 0;
  const tongDiem =
    Number(String(raw.tongDiem ?? raw['Tổng điểm'] ?? raw.score ?? diemP1 + diemP2 + diemP3).replace(',', '.')) ||
    0;

  return {
    id: String(raw.id ?? `sub_${idx}_${Date.now()}`),
    submittedAt: String(raw.submittedAt ?? raw.timestamp ?? raw['Thời gian nộp'] ?? raw.thoiGianNop ?? ''),
    khoi: String(raw.khoi ?? raw['Khối'] ?? raw.grade ?? ''),
    maDe: String(raw.maDe ?? raw['Mã đề'] ?? raw.examCode ?? ''),
    hoTen: String(raw.hoTen ?? raw['Họ tên'] ?? raw['Họ và tên'] ?? raw.fullName ?? ''),
    lop: String(raw.lop ?? raw['Lớp'] ?? raw.className ?? ''),
    thoiGianLamBai: String(raw.thoiGianLamBai ?? raw['Thời gian làm bài'] ?? raw.duration ?? ''),
    diemPhan1: diemP1,
    diemPhan2: diemP2,
    diemPhan3: diemP3,
    tongDiem,
    danhSachCauSai: normalizeWrongList(raw.danhSachCauSai ?? raw['Chi tiết câu sai'] ?? raw.wrongAnswers),
    syncStatus: 'synced',
  };
}

function isGasErrorResponse(obj: Record<string, unknown>): boolean {
  if (obj.ok === false || obj.success === false || Boolean(obj.error)) return true;

  if (typeof obj.status === 'string') {
    const st = obj.status.trim().toLowerCase();
    if (st && st !== 'ok' && st !== 'success') return true;
  }

  if (typeof obj.result === 'string') {
    const res = obj.result.trim().toLowerCase();
    if (res && res !== 'ok' && res !== 'success') return true;
  }

  return false;
}

export async function verifyAndFetchAdminData(pass: string): Promise<{
  ok: boolean;
  results: SubmissionRecord[];
  message?: string;
}> {
  const trimmed = pass.trim();
  if (!trimmed) {
    return { ok: false, results: [], message: 'Vui lòng nhập mật khẩu quản trị.' };
  }

  try {
    const url = `${GOOGLE_SCRIPT_URL}?pass=${encodeURIComponent(trimmed)}&_t=${Date.now()}`;
    const res = await fetch(url, { method: 'GET', redirect: 'follow' });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const text = await res.text();
    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return {
        ok: false,
        results: [],
        message: 'Phản hồi từ Google Sheet không hợp lệ. Vui lòng kiểm tra lại Google Apps Script.',
      };
    }

    if (json && typeof json === 'object' && !Array.isArray(json)) {
      const obj = json as Record<string, unknown>;
      if (isGasErrorResponse(obj)) {
        return {
          ok: false,
          results: [],
          message: String(obj.message ?? obj.error ?? 'Mật khẩu quản trị không chính xác.'),
        };
      }

      const rawRows =
        (Array.isArray(obj.results) && obj.results) ||
        (Array.isArray(obj.data) && obj.data) ||
        (Array.isArray(obj.rows) && obj.rows) ||
        (Array.isArray(obj.records) && obj.records) ||
        null;

      const hasExplicitSuccess =
        obj.ok === true ||
        obj.success === true ||
        (typeof obj.status === 'string' &&
          ['ok', 'success'].includes(obj.status.trim().toLowerCase()));

      if (!hasExplicitSuccess && rawRows === null) {
        return {
          ok: false,
          results: [],
          message: String(obj.message ?? 'Mật khẩu quản trị không chính xác.'),
        };
      }

      const results = (rawRows || [])
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, i) => normalizeSubmissionRow(r, i));

      return { ok: true, results };
    }

    if (Array.isArray(json)) {
      const results = json
        .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
        .map((r, i) => normalizeSubmissionRow(r, i));
      return { ok: true, results };
    }

    return {
      ok: false,
      results: [],
      message: 'Mật khẩu quản trị không chính xác.',
    };
  } catch (err) {
    return {
      ok: false,
      results: [],
      message:
        err instanceof Error
          ? `Không thể kết nối tới Google Apps Script (${err.message}).`
          : 'Không thể xác thực lúc này.',
    };
  }
}

export function getPendingSubmissions(): SubmissionRecord[] {
  try {
    const raw = localStorage.getItem(PENDING_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function savePendingSubmissions(list: SubmissionRecord[]): void {
  try {
    localStorage.setItem(PENDING_SUBMISSIONS_KEY, JSON.stringify(list));
  } catch {
    // Ignore
  }
}

export function saveLocalSubmissionBackup(record: SubmissionRecord): void {
  try {
    const raw = localStorage.getItem(LOCAL_SUBMISSIONS_KEY);
    const list: SubmissionRecord[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((item) => item.id !== record.id);
    filtered.unshift(record);
    localStorage.setItem(LOCAL_SUBMISSIONS_KEY, JSON.stringify(filtered.slice(0, 50)));
  } catch {
    // Ignore
  }
}

export function removePendingSubmission(id: string): void {
  const remaining = getPendingSubmissions().filter((item) => item.id !== id);
  savePendingSubmissions(remaining);
}

export async function submitExamResultToSheet(
  record: SubmissionRecord
): Promise<{ ok: boolean; message?: string }> {
  const payload = {
    khoi: record.khoi,
    maDe: record.maDe,
    hoTen: record.hoTen,
    lop: record.lop,
    thoiGianLamBai: record.thoiGianLamBai,
    diemPhan1: record.diemPhan1,
    diemPhan2: record.diemPhan2,
    diemPhan3: record.diemPhan3,
    tongDiem: record.tongDiem,
    danhSachCauSai: record.danhSachCauSai,
  };

  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify(payload),
      redirect: 'follow',
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const text = await res.text();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      if (isGasErrorResponse(json)) {
        throw new Error(String(json.message ?? json.error ?? 'Lỗi lưu dữ liệu'));
      }
    } catch (parseErr) {
      if (parseErr instanceof Error && parseErr.message !== '' && !text.trim().startsWith('<')) {
        if (/lỗi|error|unauthorized|sai mật khẩu/i.test(text)) {
          throw parseErr;
        }
      }
    }

    removePendingSubmission(record.id);
    saveLocalSubmissionBackup({ ...record, syncStatus: 'synced' });
    return { ok: true };
  } catch (err) {
    // Save to pending queue so user can retry later
    const pending = getPendingSubmissions().filter((item) => item.id !== record.id);
    pending.push({ ...record, syncStatus: 'failed' });
    savePendingSubmissions(pending);
    saveLocalSubmissionBackup({ ...record, syncStatus: 'failed' });

    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Mất kết nối mạng',
    };
  }
}

export async function saveExamToSheet(
  pass: string,
  exam: Exam
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'save_exam',
        pass: pass.trim(),
        exam: {
          ...exam,
          isSample: false,
          updatedAt: new Date().toISOString(),
        },
      }),
      redirect: 'follow',
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      if (isGasErrorResponse(json)) {
        return {
          ok: false,
          message: String(json.message ?? json.error ?? 'Không thể lưu đề lên Google Sheet.'),
        };
      }
    } catch {
      if (/error|lỗi|unauthorized|sai mật khẩu/i.test(text)) {
        return { ok: false, message: text.slice(0, 160) };
      }
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi kết nối khi lưu đề.',
    };
  }
}

export async function deleteExamFromSheet(
  pass: string,
  exam: Exam
): Promise<{ ok: boolean; message?: string }> {
  if (exam.isSample) {
    hideSampleExam(exam.id);
    return { ok: true };
  }

  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'delete_exam',
        pass: pass.trim(),
        id: exam.id,
        examId: exam.id,
        maDe: exam.code,
        khoi: exam.grade,
      }),
      redirect: 'follow',
    });

    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const text = await res.text();
    try {
      const json = JSON.parse(text) as Record<string, unknown>;
      if (isGasErrorResponse(json)) {
        return {
          ok: false,
          message: String(json.message ?? json.error ?? 'Không thể xóa đề trên Google Sheet.'),
        };
      }
    } catch {
      if (/error|lỗi|unauthorized|sai mật khẩu/i.test(text)) {
        return { ok: false, message: text.slice(0, 160) };
      }
    }

    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi kết nối khi xóa đề.',
    };
  }
}
