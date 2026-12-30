import { parseGeminiJson } from '../utils/safeJsonParse';

const GEMINI_KEY_STORAGE = 'tb_ct_gemini_api_key_v1';
const GEMINI_MODEL = 'gemini-3.5-flash-lite';

export function getSavedGeminiApiKey(): string {
  try {
    return (localStorage.getItem(GEMINI_KEY_STORAGE) || '').trim();
  } catch {
    return '';
  }
}

export function setSavedGeminiApiKey(key: string): void {
  try {
    const trimmed = key.trim();
    if (trimmed) {
      localStorage.setItem(GEMINI_KEY_STORAGE, trimmed);
    } else {
      localStorage.removeItem(GEMINI_KEY_STORAGE);
    }
  } catch {
    // Ignore storage errors
  }
}

export async function checkGeminiAvailability(): Promise<{
  hasServerKey: boolean;
  hasLocalKey: boolean;
  available: boolean;
}> {
  const hasLocalKey = Boolean(getSavedGeminiApiKey());
  let hasServerKey = false;
  try {
    const res = await fetch('/api/gemini/status', { method: 'GET' });
    if (res.ok) {
      const json = (await res.json()) as { hasServerKey?: boolean };
      hasServerKey = Boolean(json.hasServerKey);
    }
  } catch {
    // Server endpoint unreachable (e.g., static deploy)
  }
  return {
    hasServerKey,
    hasLocalKey,
    available: hasServerKey || hasLocalKey,
  };
}

export interface VisionVisualBox {
  pageIndex: number;
  box: [number, number, number, number];
}

export interface VisionAnswerKeys {
  part1?: Array<{ number: number; correctAnswer: string }>;
  part2?: Array<{
    number: number;
    a: boolean | null;
    b: boolean | null;
    c: boolean | null;
    d: boolean | null;
  }>;
  part3?: Array<{ number: number; correctAnswer: string }>;
}

export interface VisionExtractedExam {
  examTitle?: string;
  part1: Array<{
    number: number;
    content: string;
    options: Array<{ key: string; text: string }>;
    correctAnswer: string;
    visualBoxes?: VisionVisualBox[];
  }>;
  part2: Array<{
    number: number;
    content: string;
    statements: Array<{ key: string; text: string; correct: boolean | null }>;
    visualBoxes?: VisionVisualBox[];
  }>;
  part3: Array<{
    number: number;
    content: string;
    correctAnswer: string;
    visualBoxes?: VisionVisualBox[];
  }>;
  answerKeys?: VisionAnswerKeys;
}

export interface SuggestedAnswersResponse {
  part1: Array<{ id: string; correctAnswer: string }>;
  part2: Array<{ id: string; a: boolean; b: boolean; c: boolean; d: boolean }>;
  part3: Array<{ id: string; correctAnswer: string }>;
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const m = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!m) return null;
  return { mimeType: m[1], data: m[2] };
}

function parseJsonLoose<T>(raw: string): T {
  return parseGeminiJson<T>(raw);
}

/**
 * Fallback direct browser REST call ONLY used when the app is deployed on a
 * static host without /api/gemini/* routes AND the teacher saved their own key.
 */
