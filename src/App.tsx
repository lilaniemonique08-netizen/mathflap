import React, { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, User } from 'firebase/auth';
import { Volume2, VolumeX, Play, RotateCcw, Trophy, Heart } from 'lucide-react';
import { LeaderboardModal } from './components/LeaderboardModal';
import { SupportModal } from './components/SupportModal';
import { auth } from './game/firebase';
import {
  fetchPlayerEntry,
  sanitizeDisplayName,
  submitBestScore,
} from './game/leaderboardService';
import {
  generateMathQuestion,
  getDifficultyTier,
} from './game/mathGenerator';
import { renderGameFrame } from './game/canvasRenderer';
import { soundEngine } from './game/soundEngine';
import {
  BirdState,
  FailureReason,
  FloatingText,
  GAME_CONFIG,
  GateColumn,
  GameStatus,
  HudSnapshot,
  MissedQuestionInfo,
  Particle,
} from './game/types';

const HIGH_SCORE_KEY = 'mathflap_high_score';
const NICKNAME_KEY = 'mathflap_nickname';

function loadNickname(): string {
  try {
    const raw = localStorage.getItem(NICKNAME_KEY);
    return raw ? sanitizeDisplayName(raw) : '';
  } catch {
    return '';
  }
}

function saveNickname(name: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, name);
  } catch {
    // Ignore storage failures
  }
}

function loadHighScore(): number {
  try {
    const raw = localStorage.getItem(HIGH_SCORE_KEY);
    const parsed = raw ? parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveHighScore(score: number): void {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(score));
  } catch {
    // Ignore storage failures
  }
}

function circleIntersectsRect(
  cx: number,
  cy: number,
  r: number,
  rx: number,
  ry: number,
  rw: number,
  rh: number
): boolean {
  const closestX = Math.max(rx, Math.min(cx, rx + rw));
  const closestY = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < r * r;
}

