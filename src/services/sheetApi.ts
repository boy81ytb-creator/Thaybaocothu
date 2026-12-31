import { GOOGLE_SCRIPT_URL, GOOGLE_SHEET_LINK } from '../config/sheetConfig';
import { SAMPLE_EXAMS } from '../data/sampleExams';
import type { Announcement, Exam, SubmissionRecord, WrongAnswerItem } from '../types/exam';
import {
  deleteAttachmentBlob,
  isTombstonedAnnouncement,
  loadLocalAnnouncements,
  mergeAnnouncements,
  saveAttachmentBlob,
  saveLocalAnnouncements,
  sortAnnouncements,
} from './announcementStorage';
import { ensureExamUnderSizeLimit } from '../utils/imageCompress';

const ANNOUNCEMENT_ID_PREFIX = '__ann_';
const ANNOUNCEMENT_GRADE_TAG = '__THONG_BAO__';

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

function extractAnnouncementFromExamRecord(exam: Exam): Announcement | null {
  if (!exam.id.startsWith(ANNOUNCEMENT_ID_PREFIX) && exam.grade !== ANNOUNCEMENT_GRADE_TAG) {
    return null;
  }
  const metaJson = exam.part1?.[0]?.content;
  if (!metaJson) return null;
  try {
    const parsed = JSON.parse(metaJson) as Partial<Announcement>;
    if (!parsed || !parsed.id || !parsed.title) return null;
    return {
      id: String(parsed.id),
      title: String(parsed.title),
      content: String(parsed.content ?? ''),
      type:
        parsed.type === 'important' || parsed.type === 'schedule' ? parsed.type : 'info',
      pinned: Boolean(parsed.pinned),
      active: parsed.active !== false,
      createdAt: String(parsed.createdAt ?? exam.createdAt ?? new Date().toISOString()),
      updatedAt: String(parsed.updatedAt ?? exam.updatedAt ?? new Date().toISOString()),
      externalUrl: parsed.externalUrl ? String(parsed.externalUrl) : undefined,
      attachment:
        parsed.attachment && parsed.attachment.id && parsed.attachment.name
          ? parsed.attachment
          : undefined,
      syncScope: 'sheet',
      deleted: Boolean(parsed.deleted),
    };
  } catch {
    return null;
  }
}

export function getCachedAnnouncements(): Announcement[] {
  return loadLocalAnnouncements();
}

export async function fetchExamsFromSheet(): Promise<{
  exams: Exam[];
  announcements: Announcement[];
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

    const parsedExams: Exam[] = [];
    const parsedAnnouncements: Announcement[] = [];
    const deletedRemoteIds = new Set<string>();
    for (const item of rawList) {
      if (item && typeof item === 'object') {
        const normalized = normalizeRemoteExam(item as Record<string, unknown>);
        if (!normalized) continue;
        if (
          normalized.id.startsWith(ANNOUNCEMENT_ID_PREFIX) ||
          normalized.grade === ANNOUNCEMENT_GRADE_TAG
        ) {
          const ann = extractAnnouncementFromExamRecord(normalized);
          if (ann) {
            if (isTombstonedAnnouncement(ann)) {
              deletedRemoteIds.add(ann.id);
            } else {
              parsedAnnouncements.push(ann);
            }
          }
        } else {
          parsedExams.push(normalized);
        }
      }
    }

    // Also support native announcements array if Apps Script returns it
    if (json && typeof json === 'object' && Array.isArray(json.announcements)) {
      for (const rawAnn of json.announcements as unknown[]) {
        if (rawAnn && typeof rawAnn === 'object') {
          const a = rawAnn as Partial<Announcement>;
          if (a.id && a.title) {
            if (isTombstonedAnnouncement(a)) {
              deletedRemoteIds.add(String(a.id));
              continue;
            }
            parsedAnnouncements.push({
              id: String(a.id),
              title: String(a.title),
              content: String(a.content ?? ''),
              type: a.type === 'important' || a.type === 'schedule' ? a.type : 'info',
              pinned: Boolean(a.pinned),
              active: a.active !== false,
              createdAt: String(a.createdAt ?? new Date().toISOString()),
              updatedAt: String(a.updatedAt ?? new Date().toISOString()),
              externalUrl: a.externalUrl ? String(a.externalUrl) : undefined,
              attachment: a.attachment,
              syncScope: 'sheet',
              deleted: Boolean(a.deleted),
            });
          }
        }
      }
    }

    const previousLocal = loadLocalAnnouncements();
    const mergedAnnouncements = mergeAnnouncements(
      previousLocal,
      parsedAnnouncements,
      deletedRemoteIds
    );
    const keptIds = new Set(mergedAnnouncements.map((item) => item.id));
    for (const old of previousLocal) {
      if (!keptIds.has(old.id) && old.attachment?.id) {
        void deleteAttachmentBlob(old.attachment.id);
      }
    }

    saveLocalAnnouncements(mergedAnnouncements);
    saveCachedExams(parsedExams);

    return {
      exams: mergeWithSamples(parsedExams),
      announcements: mergedAnnouncements,
      remoteCount: parsedExams.length,
    };
  } catch (err) {
    return {
      exams: getCachedExams(),
      announcements: loadLocalAnnouncements(),
      remoteCount: 0,
      error: err instanceof Error ? err.message : 'Không thể kết nối kho đề trực tuyến',
    };
  }
}

