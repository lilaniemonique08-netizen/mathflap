import {
  BirdState,
  FloatingText,
  GAME_CONFIG,
  GateColumn,
  GameStatus,
  Particle,
} from './types';

interface Cloud {
  x: number;
  y: number;
  scale: number;
  speedFactor: number;
}

const CLOUDS: Cloud[] = [
  { x: 110, y: 74, scale: 1.0, speedFactor: 0.14 },
  { x: 370, y: 128, scale: 0.78, speedFactor: 0.1 },
  { x: 650, y: 66, scale: 1.15, speedFactor: 0.16 },
  { x: 890, y: 142, scale: 0.85, speedFactor: 0.12 },
];

export interface RenderFrameState {
  status: GameStatus;
  bird: BirdState;
  gates: GateColumn[];
  particles: Particle[];
  floatingTexts: FloatingText[];
  scrollDistance: number;
  shakeTimer: number;
  nextActiveGateId: number | null;
  logicalWidth: number;
}

function roundRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function renderGameFrame(
  ctx: CanvasRenderingContext2D,
  state: RenderFrameState
): void {
  const { PLAYABLE_HEIGHT, GROUND_HEIGHT } = GAME_CONFIG;
  const logicalWidth = state.logicalWidth;

  ctx.save();

  // Subtle camera shake on impact
  if (state.shakeTimer > 0) {
    const intensity = Math.min(1, state.shakeTimer / 0.22) * 7;
    const dx = (Math.random() * 2 - 1) * intensity;
    const dy = (Math.random() * 2 - 1) * intensity;
    ctx.translate(dx, dy);
  }

  // 1. Sky Background (60% dominant calm daylight sky)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, PLAYABLE_HEIGHT);
  skyGrad.addColorStop(0, '#BAE6FD');
  skyGrad.addColorStop(0.55, '#E0F2FE');
  skyGrad.addColorStop(1, '#F0F9FF');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, logicalWidth, PLAYABLE_HEIGHT);

  // Warm sun glow in upper right distance
  ctx.save();
  const sunX = Math.max(logicalWidth - 160, logicalWidth * 0.78);
  const sunGrad = ctx.createRadialGradient(sunX, 92, 10, sunX, 92, 120);
  sunGrad.addColorStop(0, 'rgba(254, 240, 138, 0.85)');
  sunGrad.addColorStop(0.35, 'rgba(254, 243, 199, 0.35)');
  sunGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
  ctx.fillStyle = sunGrad;
  ctx.beginPath();
  ctx.arc(sunX, 92, 120, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // 2. Parallax Clouds
  for (const cloud of CLOUDS) {
    const span = logicalWidth + 220;
    const rawX =
      (cloud.x - state.scrollDistance * cloud.speedFactor) % span;
    const cx = rawX < -120 ? rawX + span : rawX;
    drawCloud(ctx, cx, cloud.y, cloud.scale);
  }

  // 3. Distant Hills Parallax
  drawHills(
    ctx,
    state.scrollDistance * 0.18,
    logicalWidth,
    PLAYABLE_HEIGHT,
    '#CBD5E1',
    0.45,
    130,
    92
  );
  drawHills(
    ctx,
    state.scrollDistance * 0.32,
    logicalWidth,
    PLAYABLE_HEIGHT,
    '#94A3B8',
    0.35,
    88,
    64
  );

  // 4. 4-Gate Obstacle Columns
  for (const gate of state.gates) {
    const isNextTarget = gate.id === state.nextActiveGateId;
    drawGateColumn(ctx, gate, isNextTarget, logicalWidth);
  }

  // 5. Scrolling Ground
  drawGround(ctx, state.scrollDistance, logicalWidth, PLAYABLE_HEIGHT, GROUND_HEIGHT);

  // 6. Bird
  drawBird(ctx, state.bird, state.status);

  // 7. Particles
  for (const p of state.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 8. Floating Score Popups
  for (const ft of state.floatingTexts) {
    const progress = 1 - ft.life / ft.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - progress * progress);
    ctx.font = '800 22px "Outfit", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#0F172A';
    ctx.strokeText(ft.text, ft.x, ft.y);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  ctx.restore();
}

function drawCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  scale: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, Math.PI * 2);
  ctx.arc(22, -8, 26, 0, Math.PI * 2);
  ctx.arc(48, -2, 21, 0, Math.PI * 2);
  ctx.arc(24, 8, 20, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawHills(
  ctx: CanvasRenderingContext2D,
  offset: number,
  logicalWidth: number,
  baseY: number,
  color: string,
  alpha: number,
  period: number,
  amp: number
): void {
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, baseY);
  const step = 24;
  for (let x = 0; x <= logicalWidth + step; x += step) {
    const wx = x + offset;
    const h =
      Math.sin(wx / period) * (amp * 0.5) +
      Math.cos(wx / (period * 0.55)) * (amp * 0.25) +
      amp * 0.85;
    ctx.lineTo(x, baseY - h);
  }
  ctx.lineTo(logicalWidth, baseY);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGround(
  ctx: CanvasRenderingContext2D,
  scrollDistance: number,
  width: number,
  groundY: number,
  groundHeight: number
): void {
  // Earth base
  ctx.fillStyle = '#78350F';
  ctx.fillRect(0, groundY, width, groundHeight);

  // Subtle horizontal earth shadow line
  ctx.fillStyle = '#92400E';
  ctx.fillRect(0, groundY + 14, width, groundHeight - 14);

  // Scrolling grass top lip
  const grassH = 14;
  ctx.fillStyle = '#16A34A';
  ctx.fillRect(0, groundY, width, grassH);

  // Diagonal grass pattern stripes
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, groundY, width, grassH);
  ctx.clip();

  ctx.fillStyle = '#22C55E';
  const stripeW = 28;
  const shift = scrollDistance % (stripeW * 2);
  for (let x = -stripeW * 2; x < width + stripeW * 2; x += stripeW * 2) {
    const sx = x - shift;
    ctx.beginPath();
    ctx.moveTo(sx, groundY + grassH);
    ctx.lineTo(sx + 10, groundY);
    ctx.lineTo(sx + 10 + stripeW, groundY);
    ctx.lineTo(sx + stripeW, groundY + grassH);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Crisp top border of ground
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(0, groundY, width, 2.5);
}

function drawGateColumn(
  ctx: CanvasRenderingContext2D,
  gate: GateColumn,
  isNextTarget: boolean,
  logicalWidth: number
): void {
  const { LANE_COUNT, LANE_HEIGHT, DIVIDER_HEIGHT, PLAYABLE_HEIGHT } =
    GAME_CONFIG;
  const { x, width, question, status, openProgress } = gate;

  // Vertical side frame rails (structural architectural pillars)
  const railW = 6;
  ctx.fillStyle = status === 'OPENING' ? '#065F46' : '#1E293B';
  ctx.fillRect(x, 0, railW, PLAYABLE_HEIGHT);
  ctx.fillRect(x + width - railW, 0, railW, PLAYABLE_HEIGHT);

  // Highlight active target gate slightly with sky-blue trim on outer rails
  if (isNextTarget && status === 'ACTIVE') {
    ctx.fillStyle = '#0284C7';
    ctx.fillRect(x, 0, 2.5, PLAYABLE_HEIGHT);
  }

  // Draw the 4 lanes
  for (let i = 0; i < LANE_COUNT; i++) {
    const laneTop = i * LANE_HEIGHT + (i === 0 ? 0 : DIVIDER_HEIGHT / 2);
    const laneBottom =
      (i + 1) * LANE_HEIGHT - (i === LANE_COUNT - 1 ? 0 : DIVIDER_HEIGHT / 2);
    const laneH = laneBottom - laneTop;
    const innerX = x + railW;
    const innerW = width - railW * 2;

    const isCorrectLane = i === question.correctLaneIndex;
    const isFailedHitLane =
      status === 'FAILED' && gate.failedLaneIndex === i;

    if (status === 'OPENING' && isCorrectLane) {
      // Smoothly dissolve/slide open the correct gate panel
      const slide = openProgress * (laneH * 0.48);
      const alpha = Math.max(0, 1 - openProgress * 1.25);

      // Emerald cleared glow inside the lane
      ctx.save();
      ctx.fillStyle = `rgba(16, 185, 129, ${0.22 * (1 - openProgress * 0.5)})`;
      ctx.fillRect(innerX, laneTop, innerW, laneH);

      if (alpha > 0.02) {
        ctx.globalAlpha = alpha;
        ctx.fillStyle = '#D1FAE5';
        // Top & bottom sliding shutter halves
        const halfH = Math.max(0, laneH / 2 - slide);
        ctx.fillRect(innerX + 2, laneTop + 2, innerW - 4, halfH);
        ctx.fillRect(
          innerX + 2,
          laneBottom - 2 - halfH,
          innerW - 4,
          halfH
        );
      }
      ctx.restore();
      continue;
    }

    // Semi-transparent framed gate opening for each answer choice
    const padX = 4;
    const padY = 4;
    const cardX = innerX + padX;
    const cardY = laneTop + padY;
    const cardW = innerW - padX * 2;
    const cardH = laneH - padY * 2;

    ctx.save();
    if (status === 'OPENING') {
      ctx.globalAlpha = Math.max(0.25, 1 - openProgress * 0.65);
    }

    // Gate glass/panel fill
    if (isFailedHitLane) {
      ctx.fillStyle = 'rgba(254, 202, 202, 0.94)';
    } else if (isNextTarget && status === 'ACTIVE') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    } else {
      ctx.fillStyle = 'rgba(241, 245, 249, 0.78)';
    }

    roundRectPath(ctx, cardX, cardY, cardW, cardH, 8);
    ctx.fill();

    // Subtle glass sheen diagonal streak
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.beginPath();
    ctx.moveTo(cardX, cardY + 18);
    ctx.lineTo(cardX + cardW, cardY);
    ctx.lineTo(cardX + cardW, cardY + 14);
    ctx.lineTo(cardX, cardY + 32);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Framed opening border
    ctx.lineWidth = isFailedHitLane ? 2.5 : 1.5;
    ctx.strokeStyle = isFailedHitLane
      ? '#DC2626'
      : isNextTarget
        ? '#0F172A'
        : '#475569';
    roundRectPath(ctx, cardX, cardY, cardW, cardH, 8);
    ctx.stroke();

    // Crack lines if player crashed into this wrong gate
    if (isFailedHitLane) {
      const cy = gate.impactY ?? cardY + cardH / 2;
      const cx = cardX + 10;
      ctx.strokeStyle = '#991B1B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 22, cy - 18);
      ctx.lineTo(cx + 38, cy - 12);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 28, cy + 4);
      ctx.lineTo(cx + 48, cy + 22);
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 16, cy + 24);
      ctx.stroke();
    }

    // Answer number inside the lane (auto-scales cleanly for 1 to 7 digits)
    const valueText = String(question.choices[i]);
    const fontSize =
      valueText.length >= 7
        ? 15
        : valueText.length === 6
          ? 17
          : valueText.length === 5
            ? 19
            : valueText.length === 4
              ? 22
              : valueText.length === 3
                ? 24
                : 28;
    ctx.font = `800 ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = isFailedHitLane ? '#7F1D1D' : '#0F172A';
    ctx.fillText(
      valueText,
      innerX + innerW / 2,
      laneTop + laneH / 2 + 1,
      cardW - 8
    );

    ctx.restore();
  }

  // Draw solid horizontal divider beams between the 4 lanes
  for (let d = 1; d < LANE_COUNT; d++) {
    const divY = d * LANE_HEIGHT - DIVIDER_HEIGHT / 2;
    ctx.fillStyle = status === 'OPENING' ? '#334155' : '#0F172A';
    ctx.fillRect(x - 2, divY, width + 4, DIVIDER_HEIGHT);

    // Metallic top edge highlight on divider beam
    ctx.fillStyle = status === 'OPENING' ? '#475569' : '#334155';
    ctx.fillRect(x, divY + 2, width, 3);

    // Rivets at beam ends
    ctx.fillStyle = '#94A3B8';
    ctx.beginPath();
    ctx.arc(x + 5, divY + DIVIDER_HEIGHT / 2, 2, 0, Math.PI * 2);
    ctx.arc(x + width - 5, divY + DIVIDER_HEIGHT / 2, 2, 0, Math.PI * 2);
    ctx.fill();
  }

  // Floating mini equation tag just ahead of the approaching active gate
  if (isNextTarget && status === 'ACTIVE' && x > 140 && x < logicalWidth - 10) {
    ctx.save();
    ctx.font = '700 14px "JetBrains Mono", monospace';
    const label = `${question.equation} = ?`;
    const metrics = ctx.measureText(label);
    const boxW = Math.max(76, metrics.width + 18);
    const boxH = 26;
    const boxX = Math.max(12, x - boxW - 10);
    const boxY = 14;

    ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
    roundRectPath(ctx, boxX, boxY, boxW, boxH, 6);
    ctx.fill();

    ctx.fillStyle = '#F8FAFC';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, boxX + boxW / 2, boxY + boxH / 2 + 0.5);
    ctx.restore();
  }
}

function drawBird(
  ctx: CanvasRenderingContext2D,
  bird: BirdState,
  status: GameStatus
): void {
  const r = GAME_CONFIG.BIRD_RADIUS;

  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(bird.rotation);

  // Tail feathers
  ctx.fillStyle = '#D97706';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(-r + 2, -2);
  ctx.lineTo(-r - 9, -7);
  ctx.lineTo(-r - 6, 1);
  ctx.lineTo(-r - 9, 6);
  ctx.lineTo(-r + 2, 4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Main rounded body
  ctx.fillStyle = '#F59E0B';
  ctx.beginPath();
  ctx.ellipse(0, 0, r + 2, r - 1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Warm cream belly patch
  ctx.fillStyle = '#FEF3C7';
  ctx.beginPath();
  ctx.ellipse(2, 5, r - 4, r - 8, 0, 0, Math.PI);
  ctx.fill();

  // Beak
  ctx.fillStyle = '#EA580C';
  ctx.beginPath();
  ctx.moveTo(r - 2, -3);
  ctx.lineTo(r + 11, 1);
  ctx.lineTo(r - 2, 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Eye
  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(6, -5, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  if (status === 'STUNNED' || status === 'GAME_OVER') {
    // Dizzy X eye on crash
    ctx.strokeStyle = '#0F172A';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(4, -7);
    ctx.lineTo(8, -3);
    ctx.moveTo(8, -7);
    ctx.lineTo(4, -3);
    ctx.stroke();
  } else {
    // Crisp pupil
    ctx.fillStyle = '#0F172A';
    ctx.beginPath();
    ctx.arc(7.5, -5, 2.3, 0, Math.PI * 2);
    ctx.fill();
  }

  // Animated flapping wing
  const wingOffsetY = Math.sin(bird.wingPhase) * 4.5;
  ctx.fillStyle = '#FDE68A';
  ctx.strokeStyle = '#0F172A';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.ellipse(-4, 2 + wingOffsetY * 0.4, 8, 5.5, -0.2 + wingOffsetY * 0.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}