function getFailureLabel(info: MissedQuestionInfo): string {
  switch (info.reason) {
    case 'wrong_gate':
      return info.chosenAnswer !== undefined
        ? `Flew into ${info.chosenAnswer}`
        : 'Hit an incorrect answer wall';
    case 'divider':
      return 'Hit a lane divider';
    case 'ceiling':
      return 'Flew off the top of the screen';
    case 'ground':
      return 'Hit the ground';
  }
}

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [muted, setMuted] = useState<boolean>(() => soundEngine.isMuted());
  const [leaderboardOpen, setLeaderboardOpen] = useState(false);
  const [supportOpen, setSupportOpen] = useState(false);
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [nickname, setNickname] = useState<string>(() => loadNickname());
  const [cloudStatusMsg, setCloudStatusMsg] = useState<string | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(() => ({
    status: 'TITLE_MENU',
    score: 0,
    highScore: loadHighScore(),
    isNewBest: false,
    tier: 'Beginner',
    activeEquation: '—',
    missedInfo: null,
  }));

  // Mutable simulation state inside ref for zero-GC 60fps Canvas updates
  const simRef = useRef<{
    status: GameStatus;
    score: number;
    highScore: number;
    isNewBest: boolean;
    bird: BirdState;
    gates: GateColumn[];
    particles: Particle[];
    floatingTexts: FloatingText[];
    scrollDistance: number;
    shakeTimer: number;
    nextGateId: number;
    gateCounter: number;
    lastCorrectLane: number | undefined;
    missedInfo: MissedQuestionInfo | null;
    gameOverTimestamp: number;
    idleTime: number;
    logicalWidth: number;
  }>({
    status: 'TITLE_MENU',
    score: 0,
    highScore: loadHighScore(),
    isNewBest: false,
    bird: {
      x: GAME_CONFIG.BIRD_START_X,
      y: GAME_CONFIG.PLAYABLE_HEIGHT * 0.45,
      vy: 0,
      vx: 0,
      rotation: 0,
      wingPhase: 0,
      flapTimer: 0,
    },
    gates: [],
    particles: [],
    floatingTexts: [],
    scrollDistance: 0,
    shakeTimer: 0,
    nextGateId: 1,
    gateCounter: 0,
    lastCorrectLane: undefined,
    missedInfo: null,
    gameOverTimestamp: 0,
    idleTime: 0,
    logicalWidth: GAME_CONFIG.LOGICAL_WIDTH,
  });

  const syncHud = useCallback(() => {
    const sim = simRef.current;
    const nextGate = sim.gates.find((g) => g.status === 'ACTIVE');
    setHud({
      status: sim.status,
      score: sim.score,
      highScore: sim.highScore,
      isNewBest: sim.isNewBest,
      tier: getDifficultyTier(sim.score),
      activeEquation: nextGate ? `${nextGate.question.equation} = ?` : '—',
      missedInfo: sim.missedInfo,
    });
  }, []);

  const spawnGateAt = useCallback((x: number) => {
    const sim = simRef.current;
    const question = generateMathQuestion(sim.gateCounter, sim.lastCorrectLane);
    sim.lastCorrectLane = question.correctLaneIndex;
    sim.gateCounter += 1;

    sim.gates.push({
      id: sim.nextGateId++,
      x,
      width: GAME_CONFIG.GATE_WIDTH,
      question,
      status: 'ACTIVE',
      openProgress: 0,
    });
  }, []);

  const spawnBurst = useCallback(
    (x: number, y: number, colors: string[], count: number) => {
      const sim = simRef.current;
      for (let i = 0; i < count; i++) {
        const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
        const speed = 75 + Math.random() * 170;
        const maxLife = 0.38 + Math.random() * 0.3;
        sim.particles.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - 35,
          radius: 2.5 + Math.random() * 3.5,
          color: colors[i % colors.length],
          alpha: 1,
          life: maxLife,
          maxLife,
        });
      }
    },
    []
  );

  const startNewGame = useCallback(() => {
    const sim = simRef.current;
    const birdX =
      sim.logicalWidth < 640
        ? Math.round(sim.logicalWidth * 0.2)
        : GAME_CONFIG.BIRD_START_X;
    const firstGateX = Math.max(sim.logicalWidth + 100, 680);

    sim.status = 'PLAYING';
    sim.score = 0;
    sim.isNewBest = false;
    sim.bird = {
      x: birdX,
      y: GAME_CONFIG.PLAYABLE_HEIGHT * 0.45,
      vy: GAME_CONFIG.FLAP_VELOCITY * 0.72,
      vx: 0,
      rotation: -0.25,
      wingPhase: 0,
      flapTimer: 0.16,
    };
    sim.gates = [];
    sim.particles = [];
    sim.floatingTexts = [];
    sim.shakeTimer = 0;
    sim.gateCounter = 0;
    sim.lastCorrectLane = undefined;
    sim.missedInfo = null;

    // Pre-populate 3 well-spaced columns ahead
    spawnGateAt(firstGateX);
    spawnGateAt(firstGateX + GAME_CONFIG.GATE_SPACING);
    spawnGateAt(firstGateX + GAME_CONFIG.GATE_SPACING * 2);

    setCloudStatusMsg(null);
    soundEngine.playFlap();
    syncHud();
  }, [spawnGateAt, syncHud]);

  const handleCloudScoreSynced = useCallback((cloudBest: number) => {
    if (cloudBest > simRef.current.highScore) {
      simRef.current.highScore = cloudBest;
      saveHighScore(cloudBest);
      setHud((prev) => ({
        ...prev,
        highScore: Math.max(prev.highScore, cloudBest),
      }));
    }
  }, []);

  const handleNicknameChange = useCallback((name: string) => {
    const clean = sanitizeDisplayName(name);
    setNickname(clean);
    saveNickname(clean);
  }, []);

  // Firebase Auth listener + one-time profile fetch
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);
      setAuthReady(true);

      if (currentUser && currentUser.emailVerified) {
        void (async () => {
          try {
            const entry = await fetchPlayerEntry(currentUser.uid);
            if (entry) {
              handleCloudScoreSynced(entry.score);
              setNickname((prev) => {
                const next = prev || entry.displayName;
                saveNickname(next);
                return next;
              });
            } else {
              const fallback = sanitizeDisplayName(
                loadNickname() || currentUser.displayName || 'Player'
              );
              setNickname(fallback);
              saveNickname(fallback);
            }
          } catch {
            // Keep game playable if cloud sync is unavailable
          }
        })();
      }
    });
    return unsubscribe;
  }, [handleCloudScoreSynced]);

  // Automatically save new scores to the shared leaderboard on Game Over when signed in
  useEffect(() => {
    if (hud.status !== 'GAME_OVER') return;
    if (!authReady || !user || !user.emailVerified) return;

    const bestToSubmit = Math.max(hud.score, hud.highScore);
    if (bestToSubmit <= 0) return;

    const playerDisplayName = sanitizeDisplayName(
      nickname || user.displayName || 'Player'
    );

    void (async () => {
      try {
        const res = await submitBestScore({
          uid: user.uid,
          displayName: playerDisplayName,
          score: bestToSubmit,
        });
        handleCloudScoreSynced(res.savedScore);
        if (res.improved) {
          setCloudStatusMsg(`Saved best score (${res.savedScore}) to Leaderboard`);
        }
      } catch {
        // Non-blocking: local score remains preserved
      }
    })();
  }, [
    authReady,
    handleCloudScoreSynced,
    hud.highScore,
    hud.score,
    hud.status,
    nickname,
    user,
  ]);

  const flapBird = useCallback(() => {
    const sim = simRef.current;
    if (sim.status !== 'PLAYING') return;

    sim.bird.vy = GAME_CONFIG.FLAP_VELOCITY;
    sim.bird.flapTimer = 0.18;
    soundEngine.playFlap();
  }, []);

  const triggerStunOrGameOver = useCallback(
    (
      reason: FailureReason,
      gate?: GateColumn,
      chosenAnswer?: number,
      immediateGameOver = false
    ) => {
      const sim = simRef.current;
      if (sim.status === 'GAME_OVER') return;

      const targetGate = gate ?? sim.gates.find((g) => g.status === 'ACTIVE');
      if (!sim.missedInfo) {
        sim.missedInfo = targetGate
          ? {
              equation: targetGate.question.equation,
              correctAnswer: targetGate.question.correctAnswer,
              chosenAnswer,
              reason,
            }
          : {
              equation: '—',
              correctAnswer: 0,
              reason,
            };
      }

      soundEngine.playHit();
      sim.shakeTimer = 0.22;

      if (immediateGameOver) {
        sim.status = 'GAME_OVER';
        sim.gameOverTimestamp = performance.now();
        soundEngine.playGameOver();
        syncHud();
      } else if (sim.status !== 'STUNNED') {
        sim.status = 'STUNNED';
        sim.bird.vx = reason === 'wrong_gate' || reason === 'divider' ? -135 : -30;
        sim.bird.vy = reason === 'ceiling' ? 60 : -115;
        syncHud();
      }
    },
    [syncHud]
  );

  // Keyboard controls (Space / ArrowUp / W)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (leaderboardOpen || supportOpen) return;
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      ) {
        return;
      }

      if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
        e.preventDefault();
        if (e.repeat) return;

        const sim = simRef.current;
        if (sim.status === 'TITLE_MENU') {
          startNewGame();
        } else if (sim.status === 'PLAYING') {
          flapBird();
        } else if (
          sim.status === 'GAME_OVER' &&
          performance.now() - sim.gameOverTimestamp > 380
        ) {
          startNewGame();
        }
      } else if (e.code === 'Enter') {
        const sim = simRef.current;
        if (sim.status === 'TITLE_MENU') {
          startNewGame();
        } else if (
          sim.status === 'GAME_OVER' &&
          performance.now() - sim.gameOverTimestamp > 380
        ) {
          startNewGame();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [flapBird, leaderboardOpen, startNewGame, supportOpen]);

  // Main 60fps requestAnimationFrame physics & render loop
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();

    const step = (now: number) => {
      const rawDt = (now - lastTime) / 1000;
      lastTime = now;
      const dt = Math.min(rawDt, 0.05); // clamp delta time on tab switch

      const sim = simRef.current;

      // Update screen shake
      if (sim.shakeTimer > 0) {
        sim.shakeTimer = Math.max(0, sim.shakeTimer - dt);
      }

      // Update particles
      for (let i = sim.particles.length - 1; i >= 0; i--) {
        const p = sim.particles[i];
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 420 * dt;
        p.life -= dt;
        p.alpha = Math.max(0, p.life / p.maxLife);
        if (p.life <= 0) {
          sim.particles.splice(i, 1);
        }
      }

      // Update floating texts
      for (let i = sim.floatingTexts.length - 1; i >= 0; i--) {
        const ft = sim.floatingTexts[i];
        ft.y -= 42 * dt;
        ft.life -= dt;
        if (ft.life <= 0) {
          sim.floatingTexts.splice(i, 1);
        }
      }

      const canvas = canvasRef.current;
      if (canvas && canvas.clientWidth > 0 && canvas.clientHeight > 0) {
        const aspect = canvas.clientWidth / canvas.clientHeight;
        sim.logicalWidth = Math.max(
          400,
          Math.min(1150, Math.round(GAME_CONFIG.LOGICAL_HEIGHT * aspect))
        );
      }

      const activeBirdX =
        sim.logicalWidth < 640
          ? Math.round(sim.logicalWidth * 0.2)
          : GAME_CONFIG.BIRD_START_X;

      if (sim.status === 'TITLE_MENU') {
        sim.idleTime += dt;
        sim.scrollDistance += 70 * dt;
        sim.bird.x = activeBirdX;
        sim.bird.y =
          GAME_CONFIG.PLAYABLE_HEIGHT * 0.44 + Math.sin(sim.idleTime * 3.2) * 10;
        sim.bird.rotation = Math.sin(sim.idleTime * 3.2) * 0.08;
        sim.bird.wingPhase += dt * 11;
      } else if (sim.status === 'PLAYING') {
        sim.bird.x = activeBirdX;
        // Horizontal scroll speed scales gently, then faster at Score 20+
        const scrollSpeed =
          sim.score < 20
            ? GAME_CONFIG.BASE_SCROLL_SPEED + sim.score * 1.15
            : Math.min(245, 194 + (sim.score - 20) * 2.2);

        sim.scrollDistance += scrollSpeed * dt;

        // Bird vertical physics
        sim.bird.vy = Math.min(
          GAME_CONFIG.MAX_FALL_SPEED,
          sim.bird.vy + GAME_CONFIG.GRAVITY * dt
        );
        sim.bird.y += sim.bird.vy * dt;

        // Smooth rotation: tilt up on flap, pitch down on dive
        const targetRot =
          sim.bird.vy < 0
            ? -0.42
            : Math.min(1.05, (sim.bird.vy / GAME_CONFIG.MAX_FALL_SPEED) * 1.05);
        sim.bird.rotation += (targetRot - sim.bird.rotation) * Math.min(1, dt * 12);

        // Wing animation speeds up right after a flap
        if (sim.bird.flapTimer > 0) {
          sim.bird.flapTimer -= dt;
          sim.bird.wingPhase += dt * 24;
        } else {
          sim.bird.wingPhase += dt * 10;
        }

        // Move and animate gates
        for (const gate of sim.gates) {
          gate.x -= scrollSpeed * dt;
          if (gate.status === 'OPENING' && gate.openProgress < 1) {
            gate.openProgress = Math.min(1, gate.openProgress + dt * 3.6);
          }
        }

        // Remove gates scrolled completely off-screen left & spawn ahead
        while (sim.gates.length > 0 && sim.gates[0].x + sim.gates[0].width < -40) {
          sim.gates.shift();
        }
        while (sim.gates.length < 3) {
          const lastGate = sim.gates[sim.gates.length - 1];
          const nextX = lastGate
            ? lastGate.x + GAME_CONFIG.GATE_SPACING
            : GAME_CONFIG.FIRST_GATE_X;
          spawnGateAt(nextX);
        }

        // Check ceiling / ground collisions first
        if (sim.bird.y - GAME_CONFIG.BIRD_RADIUS <= 0) {
          sim.bird.y = GAME_CONFIG.BIRD_RADIUS;
          triggerStunOrGameOver('ceiling', undefined, undefined, false);
        } else if (sim.bird.y + GAME_CONFIG.BIRD_RADIUS >= GAME_CONFIG.PLAYABLE_HEIGHT) {
          sim.bird.y = GAME_CONFIG.PLAYABLE_HEIGHT - GAME_CONFIG.BIRD_RADIUS;
          triggerStunOrGameOver('ground', undefined, undefined, true);
        }

        // Check 4-Gate column collisions while still PLAYING
        if (sim.status === 'PLAYING') {
          const bx = sim.bird.x;
          const by = sim.bird.y;
          const r = GAME_CONFIG.BIRD_RADIUS;

          for (const gate of sim.gates) {
            if (gate.status !== 'ACTIVE') continue;

            // Only test once bird reaches horizontal span of column
            if (bx + r - 3 >= gate.x && bx - r + 3 <= gate.x + gate.width) {
              // 1. Check horizontal divider beams between lanes
              let hitDivider = false;
              for (let d = 1; d < GAME_CONFIG.LANE_COUNT; d++) {
                const divY =
                  d * GAME_CONFIG.LANE_HEIGHT - GAME_CONFIG.DIVIDER_HEIGHT / 2;
                if (
                  circleIntersectsRect(
                    bx,
                    by,
                    r - 2,
                    gate.x,
                    divY,
                    gate.width,
                    GAME_CONFIG.DIVIDER_HEIGHT
                  )
                ) {
                  hitDivider = true;
                  break;
                }
              }

              if (hitDivider) {
                gate.status = 'FAILED';
                gate.impactY = by;
                spawnBurst(
                  gate.x + 8,
                  by,
                  ['#EF4444', '#FCA5A5', '#FFFFFF'],
                  14
                );
                triggerStunOrGameOver('divider', gate, undefined, false);
                break;
              }

              // 2. Check answer lane entry
              if (bx + r - 4 >= gate.x) {
                const laneIndex = Math.min(
                  GAME_CONFIG.LANE_COUNT - 1,
                  Math.max(0, Math.floor(by / GAME_CONFIG.LANE_HEIGHT))
                );

                if (laneIndex === gate.question.correctLaneIndex) {
                  // Correct answer! Dissolve gate smoothly & increment score
                  gate.status = 'OPENING';
                  gate.openProgress = 0;
                  sim.score += 1;
                  if (sim.score > sim.highScore) {
                    sim.highScore = sim.score;
                    sim.isNewBest = true;
                    saveHighScore(sim.highScore);
                  }

                  spawnBurst(
                    gate.x + gate.width / 2,
                    by,
                    ['#10B981', '#34D399', '#FBBF24', '#FFFFFF'],
                    18
                  );
                  sim.floatingTexts.push({
                    x: gate.x + gate.width / 2,
                    y: Math.max(36, by - 26),
                    text: '+1',
                    color: '#10B981',
                    life: 0.75,
                    maxLife: 0.75,
                  });

                  soundEngine.playCorrect();
                  syncHud();
                } else {
                  // Wrong answer gate: solid brick/glass impact!
                  gate.status = 'FAILED';
                  gate.failedLaneIndex = laneIndex;
                  gate.impactY = by;

                  spawnBurst(
                    gate.x + 8,
                    by,
                    ['#EF4444', '#FCA5A5', '#F8FAFC', '#991B1B'],
                    18
                  );
                  triggerStunOrGameOver(
                    'wrong_gate',
                    gate,
                    gate.question.choices[laneIndex],
                    false
                  );
                }
                break;
              }
            }
          }
        }
      } else if (sim.status === 'STUNNED') {
        // Bird bounces back slightly and falls straight down to the ground
        sim.bird.vy = Math.min(
          GAME_CONFIG.MAX_FALL_SPEED * 1.25,
          sim.bird.vy + GAME_CONFIG.GRAVITY * 1.15 * dt
        );
        sim.bird.x = Math.max(
          GAME_CONFIG.BIRD_RADIUS + 8,
          sim.bird.x + sim.bird.vx * dt
        );
        sim.bird.vx *= Math.pow(0.08, dt);
        sim.bird.y += sim.bird.vy * dt;
        sim.bird.rotation = Math.min(1.45, sim.bird.rotation + dt * 6.5);

        if (sim.bird.y + GAME_CONFIG.BIRD_RADIUS >= GAME_CONFIG.PLAYABLE_HEIGHT) {
          sim.bird.y = GAME_CONFIG.PLAYABLE_HEIGHT - GAME_CONFIG.BIRD_RADIUS;
          sim.status = 'GAME_OVER';
          sim.gameOverTimestamp = performance.now();
          soundEngine.playGameOver();
          syncHud();
        }
      }

      // Render frame to high-DPI canvas
      if (canvas) {
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = sim.logicalWidth * dpr;
        const targetH = GAME_CONFIG.LOGICAL_HEIGHT * dpr;
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const nextActiveGate = sim.gates.find((g) => g.status === 'ACTIVE');
          renderGameFrame(ctx, {
            status: sim.status,
            bird: sim.bird,
            gates: sim.gates,
            particles: sim.particles,
            floatingTexts: sim.floatingTexts,
            scrollDistance: sim.scrollDistance,
            shakeTimer: sim.shakeTimer,
            nextActiveGateId: nextActiveGate ? nextActiveGate.id : null,
            logicalWidth: sim.logicalWidth,
          });
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(step);
    };

    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [spawnBurst, spawnGateAt, syncHud, triggerStunOrGameOver]);

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (simRef.current.status === 'PLAYING') {
      flapBird();
    }
  };

  const handleToggleMute = () => {
    const nextMuted = soundEngine.toggleMute();
    setMuted(nextMuted);
  };

  return (
    <div className="min-h-screen w-full bg-slate-950 text-slate-100 flex flex-col items-center justify-center p-3 sm:p-5 select-none">
      {/* Main Game Frame Container */}
      <div className="w-full max-w-5xl flex flex-col gap-3">
        {/* Clean, High-Contrast Unboxed HUD Header */}
        <header className="w-full flex items-center justify-between gap-4 px-4 py-2.5 bg-slate-900 border border-slate-800 rounded-xl">
          {/* Left: Game Brand & Tier */}
          <div className="flex items-center gap-3 min-w-0">
            <h1 className="font-display text-lg sm:text-xl font-extrabold tracking-tight text-white whitespace-nowrap shrink-0">
              Math Flap
            </h1>
            <span className="text-slate-600 hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="text-xs sm:text-sm font-medium text-slate-400 hidden sm:inline whitespace-nowrap shrink-0">
              {hud.tier}
            </span>
          </div>

          {/* Center: Prominent Active Math Equation */}
          <div className="flex items-center justify-center min-w-0">
            {hud.status === 'PLAYING' || hud.status === 'STUNNED' ? (
              <div
                aria-live="polite"
                className="px-4 py-1 bg-slate-950 border border-slate-700 rounded-lg"
              >
                <span className="font-math text-lg sm:text-2xl font-extrabold text-amber-400 tracking-tight whitespace-nowrap">
                  {hud.activeEquation}
                </span>
              </div>
            ) : (
              <span className="text-xs sm:text-sm text-slate-400 whitespace-nowrap hidden md:inline">
                Tap, click, or press Space to flap
              </span>
            )}
          </div>

          {/* Right: Current Score, High Score, Leaderboard & Mute Control */}
          <div className="flex items-center gap-2.5 sm:gap-4 shrink-0">
            <div className="flex items-center gap-2.5 text-sm sm:text-base tabular-nums whitespace-nowrap">
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-slate-400 font-medium">Score</span>
                <span className="font-math font-bold text-white">{hud.score}</span>
              </div>
              <span className="text-slate-600" aria-hidden="true">
                ·
              </span>
              <div className="flex items-baseline gap-1.5">
                <span className="text-xs text-slate-400 font-medium">Best</span>
                <span className="font-math font-bold text-amber-400">
                  {hud.highScore}
                </span>
              </div>
            </div>

            {hud.status !== 'PLAYING' && hud.status !== 'STUNNED' && (
              <>
                <button
                  type="button"
                  onClick={() => setLeaderboardOpen(true)}
                  aria-label="Open leaderboard"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Trophy className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Leaderboard</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSupportOpen(true)}
                  aria-label="Open feedback and support"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs sm:text-sm font-medium transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Heart className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden sm:inline">Support</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleToggleMute}
              aria-label={muted ? 'Unmute sound effects' : 'Mute sound effects'}
              title={muted ? 'Unmute sound' : 'Mute sound'}
              className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-slate-800 transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer shrink-0"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          </div>
        </header>

        {/* Responsive HTML5 Canvas Stage */}
        <div className="relative w-full h-[68dvh] min-h-[380px] sm:h-auto sm:aspect-[960/560] bg-sky-100 rounded-xl overflow-hidden border border-slate-800 shadow-2xl">
          <canvas
            ref={canvasRef}
            onPointerDown={handleCanvasPointerDown}
            className="w-full h-full block cursor-pointer touch-none"
            aria-label="Math Flap game canvas"
          />

          {/* Start Screen Overlay */}
          {hud.status === 'TITLE_MENU' && (
            <div className="absolute inset-0 bg-slate-950/45 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-6 sm:p-8 text-center shadow-2xl">
                <h2
                  className="font-display text-3xl sm:text-4xl font-extrabold text-white tracking-tight"
                  style={{ textWrap: 'balance' }}
                >
                  Math Flap
                </h2>
                <p className="mt-2.5 text-sm sm:text-base text-slate-300 leading-relaxed">
                  Solve each equation mid-air and fly through the matching lane—tap, click, or press Space.
                </p>

                <div className="mt-5 flex items-center justify-center gap-3 text-xs text-slate-400 tabular-nums">
                  <span>4 Lanes</span>
                  <span aria-hidden="true">·</span>
                  <span>+ − × ÷</span>
                  <span aria-hidden="true">·</span>
                  <span>Best: {hud.highScore}</span>
                </div>

                <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={startNewGame}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3 bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-display font-bold text-base rounded-lg transition-all duration-150 focus-visible:outline-2 focus-visible:outline-white cursor-pointer whitespace-nowrap"
                  >
                    <Play className="w-4 h-4 fill-current" />
                    Play
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white font-display font-semibold text-base rounded-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer whitespace-nowrap"
                  >
                    <Trophy className="w-4 h-4 text-amber-400" />
                    Leaderboard
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Game Over Screen Overlay */}
          {hud.status === 'GAME_OVER' && (
            <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
              <div className="w-full max-w-md bg-slate-900 border border-slate-700 rounded-xl p-6 sm:p-7 text-center shadow-2xl">
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  Game Over
                </h2>

                {hud.missedInfo && (
                  <p className="mt-1.5 text-sm text-slate-400">
                    {getFailureLabel(hud.missedInfo)}
                  </p>
                )}

                {/* Final Score & Best Score */}
                <div className="mt-5 pt-4 border-t border-slate-800 grid grid-cols-2 gap-4 tabular-nums">
                  <div>
                    <div className="text-xs text-slate-400 font-medium">
                      Final Score
                    </div>
                    <div className="mt-0.5 font-math text-2xl sm:text-3xl font-extrabold text-white">
                      {hud.score}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-400 font-medium">
                      Best Score{hud.isNewBest ? ' · New Best' : ''}
                    </div>
                    <div className="mt-0.5 font-math text-2xl sm:text-3xl font-extrabold text-amber-400">
                      {hud.highScore}
                    </div>
                  </div>
                </div>

                {/* Missed Question Review for Learning */}
                {hud.missedInfo && hud.missedInfo.equation !== '—' && (
                  <div className="mt-4 pt-4 border-t border-slate-800">
                    <div className="text-xs text-slate-400 font-medium">
                      Correct Answer
                    </div>
                    <div className="mt-1 font-math text-lg sm:text-xl font-bold text-emerald-400">
                      {hud.missedInfo.equation} = {hud.missedInfo.correctAnswer}
                    </div>
                  </div>
                )}

                {cloudStatusMsg && (
                  <p className="mt-3 text-xs text-emerald-400 font-medium">
                    {cloudStatusMsg}
                  </p>
                )}

                <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={startNewGame}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 bg-amber-400 hover:bg-amber-300 active:scale-[0.98] text-slate-950 font-display font-bold text-base rounded-lg transition-all duration-150 focus-visible:outline-2 focus-visible:outline-white cursor-pointer whitespace-nowrap"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Play Again
                  </button>
                  <button
                    type="button"
                    onClick={() => setLeaderboardOpen(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 bg-slate-800 hover:bg-slate-700 text-white font-display font-semibold text-base rounded-lg transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-amber-400 cursor-pointer whitespace-nowrap"
                  >
                    <Trophy className="w-4 h-4 text-amber-400" />
                    Leaderboard
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center justify-center gap-2 text-xs text-slate-400 pt-0.5">
          <span>Created by Engr. Caed Mark</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <button
            type="button"
            onClick={() => setSupportOpen(true)}
            className="hover:text-slate-200 underline underline-offset-4 decoration-slate-700 hover:decoration-slate-400 transition-colors cursor-pointer whitespace-nowrap"
          >
            Send Feedback &amp; Support
          </button>
        </footer>
      </div>

      <LeaderboardModal
        isOpen={leaderboardOpen}
        onClose={() => setLeaderboardOpen(false)}
        user={user}
        authReady={authReady}
        localBestScore={hud.highScore}
        initialNickname={nickname}
        onNicknameChange={handleNicknameChange}
        onCloudScoreSynced={handleCloudScoreSynced}
      />

      <SupportModal
        isOpen={supportOpen}
        onClose={() => setSupportOpen(false)}
      />
    </div>
  );
}