function normalizeKey(str: string): string {
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function getField(raw: Record<string, unknown>, candidates: string[]): unknown {
  // Fast exact lookup first
  for (const key of candidates) {
    if (key in raw && raw[key] !== undefined && raw[key] !== null && raw[key] !== '') {
      return raw[key];
    }
  }
  // Fallback: normalized case-insensitive & accent-insensitive lookup
  const normCandidates = candidates.map(normalizeKey);
  for (const [k, v] of Object.entries(raw)) {
    if (v === undefined || v === null || v === '') continue;
    const nk = normalizeKey(k);
    if (normCandidates.includes(nk)) {
      return v;
    }
  }
  return undefined;
}

function getSheetIdFromLink(): string {
  const m = GOOGLE_SHEET_LINK.match(/\/d\/([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

/**
 * RFC-4180 compliant CSV parser supporting multiline quoted cells and escaped "" quotes.
 */
function parseCsvRows(csvText: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i += 1) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        cell += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell);
      cell = '';
    } else if (ch === '\r' && next === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
      i += 1;
    } else if (ch === '\n' || ch === '\r') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  if (cell.length > 0 || row.length > 0) {
    row.push(cell);
    rows.push(row);
  }

  return rows;
}

function parsePlainWrongAnswerLines(text: string): WrongAnswerItem[] {
  const normalizedText = text.replace(/\r\n/g, '\n').trim();
  if (!normalizedText) return [];

  // Exact Google Sheet format used by the live Apps Script:
  // "1. [Phần I - Câu 1] <stem>\n   → HS chọn (Sai): <chosen> | Đáp án đúng: <correct>"
  const bracketSplitRegex = /(?:^|\n|\s{2,}|\b)\d+\.\s*\[([^\]]+)\]\s*/g;
  const markers: Array<{ label: string; start: number; bodyStart: number }> = [];
  let bm: RegExpExecArray | null;
  while ((bm = bracketSplitRegex.exec(normalizedText)) !== null) {
    markers.push({
      label: bm[1].trim(),
      start: bm.index,
      bodyStart: bm.index + bm[0].length,
    });
  }

  if (markers.length > 0) {
    const items: WrongAnswerItem[] = [];
    for (let i = 0; i < markers.length; i += 1) {
      const cur = markers[i];
      const end = i + 1 < markers.length ? markers[i + 1].start : normalizedText.length;
      const body = normalizedText.slice(cur.bodyStart, end).trim();

      // Split "[Phần I - Câu 1]" or "[Phần II - Câu 1a)]"
      const labelParts = cur.label.split(/\s*[-–|]\s*/);
      const phan = (labelParts[0] || '').trim() || 'Câu sai';
      const cauSo = labelParts.slice(1).join(' - ').trim();

      // Split stem and "→ HS chọn (Sai): ... | Đáp án đúng: ..."
      const arrowSplit = body.split(/\s*(?:→|->|=>)\s*(?:HS|Học\s*sinh|Em)?\s*chọn(?:\s*\([^)]*\))?\s*:\s*/i);
      const noiDungCauHoi = (arrowSplit[0] || '').trim();
      let dapAnHocSinh = 'Bỏ trống';
      let dapAnDung = '';

      if (arrowSplit.length > 1) {
        const tail = arrowSplit.slice(1).join(' ').trim();
        const rightSplit = tail.split(/\s*\|\s*(?:Đáp\s*án(?:\s*đúng)?|ĐA(?:\s*đúng)?)\s*:\s*/i);
        dapAnHocSinh = (rightSplit[0] || 'Bỏ trống').trim() || 'Bỏ trống';
        dapAnDung = (rightSplit[1] || '').trim();
      } else {
        // Fallback if only "| Đáp án đúng:" appears
        const rightOnly = body.split(/\s*\|\s*(?:Đáp\s*án(?:\s*đúng)?|ĐA(?:\s*đúng)?)\s*:\s*/i);
        if (rightOnly.length > 1) {
          dapAnDung = rightOnly[1].trim();
        }
      }

      items.push({
        phan,
        cauSo,
        noiDungCauHoi,
        dapAnHocSinh,
        dapAnDung,
      });
    }
    return items;
  }

  // Generic line-based fallback for other formats
  const lines = normalizedText
    .split(/\n|;\s*(?=(?:Phần|P\d|Câu)\b)/i)
    .map((l) => l.trim())
    .filter(Boolean);

  const items: WrongAnswerItem[] = [];
  for (const line of lines) {
    const m = line.match(
      /^(.*?)\s*(?:[-–·|:]\s*)?(Câu\s*\d+[^:(]*?)(?:\s*\((.*?)\)|\s*[:|]\s*(.*))?$/i
    );
    if (m) {
      const phan = m[1].trim() || 'Câu sai';
      const cauSo = m[2].trim();
      const tail = (m[3] || m[4] || '').trim();
      const chosenMatch = tail.match(/(?:HS|Học\s*sinh|Chọn|Em\s*chọn)\s*[:=]\s*([^|,;)]+)/i);
      const rightMatch = tail.match(/(?:ĐA|Đúng|Đáp\s*án(?:\s*đúng)?)\s*[:=]\s*([^|,;)]+)/i);
      items.push({
        phan,
        cauSo,
        noiDungCauHoi: tail && !chosenMatch && !rightMatch ? tail : '',
        dapAnHocSinh: chosenMatch ? chosenMatch[1].trim() : 'Bỏ trống',
        dapAnDung: rightMatch ? rightMatch[1].trim() : '',
      });
    } else if (line.length >= 2) {
      items.push({
        phan: 'Chi tiết',
        cauSo: '',
        noiDungCauHoi: line,
        dapAnHocSinh: '',
        dapAnDung: '',
      });
    }
  }
  return items;
}

