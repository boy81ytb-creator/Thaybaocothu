import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import {
  checkGeminiAvailability,
  extractPdfBatchWithGemini,
  type VisionVisualBox,
} from '../services/geminiService';
import type {
  Exam,
  OptionKey,
  Part1Option,
  Part1Question,
  Part2Question,
  Part2Statement,
  Part3Question,
  StatementKey,
} from '../types/exam';
import type { ParseDocxOptions, ParseDocxResult } from './docxParser';
import { cropNormalizedBoxFromCanvas } from './imageCompress';
import { generateUid } from './mathFormat';
import { parsePdfFile as parsePdfGeometricFallback } from './pdfParser';
import {
  extractInlineImagesFromHtml,
  normalizeOptionKey,
  normalizeStatementKey,
} from './textNormalize';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface RenderedPdfPage {
  pageIndex: number;
  canvas: HTMLCanvasElement;
  aiDataUrl: string; // JPEG for Gemini Vision upload
  previewDataUrl: string; // JPEG for manual crop modal
}

/**
 * Render all PDF pages to high-res <canvas> (scale 2.0, clamped softly so huge posters stay safe).
 */
async function renderPdfPagesToCanvases(
  file: File,
  onProgress?: (msg: string) => void
): Promise<RenderedPdfPage[]> {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
  let pdf: pdfjsLib.PDFDocumentProxy;
  try {
    pdf = await loadingTask.promise;
  } catch {
    throw new Error(
      'Không thể mở file PDF này. Vui lòng kiểm tra file không bị hỏng hoặc đặt mật khẩu.'
    );
  }

  const rendered: RenderedPdfPage[] = [];
  try {
    for (let p = 1; p <= pdf.numPages; p += 1) {
      onProgress?.(`Đang chuyển trang PDF ${p}/${pdf.numPages} sang ảnh độ nét cao...`);
      const page = await pdf.getPage(p);
      const baseVp = page.getViewport({ scale: 1 });
      const baseWidth = Math.max(1, baseVp.width);
      // Scale 2.0 target (clamped at 2200px wide max for safe canvas memory)
      const renderScale = Math.min(2.0, 2200 / baseWidth);
      const vp = page.getViewport({ scale: renderScale });

      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) continue;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvas, canvasContext: ctx, viewport: vp }).promise;

      // High-clarity AI payload image (max 1600px wide JPEG 0.85 keeps exponents, red marks & axis labels crisp)
      const aiMaxW = 1600;
      const aiScale = canvas.width > aiMaxW ? aiMaxW / canvas.width : 1;
      let aiDataUrl: string;
      if (aiScale < 1) {
        const tmp = document.createElement('canvas');
        tmp.width = Math.round(canvas.width * aiScale);
        tmp.height = Math.round(canvas.height * aiScale);
        const tctx = tmp.getContext('2d');
        if (tctx) {
          tctx.fillStyle = '#FFFFFF';
          tctx.fillRect(0, 0, tmp.width, tmp.height);
          tctx.drawImage(canvas, 0, 0, tmp.width, tmp.height);
          aiDataUrl = tmp.toDataURL('image/jpeg', 0.85);
        } else {
          aiDataUrl = canvas.toDataURL('image/jpeg', 0.82);
        }
      } else {
        aiDataUrl = canvas.toDataURL('image/jpeg', 0.85);
      }

      // Preview image for manual crop modal (crisp enough to drag-crop accurately)
      const previewDataUrl = aiDataUrl;

      rendered.push({
        pageIndex: p - 1,
        canvas,
        aiDataUrl,
        previewDataUrl,
      });
    }
  } finally {
    await loadingTask.destroy();
  }

  return rendered;
}

