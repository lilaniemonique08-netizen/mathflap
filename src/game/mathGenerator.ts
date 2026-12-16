export type DifficultyTier = 'Beginner' | 'Easy' | 'Medium' | 'Hard' | 'Master';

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

function pickOne<T>(items: readonly T[]): T {
  return items[Math.floor(Math.random() * items.length)];
}

export function getDifficultyTier(score: number): DifficultyTier {
  if (score < 10) return 'Beginner';
  if (score < 20) return 'Easy';
  if (score < 35) return 'Medium';
  if (score < 50) return 'Hard';
  return 'Master';
}

/**
 * Horizontal scroll speed (px/s). Scales gently so increased difficulty
 * relies on mental challenge while spacing expands to give extra think time.
 */
export function getScrollSpeed(score: number): number {
  if (score < 20) {
    return 142 + score * 0.7; // 142 -> 155 px/s
  }
  if (score < 35) {
    return 156 + (score - 20) * 0.6; // 156 -> 164 px/s
  }
  if (score < 50) {
    return 165 + (score - 35) * 0.5; // 165 -> 172 px/s
  }
  return Math.min(178, 172 + (score - 50) * 0.3);
}

/**
 * Horizontal distance (px) before the gate at `gateIndex`.
 * Gradually widens as difficulty climbs so time-to-answer (spacing / speed)
 * increases from ~3.9s (Beginner) up to ~7.2s (Master).
 */
export function getGateSpacing(gateIndex: number): number {
  if (gateIndex < 10) {
    return 560 + gateIndex * 6; // 560 -> 614 px (~3.9s -> 4.1s)
  }
  if (gateIndex < 20) {
    return 630 + (gateIndex - 10) * 6; // 630 -> 684 px (~4.2s -> 4.4s)
  }
  if (gateIndex < 35) {
    return 740 + (gateIndex - 20) * 11; // 740 -> 894 px (~4.7s -> 5.5s)
  }
  if (gateIndex < 50) {
    return 930 + (gateIndex - 35) * 12; // 930 -> 1098 px (~5.6s -> 6.4s)
  }
  return Math.min(1280, 1130 + (gateIndex - 50) * 10); // 1130 -> 1280 px (~6.6s -> 7.2s)
}