function normalizeWrongList(raw: unknown): WrongAnswerItem[] {
  if (raw === undefined || raw === null || raw === '') return [];

  let parsed: unknown = raw;
  // Handle single or double-stringified JSON stored in Google Sheet cells
  for (let depth = 0; depth < 2; depth += 1) {
    if (typeof parsed !== 'string') break;
    const trimmed = parsed.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        // Recover complete JSON objects if Google Sheet truncated the cell at 50k chars
        const recovered: Record<string, unknown>[] = [];
        const objRegex = /\{[^{}]*"(?:phan|part|cauSo|questionNumber)"[^{}]*\}/g;
        let m: RegExpExecArray | null;
        while ((m = objRegex.exec(trimmed)) !== null) {
          try {
            recovered.push(JSON.parse(m[0]) as Record<string, unknown>);
          } catch {
            // Skip malformed object
          }
        }
        if (recovered.length > 0) {
          parsed = recovered;
          break;
        }
        return parsePlainWrongAnswerLines(trimmed);
      }
    } else {
      return parsePlainWrongAnswerLines(trimmed);
    }
  }

  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    parsed = [parsed];
  }
  if (!Array.isArray(parsed)) return [];

  return parsed
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      phan: String(getField(item, ['phan', 'part', 'Phần', 'section']) ?? ''),
      cauSo: String(getField(item, ['cauSo', 'questionNumber', 'cau', 'Câu số', 'Câu']) ?? ''),
      noiDungCauHoi: String(
        getField(item, ['noiDungCauHoi', 'noiDung', 'content', 'question', 'Nội dung']) ?? ''
      ),
      dapAnHocSinh: String(
        getField(item, ['dapAnHocSinh', 'studentAnswer', 'chon', 'HS chọn', 'Học sinh chọn']) ??
          'Bỏ trống'
      ),
      dapAnDung: String(
        getField(item, ['dapAnDung', 'correctAnswer', 'dapAn', 'Đáp án đúng', 'Đáp án']) ?? ''
      ),
    }));
}

