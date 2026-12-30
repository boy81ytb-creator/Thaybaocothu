import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI } from '@google/genai';
import { parseGeminiJson } from './src/utils/safeJsonParse';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const MODEL_NAME = 'gemini-3.5-flash-lite';

function resolveApiKey(req: Request): string {
  const envKey = (process.env.GEMINI_API_KEY || '').trim();
  if (envKey && envKey !== 'MY_GEMINI_API_KEY') {
    return envKey;
  }
  const headerKey = String(req.header('x-gemini-api-key') || '').trim();
  return headerKey;
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function parseDataUrl(dataUrl: string): { mimeType: string; data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl.trim());
  if (!match) return null;
  return { mimeType: match[1], data: match[2] };
}

function parseJsonFromModelText(raw: string | undefined): unknown {
  return parseGeminiJson(raw);
}

const VISUAL_BOX_SCHEMA = {
  type: 'array',
  items: {
    type: 'object',
    properties: {
      pageIndex: { type: 'integer' },
      box: {
        type: 'array',
        items: { type: 'number' },
      },
    },
    required: ['pageIndex', 'box'],
  },
};

const EXTRACT_PDF_SCHEMA = {
  type: 'object',
  properties: {
    examTitle: { type: 'string' },
    part1: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer' },
          content: { type: 'string' },
          options: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                text: { type: 'string' },
              },
              required: ['key', 'text'],
            },
          },
          correctAnswer: { type: 'string' },
          visualBoxes: VISUAL_BOX_SCHEMA,
        },
        required: ['number', 'content', 'options', 'correctAnswer'],
      },
    },
    part2: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer' },
          content: { type: 'string' },
          statements: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                key: { type: 'string' },
                text: { type: 'string' },
                correct: { type: ['boolean', 'null'] },
              },
              required: ['key', 'text', 'correct'],
            },
          },
          visualBoxes: VISUAL_BOX_SCHEMA,
        },
        required: ['number', 'content', 'statements'],
      },
    },
    part3: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          number: { type: 'integer' },
          content: { type: 'string' },
          correctAnswer: { type: 'string' },
          visualBoxes: VISUAL_BOX_SCHEMA,
        },
        required: ['number', 'content', 'correctAnswer'],
      },
    },
    answerKeys: {
      type: 'object',
      properties: {
        part1: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              number: { type: 'integer' },
              correctAnswer: { type: 'string' },
            },
            required: ['number', 'correctAnswer'],
          },
        },
        part2: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              number: { type: 'integer' },
              a: { type: ['boolean', 'null'] },
              b: { type: ['boolean', 'null'] },
              c: { type: ['boolean', 'null'] },
              d: { type: ['boolean', 'null'] },
            },
            required: ['number', 'a', 'b', 'c', 'd'],
          },
        },
        part3: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              number: { type: 'integer' },
              correctAnswer: { type: 'string' },
            },
            required: ['number', 'correctAnswer'],
          },
        },
      },
    },
  },
  required: ['part1', 'part2', 'part3'],
};

const SUGGEST_ANSWERS_SCHEMA = {
  type: 'object',
  properties: {
    part1: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          correctAnswer: { type: 'string' },
        },
        required: ['id', 'correctAnswer'],
      },
    },
    part2: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          a: { type: 'boolean' },
          b: { type: 'boolean' },
          c: { type: 'boolean' },
          d: { type: 'boolean' },
        },
        required: ['id', 'a', 'b', 'c', 'd'],
      },
    },
    part3: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          correctAnswer: { type: 'string' },
        },
        required: ['id', 'correctAnswer'],
      },
    },
  },
  required: ['part1', 'part2', 'part3'],
};