function buildDistractors(
  correct: number,
  wrongOpCandidates: number[],
  tier: DifficultyTier
): number[] {
  const seen = new Set<number>([correct]);
  const distractors: number[] = [];
  const candidatePool: number[] = [];

  for (const val of wrongOpCandidates) {
    if (Number.isInteger(val) && val >= 0 && !seen.has(val)) {
      candidatePool.push(val);
    }
  }

  let offsets: number[];
  if (tier === 'Beginner') {
    offsets = [-1, 1, -2, 2, -3, 3];
  } else if (correct >= 10000) {
    offsets = [-10, 10, -100, 100, -1000, 1000, -2, 2, -1, 1];
  } else if (correct >= 100) {
    offsets = [-1, 1, -10, 10, -20, 20, -100, 100, -2, 2];
  } else {
    offsets = [-1, 1, -2, 2, -10, 10, -3, 3, -5, 5];
  }

  for (const offset of offsets) {
    const val = correct + offset;
    if (val >= 0 && !seen.has(val)) {
      candidatePool.push(val);
    }
  }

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

interface RawProblem {
  equation: string;
  correctAnswer: number;
  wrongOpCandidates: number[];
}

// --- Vedic Math Generators ---

function genBaseSubtract(base: 100 | 1000): RawProblem {
  const n =
    base === 100
      ? (() => {
          let v = randInt(12, 89);
          if (v % 10 === 0) v += 3;
          return v;
        })()
      : (() => {
          let v = randInt(112, 889);
          if (v % 10 === 0) v += 4;
          return v;
        })();

  const ans = base - n;
  return {
    equation: `${base} - ${n}`,
    correctAnswer: ans,
    wrongOpCandidates: [
      ans + 10,
      Math.max(1, ans - 10),
      ans - 1,
      ans + 1,
      base === 1000 ? ans + 100 : ans + 11,
    ],
  };
}

function genEkadhikenaSameTens(minTens: number, maxTens: number): RawProblem {
  // 2-digit x 2-digit where tens digits match and ones digits add up to 10
  const tens = randInt(minTens, maxTens);
  const u1 = randInt(1, 9);
  const u2 = 10 - u1;
  const a = tens * 10 + u1;
  const b = tens * 10 + u2;
  const ans = a * b;
  const prodOnes = u1 * u2;
  return {
    equation: `${a} × ${b}`,
    correctAnswer: ans,
    wrongOpCandidates: [
      tens * tens * 100 + prodOnes, // common error: t*t instead of t*(t+1)
      ans + 10,
      ans - 10,
      ans + 100,
      Math.max(1, ans - 100),
      tens * (tens + 1) * 100 + (u1 + u2),
    ],
  };
}

function genNearBaseMultiply(base: 100 | 1000, mode: 'below' | 'above' | 'mixed'): RawProblem {
  let a: number;
  let b: number;
  if (mode === 'below') {
    const d1 = randInt(1, 9);
    const d2 = randInt(2, 9);
    a = base - d1;
    b = base - d2;
  } else if (mode === 'above') {
    const d1 = randInt(1, 9);
    const d2 = randInt(2, 9);
    a = base + d1;
    b = base + d2;
  } else {
    // Mixed straddling base 100 (e.g. 104 x 96)
    const d1 = randInt(2, 8);
    const d2 = randInt(2, 8);
    a = base + d1;
    b = base - d2;
  }

  const ans = a * b;
  return {
    equation: `${a} × ${b}`,
    correctAnswer: ans,
    wrongOpCandidates: [
      ans + 10,
      ans - 10,
      ans + 100,
      ans - 100,
      ans + 1,
      ans - 1,
    ],
  };
}

function genMultiplyBy11(threeDigit: boolean): RawProblem {
  const n = threeDigit ? randInt(112, 489) : randInt(12, 89);
  const ans = n * 11;
  return {
    equation: `${n} × 11`,
    correctAnswer: ans,
    wrongOpCandidates: [
      n * 10 + (n % 10),
      ans + 10,
      ans - 10,
      ans + 11,
      ans - 11,
      ans + 100,
    ],
  };
}

function genMultiplyBy9(minN: number, maxN: number): RawProblem {
  const n = randInt(minN, maxN);
  const ans = n * 9;
  return {
    equation: `${n} × 9`,
    correctAnswer: ans,
    wrongOpCandidates: [
      n * 10 - 9,
      n * 10 + n,
      ans + 9,
      ans - 9,
      ans + 10,
      ans - 10,
    ],
  };
}

function genDivideBy9(minQ: number, maxQ: number): RawProblem {
  const q = randInt(minQ, maxQ);
  const dividend = q * 9;
  return {
    equation: `${dividend} ÷ 9`,
    correctAnswer: q,
    wrongOpCandidates: [q + 1, Math.max(1, q - 1), q + 2, q + 9, q + 10],
  };
}

function genFastMultiply2452550(
  factors: readonly (2 | 4 | 5 | 25 | 50)[],
  harder: boolean
): RawProblem {
  const factor = pickOne(factors);
  let n: number;
  if (factor === 2) {
    n = harder ? randInt(34, 98) : randInt(13, 49);
  } else if (factor === 4) {
    n = harder ? randInt(23, 89) : randInt(12, 39);
  } else if (factor === 5) {
    n = harder ? randInt(24, 96) : randInt(12, 48);
  } else if (factor === 25) {
    // Multiples of 4 make Vedic ÷4 × 100 shine, occasionally 4k+2
    n = harder ? randInt(4, 24) * 4 : randInt(3, 14) * 4;
  } else {
    // 50
    n = harder ? randInt(14, 68) : randInt(8, 32);
  }
  const ans = n * factor;
  return {
    equation: `${n} × ${factor}`,
    correctAnswer: ans,
    wrongOpCandidates: [
      ans + factor,
      Math.max(1, ans - factor),
      ans + 10,
      Math.max(1, ans - 10),
      ans + 100,
    ],
  };
}

function genFastDivide2452550(
  divisors: readonly (2 | 4 | 5 | 25 | 50)[],
  harder: boolean
): RawProblem {
  const divisor = pickOne(divisors);
  let q: number;
  if (divisor === 2) {
    q = harder ? randInt(35, 95) : randInt(14, 48);
  } else if (divisor === 4) {
    q = harder ? randInt(18, 65) : randInt(8, 32);
  } else if (divisor === 5) {
    q = harder ? randInt(18, 75) : randInt(8, 36);
  } else if (divisor === 25) {
    q = harder ? randInt(7, 36) : randInt(3, 18);
  } else {
    // 50
    q = harder ? randInt(7, 34) : randInt(3, 18);
  }
  const dividend = q * divisor;
  return {
    equation: `${dividend} ÷ ${divisor}`,
    correctAnswer: q,
    wrongOpCandidates: [
      q + 1,
      Math.max(1, q - 1),
      q + 2,
      Math.max(1, q - 2),
      q + 10,
    ],
  };
}

export function generateMathQuestion(
  score: number,
  avoidLaneIndex?: number
): MathQuestion {
  const tier = getDifficultyTier(score);
  let problem: RawProblem;

  if (tier === 'Beginner') {
    // Questions 0-9: Very approachable single-digit + / -, simple +10 / x2
    const roll = Math.random();
    if (roll < 0.45) {
      const a = randInt(1, 9);
      const b = randInt(1, 9);
      problem = {
        equation: `${a} + ${b}`,
        correctAnswer: a + b,
        wrongOpCandidates: [Math.abs(a - b), a + b + 1, a + b - 1],
      };
    } else if (roll < 0.85) {
      const a = randInt(2, 9);
      const b = randInt(1, a);
      problem = {
        equation: `${a} - ${b}`,
        correctAnswer: a - b,
        wrongOpCandidates: [a + b, Math.max(0, a - b - 1), a - b + 1],
      };
    } else {
      const a = randInt(2, 6);
      const b = 2;
      problem = {
        equation: `${a} × ${b}`,
        correctAnswer: a * b,
        wrongOpCandidates: [a + b, (a + 1) * b, (a - 1) * b],
      };
    }
  } else if (tier === 'Easy') {
    // Questions 10-19: Still easy & encouraging! No-carry 2-digit +/-, small x, simple ÷
    const roll = Math.random();
    if (roll < 0.32) {
      const t1 = randInt(1, 6);
      const t2 = randInt(1, 8 - t1);
      const u1 = randInt(1, 8);
      const u2 = randInt(1, 9 - u1);
      const a = t1 * 10 + u1;
      const b = t2 * 10 + u2;
      problem = {
        equation: `${a} + ${b}`,
        correctAnswer: a + b,
        wrongOpCandidates: [
          a + b + 10,
          Math.max(0, a + b - 10),
          Math.abs(a - b),
        ],
      };
    } else if (roll < 0.6) {
      const t1 = randInt(2, 7);
      const t2 = randInt(1, t1);
      const u1 = randInt(2, 9);
      const u2 = randInt(1, u1);
      const a = t1 * 10 + u1;
      const b = t2 * 10 + u2;
      problem = {
        equation: `${a} - ${b}`,
        correctAnswer: a - b,
        wrongOpCandidates: [
          a + b,
          a - b + 10,
          Math.max(0, a - b - 10),
        ],
      };
    } else if (roll < 0.82) {
      const a = randInt(2, 6);
      const b = randInt(2, 6);
      problem = {
        equation: `${a} × ${b}`,
        correctAnswer: a * b,
        wrongOpCandidates: [a + b, (a + 1) * b, a * (b - 1)],
      };
    } else {
      const divisor = pickOne([2, 3, 5] as const);
      const q = randInt(2, 9);
      problem = {
        equation: `${q * divisor} ÷ ${divisor}`,
        correctAnswer: q,
        wrongOpCandidates: [q + 1, Math.max(1, q - 1), divisor],
      };
    }
  } else if (tier === 'Medium') {
    // Questions 20-34: Introduces Vedic Math shortcuts!
    const roll = Math.random();
    if (roll < 0.18) {
      problem = genBaseSubtract(100);
    } else if (roll < 0.36) {
      problem = genEkadhikenaSameTens(1, 5);
    } else if (roll < 0.54) {
      problem = genMultiplyBy11(false);
    } else if (roll < 0.72) {
      problem = genFastMultiply2452550([2, 4, 5], false);
    } else if (roll < 0.86) {
      problem = genFastDivide2452550([2, 4, 5], false);
    } else {
      problem =
        Math.random() < 0.5 ? genMultiplyBy9(11, 35) : genDivideBy9(6, 18);
    }
  } else if (tier === 'Hard') {
    // Questions 35-49: Core Vedic Math mastery
    const roll = Math.random();
    if (roll < 0.16) {
      problem = genNearBaseMultiply(
        100,
        Math.random() < 0.55 ? 'below' : 'above'
      );
    } else if (roll < 0.32) {
      problem = genEkadhikenaSameTens(3, 9);
    } else if (roll < 0.48) {
      problem = genFastMultiply2452550([4, 5, 25, 50], true);
    } else if (roll < 0.64) {
      problem = genFastDivide2452550([4, 5, 25, 50], true);
    } else if (roll < 0.78) {
      problem = genMultiplyBy11(false);
    } else if (roll < 0.9) {
      problem =
        Math.random() < 0.5 ? genMultiplyBy9(24, 89) : genDivideBy9(12, 35);
    } else {
      problem = genBaseSubtract(Math.random() < 0.4 ? 100 : 1000);
    }
  } else {
    // Score 50+ (Master): Advanced Vedic Math including Base 1000
    const roll = Math.random();
    if (roll < 0.18) {
      problem = genNearBaseMultiply(
        1000,
        Math.random() < 0.55 ? 'below' : 'above'
      );
    } else if (roll < 0.34) {
      problem = genNearBaseMultiply(
        100,
        pickOne(['below', 'above', 'mixed'] as const)
      );
    } else if (roll < 0.48) {
      problem = genBaseSubtract(1000);
    } else if (roll < 0.62) {
      problem = genEkadhikenaSameTens(4, 9);
    } else if (roll < 0.75) {
      problem = genMultiplyBy11(true);
    } else if (roll < 0.88) {
      problem =
        Math.random() < 0.5
          ? genFastMultiply2452550([25, 50, 4, 5], true)
          : genFastDivide2452550([25, 50, 4, 5], true);
    } else {
      problem =
        Math.random() < 0.5 ? genMultiplyBy9(45, 135) : genDivideBy9(24, 65);
    }
  }

  const distractors = buildDistractors(
    problem.correctAnswer,
    problem.wrongOpCandidates,
    tier
  );

  let correctLaneIndex = randInt(0, LANE_COUNT - 1);
  if (avoidLaneIndex !== undefined && correctLaneIndex === avoidLaneIndex) {
    correctLaneIndex = (correctLaneIndex + randInt(1, LANE_COUNT - 1)) % LANE_COUNT;
  }

  const choices = new Array<number>(LANE_COUNT);
  let dIdx = 0;
  for (let i = 0; i < LANE_COUNT; i++) {
    if (i === correctLaneIndex) {
      choices[i] = problem.correctAnswer;
    } else {
      choices[i] = distractors[dIdx++];
    }
  }

  return {
    equation: problem.equation,
    correctAnswer: problem.correctAnswer,
    choices,
    correctLaneIndex,
    tier,
  };
}