function parseScoreNum(val: unknown): number {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === undefined || val === null || val === '') return 0;
  const num = Number(String(val).replace(',', '.').trim());
  return Number.isFinite(num) ? num : 0;
}

function convert2DArrayRows(rows: unknown[][]): Record<string, unknown>[] {
  if (rows.length < 2) return [];
  const headerRow = rows[0].map((cell, i) => String(cell ?? `col_${i}`).trim());
  const out: Record<string, unknown>[] = [];
  for (let r = 1; r < rows.length; r += 1) {
    const row = rows[r];
    if (!Array.isArray(row)) continue;
    const nonEmpty = row.some((c) => c !== undefined && c !== null && String(c).trim() !== '');
    if (!nonEmpty) continue;
    const obj: Record<string, unknown> = {};
    for (let c = 0; c < headerRow.length; c += 1) {
      if (headerRow[c]) obj[headerRow[c]] = row[c];
    }
    out.push(obj);
  }
  return out;
}

function normalizeSubmissionRow(raw: Record<string, unknown>, idx: number): SubmissionRecord {
  const diemP1 = parseScoreNum(
    getField(raw, [
      'Điểm Phần I',
      'diemPhan1',
      'Điểm P1',
      'Điểm phần 1',
      'Điểm phần I',
      'p1',
      'diemP1',
      'phan1',
    ])
  );
  const diemP2 = parseScoreNum(
    getField(raw, [
      'Điểm Phần II',
      'diemPhan2',
      'Điểm P2',
      'Điểm phần 2',
      'Điểm phần II',
      'p2',
      'diemP2',
      'phan2',
    ])
  );
  const diemP3 = parseScoreNum(
    getField(raw, [
      'Điểm Phần III',
      'diemPhan3',
      'Điểm P3',
      'Điểm phần 3',
      'Điểm phần III',
      'p3',
      'diemP3',
      'phan3',
    ])
  );
  const rawTotal = getField(raw, ['Tổng điểm', 'tongDiem', 'Tong diem', 'score', 'total', 'diem']);
  const tongDiem = rawTotal !== undefined ? parseScoreNum(rawTotal) : diemP1 + diemP2 + diemP3;

  const wrongRaw = getField(raw, [
    'Chi tiết câu sai (Câu hỏi & Đáp án sai)',
    'danhSachCauSai',
    'Chi tiết câu sai',
    'Danh sách câu sai',
    'Câu sai',
    'cauSai',
    'chiTietCauSai',
    'chiTietSai',
    'wrongAnswers',
    'wrongList',
    'errors',
  ]);

  return {
    id: String(getField(raw, ['id', 'rowId', 'submissionId']) ?? `sub_${idx}_${Date.now()}`),
    submittedAt: String(
      getField(raw, [
        'Thời gian nộp',
        'submittedAt',
        'timestamp',
        'thoiGianNop',
        'Ngày nộp',
        'Timestamp',
        'date',
      ]) ?? ''
    ),
    khoi: String(getField(raw, ['Khối', 'khoi', 'Khối lớp', 'grade', 'mon']) ?? ''),
    maDe: String(getField(raw, ['Mã đề', 'maDe', 'examCode', 'tenDe', 'deThi']) ?? ''),
    hoTen: String(
      getField(raw, ['Họ và tên', 'hoTen', 'Họ tên', 'Tên học sinh', 'fullName', 'name']) ?? ''
    ),
    lop: String(getField(raw, ['Lớp', 'lop', 'Lớp học', 'className', 'class']) ?? ''),
    thoiGianLamBai: String(
      getField(raw, ['Thời gian làm bài', 'thoiGianLamBai', 'Thời gian', 'duration']) ?? ''
    ),
    diemPhan1: diemP1,
    diemPhan2: diemP2,
    diemPhan3: diemP3,
    tongDiem,
    danhSachCauSai: normalizeWrongList(wrongRaw),
    syncStatus: 'synced',
  };
}

