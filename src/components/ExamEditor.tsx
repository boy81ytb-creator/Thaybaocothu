import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  Eye,
  Plus,
  Trash2,
} from 'lucide-react';
import type {
  Exam,
  OptionKey,
  Part1Question,
  Part2Question,
  Part3Question,
  StatementKey,
} from '../types/exam';
import { generateUid } from '../utils/mathFormat';
import { MathText } from './MathText';

interface ExamEditorProps {
  exam: Exam;
  onChange: (updated: Exam) => void;
}

export function ExamEditor({ exam, onChange }: ExamEditorProps) {
  const [editingIds, setEditingIds] = useState<Record<string, boolean>>({});

  const toggleEdit = (id: string) => {
    setEditingIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const warningCount =
    exam.part1.filter((q) => !q.correctAnswer || q.options.length < 4).length +
    exam.part2.filter((q) => !q.statements.some((s) => s.correct === true)).length +
    exam.part3.filter((q) => !q.correctAnswer.trim()).length;

  const updateP1 = (id: string, patch: Partial<Part1Question>) => {
    onChange({
      ...exam,
      part1: exam.part1.map((q) =>
        q.id === id
          ? {
              ...q,
              ...patch,
              warning: patch.correctAnswer !== undefined ? !patch.correctAnswer : q.warning,
              warningReason: patch.correctAnswer ? '' : q.warningReason,
            }
          : q
      ),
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
    const newQ: Part1Question = {
      id: generateUid('p1'),
      number: exam.part1.length + 1,
      content: 'Nhập nội dung câu hỏi...',
      options: [
        { key: 'A', text: '' },
        { key: 'B', text: '' },
        { key: 'C', text: '' },
        { key: 'D', text: '' },
      ],
      correctAnswer: '',
      warning: true,
      warningReason: 'Chưa chọn đáp án đúng',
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
          st.key === stmtKey ? { ...st, ...patch } : st
        );
        const anyTrue = statements.some((s) => s.correct === true);
        return {
          ...q,
          statements,
          warning: !anyTrue,
          warningReason: !anyTrue
            ? 'Chưa thấy ý nào chọn Đúng (tất cả đang là Sai)'
            : '',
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
        { key: 'a', text: '', correct: true },
        { key: 'b', text: '', correct: false },
        { key: 'c', text: '', correct: false },
        { key: 'd', text: '', correct: false },
      ],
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
          warningReason: !nextAns.trim() ? 'Chưa nhập đáp án' : '',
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
      warningReason: 'Chưa nhập đáp án',
    };
    setEditingIds((prev) => ({ ...prev, [newQ.id]: true }));
    onChange({ ...exam, part3: [...exam.part3, newQ] });
  };

  return (
    <div className="space-y-6">
      {/* Editable exam code & title + parsed counts */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4">
        <div className="sm:col-span-2">
          <label className="block text-xs font-medium text-slate-600 mb-1">Tên / Mã đề</label>
          <input
            type="text"
            value={exam.code}
            onChange={(e) => onChange({ ...exam, code: e.target.value, title: e.target.value })}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-medium text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>
        <div>
          <label className="block text-xs font-medium text-slate-600 mb-1">Khối lớp</label>
          <input
            type="text"
            value={exam.grade}
            onChange={(e) => onChange({ ...exam, grade: e.target.value })}
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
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
            className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-600"
          />
        </div>
      </div>

      {/* Parsed count summary */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-700 tabular-nums">
          <span>Phần I: <strong className="text-slate-900">{exam.part1.length}</strong> câu</span>
          <span className="text-slate-300">·</span>
          <span>Phần II: <strong className="text-slate-900">{exam.part2.length}</strong> câu</span>
          <span className="text-slate-300">·</span>
          <span>Phần III: <strong className="text-slate-900">{exam.part3.length}</strong> câu</span>
        </div>

        {warningCount > 0 ? (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded-lg px-3 py-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{warningCount} câu cần kiểm tra lại đáp án (viền vàng bên dưới)</span>
          </div>
        ) : (
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700">
            <Check className="w-4 h-4" />
            <span>Tất cả câu hỏi đã có đáp án đầy đủ</span>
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
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P1
          </button>
        </div>

        <div className="space-y-3">
          {exam.part1.map((q) => {
            const hasWarning = !q.correctAnswer || q.options.length < 4;
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                key={q.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  hasWarning
                    ? 'border-amber-400 bg-amber-50/40'
                    : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-indigo-700 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {hasWarning && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {q.warningReason || 'Chưa chọn đáp án đúng'}
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <textarea
                        rows={3}
                        value={q.content}
                        onChange={(e) => updateP1(q.id, { content: e.target.value })}
                        className="w-full p-2.5 rounded-lg border border-slate-300 text-sm font-mono text-slate-900 bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600"
                      />
                    ) : (
                      <MathText content={q.content} className="text-sm text-slate-900" />
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleEdit(q.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    >
                      {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                      <span>{isEditing ? 'Xem trước' : 'Sửa'}</span>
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

                {/* 1-click answer selector + option preview/edit */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {(['A', 'B', 'C', 'D'] as OptionKey[]).map((key) => {
                    const opt = q.options.find((o) => o.key === key) || { key, text: '' };
                    const isRight = q.correctAnswer === key;
                    return (
                      <div
                        key={key}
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
                          <MathText
                            content={opt.text || '(Trống)'}
                            inline
                            className="text-sm text-slate-800 flex-1 min-w-0 pt-1"
                          />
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
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P2
          </button>
        </div>

        <div className="space-y-3">
          {exam.part2.map((q) => {
            const anyTrue = q.statements.some((s) => s.correct === true);
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                key={q.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  !anyTrue ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-indigo-700 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {!anyTrue && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Tất cả ý đang đặt là Sai (kiểm tra lại gạch chân file gốc)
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
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleEdit(q.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    >
                      {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                      <span>{isEditing ? 'Xem trước' : 'Sửa'}</span>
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

                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg overflow-hidden bg-white">
                  {q.statements.map((st) => (
                    <div
                      key={st.key}
                      className="p-2.5 sm:px-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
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
                          <MathText
                            content={st.text || '(Trống)'}
                            inline
                            className="text-sm text-slate-800 flex-1 min-w-0 pt-0.5"
                          />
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
            className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-700 hover:text-indigo-900"
          >
            <Plus className="w-3.5 h-3.5" />
            Thêm câu P3
          </button>
        </div>

        <div className="space-y-3">
          {exam.part3.map((q) => {
            const hasWarning = !q.correctAnswer.trim();
            const isEditing = Boolean(editingIds[q.id]);
            return (
              <div
                key={q.id}
                className={`rounded-xl border p-4 space-y-3 ${
                  hasWarning ? 'border-amber-400 bg-amber-50/40' : 'border-slate-200 bg-white'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 mb-1.5">
                      <span className="text-sm font-bold text-indigo-700 tabular-nums">
                        Câu {q.number}.
                      </span>
                      {hasWarning && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          Chưa có đáp án chuẩn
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
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => toggleEdit(q.id)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-md border border-slate-200 bg-white hover:bg-slate-50 text-slate-700"
                    >
                      {isEditing ? <Eye className="w-3.5 h-3.5" /> : <Edit3 className="w-3.5 h-3.5" />}
                      <span>{isEditing ? 'Xem trước' : 'Sửa'}</span>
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

                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <label className="text-xs font-semibold text-slate-700">Đáp án chuẩn:</label>
                  <input
                    type="text"
                    value={q.correctAnswer}
                    onChange={(e) => updateP3(q.id, { correctAnswer: e.target.value })}
                    placeholder="Nhập đáp án (vd: 1,4)"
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
    </div>
  );
}