const EXTRACT_SYSTEM_INSTRUCTION = `Bạn là chuyên gia số hóa đề thi Toán học Việt Nam (THPT/THCS theo cấu trúc mới Phần I, Phần II, Phần III).
Nhiệm vụ: Đọc CHÍNH XÁC 100% ảnh các trang đề thi PDF được gửi và xuất JSON đúng schema.

QUY TẮC BẮT BUỘC:
1. PHÂN LOẠI PHẦN:
   - "part1": Trắc nghiệm 4 phương án A, B, C, D.
   - "part2": Trắc nghiệm Đúng – Sai (mỗi câu có 4 ý a, b, c, d).
   - "part3": Trắc nghiệm trả lời ngắn.
   (Giữ đúng số thứ tự "number" của từng câu theo đề gốc, ví dụ Câu 1 -> 1, Câu 12 -> 12.)
   - Nếu trong ảnh có BẢNG ĐÁP ÁN cuối đề (tiêu đề "ĐÁP ÁN", "BẢNG ĐÁP ÁN", "HƯỚNG DẪN CHẤM"), trích xuất toàn bộ vào trường "answerKeys" (KHÔNG biến bảng đáp án thành câu hỏi!).
2. CÔNG THỨC TOÁN & NGUYÊN VĂN NỘI DUNG:
   - Giữ NGUYÊN VĂN tiếng Việt và ĐÚNG 100% nội dung + thứ tự 4 phương án A, B, C, D như đề gốc (tuyệt đối không tự sửa, không rút gọn, không đảo vị trí A, B, C, D, kể cả khi đề xếp 2x2 hoặc 1x4 trên cùng một hàng).
   - Mọi công thức toán học (phân số, căn, mũ, tích phân, đạo hàm, vectơ, hệ phương trình, ký hiệu thuộc/hợp/giao, khoảng nửa khoảng như $[160; 163)$, $n=36$, ...) BẮT BUỘC viết bằng LaTeX chuẩn trong cặp dấu $...$ (KHÔNG dùng \\( \\) hay \\[ \\]).
   - Không ghi lặp chữ "Câu 1." vào đầu "content", không ghi lặp "A."/"a)" vào đầu "options[].text"/"statements[].text".
   - Các ký tự dấu trừ unicode (−/–) trong phương án chuẩn hóa thành dấu trừ chuẩn "-".
3. BẢNG SỐ LIỆU THỐNG KÊ / GHÉP NHÓM (KHÔNG phải bảng biến thiên):
   - CHỈ chuyển bảng số liệu thống kê, bảng tần số, bảng ghép nhóm thành thẻ HTML chuẩn <table><thead><tr><th>...</th></tr></thead><tbody><tr><td>...</td></tr></tbody></table> lồng thẳng trong trường "content".
   - Bên trong <th> và <td> vẫn giữ nguyên LaTeX dạng $...$ (ví dụ: <td>$[160; 163)$</td>, <td>$n = 36$</td>).
   - TUYỆT ĐỐI KHÔNG chuyển BẢNG BIẾN THIÊN (x, y'/f'(x), y/f(x), mũi tên tăng giảm ↗↘) hoặc BẢNG XÉT DẤU thành HTML <table>! Chúng BẮT BUỘC phải cắt thành ảnh qua "visualBoxes" để giữ nguyên mũi tên, vạch kép || và định dạng chuẩn đề gốc.
4. HÌNH VẼ, ĐỒ THỊ, BẢNG BIẾN THIÊN, BẢNG XÉT DẤU, BIỂU ĐỒ, HÌNH HỌC KHÔNG GIAN / Oxyz ("visualBoxes"):
   - BẮT BUỘC quét kỹ toàn bộ trang ảnh để KHÔNG bỏ sót bất kỳ:
     + Bảng biến thiên (BBT)
     + Bảng xét dấu đạo hàm / tam thức / nhị thức
     + Đồ thị hàm số (đường cong, tiệm cận, trục Ox, Oy)
     + Biểu đồ cột, biểu đồ đường, biểu đồ quạt/tròn, biểu đồ tranh (kể cả tiêu đề biểu đồ, chú thích/legend, đơn vị trục và số % trên biểu đồ!)
     + Hình học phẳng, hình không gian (chóp, lăng trụ, trụ, nón, cầu, hệ trục Oxyz) và ảnh minh họa thực tế.
   - Với MỖI hình/BBT/biểu đồ thuộc câu hỏi nào, thêm 1 phần tử vào mảng "visualBoxes" của ĐÚNG câu đó (kể cả khi hình nằm bên cạnh phải hoặc ngay phía trên câu hỏi):
     { "pageIndex": <chỉ số trang tính từ 0 trong đợt ảnh này>, "box": [ymin, xmin, ymax, xmax] }
   - Tọa độ [ymin, xmin, ymax, xmax] theo thang số nguyên 0..1000 tính trên ảnh trang đó.
   - PHẢI khoanh RỘNG ĐẦY ĐỦ toàn bộ viền ngoài: bao gồm cả mũi tên đầu trục Ox/Oy, chữ x/y/O, mọi con số/nhãn trên trục, tiêu đề biểu đồ, bảng chú thích (legend), dòng x/y'/y và mọi mũi tên cực trị của BBT; tránh cắt sát mép làm mất chữ hoặc trục! Không khoanh dính chữ câu hỏi hoặc phương án A, B, C, D nếu tách riêng được.
   - KHÔNG tạo visualBoxes cho bảng số liệu thống kê ghép nhóm đã chuyển thành HTML <table>.
5. NHẬN DIỆN ĐÁP ÁN ĐÚNG:
   - Nếu trong ảnh có gạch chân, tô đỏ, tô vàng (highlight), in màu khác rõ ràng hoặc khoanh tròn đáp án đúng cho Phần I -> điền "A" | "B" | "C" | "D". Nếu KHÔNG có bất kỳ dấu đáp án nào -> BẮT BUỘC để chuỗi rỗng "" (TUYỆT ĐỐI KHÔNG tự đoán hoặc gán bừa A!).
   - Phần II: nếu ý a/b/c/d có gạch chân/tô đỏ/tô màu đánh dấu Đúng -> true; nếu có đánh dấu Sai rõ -> false; nếu KHÔNG có dấu đáp án nào cho ý đó -> BẮT BUỘC để null.
   - Phần III: nếu có dòng "Đáp án:" / "Đáp số:" -> điền nguyên giá trị (chuẩn dấu phẩy thập phân VN nếu có); nếu không có -> để "".
6. Trả về đúng JSON hợp lệ, không thêm lời giải thích ngoài JSON. QUAN TRỌNG: Mọi dấu gạch chéo ngược "\\" của LaTeX bên trong chuỗi JSON PHẢI được escape kép thành "\\\\" (ví dụ: "\\\\frac{a}{b}", "\\\\overline{x}", "\\\\sqrt{2}", "\\\\omega", "\\\\text{cm}", "\\\\neq") để JSON luôn parse thành công 100%.`;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/gemini/status', (req: Request, res: Response) => {
    const envKey = (process.env.GEMINI_API_KEY || '').trim();
    const hasServerKey = Boolean(envKey && envKey !== 'MY_GEMINI_API_KEY');
    res.json({ hasServerKey, model: MODEL_NAME });
  });

  app.post('/api/gemini/extract-pdf', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveApiKey(req);
      if (!apiKey) {
        res.status(400).json({
          error:
            'Chưa cấu hình Gemini API Key. Thầy/Cô có thể nhập Gemini API Key trong mục "Cài đặt Gemini API Key" ngay bên trên.',
        });
        return;
      }

      const { pageImages, pageOffset = 0 } = req.body as {
        pageImages?: string[];
        pageOffset?: number;
      };

      if (!Array.isArray(pageImages) || pageImages.length === 0) {
        res.status(400).json({ error: 'Không có ảnh trang PDF nào để phân tích.' });
        return;
      }

      const inputParts: Array<
        | { type: 'image'; mime_type: string; data: string }
        | { type: 'text'; text: string }
      > = [];

      for (let i = 0; i < pageImages.length; i += 1) {
        const parsed = parseDataUrl(pageImages[i]);
        if (!parsed) continue;
        inputParts.push({
          type: 'text',
          text: `--- Ảnh trang ${pageOffset + i + 1} (pageIndex trong đợt này: ${i}) ---`,
        });
        inputParts.push({
          type: 'image',
          mime_type: parsed.mimeType,
          data: parsed.data,
        });
      }

      if (inputParts.length === 0) {
        res.status(400).json({ error: 'Dữ liệu ảnh trang PDF không hợp lệ.' });
        return;
      }

      inputParts.push({
        type: 'text',
        text: `Hãy trích xuất toàn bộ câu hỏi Phần I, Phần II, Phần III, bảng số liệu HTML <table> và tọa độ hình vẽ visualBoxes (pageIndex tính từ 0 đến ${pageImages.length - 1}) từ các trang PDF trên.`,
      });

      const ai = createGeminiClient(apiKey);
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: EXTRACT_SYSTEM_INSTRUCTION,
        input: inputParts,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: EXTRACT_PDF_SCHEMA,
        },
        store: false,
      });

      const data = parseJsonFromModelText(interaction.output_text);
      res.json({ ok: true, data });
    } catch (err) {
      console.error('[extract-pdf] error:', err);
      const msg =
        err instanceof Error ? err.message : 'Lỗi không xác định khi gọi Gemini Vision.';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/gemini/suggest-answers', async (req: Request, res: Response) => {
    try {
      const apiKey = resolveApiKey(req);
      if (!apiKey) {
        res.status(400).json({
          error:
            'Chưa cấu hình Gemini API Key. Vui lòng nhập Gemini API Key trong Tab 3 để dùng tính năng AI giải gợi ý đáp án.',
        });
        return;
      }

      const { questions } = req.body as {
        questions?: {
          part1?: Array<{
            id: string;
            number: number;
            content: string;
            options: Array<{ key: string; text: string }>;
          }>;
          part2?: Array<{
            id: string;
            number: number;
            content: string;
            statements: Array<{ key: string; text: string }>;
          }>;
          part3?: Array<{
            id: string;
            number: number;
            content: string;
          }>;
        };
      };

      if (!questions) {
        res.status(400).json({ error: 'Thiếu danh sách câu hỏi cần gợi ý đáp án.' });
        return;
      }

      const promptText = `Hãy giải cẩn thận từng câu hỏi Toán sau đây và trả về JSON chứa đáp án gợi ý:
- Với mỗi câu trong "part1": trả về correctAnswer là "A", "B", "C" hoặc "D".
- Với mỗi câu trong "part2": trả về boolean cho a, b, c, d (true = Đúng, false = Sai).
- Với mỗi câu trong "part3": trả về đáp số ngắn gọn dạng số (dùng dấu phẩy thập phân theo chuẩn Việt Nam nếu có, ví dụ "12,5" hoặc "-3").

Dữ liệu câu hỏi:
${JSON.stringify(questions, null, 2)}`;

      const ai = createGeminiClient(apiKey);
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction:
          'Bạn là giáo viên Toán THPT giàu kinh nghiệm tại Việt Nam. Hãy giải chính xác và ngắn gọn, chỉ xuất JSON đúng schema.',
        input: promptText,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: SUGGEST_ANSWERS_SCHEMA,
        },
        store: false,
      });

      const data = parseJsonFromModelText(interaction.output_text);
      res.json({ ok: true, data });
    } catch (err) {
      console.error('[suggest-answers] error:', err);
      const msg =
        err instanceof Error ? err.message : 'Lỗi không xác định khi AI giải gợi ý.';
      res.status(500).json({ error: msg });
    }
  });

  // Frontend serving (Vite dev middleware in dev, static dist in prod)
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

void startServer();