async function fetchSubmissionsFromSheetCsv(): Promise<SubmissionRecord[]> {
  const sheetId = getSheetIdFromLink();
  if (!sheetId) return [];
  try {
    const csvUrl = `https://docs.google.com/spreadsheets/d/${sheetId}/gviz/tq?tqx=out:csv&_t=${Date.now()}`;
    const res = await fetch(csvUrl, { method: 'GET', redirect: 'follow' });
    if (!res.ok) return [];
    const csvText = await res.text();
    const matrix = parseCsvRows(csvText);
    if (matrix.length < 2) return [];
    const objectRows = convert2DArrayRows(matrix);
    return objectRows
      .map((r, i) => normalizeSubmissionRow(r, i))
      .filter((row) => Boolean(row.hoTen || row.maDe || row.khoi || row.submittedAt));
  } catch {
    return [];
  }
}

export async function lookupStudentSubmissionsFromSheet(
  fullName: string,
  className: string
): Promise<{
  ok: boolean;
  results: SubmissionRecord[];
  message?: string;
}> {
  const targetName = normalizeKey(fullName);
  const targetClass = normalizeKey(className);
  if (!targetName || !targetClass) {
    return {
      ok: false,
      results: [],
      message: 'Vui lòng nhập đầy đủ Họ và tên và Lớp để tra cứu đúng bài của em.',
    };
  }

  const sheetId = getSheetIdFromLink();
  if (!sheetId) {
    return { ok: false, results: [], message: 'Chưa cấu hình liên kết bảng điểm.' };
  }

  try {
    const allRows = await fetchSubmissionsFromSheetCsv();
    const matched = allRows
      .filter(
        (r) =>
          normalizeKey(r.hoTen) === targetName &&
          normalizeKey(r.lop) === targetClass
      )
      .reverse();
    return { ok: true, results: matched };
  } catch {
    return {
      ok: false,
      results: [],
      message: 'Không thể kết nối bảng điểm trực tuyến lúc này. Em vẫn có thể xem các bài đã lưu trên máy.',
    };
  }
}

function extractRawSubmissionRows(obj: Record<string, unknown>): unknown[] | null {
  const candidates = [
    obj.results,
    obj.data,
    obj.rows,
    obj.records,
    obj.submissions,
    obj.scores,
    obj.items,
    obj.list,
    obj.bangDiem,
    obj.ketQua,
    obj.baiLam,
  ];
  for (const c of candidates) {
    if (Array.isArray(c)) return c;
  }
  // Check nested object (e.g. { data: { results: [...] } })
  if (obj.data && typeof obj.data === 'object' && !Array.isArray(obj.data)) {
    return extractRawSubmissionRows(obj.data as Record<string, unknown>);
  }
  return null;
}

