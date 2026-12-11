import { DifficultyTier, MathQuestion } from './mathGenerator';

export type GameStatus = 'TITLE_MENU' | 'PLAYING' | 'STUNNED' | 'GAME_OVER';

export type FailureReason = 'wrong_gate' | 'divider' | 'ceiling' | 'ground';

export interface MissedQuestionInfo {
  equation: string;
  correctAnswer: number;
  chosenAnswer?: number;
  reason: FailureReason;
}

export interface GateColumn {
  id: number;
  x: number;
  width: number;
  question: MathQuestion;
  status: 'ACTIVE' | 'OPENING' | 'FAILED';
  openProgress: number; // 0 to 1
  failedLaneIndex?: number;
  impactY?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface BirdState {
  x: number;
  y: number;
  vy: number;
  vx: number;
  rotation: number;
  wingPhase: number;
  flapTimer: number;
}

export interface HudSnapshot {
  status: GameStatus;
  score: number;
  highScore: number;
  isNewBest: boolean;
  tier: DifficultyTier;
  activeEquation: string;
  missedInfo: MissedQuestionInfo | null;
}

export const GAME_CONFIG = {
  LOGICAL_WIDTH: 960,
  LOGICAL_HEIGHT: 560,
  GROUND_HEIGHT: 56,
  PLAYABLE_HEIGHT: 504,
  LANE_COUNT: 4,
  LANE_HEIGHT: 126, // 504 / 4
  DIVIDER_HEIGHT: 12,
  BIRD_START_X: 190,
  BIRD_RADIUS: 15,
  GRAVITY: 960,
  FLAP_VELOCITY: -340,
  MAX_FALL_SPEED: 510,
  BASE_SCROLL_SPEED: 162,
  GATE_WIDTH: 96,
  GATE_SPACING: 560,
  FIRST_GATE_X: 1060,
} as const;