function cropVisualBoxesFromBatch(
  boxes: VisionVisualBox[] | undefined,
  batchPages: RenderedPdfPage[]
): string[] {
  if (!Array.isArray(boxes) || boxes.length === 0) return [];
  const images: string[] = [];

  for (const item of boxes) {
    if (!item || !Array.isArray(item.box) || item.box.length !== 4) continue;
    const targetPage =
      batchPages[item.pageIndex] || (batchPages.length === 1 ? batchPages[0] : undefined);
    if (!targetPage) continue;

    const coords = item.box.map((n) => Number(n)) as [number, number, number, number];
    // Generous 26-unit (~2.6%) padding prevents clipping axis arrows, tick numbers, legends, or variation table borders
    const cropped = cropNormalizedBoxFromCanvas(targetPage.canvas, coords, 760, 0.78, 26);
    if (cropped) images.push(cropped);
  }

  return images;
}

/**
 * Upgrade any exam parsed by geometric fallback so inline <img> tags are cleanly
 * lifted into question.images[] for unified lightbox display & editing.
 */
function liftInlineImagesOnResult(result: ParseDocxResult): ParseDocxResult {
  const exams = result.exams.map((exam) => ({
    ...exam,
    part1: exam.part1.map((q) => {
      const { cleanHtml, images } = extractInlineImagesFromHtml(q.content, q.images);
      const optIdPrefix = q.id;
      return {
        ...q,
        content: cleanHtml,
        images: images.length > 0 ? images : undefined,
        options: q.options.map((o) => {
          const id = o.id || `${optIdPrefix}_opt_${o.key}`;
          const optRes = extractInlineImagesFromHtml(o.text, o.images);
          return {
            ...o,
            id,
            text: optRes.cleanHtml,
            images: optRes.images.length > 0 ? optRes.images : undefined,
          };
        }),
        correctOptionId:
          q.correctOptionId ||
          (q.correctAnswer
            ? q.options.find((o) => o.key === q.correctAnswer)?.id || `${optIdPrefix}_opt_${q.correctAnswer}`
            : undefined),
      };
    }),
    part2: exam.part2.map((q) => {
      const { cleanHtml, images } = extractInlineImagesFromHtml(q.content, q.images);
      return {
        ...q,
        content: cleanHtml,
        images: images.length > 0 ? images : undefined,
        statements: q.statements.map((st) => {
          const stRes = extractInlineImagesFromHtml(st.text, st.images);
          return {
            ...st,
            text: stRes.cleanHtml,
            images: stRes.images.length > 0 ? stRes.images : undefined,
          };
        }),
      };
    }),
    part3: exam.part3.map((q) => {
      const { cleanHtml, images } = extractInlineImagesFromHtml(q.content, q.images);
      return {
        ...q,
        content: cleanHtml,
        images: images.length > 0 ? images : undefined,
      };
    }),
  }));

  return { ...result, exams };
}

/**
 * Primary PDF entry point:
 * 1) Renders every PDF page to <canvas> (scale 2.0) for AI Vision + manual cropping tool.
 * 2) If Gemini API is available (server key or saved local key), runs AI Vision (`gemini-2.5-flash`)
 *    and auto-crops all `visualBoxes` (graphs, variation tables, charts, 3D geometry).
 * 3) Otherwise gracefully falls back to offline geometric PDF parsing (still providing `pdfPages`
 *    so teachers can drag-crop any region manually!).
 */