function normalizeRowsList(rawRows: unknown[]): SubmissionRecord[] {
  if (rawRows.length === 0) return [];
  // Detect 2D array from sheet.getDataRange().getValues()
  if (Array.isArray(rawRows[0])) {
    const objectRows = convert2DArrayRows(rawRows as unknown[][]);
    return objectRows.map((r, i) => normalizeSubmissionRow(r, i));
  }
  return rawRows
    .filter((r): r is Record<string, unknown> => Boolean(r && typeof r === 'object'))
    .map((r, i) => normalizeSubmissionRow(r, i));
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

      const rawRows = extractRawSubmissionRows(obj);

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

      let results = rawRows ? normalizeRowsList(rawRows) : [];
      // Only AFTER admin password verification succeeded above:
      // if Apps Script returned empty or rows missing key fields/wrong answers,
      // sync directly from the Google Sheet CSV export so scores & stats always show.
      const needsCsvFallback =
        results.length === 0 ||
        results.every((r) => !r.hoTen && !r.maDe) ||
        results.every((r) => r.danhSachCauSai.length === 0);

      if (needsCsvFallback) {
        const csvResults = await fetchSubmissionsFromSheetCsv();
        if (csvResults.length > 0) {
          results = csvResults;
        }
      }

      return { ok: true, results };
    }

    if (Array.isArray(json)) {
      let results = normalizeRowsList(json);
      if (results.length === 0) {
        const csvResults = await fetchSubmissionsFromSheetCsv();
        if (csvResults.length > 0) results = csvResults;
      }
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

function sanitizeWrongListForSheet(list: WrongAnswerItem[]): WrongAnswerItem[] {
  // Google Sheets enforces a 50,000-character limit per cell.
  // Strip base64 images from question stems so submission rows never fail or truncate JSON!
  const cleaned = list.map((item) => {
    let text = (item.noiDungCauHoi || '').replace(
      /<img\b[^>]*src=["']data:image\/[^"']*["'][^>]*>/gi,
      '[Hình minh họa]'
    );
    if (text.length > 420) {
      text = `${text.slice(0, 420)}...`;
    }
    return {
      phan: item.phan,
      cauSo: item.cauSo,
      noiDungCauHoi: text,
      dapAnHocSinh: item.dapAnHocSinh,
      dapAnDung: item.dapAnDung,
    };
  });

  // Safety cap if a very large exam has dozens of missed items
  if (JSON.stringify(cleaned).length > 42000) {
    return cleaned.map((item) => ({
      ...item,
      noiDungCauHoi: item.noiDungCauHoi.slice(0, 120),
    }));
  }
  return cleaned;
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
    danhSachCauSai: sanitizeWrongListForSheet(record.danhSachCauSai),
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
): Promise<{ ok: boolean; message?: string; compressed?: boolean }> {
  try {
    const preparedBase: Exam = {
      ...exam,
      isSample: false,
      updatedAt: new Date().toISOString(),
    };

    // Guard against Google Apps Script ~600KB body truncation:
    // automatically compress embedded images slightly if total payload exceeds 520KB.
    const { exam: safeExam, compressed } = await ensureExamUnderSizeLimit(
      preparedBase,
      520 * 1024
    );

    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'save_exam',
        pass: pass.trim(),
        exam: safeExam,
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

    return { ok: true, compressed };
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

export async function deleteAllExamsFromSheet(
  pass: string,
  exams: Exam[]
): Promise<{ ok: boolean; deletedCount: number; message?: string }> {
  const trimmed = pass.trim();
  const sampleExams = exams.filter((e) => e.isSample);
  const remoteExams = exams.filter((e) => !e.isSample);

  // Hide all sample exams locally
  for (const s of sampleExams) {
    hideSampleExam(s.id);
  }

  if (remoteExams.length === 0) {
    saveCachedExams([]);
    return { ok: true, deletedCount: sampleExams.length };
  }

  // First try bulk delete action (if supported by Apps Script)
  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'delete_all_exams',
        pass: trimmed,
      }),
      redirect: 'follow',
    });

    if (res.ok) {
      const text = await res.text();
      let bulkOk = false;
      let unauthorized = false;
      try {
        const json = JSON.parse(text) as Record<string, unknown>;
        if (
          typeof json.status === 'string' &&
          json.status.trim().toLowerCase() === 'unauthorized'
        ) {
          unauthorized = true;
        } else if (!isGasErrorResponse(json)) {
          bulkOk = true;
        }
      } catch {
        if (!/error|lỗi|unauthorized|sai mật khẩu|unknown/i.test(text)) {
          bulkOk = true;
        }
      }

      if (unauthorized) {
        return { ok: false, deletedCount: 0, message: 'Sai mật khẩu quản trị.' };
      }

      if (bulkOk) {
        // Verify Google Sheet actually cleared exams; if some remain, fall back to individual delete
        const check = await fetchExamsFromSheet();
        if (!check.error && check.remoteCount === 0) {
          saveCachedExams([]);
          return { ok: true, deletedCount: remoteExams.length + sampleExams.length };
        }
      }
    }
  } catch {
    // Fall back to individual delete_exam calls below
  }

  // Reliable fallback: delete every remote exam individually using existing delete_exam endpoint
  let deleted = 0;
  const errors: string[] = [];
  for (const exam of remoteExams) {
    const res = await deleteExamFromSheet(trimmed, exam);
    if (res.ok) {
      deleted += 1;
    } else {
      errors.push(`${exam.code}: ${res.message || 'Lỗi xóa'}`);
    }
  }

  if (errors.length === 0) {
    saveCachedExams([]);
    return { ok: true, deletedCount: deleted + sampleExams.length };
  }

  return {
    ok: false,
    deletedCount: deleted,
    message: `Đã xóa ${deleted}/${remoteExams.length} đề. Lỗi: ${errors.join('; ')}`,
  };
}