async function callGeminiDirectRest<T>(
  apiKey: string,
  systemText: string,
  parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }>
): Promise<T> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      system_instruction: { parts: [{ text: systemText }] },
      contents: [{ role: 'user', parts }],
      generationConfig: {
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Lỗi Gemini API (${res.status}): ${errText.slice(0, 180)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = json.candidates?.[0]?.content?.parts?.[0]?.text || '';
  if (!text) throw new Error('Gemini API không trả về nội dung.');
  return parseJsonLoose<T>(text);
}

const DIRECT_EXTRACT_PROMPT = `Bạn là chuyên gia số hóa đề thi Toán Việt Nam (Phần I/II/III).
Trả về JSON đúng cấu trúc:
{
  "examTitle": "string",
  "part1": [{ "number": 1, "content": "... ($LaTeX$, HTML <table> chỉ cho bảng số liệu)", "options": [{"key":"A","text":"..."},{"key":"B","text":"..."},{"key":"C","text":"..."},{"key":"D","text":"..."}], "correctAnswer": "A|B|C|D|", "visualBoxes": [{"pageIndex":0,"box":[ymin,xmin,ymax,xmax]}] }],
  "part2": [{ "number": 1, "content": "...", "statements": [{"key":"a","text":"...","correct":true|false|null}], "visualBoxes": [] }],
  "part3": [{ "number": 1, "content": "...", "correctAnswer": "", "visualBoxes": [] }],
  "answerKeys": { "part1": [], "part2": [], "part3": [] }
}
Lưu ý:
- Giữ nguyên văn nội dung & thứ tự A, B, C, D và giữ đúng số câu ("number") theo đề gốc.
- Mọi công thức viết LaTeX trong $...$.
- CHỈ chuyển bảng số liệu thống kê/ghép nhóm thành <table>...</table>.
- TUYỆT ĐỐI KHÔNG chuyển bảng biến thiên (BBT) / bảng xét dấu thành HTML <table>! BẮT BUỘC trả tọa độ visualBoxes [ymin,xmin,ymax,xmax] (thang 0..1000) cho MỌI BBT, bảng xét dấu, đồ thị, biểu đồ (gồm cả trục, nhãn, tiêu đề, legend, số %), hình học không gian/Oxyz, khoanh rộng đủ không cắt mép.
- Nếu có bảng đáp án cuối đề ("ĐÁP ÁN"), tách vào answerKeys.
- Không tự đoán đáp án! Không có dấu gạch chân/tô đỏ/tô màu -> part1 correctAnswer="", part2 correct=null, part3 correctAnswer="".
- QUAN TRỌNG: Trong JSON, mọi dấu "\\" của LaTeX BẮT BUỘC escape kép thành "\\\\" (vd: "\\\\frac{1}{2}", "\\\\overline{x}", "\\\\sqrt{x}", "\\\\omega").`;

export async function extractPdfBatchWithGemini(
  pageImages: string[],
  pageOffset = 0
): Promise<VisionExtractedExam> {
  const localKey = getSavedGeminiApiKey();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (localKey) headers['x-gemini-api-key'] = localKey;

  try {
    const res = await fetch('/api/gemini/extract-pdf', {
      method: 'POST',
      headers,
      body: JSON.stringify({ pageImages, pageOffset }),
    });

    if (res.status !== 404 && res.status !== 405) {
      const rawText = await res.text();
      let json: { ok?: boolean; data?: VisionExtractedExam; error?: string } | null = null;
      try {
        json = JSON.parse(rawText) as {
          ok?: boolean;
          data?: VisionExtractedExam;
          error?: string;
        };
      } catch {
        throw new Error(`Máy chủ AI trả về dữ liệu không hợp lệ (${res.status}).`);
      }
      if (!res.ok || !json?.ok || !json?.data) {
        throw new Error(json?.error || `Lỗi trích xuất PDF (${res.status}).`);
      }
      return json.data;
    }
  } catch (err) {
    // Only fall back to direct REST if static deploy (no backend) AND teacher has a local key
    if (!localKey) {
      throw err instanceof Error ? err : new Error('Không thể kết nối máy chủ AI.');
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg && !/404|405|failed to fetch|network/i.test(msg)) {
      throw err;
    }
  }

  if (!localKey) {
    throw new Error(
      'Chưa có Gemini API Key. Thầy/Cô hãy nhập key trong mục Cài đặt Gemini API Key ở Tab 3.'
    );
  }

  const parts: Array<{ text: string } | { inline_data: { mime_type: string; data: string } }> = [];
  for (let i = 0; i < pageImages.length; i += 1) {
    const parsed = parseDataUrl(pageImages[i]);
    if (!parsed) continue;
    parts.push({ text: `--- Ảnh trang ${pageOffset + i + 1} (pageIndex: ${i}) ---` });
    parts.push({ inline_data: { mime_type: parsed.mimeType, data: parsed.data } });
  }
  parts.push({
    text: `Trích xuất toàn bộ câu hỏi và visualBoxes (pageIndex 0..${pageImages.length - 1}).`,
  });

  return callGeminiDirectRest<VisionExtractedExam>(localKey, DIRECT_EXTRACT_PROMPT, parts);
}

export async function suggestAnswersWithGemini(questions: {
  part1: Array<{
    id: string;
    number: number;
    content: string;
    options: Array<{ key: string; text: string }>;
  }>;
  part2: Array<{
    id: string;
    number: number;
    content: string;
    statements: Array<{ key: string; text: string }>;
  }>;
  part3: Array<{
    id: string;
    number: number;
    content: string;
  }>;
}): Promise<SuggestedAnswersResponse> {
  const localKey = getSavedGeminiApiKey();
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (localKey) headers['x-gemini-api-key'] = localKey;

  try {
    const res = await fetch('/api/gemini/suggest-answers', {
      method: 'POST',
      headers,
      body: JSON.stringify({ questions }),
    });

    if (res.status !== 404 && res.status !== 405) {
      const rawText = await res.text();
      let json: { ok?: boolean; data?: SuggestedAnswersResponse; error?: string } | null = null;
      try {
        json = JSON.parse(rawText) as {
          ok?: boolean;
          data?: SuggestedAnswersResponse;
          error?: string;
        };
      } catch {
        throw new Error(`Máy chủ AI trả về dữ liệu không hợp lệ (${res.status}).`);
      }
      if (!res.ok || !json?.ok || !json?.data) {
        throw new Error(json?.error || `Lỗi AI gợi ý đáp án (${res.status}).`);
      }
      return json.data;
    }
  } catch (err) {
    if (!localKey) {
      throw err instanceof Error ? err : new Error('Không thể kết nối máy chủ AI.');
    }
    const msg = err instanceof Error ? err.message : '';
    if (msg && !/404|405|failed to fetch|network/i.test(msg)) {
      throw err;
    }
  }

  if (!localKey) {
    throw new Error('Chưa cấu hình Gemini API Key để dùng AI gợi ý đáp án.');
  }

  const prompt = `Giải các câu hỏi Toán và trả về JSON {"part1":[{"id":"...","correctAnswer":"A|B|C|D"}],"part2":[{"id":"...","a":true,"b":false,"c":true,"d":false}],"part3":[{"id":"...","correctAnswer":"12,5"}]}:\n${JSON.stringify(questions)}`;
  return callGeminiDirectRest<SuggestedAnswersResponse>(
    localKey,
    'Bạn là giáo viên Toán THPT Việt Nam. Trả về JSON đúng schema.',
    [{ text: prompt }]
  );
}
