import type { NewspaperPalette, PrintPatterns } from "../palettes";
import type { GamePhase, WorldSpec } from "../types";
import type {
  BuildingBlock,
  CollectibleItem,
  DashAfterimage,
  DebrisParticle,
  FloatingPopup,
  NpcEntity,
  PlayerEntity,
  StickInputVisual,
  TelegraphAttack,
  ThreatEntity,
} from "./entities";

export interface RenderState {
  worldSize: number;
  spec: WorldSpec;
  palette: NewspaperPalette;
  patterns: PrintPatterns;
  cameraX: number;
  cameraY: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
  elapsed: number;
  phase: GamePhase;
  hitFlash: number;
  slowMoActive: boolean;
  player: PlayerEntity;
  afterimages: DashAfterimage[];
  buildings: BuildingBlock[];
  npcs: NpcEntity[];
  threat: ThreatEntity;
  attacks: TelegraphAttack[];
  particles: DebrisParticle[];
  popups: FloatingPopup[];
  collectibles: CollectibleItem[];
  goalX: number;
  goalY: number;
  stick: StickInputVisual;
  inputDirX: number;
  inputDirY: number;
  inputActive: boolean;
  hasIceFloor: boolean;
  hasDarkness: boolean;
  darkFlashAlpha: number;
  npcMood: "normal" | "panic" | "worship" | "chase";
  reverseActive: boolean;
}

const LINE_WIDTH = 2.6;
const SHADOW_OFFSET = 4.5;

export function renderGame(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  state: RenderState
): void {
  const { palette, patterns, worldSize } = state;

  ctx.save();
  // Base paper background outside world bounds
  ctx.fillStyle = palette.paper;
  ctx.fillRect(0, 0, viewW, viewH);

  // World-space camera transform (zoomed & player-following)
  ctx.save();
  ctx.translate(viewW / 2 + state.shakeX, viewH / 2 + state.shakeY);
  ctx.scale(state.zoom, state.zoom);
  ctx.translate(-state.cameraX, -state.cameraY);

  drawGroundAndRoads(ctx, worldSize, palette, patterns, state.hasIceFloor);
  drawGoalMarker(ctx, state);
  drawBuildings(ctx, state.buildings, palette, patterns);
  drawTelegraphsUnder(ctx, state.attacks, palette, patterns);
  drawCollectibles(ctx, state.collectibles, palette);
  drawNpcs(ctx, state.npcs, palette, state.npcMood);
  drawAfterimages(ctx, state.afterimages, palette);
  drawPlayer(ctx, state.player, palette, state.inputDirX, state.inputDirY, state.inputActive);
  if (state.threat.active) {
    drawThreat(ctx, state.threat, state.spec.threat.archetype, palette, state.elapsed);
  }
  drawActiveAttacksOver(ctx, state.attacks, palette);
  drawParticles(ctx, state.particles, palette);
  drawPopups(ctx, state.popups, palette);

  // World border frame (thick newspaper column rule)
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 6;
  ctx.strokeRect(0, 0, worldSize, worldSize);

  ctx.restore();

  // Darkness mutator overlay (screen space around player)
  if (state.hasDarkness) {
    drawDarknessMask(ctx, viewW, viewH, state);
  }

  // Offscreen indicator for threat / goal
  if (state.threat.active) {
    drawOffscreenIndicator(
      ctx,
      viewW,
      viewH,
      state.threat.x,
      state.threat.y,
      state.spec.threat.name || "脅威",
      palette.accent,
      state
    );
  }
  if (state.spec.objective.type === "reach_goal") {
    drawOffscreenIndicator(
      ctx,
      viewW,
      viewH,
      state.goalX,
      state.goalY,
      "避難先",
      palette.gold,
      state
    );
  }

  // Rush phase pulsing newspaper danger frame
  if (state.phase === "rush") {
    const pulse = 0.45 + 0.4 * Math.sin(state.elapsed * 10);
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 10;
    ctx.strokeRect(5, 5, viewW - 10, viewH - 10);
    ctx.restore();
  }

  // Reverse controls banner hint
  if (state.reverseActive) {
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.fillRect(viewW / 2 - 74, 14, 148, 28);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2.5;
    ctx.strokeRect(viewW / 2 - 74, 14, 148, 28);
    ctx.fillStyle = palette.paper;
    ctx.font = '700 13px "Zen Kaku Gothic New", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("左右反転中", viewW / 2, 28);
    ctx.restore();
  }

  // Damage flash (solid red tint, no blur)
  if (state.hitFlash > 0) {
    ctx.save();
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = state.hitFlash * 0.34;
    ctx.fillRect(0, 0, viewW, viewH);
    ctx.restore();
  }

  // Virtual touch stick indicator (screen space)
  if (state.stick.active) {
    drawStickVisual(ctx, state.stick, palette);
  }

  ctx.restore();
}