export function clearLocalSubmissionBackups(): void {
  try {
    localStorage.removeItem(LOCAL_SUBMISSIONS_KEY);
    localStorage.removeItem(PENDING_SUBMISSIONS_KEY);
  } catch {
    // Ignore
  }
}

export async function clearAllSubmissionsFromSheet(
  pass: string
): Promise<{ ok: boolean; message?: string }> {
  try {
    const res = await fetch(GOOGLE_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action: 'clear_results',
        pass: pass.trim(),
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
          message: String(
            json.message ??
              json.error ??
              'Google Apps Script chưa hỗ trợ lệnh xóa toàn bộ bảng điểm (action: "clear_results").'
          ),
        };
      }
    } catch {
      if (/error|lỗi|unauthorized|sai mật khẩu|unknown/i.test(text)) {
        return { ok: false, message: text.slice(0, 160) };
      }
    }

    // Verify if the sheet actually cleared rows (in case older GAS returned generic success)
    const verify = await verifyAndFetchAdminData(pass);
    if (verify.ok && verify.results.length > 0) {
      return {
        ok: false,
        message:
          'Google Apps Script hiện tại chưa cập nhật lệnh "clear_results" để xóa dòng trên Google Sheet. Thầy/Cô vui lòng cập nhật lại mã Apps Script hoặc xóa trực tiếp trên Google Sheet.',
      };
    }

    clearLocalSubmissionBackups();
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Lỗi kết nối khi xóa bảng điểm.',
    };
  }
}

export async function saveAnnouncementToSheet(
  pass: string,
  announcement: Announcement
): Promise<{
  ok: boolean;
  syncScope: 'sheet' | 'local';
  announcement: Announcement;
  message?: string;
}> {
  const nowIso = new Date().toISOString();
  const normalized: Announcement = {
    ...announcement,
    updatedAt: nowIso,
    createdAt: announcement.createdAt || nowIso,
  };

  // Persist large attachment blob inside IndexedDB so it never hits localStorage quota
  if (normalized.attachment?.dataUrl) {
    await saveAttachmentBlob(normalized.attachment.id, normalized.attachment.dataUrl);
  }

  // Build Google-Sheet-safe carrier payload (stay well below 50,000-char cell limit)
  const remoteAttachment = normalized.attachment
    ? normalized.attachment.dataUrl && normalized.attachment.dataUrl.length <= 34000
      ? { ...normalized.attachment, storedLocallyOnly: false }
      : {
          id: normalized.attachment.id,
          name: normalized.attachment.name,
          mimeType: normalized.attachment.mimeType,
          size: normalized.attachment.size,
          storedLocallyOnly: true,
        }
    : undefined;

  const remotePayload: Announcement = {
    ...normalized,
    attachment: remoteAttachment,
    syncScope: 'sheet',
  };

  const carrierExam: Exam = {
    id: `${ANNOUNCEMENT_ID_PREFIX}${normalized.id}`,
    grade: ANNOUNCEMENT_GRADE_TAG,
    code: normalized.id,
    title: normalized.title,
    mode: 'fixed',
    durationMinutes: 0,
    scoring: { part1Total: 0, part2PerItem: 0, part3Total: 0 },
    part1: [
      {
        id: 'meta',
        number: 1,
        content: JSON.stringify(remotePayload),
        options: [],
        correctAnswer: '',
      },
    ],
    part2: [],
    part3: [],
    createdAt: normalized.createdAt,
    updatedAt: normalized.updatedAt,
    isSample: false,
  };

  let syncScope: 'sheet' | 'local' = 'local';
  let warningMessage: string | undefined;

  if (pass.trim() && JSON.stringify(carrierExam).length <= 44000) {
    const res = await saveExamToSheet(pass, carrierExam);
    if (res.ok) {
      syncScope = 'sheet';
      if (remoteAttachment?.storedLocallyOnly) {
        warningMessage =
          'Đã đồng bộ thông báo lên hệ thống. Riêng file lịch học lớn chỉ lưu trên thiết bị này — hãy dán thêm link Google Drive để mọi học sinh đều mở được file.';
      }
    } else {
      warningMessage = `Đã lưu trên thiết bị này (chưa đồng bộ được lên Google Sheet: ${res.message || 'Lỗi kết nối'}).`;
    }
  } else if (pass.trim()) {
    warningMessage =
      'Nội dung quá lớn để lưu trực tiếp vào Google Sheet; đã lưu an toàn trên thiết bị này.';
  }

  const finalAnnouncement: Announcement = {
    ...normalized,
    syncScope,
  };

  const currentLocal = loadLocalAnnouncements();
  const nextLocal = sortAnnouncements([
    finalAnnouncement,
    ...currentLocal.filter((item) => item.id !== finalAnnouncement.id),
  ]);
  saveLocalAnnouncements(nextLocal);

  return {
    ok: true,
    syncScope,
    announcement: finalAnnouncement,
    message: warningMessage,
  };
}

