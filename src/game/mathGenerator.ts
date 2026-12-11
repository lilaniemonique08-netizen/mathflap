export type DifficultyTier = 'Beginner' | 'Easy' | 'Medium' | 'Hard';

export interface MathQuestion {
  equation: string;
  correctAnswer: number;
  choices: number[]; // length 4, ordered top-to-bottom for the 4 lanes
  correctLaneIndex: number; // 0..3
  tier: DifficultyTier;
}

const LANE_COUNT = 4;

function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function getDifficultyTier(score: number): DifficultyTier {
  if (score <= 4) return 'Beginner';
  if (score <= 9) return 'Easy';
  if (score <= 19) return 'Medium';
  return 'Hard';
}

function buildDistractors(
  correct: number,
  wrongOpCandidates: number[],
  tier: DifficultyTier
): number[] {
  const seen = new Set<number>([correct]);
  const distractors: number[] = [];

  const candidatePool: number[] = [];

  // Wrong-operation or nearby-factor candidates first for high plausibility
  for (const val of wrongOpCandidates) {
    if (Number.isInteger(val) && val >= 0 && !seen.has(val)) {
      candidatePool.push(val);
    }
  }

  // Off by 1, 2, 10 depending on magnitude
  const offsets =
    tier === 'Beginner'
      ? [-1, 1, -2, 2, -3, 3]
      : [-1, 1, -10, 10, -2, 2, -3, 3, -5, 5];

  for (const offset of offsets) {
    const val = correct + offset;
    if (val >= 0 && !seen.has(val)) {
      candidatePool.push(val);
    }
  }

  // Shuffle candidate pool so we pick varied plausible distractors
  for (let i = candidatePool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [candidatePool[i], candidatePool[j]] = [candidatePool[j], candidatePool[i]];
  }

  for (const val of candidatePool) {
    if (!seen.has(val)) {
      seen.add(val);
      distractors.push(val);
      if (distractors.length === 3) break;
    }
  }

  // Deterministic fallback if somehow fewer than 3
  let step = 1;
  while (distractors.length < 3) {
    const up = correct + step;
    if (!seen.has(up)) {
      seen.add(up);
      distractors.push(up);
      continue;
    }
    const down = correct - step;
    if (down >= 0 && !seen.has(down)) {
      seen.add(down);
      distractors.push(down);
    }
    step++;
  }

  return distractors;
}