export async function parsePdfWithVisionAndCrop(
  file: File,
  options: ParseDocxOptions,
  onProgress?: (msg: string) => void
): Promise<ParseDocxResult> {
  const defaultName = file.name.replace(/\.pdf$/i, '').trim() || 'Đề thi mới';
  let renderedPages: RenderedPdfPage[] = [];

  try {
    renderedPages = await renderPdfPagesToCanvases(file, onProgress);
  } catch (err) {
    throw err instanceof Error
      ? err
      : new Error('Không thể render trang PDF. Vui lòng thử file PDF khác.');
  }

  const pdfPages = renderedPages.map((p) => p.previewDataUrl);
  const avail = await checkGeminiAvailability();

  if (!avail.available) {
    onProgress?.('Đang đọc PDF trực tiếp trên trình duyệt...');
    const fallback = liftInlineImagesOnResult(await parsePdfGeometricFallback(file, options));
    return {
      ...fallback,
      pdfPages,
      usedAiVision: false,
      warnings: [
        'Đang dùng chế độ đọc PDF cơ bản trên trình duyệt (chưa có Gemini API Key). Thầy/Cô có thể nhập Gemini API Key trong Tab 3 để bật AI Vision đọc chuẩn 100% công thức LaTeX, bảng số liệu & tự động cắt đồ thị/bảng biến thiên — hoặc bấm nút "Cắt/Chọn hình từ trang PDF" ở từng câu bên dưới.',
        ...fallback.warnings,
      ],
    };
  }

  // Batch pages (2 pages/request avoids truncation on dense math exams)
  const batchSize = 2;
  const part1: Part1Question[] = [];
  const part2: Part2Question[] = [];
  const part3: Part3Question[] = [];
  const collectedKeyP1 = new Map<number, OptionKey>();
  const collectedKeyP2 = new Map<
    number,
    { a: boolean | null; b: boolean | null; c: boolean | null; d: boolean | null }
  >();
  const collectedKeyP3 = new Map<number, string>();
  let detectedTitle = '';
  let totalCroppedImages = 0;

  const ingestBatch = (
    batchResult: Awaited<ReturnType<typeof extractPdfBatchWithGemini>>,
    batch: RenderedPdfPage[]
  ) => {
    if (!detectedTitle && batchResult.examTitle?.trim()) {
      detectedTitle = batchResult.examTitle.trim();
    }

    // Collect any end-of-exam answer key tables found in this batch
    const ak = batchResult.answerKeys;
    if (ak) {
      for (const k1 of ak.part1 || []) {
        const norm = normalizeOptionKey(k1.correctAnswer || '');
        if (k1.number > 0 && norm) collectedKeyP1.set(k1.number, norm);
      }
      for (const k2 of ak.part2 || []) {
        if (k2.number > 0) {
          collectedKeyP2.set(k2.number, {
            a: typeof k2.a === 'boolean' ? k2.a : null,
            b: typeof k2.b === 'boolean' ? k2.b : null,
            c: typeof k2.c === 'boolean' ? k2.c : null,
            d: typeof k2.d === 'boolean' ? k2.d : null,
          });
        }
      }
      for (const k3 of ak.part3 || []) {
        const ans = (k3.correctAnswer || '').trim();
        if (k3.number > 0 && ans) collectedKeyP3.set(k3.number, ans);
      }
    }

    // Part I
    for (const rawQ of batchResult.part1 || []) {
      const qId = generateUid('p1');
      const cropped = cropVisualBoxesFromBatch(rawQ.visualBoxes, batch);
      totalCroppedImages += cropped.length;

      const orderedKeys: OptionKey[] = ['A', 'B', 'C', 'D'];
      const optMap = new Map<OptionKey, string>();
      for (const o of rawQ.options || []) {
        const k = normalizeOptionKey(o.key || '');
        if (k) optMap.set(k, (o.text || '').trim());
      }

      const options: Part1Option[] = orderedKeys.map((key) => ({
        id: `${qId}_opt_${key}`,
        key,
        text: optMap.get(key) ?? '',
      }));

      const correctAnswer = normalizeOptionKey(rawQ.correctAnswer || '');
      const correctOptionId = correctAnswer
        ? options.find((o) => o.key === correctAnswer)?.id
        : undefined;

      const missingOpts = options.filter((o) => !o.text.trim()).length;
      const warning = missingOpts > 0 || !correctAnswer;
      const warningReason =
        missingOpts > 0
          ? `Thiếu nội dung ${missingOpts}/4 phương án`
          : !correctAnswer
            ? 'Chưa chọn đáp án'
            : '';

      const qNum = Number(rawQ.number) > 0 ? Number(rawQ.number) : part1.length + 1;
      part1.push({
        id: qId,
        number: qNum,
        content: (rawQ.content || '').trim(),
        images: cropped.length > 0 ? cropped : undefined,
        options,
        correctAnswer,
        correctOptionId,
        warning,
        warningReason,
      });
    }

    // Part II
    for (const rawQ of batchResult.part2 || []) {
      const qId = generateUid('p2');
      const cropped = cropVisualBoxesFromBatch(rawQ.visualBoxes, batch);
      totalCroppedImages += cropped.length;

      const orderedKeys: StatementKey[] = ['a', 'b', 'c', 'd'];
      const stMap = new Map<StatementKey, { text: string; correct: boolean | null }>();
      for (const s of rawQ.statements || []) {
        const k = normalizeStatementKey(s.key || '');
        if (k) {
          stMap.set(k, {
            text: (s.text || '').trim(),
            correct: typeof s.correct === 'boolean' ? s.correct : null,
          });
        }
      }

      const statements: Part2Statement[] = orderedKeys.map((key) => {
        const entry = stMap.get(key);
        return {
          key,
          text: entry?.text ?? '',
          correct: entry ? entry.correct : null,
        };
      });

      const hasNull = statements.some((s) => s.correct === null);
      const qNum = Number(rawQ.number) > 0 ? Number(rawQ.number) : part2.length + 1;
      part2.push({
        id: qId,
        number: qNum,
        content: (rawQ.content || '').trim(),
        images: cropped.length > 0 ? cropped : undefined,
        statements,
        warning: hasNull,
        warningReason: hasNull ? 'Chưa chọn đáp án' : '',
      });
    }

    // Part III
    for (const rawQ of batchResult.part3 || []) {
      const qId = generateUid('p3');
      const cropped = cropVisualBoxesFromBatch(rawQ.visualBoxes, batch);
      totalCroppedImages += cropped.length;

      const ans = (rawQ.correctAnswer || '').trim();
      const qNum = Number(rawQ.number) > 0 ? Number(rawQ.number) : part3.length + 1;
      part3.push({
        id: qId,
        number: qNum,
        content: (rawQ.content || '').trim(),
        images: cropped.length > 0 ? cropped : undefined,
        correctAnswer: ans,
        warning: !ans,
        warningReason: !ans ? 'Chưa chọn đáp án' : '',
      });
    }
  };

  try {
    for (let offset = 0; offset < renderedPages.length; offset += batchSize) {
      const batch = renderedPages.slice(offset, offset + batchSize);
      const fromPage = offset + 1;
      const toPage = offset + batch.length;
      onProgress?.(
        `AI Vision đang phân tích công thức, bảng số liệu, bảng biến thiên & đồ thị (trang ${fromPage}${toPage > fromPage ? `–${toPage}` : ''}/${renderedPages.length})...`
      );

      try {
        const batchResult = await extractPdfBatchWithGemini(
          batch.map((p) => p.aiDataUrl),
          offset
        );
        ingestBatch(batchResult, batch);
      } catch (batchErr) {
        // Retry page-by-page if a 2-page batch hits output truncation or transient error
        if (batch.length > 1) {
          for (let j = 0; j < batch.length; j += 1) {
            const single = [batch[j]];
            onProgress?.(
              `Đang phân tích lại từng trang (${offset + j + 1}/${renderedPages.length}) để đảm bảo đủ câu hỏi & hình vẽ...`
            );
            const singleResult = await extractPdfBatchWithGemini(
              single.map((p) => p.aiDataUrl),
              offset + j
            );
            ingestBatch(singleResult, single);
          }
        } else {
          throw batchErr;
        }
      }
    }

    // Apply collected answer keys (e.g., from an "ĐÁP ÁN" table on the last page) to missing answers
    for (const q of part1) {
      const k = collectedKeyP1.get(q.number);
      if (!q.correctAnswer && k) {
        q.correctAnswer = k;
        q.correctOptionId = q.options.find((o) => o.key === k)?.id;
        const missingOpts = q.options.filter((o) => !o.text.trim()).length;
        q.warning = missingOpts > 0;
        q.warningReason = missingOpts > 0 ? `Thiếu nội dung ${missingOpts}/4 phương án` : '';
      }
    }
    for (const q of part2) {
      const k = collectedKeyP2.get(q.number);
      if (k) {
        q.statements = q.statements.map((st) => ({
          ...st,
          correct: st.correct !== null ? st.correct : k[st.key],
        }));
        const hasNull = q.statements.some((s) => s.correct === null);
        q.warning = hasNull;
        q.warningReason = hasNull ? 'Chưa chọn đáp án' : '';
      }
    }
    for (const q of part3) {
      const k = collectedKeyP3.get(q.number);
      if (!q.correctAnswer.trim() && k) {
        q.correctAnswer = k;
        q.warning = false;
        q.warningReason = '';
      }
    }

    // Re-number sequentially ONLY when duplicate/gaps would break UX? Keep original numbers if unique!
    const hasDupP1 = new Set(part1.map((q) => q.number)).size !== part1.length;
    if (hasDupP1) part1.forEach((q, idx) => { q.number = idx + 1; });
    const hasDupP2 = new Set(part2.map((q) => q.number)).size !== part2.length;
    if (hasDupP2) part2.forEach((q, idx) => { q.number = idx + 1; });
    const hasDupP3 = new Set(part3.map((q) => q.number)).size !== part3.length;
    if (hasDupP3) part3.forEach((q, idx) => { q.number = idx + 1; });
  } catch (aiErr) {
    // Graceful fallback if AI Vision fails (e.g. invalid API key or quota limit)
    const msg = aiErr instanceof Error ? aiErr.message : 'Lỗi AI Vision';
    onProgress?.('AI Vision tạm gián đoạn — đang chuyển sang bộ đọc PDF dự phòng...');
    const fallback = liftInlineImagesOnResult(await parsePdfGeometricFallback(file, options));
    return {
      ...fallback,
      pdfPages,
      usedAiVision: false,
      specialWarning: `Chế độ AI Vision không khả dụng (${msg}). Hệ thống đang tạm dùng bộ đọc PDF cơ bản nên có thể thiếu đồ thị/bảng biến thiên hoặc đáp án — Thầy/Cô hãy kiểm tra Gemini API Key ở Tab 3 hoặc bấm "Cắt PDF" trên từng câu để bổ sung hình chuẩn 100%.`,
      warnings: [
        `Không thể dùng AI Vision (${msg}). Hệ thống đã chuyển sang đọc PDF cơ bản — Thầy/Cô vẫn có thể dùng nút "Cắt/Chọn hình từ trang PDF" để khoanh ảnh trực tiếp.`,
        ...fallback.warnings,
      ],
    };
  }

  if (part1.length === 0 && part2.length === 0 && part3.length === 0) {
    const fallback = liftInlineImagesOnResult(await parsePdfGeometricFallback(file, options));
    return { ...fallback, pdfPages, usedAiVision: false };
  }

  const finalTitle = detectedTitle || defaultName;
  const exam: Exam = {
    id: generateUid('exam'),
    grade: options.grade,
    code: finalTitle,
    title: finalTitle,
    mode: options.mode,
    durationMinutes: options.durationMinutes,
    scoring: { ...options.scoring },
    bankConfig:
      options.mode === 'bank' && options.bankConfig ? { ...options.bankConfig } : undefined,
    part1,
    part2,
    part3,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };

  const warnings: string[] = [];
  const missingP1 = part1.filter((q) => !q.correctAnswer).length;
  const missingP2 = part2.filter((q) => q.statements.some((s) => s.correct === null)).length;
  const missingP3 = part3.filter((q) => !q.correctAnswer.trim()).length;

  if (missingP1 > 0) warnings.push(`Phần I còn ${missingP1} câu chưa chọn đáp án.`);
  if (missingP2 > 0) warnings.push(`Phần II còn ${missingP2} câu chưa chọn đủ Đúng/Sai.`);
  if (missingP3 > 0) warnings.push(`Phần III còn ${missingP3} câu chưa có đáp số.`);

  return {
    exams: [exam],
    warnings,
    imageCount: totalCroppedImages,
    pdfPages,
    usedAiVision: true,
  };
}