export async function deleteAnnouncementFromSheet(
  pass: string,
  announcement: Announcement
): Promise<{ ok: boolean; message?: string }> {
  // Remove local metadata and blob right away
  const remaining = loadLocalAnnouncements().filter((item) => item.id !== announcement.id);
  saveLocalAnnouncements(remaining);
  if (announcement.attachment?.id) {
    await deleteAttachmentBlob(announcement.attachment.id);
  }

  if (pass.trim()) {
    const carrierExam: Exam = {
      id: `${ANNOUNCEMENT_ID_PREFIX}${announcement.id}`,
      grade: ANNOUNCEMENT_GRADE_TAG,
      code: announcement.id,
      title: announcement.title,
      mode: 'fixed',
      durationMinutes: 0,
      scoring: { part1Total: 0, part2PerItem: 0, part3Total: 0 },
      part1: [],
      part2: [],
      part3: [],
      isSample: false,
    };
    const res = await deleteExamFromSheet(pass, carrierExam);

    // Verify whether the carrier row is actually gone from Google Sheet.
    // If delete_exam didn't remove it (e.g. older Apps Script or ID mismatch),
    // write a soft-delete tombstone via save_exam so every other browser hides & purges it.
    let stillExistsRemotely = !res.ok;
    try {
      const check = await fetchExamsFromSheet();
      if (!check.error && check.announcements.some((a) => a.id === announcement.id)) {
        stillExistsRemotely = true;
      } else if (!check.error) {
        stillExistsRemotely = false;
      }
    } catch {
      // Fall back to delete_exam result
    }

    if (stillExistsRemotely) {
      const nowIso = new Date().toISOString();
      const tombstonePayload: Announcement = {
        id: announcement.id,
        title: '__DELETED__',
        content: '',
        type: announcement.type,
        pinned: false,
        active: false,
        createdAt: announcement.createdAt || nowIso,
        updatedAt: nowIso,
        syncScope: 'sheet',
        deleted: true,
      };
      const tombstoneCarrier: Exam = {
        ...carrierExam,
        title: '__DELETED__',
        part1: [
          {
            id: 'meta',
            number: 1,
            content: JSON.stringify(tombstonePayload),
            options: [],
            correctAnswer: '',
          },
        ],
        updatedAt: nowIso,
      };
      const tombRes = await saveExamToSheet(pass, tombstoneCarrier);
      if (!tombRes.ok) {
        return {
          ok: true,
          message: `Đã xóa trên thiết bị này (Google Sheet: ${res.message || tombRes.message || 'chưa phản hồi'}).`,
        };
      }
      // Make sure local cache stays purged
      const after = loadLocalAnnouncements().filter((item) => item.id !== announcement.id);
      saveLocalAnnouncements(after);
    }
  }

  return { ok: true };
}