export function generateMathQuestion(
  score: number,
  avoidLaneIndex?: number
): MathQuestion {
  const tier = getDifficultyTier(score);
  let equation = '';
  let correctAnswer = 0;
  let wrongOpCandidates: number[] = [];

  if (tier === 'Beginner') {
    // Score 0-4: Simple single-digit addition and subtraction
    const isAdd = Math.random() < 0.55;
    if (isAdd) {
      const a = randInt(1, 9);
      const b = randInt(1, 9);
      correctAnswer = a + b;
      equation = `${a} + ${b}`;
      wrongOpCandidates = [Math.abs(a - b), a + b + 1, a + b - 1, a * b];
    } else {
      const a = randInt(2, 9);
      const b = randInt(1, a);
      correctAnswer = a - b;
      equation = `${a} - ${b}`;
      wrongOpCandidates = [a + b, Math.max(0, a - b - 1), a - b + 1, a - b + 2];
    }
  } else if (tier === 'Easy') {
    // Score 5-9: 2-digit +/- without carrying/borrowing, plus multiplication up to 5x5
    const roll = Math.random();
    if (roll < 0.35) {
      // 2-digit addition without carrying
      const t1 = randInt(1, 7);
      const t2 = randInt(1, 8 - t1);
      const u1 = randInt(1, 8);
      const u2 = randInt(1, 9 - u1);
      const a = t1 * 10 + u1;
      const b = t2 * 10 + u2;
      correctAnswer = a + b;
      equation = `${a} + ${b}`;
      wrongOpCandidates = [
        correctAnswer + 10,
        Math.max(0, correctAnswer - 10),
        Math.abs(a - b),
      ];
    } else if (roll < 0.68) {
      // 2-digit subtraction without borrowing
      const t1 = randInt(2, 8);
      const t2 = randInt(1, t1);
      const u1 = randInt(2, 9);
      const u2 = randInt(1, u1);
      const a = t1 * 10 + u1;
      const b = t2 * 10 + u2;
      correctAnswer = a - b;
      equation = `${a} - ${b}`;
      wrongOpCandidates = [
        a + b,
        correctAnswer + 10,
        Math.max(0, correctAnswer - 10),
      ];
    } else {
      // Basic multiplication up to 5 x 5
      const a = randInt(2, 5);
      const b = randInt(2, 5);
      correctAnswer = a * b;
      equation = `${a} × ${b}`;
      wrongOpCandidates = [a + b, (a + 1) * b, a * (b - 1), (a - 1) * b];
    }
  } else if (tier === 'Medium') {
    // Score 10-19: Multiplication up to 12x12 and clean single-digit division
    const isMultiply = Math.random() < 0.52;
    if (isMultiply) {
      const a = randInt(3, 12);
      const b = randInt(2, 12);
      correctAnswer = a * b;
      equation = `${a} × ${b}`;
      wrongOpCandidates = [
        a + b,
        (a + 1) * b,
        a * (b - 1),
        correctAnswer + 10,
        Math.max(0, correctAnswer - 10),
      ];
    } else {
      const divisor = randInt(2, 9);
      const quotient = randInt(2, 12);
      const dividend = divisor * quotient;
      correctAnswer = quotient;
      equation = `${dividend} ÷ ${divisor}`;
      wrongOpCandidates = [
        quotient + 1,
        Math.max(1, quotient - 1),
        divisor,
        quotient + 2,
      ];
    }
  } else {
    // Score 20+: Hard — 2-digit +/- (with carrying/borrowing), larger division, harder multiplication
    const roll = Math.random();
    if (roll < 0.34) {
      // Larger 2-digit addition or subtraction
      if (Math.random() < 0.5) {
        const a = randInt(24, 89);
        const b = randInt(17, 78);
        correctAnswer = a + b;
        equation = `${a} + ${b}`;
        wrongOpCandidates = [
          correctAnswer + 10,
          correctAnswer - 10,
          correctAnswer + 2,
          Math.abs(a - b),
        ];
      } else {
        const a = randInt(45, 98);
        const b = randInt(16, a - 9);
        correctAnswer = a - b;
        equation = `${a} - ${b}`;
        wrongOpCandidates = [
          correctAnswer + 10,
          Math.max(1, correctAnswer - 10),
          correctAnswer + 2,
          a + b,
        ];
      }
    } else if (roll < 0.67) {
      // Larger clean division (e.g. 84 ÷ 7)
      const divisor = randInt(3, 12);
      const quotient = randInt(6, 15);
      const dividend = divisor * quotient;
      correctAnswer = quotient;
      equation = `${dividend} ÷ ${divisor}`;
      wrongOpCandidates = [
        quotient + 1,
        quotient - 1,
        quotient + 2,
        quotient + 10,
      ];
    } else {
      // Harder multiplication
      const a = randInt(6, 12);
      const b = randInt(5, 12);
      correctAnswer = a * b;
      equation = `${a} × ${b}`;
      wrongOpCandidates = [
        (a + 1) * b,
        a * (b - 1),
        correctAnswer + 10,
        correctAnswer - 10,
        a + b,
      ];
    }
  }

  const distractors = buildDistractors(correctAnswer, wrongOpCandidates, tier);

  // Pick correct lane index, avoiding repeating the previous lane too predictably
  let correctLaneIndex = randInt(0, LANE_COUNT - 1);
  if (avoidLaneIndex !== undefined && correctLaneIndex === avoidLaneIndex) {
    correctLaneIndex = (correctLaneIndex + randInt(1, LANE_COUNT - 1)) % LANE_COUNT;
  }

  const choices = new Array<number>(LANE_COUNT);
  let dIdx = 0;
  for (let i = 0; i < LANE_COUNT; i++) {
    if (i === correctLaneIndex) {
      choices[i] = correctAnswer;
    } else {
      choices[i] = distractors[dIdx++];
    }
  }

  return {
    equation,
    correctAnswer,
    choices,
    correctLaneIndex,
    tier,
  };
}
