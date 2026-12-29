import type {
  Exam,
  OptionKey,
  Part1Question,
  Part2Question,
  Part3Question,
  ScoreResult,
  StatementKey,
  StudentAnswers,
  WrongAnswerItem,
} from '../types/exam';

export function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.round(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  if (mins === 0) return `${secs} giây`;
  if (secs === 0) return `${mins} phút 00 giây`;
  return `${mins} phút ${secs < 10 ? '0' : ''}${secs} giây`;
}

export function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

export function formatScore(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const rounded = Math.round(value * 100) / 100;
  return rounded.toString().replace('.', ',');
}

export function normalizeShortAnswer(raw: string): string {
  if (!raw) return '';
  return raw
    .trim()
    .replace(/\u2212|\u2013|\u2014/g, '-') // unicode minus/en-dash/em-dash
    .replace(/^\$|\$$/g, '')
    .replace(/\s+/g, '')
    .replace(/,/g, '.')
    .toLowerCase();
}

export function isShortAnswerCorrect(studentRaw: string, correctRaw: string): boolean {
  const s = normalizeShortAnswer(studentRaw);
  const c = normalizeShortAnswer(correctRaw);
  if (!s || !c) return false;
  if (s === c) return true;

  // Allow numeric equivalence (e.g. "2.50" == "2.5", "0.5" == ".5", "1/2" == "0.5")
  const parseNumeric = (val: string): number | null => {
    if (/^-?\d+(\.\d+)?$/.test(val)) {
      const n = Number(val);
      return Number.isFinite(n) ? n : null;
    }
    const fracMatch = val.match(/^(-?\d+)\/(-?\d+)$/);
    if (fracMatch) {
      const num = Number(fracMatch[1]);
      const den = Number(fracMatch[2]);
      if (den !== 0 && Number.isFinite(num) && Number.isFinite(den)) {
        return num / den;
      }
    }
    return null;
  };

  const sNum = parseNumeric(s);
  const cNum = parseNumeric(c);
  if (sNum !== null && cNum !== null) {
    return Math.abs(sNum - cNum) < 1e-6;
  }

  return false;
}

export function stripMarkupForLog(text: string): string {
  return (text || '').replace(/\[\[U\]\]|\[\[\/U\]\]/g, '').trim();
}

export function formatPart1OptionLabel(
  q: Part1Question,
  key: OptionKey | '' | undefined
): string {
  if (!key) return 'Bỏ trống';
  const opt = q.options.find((o) => o.key === key);
  if (!opt) return key;
  return `${opt.key}. ${stripMarkupForLog(opt.text)}`;
}

export function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

export function gradeExam(exam: Exam, answers: StudentAnswers): ScoreResult {
  const p1Total = exam.part1.length;
  const p2Total = exam.part2.reduce((sum, q) => sum + q.statements.length, 0);
  const p3Total = exam.part3.length;

  let p1Correct = 0;
  let p2Correct = 0;
  let p3Correct = 0;
  const danhSachCauSai: WrongAnswerItem[] = [];

  // Part I
  exam.part1.forEach((q: Part1Question) => {
    const studentKey = answers.part1[q.id];
    if (studentKey && q.correctAnswer && studentKey === q.correctAnswer) {
      p1Correct += 1;
    } else {
      danhSachCauSai.push({
        phan: 'Phần I',
        cauSo: `Câu ${q.number}`,
        noiDungCauHoi: stripMarkupForLog(q.content),
        dapAnHocSinh: formatPart1OptionLabel(q, studentKey),
        dapAnDung: q.correctAnswer
          ? formatPart1OptionLabel(q, q.correctAnswer)
          : 'Chưa có đáp án',
      });
    }
  });

  // Part II (each statement a, b, c, d graded independently)
  exam.part2.forEach((q: Part2Question) => {
    const qAns = answers.part2[q.id] || {};
    q.statements.forEach((st) => {
      const studentVal = qAns[st.key as StatementKey];
      const expected = Boolean(st.correct);
      if (typeof studentVal === 'boolean' && studentVal === expected) {
        p2Correct += 1;
      } else {
        const studentLabel =
          typeof studentVal === 'boolean' ? (studentVal ? 'Đúng' : 'Sai') : 'Bỏ trống';
        const correctLabel = expected ? 'Đúng' : 'Sai';
        danhSachCauSai.push({
          phan: 'Phần II',
          cauSo: `Câu ${q.number}${st.key})`,
          noiDungCauHoi: `${stripMarkupForLog(q.content)}\nÝ ${st.key}) ${stripMarkupForLog(st.text)}`,
          dapAnHocSinh: studentLabel,
          dapAnDung: correctLabel,
        });
      }
    });
  });

  // Part III
  exam.part3.forEach((q: Part3Question) => {
    const studentRaw = (answers.part3[q.id] || '').trim();
    if (studentRaw && isShortAnswerCorrect(studentRaw, q.correctAnswer)) {
      p3Correct += 1;
    } else {
      danhSachCauSai.push({
        phan: 'Phần III',
        cauSo: `Câu ${q.number}`,
        noiDungCauHoi: stripMarkupForLog(q.content),
        dapAnHocSinh: studentRaw || 'Bỏ trống',
        dapAnDung: stripMarkupForLog(q.correctAnswer) || 'Chưa có đáp án',
      });
    }
  });

  const diemPhan1 = p1Total > 0 ? round2(p1Correct * (exam.scoring.part1Total / p1Total)) : 0;
  const diemPhan2 = round2(p2Correct * exam.scoring.part2PerItem);
  const diemPhan3 = p3Total > 0 ? round2(p3Correct * (exam.scoring.part3Total / p3Total)) : 0;
  const tongDiem = round2(diemPhan1 + diemPhan2 + diemPhan3);

  return {
    diemPhan1,
    diemPhan2,
    diemPhan3,
    tongDiem,
    p1Correct,
    p1Total,
    p2Correct,
    p2Total,
    p3Correct,
    p3Total,
    danhSachCauSai,
  };
}

export function countAnsweredProgress(exam: Exam, answers: StudentAnswers): {
  answered: number;
  total: number;
  missingLabels: string[];
} {
  let answered = 0;
  let total = 0;
  const missingLabels: string[] = [];

  exam.part1.forEach((q) => {
    total += 1;
    if (answers.part1[q.id]) answered += 1;
    else missingLabels.push(`P1-C${q.number}`);
  });

  exam.part2.forEach((q) => {
    const qAns = answers.part2[q.id] || {};
    q.statements.forEach((st) => {
      total += 1;
      if (typeof qAns[st.key] === 'boolean') answered += 1;
      else missingLabels.push(`P2-C${q.number}${st.key}`);
    });
  });

  exam.part3.forEach((q) => {
    total += 1;
    if ((answers.part3[q.id] || '').trim().length > 0) answered += 1;
    else missingLabels.push(`P3-C${q.number}`);
  });

  return { answered, total, missingLabels };
}

export function generateUid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export function getScoringExpectedMax(exam: Pick<Exam, 'part1' | 'part2' | 'part3' | 'scoring'>): number {
  const p1 = exam.part1.length > 0 ? exam.scoring.part1Total : 0;
  const p2Items = exam.part2.reduce((sum, q) => sum + q.statements.length, 0);
  const p2 = p2Items * exam.scoring.part2PerItem;
  const p3 = exam.part3.length > 0 ? exam.scoring.part3Total : 0;
  return round2(p1 + p2 + p3);
}