function drawGroundAndRoads(
  ctx: CanvasRenderingContext2D,
  worldSize: number,
  palette: NewspaperPalette,
  patterns: PrintPatterns,
  hasIceFloor: boolean
): void {
  // Paper base with halftone dots (or cross-hatch for ice)
  ctx.fillStyle = hasIceFloor
    ? patterns.iceHatch || palette.paper
    : patterns.paperDots || palette.paper;
  ctx.fillRect(0, 0, worldSize, worldSize);

  // Roads (3 vertical, 3 horizontal avenues + perimeter ring)
  const roadCenters = [240, 480, 720];
  const roadWidth = 76;
  ctx.fillStyle = patterns.roadDots || palette.paper;
  for (const c of roadCenters) {
    ctx.fillRect(c - roadWidth / 2, 0, roadWidth, worldSize);
    ctx.fillRect(0, c - roadWidth / 2, worldSize, roadWidth);
  }
  ctx.fillRect(0, 0, worldSize, 36);
  ctx.fillRect(0, worldSize - 36, worldSize, 36);
  ctx.fillRect(0, 0, 36, worldSize);
  ctx.fillRect(worldSize - 36, 0, 36, worldSize);

  // Road edges (crisp ink rules)
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 1.6;
  for (const c of roadCenters) {
    ctx.beginPath();
    ctx.moveTo(c - roadWidth / 2, 0);
    ctx.lineTo(c - roadWidth / 2, worldSize);
    ctx.moveTo(c + roadWidth / 2, 0);
    ctx.lineTo(c + roadWidth / 2, worldSize);
    ctx.moveTo(0, c - roadWidth / 2);
    ctx.lineTo(worldSize, c - roadWidth / 2);
    ctx.moveTo(0, c + roadWidth / 2);
    ctx.lineTo(worldSize, c + roadWidth / 2);
    ctx.stroke();
  }

  // Center dashed lanes in paper color
  ctx.save();
  ctx.strokeStyle = palette.paper;
  ctx.lineWidth = 3;
  ctx.setLineDash([16, 16]);
  for (const c of roadCenters) {
    ctx.beginPath();
    ctx.moveTo(c, 0);
    ctx.lineTo(c, worldSize);
    ctx.moveTo(0, c);
    ctx.lineTo(worldSize, c);
    ctx.stroke();
  }
  ctx.restore();

  // Central plaza compass circle
  ctx.save();
  ctx.beginPath();
  ctx.arc(worldSize / 2, worldSize / 2, 54, 0, Math.PI * 2);
  ctx.fillStyle = palette.paper;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(worldSize / 2, worldSize / 2, 44, 0, Math.PI * 2);
  ctx.setLineDash([6, 6]);
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawGoalMarker(ctx: CanvasRenderingContext2D, state: RenderState): void {
  if (state.spec.objective.type !== "reach_goal") return;
  const { palette, goalX, goalY, elapsed } = state;
  const pulse = 1 + Math.sin(elapsed * 7) * 0.1;

  ctx.save();
  ctx.translate(goalX, goalY);
  // Offset shadow
  ctx.beginPath();
  ctx.arc(SHADOW_OFFSET, SHADOW_OFFSET, 36 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();

  ctx.beginPath();
  ctx.arc(0, 0, 36 * pulse, 0, Math.PI * 2);
  ctx.fillStyle = palette.gold;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = palette.ink;
  ctx.font = '700 15px "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("避難", 0, 1);
  ctx.restore();
}

function drawBuildings(
  ctx: CanvasRenderingContext2D,
  buildings: BuildingBlock[],
  palette: NewspaperPalette,
  patterns: PrintPatterns
): void {
  for (const b of buildings) {
    if (b.destroyed) {
      // Ink rubble marks on newsprint
      ctx.save();
      ctx.strokeStyle = palette.ink;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12);
      ctx.beginPath();
      ctx.moveTo(b.x + 10, b.y + 10);
      ctx.lineTo(b.x + b.w - 12, b.y + b.h - 12);
      ctx.moveTo(b.x + b.w - 12, b.y + 10);
      ctx.lineTo(b.x + 10, b.y + b.h - 12);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    const offset = 5 + b.floors * 1.2;
    // Hard offset black ink shadow (no blur)
    ctx.fillStyle = palette.ink;
    ctx.fillRect(b.x + offset, b.y + offset, b.w, b.h);

    // Building body with diagonal newspaper hatching
    ctx.fillStyle = b.hitFlash > 0 ? palette.gold : patterns.roofHatch || palette.paper;
    ctx.fillRect(b.x, b.y, b.w, b.h);

    // Inner roof frame
    ctx.fillStyle = b.hitFlash > 0 ? palette.gold : palette.paper;
    ctx.fillRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);

    // Small roof vent detail
    ctx.fillStyle = palette.ink;
    ctx.fillRect(b.x + 13, b.y + 13, 10, 8);

    // Outer thick ink outline
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = LINE_WIDTH;
    ctx.strokeRect(b.x, b.y, b.w, b.h);
    ctx.lineWidth = 1.6;
    ctx.strokeRect(b.x + 8, b.y + 8, b.w - 16, b.h - 16);
  }
}

function drawCollectibles(
  ctx: CanvasRenderingContext2D,
  items: CollectibleItem[],
  palette: NewspaperPalette
): void {
  for (const item of items) {
    const s = 15 + Math.sin(item.pulse) * 2.5;
    ctx.save();
    ctx.translate(item.x, item.y);

    // Offset shadow
    ctx.save();
    ctx.translate(SHADOW_OFFSET, SHADOW_OFFSET);
    ctx.rotate(Math.PI / 4 + item.pulse * 0.25);
    ctx.fillStyle = palette.ink;
    ctx.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
    ctx.restore();

    ctx.rotate(Math.PI / 4 + item.pulse * 0.25);
    ctx.fillStyle = palette.gold;
    ctx.fillRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = LINE_WIDTH;
    ctx.strokeRect(-s * 0.7, -s * 0.7, s * 1.4, s * 1.4);

    // Inner red dot
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawNpcs(
  ctx: CanvasRenderingContext2D,
  npcs: NpcEntity[],
  palette: NewspaperPalette,
  mood: RenderState["npcMood"]
): void {
  for (const npc of npcs) {
    if (npc.dead) continue;
    const r = npc.radius;
    const bob = npc.flying ? 0 : Math.sin(npc.phase) * 2.2;

    ctx.save();
    ctx.translate(npc.x, npc.y + bob);

    // Hard offset shadow
    const shadowOff = npc.flying ? SHADOW_OFFSET * 2.2 : SHADOW_OFFSET;
    ctx.beginPath();
    ctx.arc(shadowOff, shadowOff, r, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();

    if (npc.flying) {
      ctx.rotate(npc.angle);
    }

    // Body circle
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = npc.flying ? palette.gold : mood === "chase" ? palette.accent : palette.paper;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = LINE_WIDTH;
    ctx.stroke();

    // Eyes
    ctx.fillStyle = mood === "chase" && !npc.flying ? palette.gold : palette.ink;
    ctx.beginPath();
    ctx.arc(-r * 0.28, -r * 0.14, 2.6, 0, Math.PI * 2);
    ctx.arc(r * 0.28, -r * 0.14, 2.6, 0, Math.PI * 2);
    ctx.fill();

    // Angry brows for chase NPCs
    if (mood === "chase" && !npc.flying) {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-r * 0.48, -r * 0.38);
      ctx.lineTo(-r * 0.1, -r * 0.24);
      ctx.moveTo(r * 0.48, -r * 0.38);
      ctx.lineTo(r * 0.1, -r * 0.24);
      ctx.stroke();
    }

    // Mouth
    ctx.beginPath();
    if (npc.flying) {
      ctx.arc(0, r * 0.28, r * 0.24, 0, Math.PI * 2);
      ctx.fillStyle = palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    } else if (mood === "worship") {
      ctx.arc(0, r * 0.16, r * 0.24, 0.1, Math.PI - 0.1);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
    } else {
      ctx.ellipse(0, r * 0.26, r * 0.16, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fillStyle = palette.ink;
      ctx.fill();
    }

    // Overhead mood mark
    if (!npc.flying) {
      if (mood === "panic") {
        ctx.fillStyle = palette.accent;
        ctx.font = '700 14px "Zen Kaku Gothic New", sans-serif';
        ctx.textAlign = "center";
        ctx.fillText("!", 0, -r - 4);
      } else if (mood === "worship") {
        ctx.fillStyle = palette.gold;
        ctx.strokeStyle = palette.ink;
        ctx.lineWidth = 3;
        ctx.font = '700 14px "Zen Kaku Gothic New", sans-serif';
        ctx.textAlign = "center";
        ctx.strokeText("★", 0, -r - 4);
        ctx.fillText("★", 0, -r - 4);
      }
    }

    ctx.restore();
  }
}

function drawAfterimages(
  ctx: CanvasRenderingContext2D,
  afterimages: DashAfterimage[],
  palette: NewspaperPalette
): void {
  for (const img of afterimages) {
    const t = Math.max(0, img.life / img.maxLife);
    ctx.save();
    ctx.translate(img.x, img.y);
    ctx.rotate(img.facing);
    ctx.globalAlpha = t * 0.36;
    ctx.beginPath();
    ctx.ellipse(0, 0, img.radius * 1.18, img.radius * 0.85, 0, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
    ctx.restore();
  }
}

function drawPlayer(
  ctx: CanvasRenderingContext2D,
  player: PlayerEntity,
  palette: NewspaperPalette,
  inputDirX: number,
  inputDirY: number,
  inputActive: boolean
): void {
  const blink = player.invulnTimer > 0 && Math.floor(player.invulnTimer * 14) % 2 === 0;
  if (blink) return;

  const r = player.radius;
  const dashing = player.dashTimer > 0;
  const dashReady = player.dashCooldown <= 0.01;
  const stretchX = dashing ? 1.24 : 1;
  const stretchY = dashing ? 0.82 : 1;

  // Forward direction guide arrow (always readable; follows live input when steering)
  const guideAngle = inputActive ? Math.atan2(inputDirY, inputDirX) : player.facing;
  if (!dashing) {
    const startDist = r + 7;
    const tipDist = r + (inputActive ? 54 : dashReady ? 34 : 24);
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(guideAngle);

    if (inputActive) {
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(startDist, 0);
      ctx.lineTo(tipDist - 8, 0);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Crisp pointer chevron showing exact movement & dash heading
    ctx.beginPath();
    ctx.moveTo(tipDist + 5, 0);
    ctx.lineTo(tipDist - 11, -9);
    ctx.lineTo(tipDist - 7, 0);
    ctx.lineTo(tipDist - 11, 9);
    ctx.closePath();
    ctx.fillStyle = dashReady ? palette.accent : palette.paper;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();
  }

  ctx.save();
  ctx.translate(player.x, player.y);

  // Offset black ink shadow
  ctx.save();
  ctx.translate(SHADOW_OFFSET, SHADOW_OFFSET);
  ctx.rotate(player.facing);
  ctx.scale(stretchX, stretchY);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.restore();

  ctx.rotate(player.facing);
  ctx.scale(stretchX, stretchY);

  // Dash speed lines behind player
  if (dashing) {
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-r * 1.1, -r * 0.45);
    ctx.lineTo(-r * 1.9, -r * 0.45);
    ctx.moveTo(-r * 1.15, 0);
    ctx.lineTo(-r * 2.1, 0);
    ctx.moveTo(-r * 1.1, r * 0.45);
    ctx.lineTo(-r * 1.9, r * 0.45);
    ctx.stroke();
  }

  // Main gold body with crisp ink outline
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fillStyle = dashing ? palette.accent : palette.gold;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = LINE_WIDTH + 0.5;
  ctx.stroke();

  // Forward wedge nose
  ctx.fillStyle = dashing ? palette.gold : palette.accent;
  ctx.beginPath();
  ctx.arc(0, 0, r, -0.75, 0.75);
  ctx.lineTo(r * 0.25, 0);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Forward direction eyes
  ctx.fillStyle = palette.ink;
  ctx.beginPath();
  ctx.arc(r * 0.38, -r * 0.28, 3.2, 0, Math.PI * 2);
  ctx.arc(r * 0.38, r * 0.28, 3.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();

  // Compact dash-charge bar directly beneath player for effortless one-thumb play
  if (player.dashCooldown > 0.02) {
    const ratio = 1 - Math.min(1, player.dashCooldown / player.dashMaxCooldown);
    const barW = 36;
    const barH = 6;
    const bx = player.x - barW / 2;
    const by = player.y + r + 10;
    ctx.save();
    ctx.fillStyle = palette.paper;
    ctx.fillRect(bx, by, barW, barH);
    ctx.fillStyle = palette.gold;
    ctx.fillRect(bx, by, barW * ratio, barH);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 1.8;
    ctx.strokeRect(bx, by, barW, barH);
    ctx.restore();
  }
}

function drawThreat(
  ctx: CanvasRenderingContext2D,
  threat: ThreatEntity,
  archetype: WorldSpec["threat"]["archetype"],
  palette: NewspaperPalette,
  elapsed: number
): void {
  const r = threat.radius;
  const sway = Math.sin(threat.walkPhase) * 6;
  const glowing = threat.windupGlow > 0;

  ctx.save();
  ctx.translate(threat.x, threat.y);

  // Hard offset ink shadow
  ctx.beginPath();
  ctx.arc(SHADOW_OFFSET * 2, SHADOW_OFFSET * 2, r * 0.96, 0, Math.PI * 2);
  ctx.fillStyle = palette.ink;
  ctx.fill();

  ctx.rotate(threat.angle);

  if (archetype === "kaiju") {
    // Sweeping tail
    ctx.beginPath();
    ctx.moveTo(-r * 0.55, 0);
    ctx.quadraticCurveTo(-r * 1.35, sway * 3.2, -r * 1.65, sway * 4.5);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = r * 0.44 + 5;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.strokeStyle = glowing ? palette.accent : palette.ink;
    ctx.lineWidth = r * 0.34;
    ctx.stroke();

    // Heavy arms
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(r * 0.35 + sway * side * 0.4, side * r * 0.84, r * 0.34, r * 0.22, side * 0.4, 0, Math.PI * 2);
      ctx.fillStyle = palette.ink;
      ctx.fill();
      ctx.strokeStyle = palette.paper;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Main kaiju body (deep ink silhouette with paper/red/gold contrast)
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();

    // Inner armored belly / scale plate
    ctx.beginPath();
    ctx.arc(r * 0.08, 0, r * 0.72, 0, Math.PI * 2);
    ctx.fillStyle = glowing ? palette.accent : palette.paper;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3;
    ctx.stroke();

    // Dorsal spines along back
    for (let i = -2; i <= 0; i++) {
      const sx = i * r * 0.32 - r * 0.1;
      ctx.beginPath();
      ctx.moveTo(sx - 10, 0);
      ctx.lineTo(sx + 8, -14);
      ctx.lineTo(sx + 8, 14);
      ctx.closePath();
      ctx.fillStyle = glowing ? palette.gold : palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Horns
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.3, side * r * 0.38);
      ctx.lineTo(r * 0.05, side * r * 0.78);
      ctx.lineTo(r * 0.52, side * r * 0.52);
      ctx.closePath();
      ctx.fillStyle = palette.gold;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // Snout & jagged teeth
    ctx.beginPath();
    ctx.moveTo(r * 0.52, -r * 0.32);
    ctx.lineTo(r * 1.05, -r * 0.16);
    ctx.lineTo(r * 1.05, r * 0.16);
    ctx.lineTo(r * 0.52, r * 0.32);
    ctx.closePath();
    ctx.fillStyle = palette.ink;
    ctx.fill();

    // White paper fangs
    ctx.fillStyle = palette.paper;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.96, side * r * 0.14);
      ctx.lineTo(r * 1.14, side * r * 0.08);
      ctx.lineTo(r * 0.96, side * r * 0.02);
      ctx.closePath();
      ctx.fill();
    }

    // Fierce yellow eyes with ink pupils
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(r * 0.46, side * r * 0.24, r * 0.15, 0, Math.PI * 2);
      ctx.fillStyle = glowing ? palette.gold : palette.gold;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(r * 0.52, side * r * 0.24, r * 0.06, 0, Math.PI * 2);
      ctx.fillStyle = palette.ink;
      ctx.fill();
    }
  } else if (archetype === "mecha") {
    ctx.fillStyle = palette.paper;
    ctx.fillRect(-r * 0.8, -r * 0.9, r * 1.6, r * 1.8);
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3.5;
    ctx.strokeRect(-r * 0.8, -r * 0.9, r * 1.6, r * 1.8);

    // Shoulder cannons
    ctx.fillStyle = palette.ink;
    ctx.fillRect(r * 0.1, -r * 1.1, r * 0.9, r * 0.34);
    ctx.fillRect(r * 0.1, r * 0.76, r * 0.9, r * 0.34);

    // Visor
    ctx.fillStyle = glowing ? palette.gold : palette.accent;
    ctx.fillRect(r * 0.25, -r * 0.45, r * 0.4, r * 0.9);
    ctx.strokeRect(r * 0.25, -r * 0.45, r * 0.4, r * 0.9);
  } else if (archetype === "ufo") {
    ctx.rotate(-threat.angle + elapsed * 1.4);
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fillStyle = palette.paper;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.52, 0, Math.PI * 2);
    ctx.fillStyle = glowing ? palette.accent : palette.gold;
    ctx.fill();
    ctx.stroke();

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, 6, 0, Math.PI * 2);
      ctx.fillStyle = i % 2 === 0 ? palette.ink : palette.accent;
      ctx.fill();
    }
  } else if (archetype === "black_hole") {
    ctx.rotate(-threat.angle + elapsed * 2.5);
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
    ctx.strokeStyle = palette.accent;
    ctx.lineWidth = 4;
    ctx.setLineDash([14, 10]);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.beginPath();
    ctx.arc(0, 0, r * 0.85, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
    ctx.strokeStyle = palette.gold;
    ctx.lineWidth = 3;
    ctx.stroke();
  } else {
    // insect_queen
    const legSwing = Math.sin(threat.walkPhase * 2) * r * 0.28;
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 5;
    for (const side of [-1, 1]) {
      for (let l = -1; l <= 1; l++) {
        ctx.beginPath();
        ctx.moveTo(l * r * 0.35, side * r * 0.25);
        ctx.lineTo(l * r * 0.35 + legSwing * side, side * r * 1.25);
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.ellipse(-r * 0.4, 0, r * 0.6, r * 0.45, 0, 0, Math.PI * 2);
    ctx.fillStyle = palette.ink;
    ctx.fill();
    ctx.beginPath();
    ctx.arc(r * 0.45, 0, r * 0.42, 0, Math.PI * 2);
    ctx.fillStyle = glowing ? palette.accent : palette.paper;
    ctx.fill();
    ctx.strokeStyle = palette.ink;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = palette.accent;
    ctx.beginPath();
    ctx.arc(r * 0.56, -r * 0.2, 7, 0, Math.PI * 2);
    ctx.arc(r * 0.56, r * 0.2, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawTelegraphsUnder(
  ctx: CanvasRenderingContext2D,
  attacks: TelegraphAttack[],
  palette: NewspaperPalette,
  patterns: PrintPatterns
): void {
  for (const a of attacks) {
    if (a.age < 0 || a.age >= a.telegraph) continue;
    const t = Math.min(1, a.age / a.telegraph);

    ctx.save();
    if (a.kind === "heat_beam") {
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      // Striped red danger corridor
      ctx.fillStyle = patterns.dangerHatch || palette.accent;
      ctx.fillRect(0, -a.beamWidth, a.maxRadius, a.beamWidth * 2);
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(0, -a.beamWidth, a.maxRadius, a.beamWidth * 2);

      // Converging inner warning bars showing exact fire moment
      const innerH = a.beamWidth * (1 - t);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, -innerH);
      ctx.lineTo(a.maxRadius, -innerH);
      ctx.moveTo(0, innerH);
      ctx.lineTo(a.maxRadius, innerH);
      ctx.stroke();
    } else if (a.kind === "shockwave" || a.kind === "vortex") {
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.maxRadius, 0, Math.PI * 2);
      ctx.fillStyle = patterns.dangerHatch || palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.setLineDash([12, 8]);
      ctx.stroke();
      ctx.setLineDash([]);

      // Expanding timing ring
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.maxRadius * t, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (a.kind === "falling_debris") {
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius, 0, Math.PI * 2);
      ctx.fillStyle = patterns.dangerHatch || palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 3;
      ctx.stroke();

      // Filling target circle
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.radius * t, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // Crosshair
      ctx.beginPath();
      ctx.moveTo(a.x - 10, a.y);
      ctx.lineTo(a.x + 10, a.y);
      ctx.moveTo(a.x, a.y - 10);
      ctx.lineTo(a.x, a.y + 10);
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawActiveAttacksOver(
  ctx: CanvasRenderingContext2D,
  attacks: TelegraphAttack[],
  palette: NewspaperPalette
): void {
  for (const a of attacks) {
    if (a.age < a.telegraph) continue;
    const activeT = Math.min(1, (a.age - a.telegraph) / a.duration);

    ctx.save();
    if (a.kind === "heat_beam") {
      ctx.translate(a.x, a.y);
      ctx.rotate(a.angle);
      const shrink = 1 - activeT * 0.25;
      const hw = a.beamWidth * shrink;

      // Outer ink border
      ctx.fillStyle = palette.ink;
      ctx.fillRect(0, -hw - 4, a.maxRadius, (hw + 4) * 2);
      // Red beam body
      ctx.fillStyle = palette.accent;
      ctx.fillRect(0, -hw, a.maxRadius, hw * 2);
      // Gold core
      ctx.fillStyle = palette.gold;
      ctx.fillRect(0, -hw * 0.55, a.maxRadius, hw * 1.1);
      // Paper hot center
      ctx.fillStyle = palette.paper;
      ctx.fillRect(0, -hw * 0.22, a.maxRadius, hw * 0.44);
    } else if (a.kind === "shockwave") {
      const r = a.radius;
      ctx.beginPath();
      ctx.arc(a.x, a.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 18;
      ctx.stroke();
      ctx.strokeStyle = palette.accent;
      ctx.lineWidth = 12;
      ctx.stroke();
      ctx.strokeStyle = palette.gold;
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (a.kind === "falling_debris") {
      // Comic impact starburst
      const spikes = 10;
      const outer = a.radius * (1.08 - activeT * 0.2);
      const inner = outer * 0.55;
      ctx.beginPath();
      for (let i = 0; i < spikes * 2; i++) {
        const ang = (i / (spikes * 2)) * Math.PI * 2;
        const rad = i % 2 === 0 ? outer : inner;
        const px = a.x + Math.cos(ang) * rad;
        const py = a.y + Math.sin(ang) * rad;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = activeT < 0.4 ? palette.gold : palette.accent;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 3;
      ctx.stroke();
    } else if (a.kind === "vortex") {
      for (let k = 0; k < 3; k++) {
        const prog = (activeT * 2.5 + k / 3) % 1;
        const ringR = Math.max(16, a.maxRadius * (1 - prog));
        ctx.beginPath();
        ctx.arc(a.x, a.y, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = k === 0 ? palette.accent : palette.ink;
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawParticles(
  ctx: CanvasRenderingContext2D,
  particles: DebrisParticle[],
  palette: NewspaperPalette
): void {
  for (const p of particles) {
    const t = Math.max(0, p.life / p.maxLife);
    const fill =
      p.fill === "accent"
        ? palette.accent
        : p.fill === "gold"
          ? palette.gold
          : p.fill === "ink"
            ? palette.ink
            : palette.paper;

    ctx.save();
    ctx.globalAlpha = Math.min(1, t * 1.4);
    if (p.kind === "ring") {
      const r = p.size * (1.85 - t * 0.85);
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = fill;
      ctx.lineWidth = 3.5;
      ctx.stroke();
    } else if (p.kind === "chunk") {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      const s = p.size * (0.4 + t * 0.6);
      ctx.fillStyle = palette.ink;
      ctx.fillRect(-s / 2 + 2.5, -s / 2 + 2.5, s, s);
      ctx.fillStyle = fill;
      ctx.fillRect(-s / 2, -s / 2, s, s);
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.8;
      ctx.strokeRect(-s / 2, -s / 2, s, s);
    } else if (p.kind === "spark") {
      ctx.translate(p.x, p.y);
      ctx.rotate(p.angle);
      ctx.fillStyle = fill;
      ctx.fillRect(-p.size, -2, p.size * 2, 4);
    } else {
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * t, 0, Math.PI * 2);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = palette.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }
    ctx.restore();
  }
}

function drawPopups(
  ctx: CanvasRenderingContext2D,
  popups: FloatingPopup[],
  palette: NewspaperPalette
): void {
  for (const pop of popups) {
    const t = Math.max(0, pop.life / pop.maxLife);
    ctx.save();
    ctx.translate(pop.x, pop.y);
    ctx.globalAlpha = Math.min(1, t * 1.6);

    const fontSize = pop.emphasize ? 20 : 16;
    ctx.font = `700 ${fontSize}px "Zen Kaku Gothic New", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    // Crisp ink outline
    ctx.lineWidth = 4.5;
    ctx.strokeStyle = palette.ink;
    ctx.strokeText(pop.text, 0, 0);
    ctx.fillStyle = pop.emphasize ? palette.gold : palette.paper;
    ctx.fillText(pop.text, 0, 0);

    if (pop.subText) {
      ctx.font = '700 12px "Zen Kaku Gothic New", sans-serif';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = palette.ink;
      ctx.strokeText(pop.subText, 0, -20);
      ctx.fillStyle = palette.accent;
      ctx.fillText(pop.subText, 0, -20);
    }
    ctx.restore();
  }
}

function drawDarknessMask(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  state: RenderState
): void {
  const pxScreen = viewW / 2 + (state.player.x - state.cameraX) * state.zoom + state.shakeX;
  const pyScreen = viewH / 2 + (state.player.y - state.cameraY) * state.zoom + state.shakeY;
  const visionR = 165 * state.zoom;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, viewW, viewH);
  ctx.arc(pxScreen, pyScreen, visionR, 0, Math.PI * 2, true);
  ctx.fillStyle = state.palette.ink;
  ctx.globalAlpha = Math.max(0.18, 0.88 - state.darkFlashAlpha * 0.68);
  ctx.fill();
  ctx.restore();
}

function drawOffscreenIndicator(
  ctx: CanvasRenderingContext2D,
  viewW: number,
  viewH: number,
  targetX: number,
  targetY: number,
  label: string,
  color: string,
  state: RenderState
): void {
  const sx = viewW / 2 + (targetX - state.cameraX) * state.zoom;
  const sy = viewH / 2 + (targetY - state.cameraY) * state.zoom;
  const pad = 28;
  if (sx >= pad && sx <= viewW - pad && sy >= pad && sy <= viewH - pad) return;

  const cx = viewW / 2;
  const cy = viewH / 2;
  const angle = Math.atan2(sy - cy, sx - cx);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);

  const halfW = viewW / 2 - pad;
  const halfH = viewH / 2 - pad;
  const tx = Math.abs(cos) > 0.001 ? halfW / Math.abs(cos) : Infinity;
  const ty = Math.abs(sin) > 0.001 ? halfH / Math.abs(sin) : Infinity;
  const distToEdge = Math.min(tx, ty);
  const ex = cx + cos * distToEdge;
  const ey = cy + sin * distToEdge;

  ctx.save();
  ctx.translate(ex, ey);
  ctx.rotate(angle);
  // Shadow
  ctx.beginPath();
  ctx.moveTo(15, 3);
  ctx.lineTo(-9, -9);
  ctx.lineTo(-9, 15);
  ctx.closePath();
  ctx.fillStyle = state.palette.ink;
  ctx.fill();

  // Arrow
  ctx.beginPath();
  ctx.moveTo(12, 0);
  ctx.lineTo(-10, -11);
  ctx.lineTo(-10, 11);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.strokeStyle = state.palette.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // Compact label near edge
  const lx = Math.max(36, Math.min(viewW - 36, ex - cos * 26));
  const ly = Math.max(24, Math.min(viewH - 24, ey - sin * 26));
  ctx.save();
  ctx.font = '700 12px "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = state.palette.paper;
  ctx.strokeText(label, lx, ly);
  ctx.fillStyle = state.palette.ink;
  ctx.fillText(label, lx, ly);
  ctx.restore();
}

function drawStickVisual(
  ctx: CanvasRenderingContext2D,
  stick: StickInputVisual,
  palette: NewspaperPalette
): void {
  const dx = stick.curX - stick.originX;
  const dy = stick.curY - stick.originY;
  const maxR = 46;
  const dist = Math.hypot(dx, dy);
  const clampedX = dist > maxR ? stick.originX + (dx / dist) * maxR : stick.curX;
  const clampedY = dist > maxR ? stick.originY + (dy / dist) * maxR : stick.curY;

  ctx.save();
  ctx.globalAlpha = 0.45;
  ctx.beginPath();
  ctx.arc(stick.originX, stick.originY, maxR, 0, Math.PI * 2);
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 5]);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.arc(clampedX, clampedY, 18, 0, Math.PI * 2);
  ctx.fillStyle = palette.gold;
  ctx.fill();
  ctx.strokeStyle = palette.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();
}
