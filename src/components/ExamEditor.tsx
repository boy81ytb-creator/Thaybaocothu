import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  Crop,
  Edit3,
  Eye,
  ImagePlus,
  KeyRound,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { suggestAnswersWithGemini } from '../services/geminiService';
import type {
  Exam,
  OptionKey,
  Part1Question,
  Part2Question,
  Part3Question,
  StatementKey,
} from '../types/exam';
import {
  parsePart1AnswerKey,
  parsePart2AnswerKey,
  parsePart3AnswerKey,
} from '../utils/answerKeyParser';
import { compressBlobToDataUrl } from '../utils/imageCompress';
import { generateUid } from '../utils/mathFormat';
import { MathText } from './MathText';
import { PdfCropModal } from './PdfCropModal';
import { QuestionImages } from './QuestionImages';

interface ExamEditorProps {
  exam: Exam;
  onChange: (updated: Exam) => void;
  pdfPages?: string[];
}

type QuestionPart = 'part1' | 'part2' | 'part3';

export function ExamEditor({ exam, onChange, pdfPages }: ExamEditorProps) {
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});
  const [onlyMissing, setOnlyMissing] = useState(false);

  // Quick Answer Key panel
  const [showKeyPanel, setShowKeyPanel] = useState(false);
  const [keyP1, setKeyP1] = useState('');
  const [keyP2, setKeyP2] = useState('');
  const [keyP3, setKeyP3] = useState('');
  const [keyNotice, setKeyNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // AI Answer Suggestion state
  const [suggestingAi, setSuggestingAi] = useState(false);
  const [aiNotice, setAiNotice] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Manual PDF crop target
  const [cropTarget, setCropTarget] = useState<{
    part: QuestionPart;
    qId: string;
    label: string;
  } | null>(null);

  // Active paste hint target
  const [pasteTargetId, setPasteTargetId] = useState<string | null>(null);
  const [pasteNotice, setPasteNotice] = useState<string>('');

  const toggleEdit = (id: string) => {
    setEditingIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const isP1Missing = (q: Part1Question) => !q.correctAnswer || q.options.length < 4;
  const isP2Missing = (q: Part2Question) => q.statements.some((s) => s.correct === null);
  const isP3Missing = (q: Part3Question) => !q.correctAnswer.trim();

  const p1MissingCount = exam.part1.filter(isP1Missing).length;
  const p2MissingCount = exam.part2.filter(isP2Missing).length;
  const p3MissingCount = exam.part3.filter(isP3Missing).length;
  const warningCount = p1MissingCount + p2MissingCount + p3MissingCount;

  const visibleP1 = onlyMissing && warningCount > 0 ? exam.part1.filter(isP1Missing) : exam.part1;
  const visibleP2 = onlyMissing && warningCount > 0 ? exam.part2.filter(isP2Missing) : exam.part2;
  const visibleP3 = onlyMissing && warningCount > 0 ? exam.part3.filter(isP3Missing) : exam.part3;

  const addImageDataUrlToQuestion = (part: QuestionPart, qId: string, dataUrl: string) => {
    if (!dataUrl) return;
    if (part === 'part1') {
      onChange({
        ...exam,
        part1: exam.part1.map((q) =>
          q.id === qId ? { ...q, images: [...(q.images || []), dataUrl] } : q
        ),
      });
    } else if (part === 'part2') {
      onChange({
        ...exam,
        part2: exam.part2.map((q) =>
          q.id === qId ? { ...q, images: [...(q.images || []), dataUrl] } : q
        ),
      });
    } else {
      onChange({
        ...exam,
        part3: exam.part3.map((q) =>
          q.id === qId ? { ...q, images: [...(q.images || []), dataUrl] } : q
        ),
      });
    }
  };

  const removeImageFromQuestion = (part: QuestionPart, qId: string, imgIndex: number) => {
    const strip = (imgs?: string[]) => {
      const next = (imgs || []).filter((_, i) => i !== imgIndex);
      return next.length > 0 ? next : undefined;
    };
    if (part === 'part1') {
      onChange({
        ...exam,
        part1: exam.part1.map((q) => (q.id === qId ? { ...q, images: strip(q.images) } : q)),
      });
    } else if (part === 'part2') {
      onChange({
        ...exam,
        part2: exam.part2.map((q) => (q.id === qId ? { ...q, images: strip(q.images) } : q)),
      });
    } else {
      onChange({
        ...exam,
        part3: exam.part3.map((q) => (q.id === qId ? { ...q, images: strip(q.images) } : q)),
      });
    }
  };

  const appendImageFileToQuestion = async (part: QuestionPart, qId: string, file: File) => {
    const compressed = await compressBlobToDataUrl(file, 650, 0.75);
    if (compressed) {
      addImageDataUrlToQuestion(part, qId, compressed);
      setPasteNotice('Đã thêm ảnh minh họa vào câu hỏi.');
      window.setTimeout(() => setPasteNotice(''), 2500);
    }
  };

  const handlePasteOnQuestion = async (
    e: React.ClipboardEvent,
    part: QuestionPart,
    qId: string
  ) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;
    e.preventDefault();
    const blob = imageItem.getAsFile();
    if (!blob) return;
    const compressed = await compressBlobToDataUrl(blob, 650, 0.75);
    if (compressed) {
      addImageDataUrlToQuestion(part, qId, compressed);
      setPasteNotice('Đã dán ảnh từ Clipboard (Ctrl+V) vào câu hỏi!');
      setPasteTargetId(null);
      window.setTimeout(() => setPasteNotice(''), 2800);
    }
  };

  const handleApplyQuickKey = () => {
    const p1Map = parsePart1AnswerKey(keyP1);
    const p2Map = parsePart2AnswerKey(keyP2);
    const p3Map = parsePart3AnswerKey(keyP3);

    const p1Count = Object.keys(p1Map).length;
    const p2Count = Object.keys(p2Map).length;
    const p3Count = Object.keys(p3Map).length;

    if (p1Count === 0 && p2Count === 0 && p3Count === 0) {
      setKeyNotice({
        type: 'err',
        text: 'Không nhận diện được đáp án nào. Ví dụ Phần I: "1D 2C 3A 4B", Phần II: "1: ĐSĐS 2: SĐSĐ", Phần III: "1: 12,5; 2: -3".',
      });
      return;
    }

    let appliedP1 = 0;
    let appliedP2 = 0;
    let appliedP3 = 0;

    const nextPart1 = exam.part1.map((q) => {
      const k = p1Map[q.number];
      if (!k) return q;
      appliedP1 += 1;
      const optId = q.options.find((o) => o.key === k)?.id;
      return {
        ...q,
        correctAnswer: k,
        correctOptionId: optId,
        warning: false,
        warningReason: '',
        aiSuggested: false,
      };
    });

    const nextPart2 = exam.part2.map((q) => {
      const rec = p2Map[q.number];
      if (!rec) return q;
      appliedP2 += 1;
      const statements = q.statements.map((st) =>
        typeof rec[st.key] === 'boolean'
          ? { ...st, correct: rec[st.key]!, aiSuggested: false }
          : st
      );
      const hasNull = statements.some((s) => s.correct === null);
      return {
        ...q,
        statements,
        warning: hasNull,
        warningReason: hasNull ? 'Chưa chọn đáp án' : '',
        aiSuggested: false,
      };
    });

    const nextPart3 = exam.part3.map((q) => {
      const val = p3Map[q.number];
      if (!val) return q;
      appliedP3 += 1;
      return {
        ...q,
        correctAnswer: val,
        warning: false,
        warningReason: '',
        aiSuggested: false,
      };
    });

    onChange({
      ...exam,
      part1: nextPart1,
      part2: nextPart2,
      part3: nextPart3,
    });

    setKeyNotice({
      type: 'ok',
      text: `Đã áp dụng nhanh: P1 ${appliedP1} câu · P2 ${appliedP2} câu · P3 ${appliedP3} câu.`,
    });
  };

  const handleSuggestWithAi = async () => {
    setAiNotice(null);
    const targetP1 = warningCount > 0 ? exam.part1.filter(isP1Missing) : exam.part1;
    const targetP2 = warningCount > 0 ? exam.part2.filter(isP2Missing) : exam.part2;
    const targetP3 = warningCount > 0 ? exam.part3.filter(isP3Missing) : exam.part3;

    if (targetP1.length === 0 && targetP2.length === 0 && targetP3.length === 0) {
      setAiNotice({ type: 'ok', text: 'Tất cả câu hỏi đã có đáp án.' });
      return;
    }

    setSuggestingAi(true);
    try {
      const res = await suggestAnswersWithGemini({
        part1: targetP1.map((q) => ({
          id: q.id,
          number: q.number,
          content: q.content,
          options: q.options.map((o) => ({ key: o.key, text: o.text })),
        })),
        part2: targetP2.map((q) => ({
          id: q.id,
          number: q.number,
          content: q.content,
          statements: q.statements.map((s) => ({ key: s.key, text: s.text })),
        })),
        part3: targetP3.map((q) => ({
          id: q.id,
          number: q.number,
          content: q.content,
        })),
      });

      const p1Map = new Map(res.part1.map((x) => [x.id, x.correctAnswer?.toUpperCase()]));
      const p2Map = new Map(res.part2.map((x) => [x.id, x]));
      const p3Map = new Map(res.part3.map((x) => [x.id, x.correctAnswer]));

      let filled = 0;

      const nextPart1 = exam.part1.map((q) => {
        const sug = p1Map.get(q.id);
        if (sug && ['A', 'B', 'C', 'D'].includes(sug)) {
          filled += 1;
          const k = sug as OptionKey;
          return {
            ...q,
            correctAnswer: k,
            correctOptionId: q.options.find((o) => o.key === k)?.id,
            warning: false,
            warningReason: '',
            aiSuggested: true,
          };
        }
        return q;
      });

      const nextPart2 = exam.part2.map((q) => {
        const sug = p2Map.get(q.id);
        if (!sug) return q;
        filled += 1;
        return {
          ...q,
          warning: false,
          warningReason: '',
          aiSuggested: true,
          statements: q.statements.map((st) => ({
            ...st,
            correct: typeof sug[st.key] === 'boolean' ? sug[st.key] : st.correct,
            aiSuggested: true,
          })),
        };
      });

      const nextPart3 = exam.part3.map((q) => {
        const sug = (p3Map.get(q.id) || '').trim();
        if (!sug) return q;
        filled += 1;
        return {
          ...q,
          correctAnswer: sug,
          warning: false,
          warningReason: '',
          aiSuggested: true,
        };
      });

      onChange({
        ...exam,
        part1: nextPart1,
        part2: nextPart2,
        part3: nextPart3,
      });

      setAiNotice({
        type: 'ok',
        text: `AI đã gợi ý đáp án cho ${filled} câu (đã gắn nhãn "AI gợi ý - Cần kiểm tra"). Thầy/Cô hãy rà soát lại trước khi lưu đề.`,
      });
    } catch (err) {
      setAiNotice({
        type: 'err',
        text: err instanceof Error ? err.message : 'Không thể gọi AI giải gợi ý.',
      });
    } finally {
      setSuggestingAi(false);
    }
  };

  const jumpToFirstMissing = () => {
    const targetId =
      exam.part1.find(isP1Missing)?.id ||
      exam.part2.find(isP2Missing)?.id ||
      exam.part3.find(isP3Missing)?.id;
    if (!targetId) return;
    const el = document.getElementById(`editor_q_${targetId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const updateP1 = (id: string, patch: Partial<Part1Question>) => {
    onChange({
      ...exam,
      part1: exam.part1.map((q) => {
        if (q.id !== id) return q;
        const nextAnswer = patch.correctAnswer !== undefined ? patch.correctAnswer : q.correctAnswer;
        const nextOptId =
          patch.correctAnswer !== undefined
            ? q.options.find((o) => o.key === patch.correctAnswer)?.id
            : q.correctOptionId;
        return {
          ...q,
          ...patch,
          correctOptionId: nextOptId,
          warning: !nextAnswer,
          warningReason: !nextAnswer ? 'Chưa chọn đáp án' : '',
          aiSuggested: patch.correctAnswer !== undefined ? false : q.aiSuggested,
        };
      }),
    });
  };

  const updateP1Option = (qId: string, optKey: OptionKey, text: string) => {
    onChange({
      ...exam,
      part1: exam.part1.map((q) =>
        q.id === qId
          ? { ...q, options: q.options.map((o) => (o.key === optKey ? { ...o, text } : o)) }
          : q
      ),
    });
  };

  const deleteP1 = (id: string) => {
    onChange({
      ...exam,
      part1: exam.part1.filter((q) => q.id !== id).map((q, i) => ({ ...q, number: i + 1 })),
    });
  };

  const addP1 = () => {
    const qId = generateUid('p1');
    const newQ: Part1Question = {
      id: qId,
      number: exam.part1.length + 1,
      content: 'Nhập nội dung câu hỏi...',
      options: (['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => ({
        id: `${qId}_opt_${key}`,
        key,
        text: '',
      })),
      correctAnswer: '',
      warning: true,
      warningReason: 'Chưa chọn đáp án',
    };
    setEditingIds((prev) => ({ ...prev, [newQ.id]: true }));
    onChange({ ...exam, part1: [...exam.part1, newQ] });
  };

  const updateP2 = (id: string, patch: Partial<Part2Question>) => {
    onChange({
      ...exam,
      part2: exam.part2.map((q) => (q.id === id ? { ...q, ...patch } : q)),
    });
  };

  const updateP2Stmt = (
    qId: string,
    stmtKey: StatementKey,
    patch: { text?: string; correct?: boolean }
  ) => {
    onChange({
      ...exam,
      part2: exam.part2.map((q) => {
        if (q.id !== qId) return q;
        const statements = q.statements.map((st) =>
          st.key === stmtKey
            ? {
                ...st,
                ...patch,
                aiSuggested: patch.correct !== undefined ? false : st.aiSuggested,
              }
            : st
        );
        const hasNull = statements.some((s) => s.correct === null);
        return {
          ...q,
          statements,
          warning: hasNull,
          warningReason: hasNull ? 'Chưa chọn đáp án' : '',
          aiSuggested:
            patch.correct !== undefined ? statements.some((s) => s.aiSuggested) : q.aiSuggested,
        };
      }),
    });
  };

  const deleteP2 = (id: string) => {
    onChange({
      ...exam,
      part2: exam.part2.filter((q) => q.id !== id).map((q, i) => ({ ...q, number: i + 1 })),
    });
  };

  const addP2 = () => {
    const newQ: Part2Question = {
      id: generateUid('p2'),
      number: exam.part2.length + 1,
      content: 'Nhập nội dung câu hỏi Đúng – Sai...',
      statements: [
        { key: 'a', text: '', correct: null },
        { key: 'b', text: '', correct: null },
        { key: 'c', text: '', correct: null },
        { key: 'd', text: '', correct: null },
      ],
      warning: true,
      warningReason: 'Chưa chọn đáp án',
    };
    setEditingIds((prev) => ({ ...prev, [newQ.id]: true }));
    onChange({ ...exam, part2: [...exam.part2, newQ] });
  };

  const updateP3 = (id: string, patch: Partial<Part3Question>) => {
    onChange({
      ...exam,
      part3: exam.part3.map((q) => {
        if (q.id !== id) return q;
        const nextAns = patch.correctAnswer !== undefined ? patch.correctAnswer : q.correctAnswer;
        return {
          ...q,
          ...patch,
          warning: !nextAns.trim(),
          warningReason: !nextAns.trim() ? 'Chưa chọn đáp án' : '',
          aiSuggested: patch.correctAnswer !== undefined ? false : q.aiSuggested,
        };
      }),
    });
  };

  const deleteP3 = (id: string) => {
    onChange({
      ...exam,
      part3: exam.part3.filter((q) => q.id !== id).map((q, i) => ({ ...q, number: i + 1 })),
    });
  };

  const addP3 = () => {
    const newQ: Part3Question = {
      id: generateUid('p3'),
      number: exam.part3.length + 1,
      content: 'Nhập nội dung câu hỏi trả lời ngắn...',
      correctAnswer: '',
      warning: true,
      warningReason: 'Chưa chọn đáp án',
    };
    setEditingIds((prev) => ({ ...prev, [newQ.id]: true }));
    onChange({ ...exam, part3: [...exam.part3, newQ] });
  };

  const renderQuestionImageToolbar = (part: QuestionPart, qId: string, label: string) => (
    <div className="flex items-center gap-1 shrink-0 flex-wrap justify-end">
      {pdfPages && pdfPages.length > 0 && (
        <button
          type="button"
          onClick={() => setCropTarget({ part, qId, label })}
          title="Cắt/Chọn hình từ trang PDF"
          className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700"
        >
          <Crop className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Cắt PDF</span>
        </button>
      )}
      <button
        type="button"
        onClick={() => setPasteTargetId((cur) => (cur === qId ? null : qId))}
        title="Bấm rồi nhấn Ctrl+V để dán ảnh trực tiếp"
        className={`inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border transition-colors ${
          pasteTargetId === qId
            ? 'border-sky-500 bg-sky-600 text-white'
            : 'border-slate-200 bg-white hover:bg-sky-50 text-sky-700'
        }`}
      >
        <ClipboardPaste className="w-3.5 h-3.5" />
        <span className="hidden md:inline">{pasteTargetId === qId ? 'Nhấn Ctrl+V' : 'Dán ảnh'}</span>
      </button>
      <label
        className="inline-flex items-center gap-1 px-2 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-sky-50 text-sky-700 cursor-pointer"
        title="Tải ảnh lẻ từ máy tính"
      >
        <ImagePlus className="w-3.5 h-3.5" />
        <input
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void appendImageFileToQuestion(part, qId, f);
            e.target.value = '';
          }}
        />
      </label>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Editable exam code & title + parsed counts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Tên / Mã đề</label>
          <input
            type="text"
            value={exam.code}
            onChange={(e) => onChange({ ...exam, code: e.target.value, title: e.target.value })}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Khối lớp</label>
          <input
            type="text"
            value={exam.grade}
            onChange={(e) => onChange({ ...exam, grade: e.target.value })}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Thời gian (phút)</label>
          <input
            type="number"
            min={1}
            value={exam.durationMinutes}
            onChange={(e) =>
              onChange({ ...exam, durationMinutes: Math.max(1, Number(e.target.value) || 45) })
            }
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-sky-600"
          />
        </div>
      </div>

      {/* Parsed count summary + Quick Answer Key + AI Suggest bar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 tabular-nums">
            <span>Phần I: <strong className="text-slate-900">{exam.part1.length}</strong> câu</span>
            <span className="text-slate-300">·</span>
            <span>Phần II: <strong className="text-slate-900">{exam.part2.length}</strong> câu</span>
            <span className="text-slate-300">·</span>
            <span>Phần III: <strong className="text-slate-900">{exam.part3.length}</strong> câu</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowKeyPanel((v) => !v)}
              className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg px-3 py-1.5 border transition-colors ${
                showKeyPanel
                  ? 'bg-sky-600 text-white border-sky-600'
                  : 'bg-white text-sky-700 border-sky-300 hover:bg-sky-50'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Nhập nhanh khóa đáp án</span>
            </button>

            <button
              type="button"
              disabled={suggestingAi}
              onClick={() => void handleSuggestWithAi()}
              className="inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg px-3 py-1.5 border border-violet-300 bg-violet-50 hover:bg-violet-100 text-violet-800 disabled:opacity-60"
            >
              {suggestingAi ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5" />
              )}
              <span>{suggestingAi ? 'AI đang giải...' : 'AI giải gợi ý đáp án'}</span>
            </button>

            {warningCount > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => setOnlyMissing((v) => !v)}
                  className={`inline-flex items-center gap-1.5 text-xs font-semibold rounded-lg px-3 py-1.5 border transition-colors ${
                    onlyMissing
                      ? 'bg-amber-600 text-white border-amber-600'
                      : 'text-amber-900 bg-amber-50 border-amber-300 hover:bg-amber-100'
                  }`}
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span className="tabular-nums">
                    {onlyMissing
                      ? `Đang lọc ${warningCount} câu thiếu`
                      : `Chưa chọn đáp án: ${warningCount} câu`}
                  </span>
                </button>
                {!onlyMissing && (
                  <button
                    type="button"
                    onClick={jumpToFirstMissing}
                    className="text-xs font-semibold text-sky-700 hover:text-sky-900 underline underline-offset-2"
                  >
                    Tới câu đầu
                  </button>
                )}
              </>
            ) : (
              <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
                <Check className="w-4 h-4" />
                <span>Đủ đáp án</span>
              </div>
            )}
          </div>
        </div>

        {/* Collapsible Quick Answer Key Bar */}
        {showKeyPanel && (
          <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4 space-y-3">
            <div className="text-xs font-bold text-sky-900">
              Dán nhanh khóa đáp án để điền hàng loạt
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Phần I (vd: 1D 2C 3A 4B)
                </label>
                <input
                  type="text"
                  value={keyP1}
                  onChange={(e) => setKeyP1(e.target.value)}
                  placeholder="1D 2C 3A 4B..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Phần II (vd: 1: ĐSĐS 2: SĐSĐ)
                </label>
                <input
                  type="text"
                  value={keyP2}
                  onChange={(e) => setKeyP2(e.target.value)}
                  placeholder="1: ĐSĐS 2: SĐSĐ..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                  Phần III (vd: 1: 12,5; 2: 15,5)
                </label>
                <input
                  type="text"
                  value={keyP3}
                  onChange={(e) => setKeyP3(e.target.value)}
                  placeholder="1: 12,5; 2: 15,5..."
                  className="w-full h-9 px-3 rounded-lg border border-slate-300 bg-white font-mono text-xs focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs">
                {keyNotice && (
                  <span
                    className={
                      keyNotice.type === 'ok'
                        ? 'text-emerald-700 font-semibold'
                        : 'text-rose-700 font-medium'
                    }
                  >
                    {keyNotice.text}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleApplyQuickKey}
                className="inline-flex items-center gap-1.5 px-4 h-8 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Áp dụng khóa đáp án</span>
              </button>
            </div>
          </div>
        )}

        {aiNotice && (
          <div
            className={`rounded-lg border px-3.5 py-2.5 text-xs sm:text-sm ${
              aiNotice.type === 'ok'
                ? 'border-violet-200 bg-violet-50 text-violet-900'
                : 'border-rose-200 bg-rose-50 text-rose-800'
            }`}
          >
            {aiNotice.text}
          </div>
        )}

        {pasteNotice && (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-xs font-medium text-emerald-800">
            {pasteNotice}
          </div>
        )}
      </div>

      {/* PART I */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
          <h4 className="text-sm font-bold text-slate-900">
            Phần I. Trắc nghiệm 4 lựa chọn ({exam.part1.length})
          </h4>
          <button
            type="button"
            onClick={addP1}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P1
          </button>
        </div>

        <div className="space-y-3">
          {visibleP1.map((q) => {
            const hasWarning = isP1Missing(q);
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                id={`editor_q_${q.id}`}
                key={q.id}
                tabIndex={-1}
                onPaste={(e) => void handlePasteOnQuestion(e, 'part1', q.id)}
                className={`rounded-xl border p-4 space-y-3 transition-colors outline-none ${
                  pasteTargetId === q.id
                    ? 'border-sky-500 ring-2 ring-sky-200 bg-sky-50/30'
                    : hasWarning
                      ? 'border-amber-400 bg-amber-50/50'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-sky-600 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {hasWarning && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {q.warningReason || 'Chưa chọn đáp án'}
                        </span>
                      )}
                      {q.aiSuggested && !hasWarning && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-800 bg-violet-100 px-2 py-0.5 rounded">
                          <Sparkles className="w-3 h-3" />
                          AI gợi ý - Cần kiểm tra
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={3}
                        value={q.content}
                        onChange={(e) => updateP1(q.id, { content: e.target.value })}
                        className="w-full p-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-sky-600"
                      />
                    ) : (
                      <MathText content={q.content} className="text-sm text-slate-900" />
                    )}

                    <QuestionImages
                      images={q.images}
                      altPrefix={`Câu ${q.number}`}
                      onDelete={(idx) => removeImageFromQuestion('part1', q.id, idx)}
                    />
                  </div>

                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 shrink-0">
                    {renderQuestionImageToolbar('part1', q.id, `Phần I · Câu ${q.number}`)}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleEdit(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      >
                        {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        <span>{isEditing ? 'Xem' : 'Sửa'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteP1(q.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        aria-label="Xóa câu"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                {/* 1-click answer selector + option preview/edit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                    const opt = q.options.find((o) => o.key === key) || { key, text: '' };
                    const isRight = q.correctAnswer === key;
                    return (
                      <div
                        key={opt.id || key}
                        className={`rounded-lg border p-2.5 flex items-start gap-2.5 transition-colors ${
                          isRight
                            ? 'border-emerald-500 bg-emerald-50'
                            : 'border-slate-200 bg-white'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => updateP1(q.id, { correctAnswer: key })}
                          title={`Đặt ${key} là đáp án đúng`}
                          className={`w-7 h-7 rounded-full text-xs font-bold shrink-0 flex items-center justify-center border transition-colors ${
                            isRight
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-slate-50 text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700'
                          }`}
                        >
                          {key}
                        </button>
                        {isEditing ? (
                          <input
                            type="text"
                            value={opt.text}
                            onChange={(e) => updateP1Option(q.id, key, e.target.value)}
                            placeholder={`Nội dung phương án ${key}`}
                            className="flex-1 min-w-0 h-8 px-2 rounded border border-slate-300 text-xs font-mono bg-white"
                          />
                        ) : (
                          <div className="flex-1 min-w-0 pt-1">
                            <MathText
                              content={opt.text || '(Trống)'}
                              inline
                              className="text-sm text-slate-800"
                            />
                            {opt.images && opt.images.length > 0 && (
                              <QuestionImages images={opt.images} altPrefix={`PA ${key}`} compact />
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
                {!q.correctAnswer && (
                  <div className="text-xs text-amber-800">
                    Bấm trực tiếp vào chữ cái A, B, C hoặc D ở trên để chọn đáp án đúng trong 1 giây.
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* PART II */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
          <h4 className="text-sm font-bold text-slate-900">
            Phần II. Trắc nghiệm Đúng – Sai ({exam.part2.length})
          </h4>
          <button
            type="button"
            onClick={addP2}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P2
          </button>
        </div>

        <div className="space-y-3">
          {visibleP2.map((q) => {
            const hasNullStmt = q.statements.some((s) => s.correct === null);
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                id={`editor_q_${q.id}`}
                key={q.id}
                tabIndex={-1}
                onPaste={(e) => void handlePasteOnQuestion(e, 'part2', q.id)}
                className={`rounded-xl border p-4 space-y-3 transition-colors outline-none ${
                  pasteTargetId === q.id
                    ? 'border-sky-500 ring-2 ring-sky-200 bg-sky-50/30'
                    : hasNullStmt
                      ? 'border-amber-400 bg-amber-50/50'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-sky-600 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {hasNullStmt && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Chưa chọn đáp án
                        </span>
                      )}
                      {q.aiSuggested && !hasNullStmt && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-800 bg-violet-100 px-2 py-0.5 rounded">
                          <Sparkles className="w-3 h-3" />
                          AI gợi ý - Cần kiểm tra
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={3}
                        value={q.content}
                        onChange={(e) => updateP2(q.id, { content: e.target.value })}
                        className="w-full p-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white"
                      />
                    ) : (
                      <MathText content={q.content} className="text-sm text-slate-900" />
                    )}

                    <QuestionImages
                      images={q.images}
                      altPrefix={`Phần II Câu ${q.number}`}
                      onDelete={(idx) => removeImageFromQuestion('part2', q.id, idx)}
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 shrink-0">
                    {renderQuestionImageToolbar('part2', q.id, `Phần II · Câu ${q.number}`)}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleEdit(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      >
                        {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        <span>{isEditing ? 'Xem' : 'Sửa'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteP2(q.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        aria-label="Xóa câu"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
                  {q.statements.map((st) => (
                    <div
                      key={st.key}
                      className={`p-2.5 sm:px-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                        st.correct === null ? 'bg-amber-50/75' : ''
                      }`}
                    >
                      <div className="flex items-start gap-2 min-w-0 flex-1">
                        <span className="text-xs font-bold text-slate-700 pt-1 shrink-0">
                          {st.key})
                        </span>
                        {isEditing ? (
                          <input
                            type="text"
                            value={st.text}
                            onChange={(e) =>
                              updateP2Stmt(q.id, st.key, { text: e.target.value })
                            }
                            className="flex-1 min-w-0 h-8 px-2 rounded border border-slate-300 text-xs font-mono"
                          />
                        ) : (
                          <div className="flex-1 min-w-0 pt-0.5">
                            <MathText
                              content={st.text || '(Trống)'}
                              inline
                              className="text-sm text-slate-800"
                            />
                            {st.images && st.images.length > 0 && (
                              <QuestionImages images={st.images} altPrefix={`Ý ${st.key})`} compact />
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                        <button
                          type="button"
                          onClick={() => updateP2Stmt(q.id, st.key, { correct: true })}
                          className={`px-3 py-1 rounded text-xs font-semibold border ${
                            st.correct === true
                              ? 'bg-emerald-600 text-white border-emerald-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          Đúng
                        </button>
                        <button
                          type="button"
                          onClick={() => updateP2Stmt(q.id, st.key, { correct: false })}
                          className={`px-3 py-1 rounded text-xs font-semibold border ${
                            st.correct === false
                              ? 'bg-rose-600 text-white border-rose-600'
                              : 'bg-white text-slate-600 border-slate-300 hover:border-rose-500'
                          }`}
                        >
                          Sai
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* PART III */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-200">
          <h4 className="text-sm font-bold text-slate-900">
            Phần III. Trả lời ngắn ({exam.part3.length})
          </h4>
          <button
            type="button"
            onClick={addP3}
            className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 hover:text-sky-800"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P3
          </button>
        </div>

        <div className="space-y-3">
          {visibleP3.map((q) => {
            const hasWarning = isP3Missing(q);
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                id={`editor_q_${q.id}`}
                key={q.id}
                tabIndex={-1}
                onPaste={(e) => void handlePasteOnQuestion(e, 'part3', q.id)}
                className={`rounded-xl border p-4 space-y-3 transition-colors outline-none ${
                  pasteTargetId === q.id
                    ? 'border-sky-500 ring-2 ring-sky-200 bg-sky-50/30'
                    : hasWarning
                      ? 'border-amber-400 bg-amber-50/50'
                      : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-sky-600 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {hasWarning && (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Chưa chọn đáp án
                        </span>
                      )}
                      {q.aiSuggested && !hasWarning && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-violet-800 bg-violet-100 px-2 py-0.5 rounded">
                          <Sparkles className="w-3 h-3" />
                          AI gợi ý - Cần kiểm tra
                        </span>
                      )}
                    </div>
                    {isEditing ? (
                      <textarea
                        rows={3}
                        value={q.content}
                        onChange={(e) => updateP3(q.id, { content: e.target.value })}
                        className="w-full p-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white"
                      />
                    ) : (
                      <MathText content={q.content} className="text-sm text-slate-900" />
                    )}
                    <QuestionImages
                      images={q.images}
                      altPrefix={`Phần III Câu ${q.number}`}
                      onDelete={(idx) => removeImageFromQuestion('part3', q.id, idx)}
                    />
                  </div>
                  <div className="flex flex-col sm:flex-row items-end sm:items-center gap-1 shrink-0">
                    {renderQuestionImageToolbar('part3', q.id, `Phần III · Câu ${q.number}`)}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => toggleEdit(q.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                      >
                        {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                        <span>{isEditing ? 'Xem' : 'Sửa'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteP3(q.id)}
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        aria-label="Xóa câu"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="text-xs font-semibold text-slate-700">Đáp án chuẩn:</label>
                  <input
                    type="text"
                    value={q.correctAnswer}
                    onChange={(e) => updateP3(q.id, { correctAnswer: e.target.value })}
                    placeholder="Nhập đáp án (vd: 12,5)"
                    className={`h-9 w-56 px-3 rounded-lg border font-mono text-sm bg-white focus:outline-none focus:ring-2 ${
                      hasWarning
                        ? 'border-amber-500 focus:ring-amber-500'
                        : 'border-emerald-400 focus:ring-emerald-500'
                    }`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {cropTarget && pdfPages && pdfPages.length > 0 && (
        <PdfCropModal
          pdfPages={pdfPages}
          questionLabel={cropTarget.label}
          onConfirmCrop={(dataUrl) =>
            addImageDataUrlToQuestion(cropTarget.part, cropTarget.qId, dataUrl)
          }
          onClose={() => setCropTarget(null)}
        />
      )}
    </div>
  );
}
