import type {
  BankCycleState,
  Exam,
  OptionKey,
  Part1Question,
  Part2Question,
  Part3Question,
} from '../types/exam';

const STORAGE_KEY_PREFIX = 'tb_ct_bank_cycle_v1_';

function fisherYatesShuffle<T>(items: T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Draw `count` unique items from `queue` (never-used-yet items).
 * If queue has fewer than `count` items, consume all remaining queue items first,
 * then fill the remainder randomly from `allItems` excluding already picked IDs
 * so that there are ZERO duplicate questions inside the same generated exam.
 */
function drawFromDeck<T extends { id: string }>(
  queue: T[],
  allItems: T[],
  count: number
): { picked: T[]; remainingQueue: T[]; newlyUsedIds: string[] } {
  const target = Math.min(Math.max(0, count), allItems.length);
  if (target === 0) {
    return { picked: [], remainingQueue: queue, newlyUsedIds: [] };
  }

  const picked: T[] = [];
  const pickedIds = new Set<string>();
  const remainingQueue = [...queue];
  const newlyUsedIds: string[] = [];

  // Always take unused questions first
  while (picked.length < target && remainingQueue.length > 0) {
    const item = remainingQueue.shift()!;
    if (!pickedIds.has(item.id)) {
      picked.push(item);
      pickedIds.add(item.id);
      newlyUsedIds.push(item.id);
    }
  }

  // If still short, top up randomly from previously used pool (no duplicates within this exam)
  if (picked.length < target) {
    const fallbackPool = fisherYatesShuffle(
      allItems.filter((item) => !pickedIds.has(item.id))
    );
    for (const candidate of fallbackPool) {
      if (picked.length >= target) break;
      picked.push(candidate);
      pickedIds.add(candidate.id);
    }
  }

  return { picked, remainingQueue, newlyUsedIds };
}

/**
 * Deep clone & shuffle A/B/C/D options inside a Part I question (for `bank` mode ONLY).
 * Assigns stable unique IDs per option so correctAnswer & correctOptionId stay 100% consistent
 * and never mutate the source question bank.
 */
function shufflePart1Options(q: Part1Question, displayNumber: number): Part1Question {
  const optionKeys: OptionKey[] = ['A', 'B', 'C', 'D'];
  const clonedOptions = q.options.map((opt, idx) => ({
    ...opt,
    id: opt.id || `${q.id}_opt_${idx}_${opt.key}`,
    images: opt.images ? [...opt.images] : undefined,
  }));

  const targetCorrectId =
    q.correctOptionId && clonedOptions.some((o) => o.id === q.correctOptionId)
      ? q.correctOptionId
      : clonedOptions.find((o) => o.key === q.correctAnswer)?.id || '';

  const shuffled = fisherYatesShuffle(clonedOptions);
  let newCorrect: OptionKey | '' = '';
  let newCorrectId = '';

  const newOptions = shuffled.map((item, idx) => {
    const key = optionKeys[idx] || item.key || 'A';
    if (targetCorrectId && item.id === targetCorrectId) {
      newCorrect = key;
      newCorrectId = item.id;
    }
    return {
      ...item,
      key,
    };
  });

  // Safety fallback: match by original key only if targetCorrectId was somehow absent
  if (!newCorrect && q.correctAnswer) {
    const fallbackOpt = newOptions.find((o) => o.key === q.correctAnswer);
    if (fallbackOpt) {
      newCorrect = fallbackOpt.key;
      newCorrectId = fallbackOpt.id || '';
    }
  }

  return {
    ...q,
    images: q.images ? [...q.images] : undefined,
    number: displayNumber,
    options: newOptions,
    correctAnswer: newCorrect,
    correctOptionId: newCorrectId || undefined,
  };
}

function clonePart2Question(q: Part2Question, displayNumber: number): Part2Question {
  return {
    ...q,
    number: displayNumber,
    images: q.images ? [...q.images] : undefined,
    statements: q.statements.map((st) => ({
      ...st,
      images: st.images ? [...st.images] : undefined,
    })),
  };
}

function clonePart3Question(q: Part3Question, displayNumber: number): Part3Question {
  return {
    ...q,
    number: displayNumber,
    images: q.images ? [...q.images] : undefined,
  };
}

function computeSourceSignature(bank: Exam): string {
  const p1 = bank.bankConfig?.part1Count ?? 18;
  const p2 = bank.bankConfig?.part2Count ?? 2;
  const p3 = bank.bankConfig?.part3Count ?? 4;
  return `${bank.id}|${bank.part1.length}:${bank.part2.length}:${bank.part3.length}|${p1}:${p2}:${p3}|${bank.updatedAt || ''}`;
}

export function generateBankCycle(bank: Exam, cycleNumber = 1): BankCycleState {
  const drawP1 = Math.min(bank.bankConfig?.part1Count ?? 18, bank.part1.length);
  const drawP2 = Math.min(bank.bankConfig?.part2Count ?? 2, bank.part2.length);
  const drawP3 = Math.min(bank.bankConfig?.part3Count ?? 4, bank.part3.length);

  // Number of variants needed to cover 100% of every section
  const n1 = drawP1 > 0 ? Math.ceil(bank.part1.length / drawP1) : 0;
  const n2 = drawP2 > 0 ? Math.ceil(bank.part2.length / drawP2) : 0;
  const n3 = drawP3 > 0 ? Math.ceil(bank.part3.length / drawP3) : 0;
  const variantCount = Math.max(1, n1, n2, n3);

  let q1: Part1Question[] = fisherYatesShuffle(bank.part1);
  let q2: Part2Question[] = fisherYatesShuffle(bank.part2);
  let q3: Part3Question[] = fisherYatesShuffle(bank.part3);

  const usedP1 = new Set<string>();
  const usedP2 = new Set<string>();
  const usedP3 = new Set<string>();

  const variants: Exam[] = [];

  for (let i = 1; i <= variantCount; i += 1) {
    // If a section's deck is exhausted in earlier variants of the same cycle, reshuffle a fresh deck
    if (drawP1 > 0 && q1.length === 0) q1 = fisherYatesShuffle(bank.part1);
    if (drawP2 > 0 && q2.length === 0) q2 = fisherYatesShuffle(bank.part2);
    if (drawP3 > 0 && q3.length === 0) q3 = fisherYatesShuffle(bank.part3);

    const r1 = drawFromDeck(q1, bank.part1, drawP1);
    const r2 = drawFromDeck(q2, bank.part2, drawP2);
    const r3 = drawFromDeck(q3, bank.part3, drawP3);

    q1 = r1.remainingQueue;
    q2 = r2.remainingQueue;
    q3 = r3.remainingQueue;

    r1.picked.forEach((item) => usedP1.add(item.id));
    r2.picked.forEach((item) => usedP2.add(item.id));
    r3.picked.forEach((item) => usedP3.add(item.id));

    const variantCode = `${bank.code} - Đề ${i}`;
    variants.push({
      ...bank,
      scoring: { ...bank.scoring },
      id: `${bank.id}__c${cycleNumber}_v${i}`,
      code: variantCode,
      title: `${bank.title} (Đề ${i})`,
      mode: 'fixed',
      part1: r1.picked.map((q, idx) => shufflePart1Options(q, idx + 1)),
      part2: r2.picked.map((q, idx) => clonePart2Question(q, idx + 1)),
      part3: r3.picked.map((q, idx) => clonePart3Question(q, idx + 1)),
    });
  }

  return {
    bankId: bank.id,
    cycleNumber,
    sourceSignature: computeSourceSignature(bank),
    variants,
    usedP1Ids: Array.from(usedP1),
    usedP2Ids: Array.from(usedP2),
    usedP3Ids: Array.from(usedP3),
    totalP1: bank.part1.length,
    totalP2: bank.part2.length,
    totalP3: bank.part3.length,
    createdAt: new Date().toISOString(),
  };
}

export function loadOrCreateBankCycle(bank: Exam): BankCycleState {
  const sig = computeSourceSignature(bank);
  try {
    const raw = localStorage.getItem(`${STORAGE_KEY_PREFIX}${bank.id}`);
    if (raw) {
      const parsed = JSON.parse(raw) as BankCycleState;
      if (parsed && parsed.sourceSignature === sig && Array.isArray(parsed.variants) && parsed.variants.length > 0) {
        return parsed;
      }
    }
  } catch {
    // Ignore storage read errors
  }

  const created = generateBankCycle(bank, 1);
  saveBankCycle(created);
  return created;
}

export function saveBankCycle(state: BankCycleState): void {
  try {
    localStorage.setItem(`${STORAGE_KEY_PREFIX}${state.bankId}`, JSON.stringify(state));
  } catch {
    // Ignore quota errors
  }
}

export function regenerateBankCycle(bank: Exam, currentCycleNumber: number): BankCycleState {
  const next = generateBankCycle(bank, currentCycleNumber + 1);
  saveBankCycle(next);
  return next;
}

export function getCycleCoverageStats(state: BankCycleState): {
  usedTotal: number;
  bankTotal: number;
  percent: number;
} {
  const usedTotal = state.usedP1Ids.length + state.usedP2Ids.length + state.usedP3Ids.length;
  const bankTotal = state.totalP1 + state.totalP2 + state.totalP3;
  const percent = bankTotal > 0 ? Math.min(100, Math.round((usedTotal / bankTotal) * 100)) : 0;
  return { usedTotal, bankTotal, percent };
}

/**
 * Track which generated variant numbers the student has completed in localStorage
 * for progress visibility across the bank cycle.
 */
const COMPLETED_VARIANTS_PREFIX = 'tb_ct_done_variants_v1_';

export function getCompletedVariantIds(bankId: string): string[] {
  try {
    const raw = localStorage.getItem(`${COMPLETED_VARIANTS_PREFIX}${bankId}`);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function markVariantCompleted(bankId: string, variantId: string): void {
  try {
    const existing = new Set(getCompletedVariantIds(bankId));
    existing.add(variantId);
    localStorage.setItem(`${COMPLETED_VARIANTS_PREFIX}${bankId}`, JSON.stringify(Array.from(existing)));
  } catch {
    // Ignore
  }
}
