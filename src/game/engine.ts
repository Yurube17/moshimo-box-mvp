import { SoundEngine } from "../audio";
import { resolveMutatorRules, type ResolvedMutatorRules } from "../mutators";
import { createPrintPatterns, PALETTES, type NewspaperPalette, type PrintPatterns } from "../palettes";
import type { GameHudState, GamePhase, WorldSpec } from "../types";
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
import { renderGame } from "./renderer";

const WORLD_SIZE = 960;
const NPC_COUNT = 18;
const MAX_HP = 3;
const DASH_COOLDOWN = 1.2;

export class MoshimoEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly sound: SoundEngine;
  private readonly onHudUpdate: (state: GameHudState) => void;

  private spec: WorldSpec | null = null;
  private rules: ResolvedMutatorRules = resolveMutatorRules([]);
  private palette: NewspaperPalette = PALETTES.standard;
  private patterns: PrintPatterns;

  private rafId = 0;
  private lastTime = 0;
  private running = false;
  private viewW = 390;
  private viewH = 640;

  // Camera & juice
  private cameraX = WORLD_SIZE / 2;
  private cameraY = WORLD_SIZE / 2;
  private zoom = 0.9;
  private hitstopTimer = 0;
  private shakeTime = 0;
  private shakePower = 0;
  private hitFlash = 0;
  private slowMoTimer = 0;
  private pendingFinish = false;

  // Entities
  private player: PlayerEntity = this.makeInitialPlayer();
  private afterimages: DashAfterimage[] = [];
  private afterimageAccum = 0;
  private buildings: BuildingBlock[] = [];
  private npcs: NpcEntity[] = [];
  private threat: ThreatEntity = this.makeInitialThreat();
  private attacks: TelegraphAttack[] = [];
  private particles: DebrisParticle[] = [];
  private popups: FloatingPopup[] = [];
  private collectibles: CollectibleItem[] = [];
  private pendingChains: { buildingId: number; delay: number; depth: number }[] = [];

  // Objective & score
  private goalX = 820;
  private goalY = 140;
  private elapsed = 0;
  private duration = 38;
  private score = 0;
  private combo = 0;
  private comboTimer = 0;
  private destroyedBuildings = 0;
  private knockedNpcs = 0;
  private collected = 0;
  private finished = false;
  private won = false;
  private finishReason = "";
  private hudEmitAccum = 0;
  private rainTimer = 2.6;
  private reverseTimer = 9.0;
  private reverseActive = false;
  private darkFlashAlpha = 0;
  private darkFlashTimer = 6.5;

  // Input
  private readonly keys = new Set<string>();
  private stick: StickInputVisual = {
    active: false,
    originX: 0,
    originY: 0,
    curX: 0,
    curY: 0,
  };
  private stickPointerId: number | null = null;
  private pointerDownTime = 0;

  constructor(
    canvas: HTMLCanvasElement,
    sound: SoundEngine,
    onHudUpdate: (state: GameHudState) => void
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas 2D context unavailable");
    this.ctx = ctx;
    this.sound = sound;
    this.onHudUpdate = onHudUpdate;
    this.patterns = createPrintPatterns(this.ctx, this.palette);

    this.bindInputs();
    this.resizeCanvas();
    window.addEventListener("resize", this.handleResize);
  }

  public start(spec: WorldSpec): void {
    this.stop();
    this.spec = spec;
    this.rules = resolveMutatorRules(spec.mutators);
    this.palette = PALETTES[spec.palette_variant] ?? PALETTES.standard;
    this.patterns = createPrintPatterns(this.ctx, this.palette);
    this.resizeCanvas();
    this.resetWorld(spec);
    this.running = true;
    this.lastTime = performance.now();
    this.sound.setBgmScene("game");
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.keys.clear();
    this.stick.active = false;
    this.stickPointerId = null;
  }

  public triggerDash(explicitAngle?: number): void {
    this.sound.unlock();
    if (!this.running || this.finished || this.pendingFinish || !this.spec) return;
    if (this.player.dashCooldown > 0 || this.player.dashTimer > 0) return;

    if (typeof explicitAngle === "number" && Number.isFinite(explicitAngle)) {
      this.player.facing = explicitAngle;
    } else {
      const dir = this.getInputVector();
      if (dir.len > 0.15) {
        this.player.facing = Math.atan2(dir.y, dir.x);
      }
    }

    this.player.dashTimer = this.rules.dashDuration;
    this.player.dashCooldown = DASH_COOLDOWN;
    this.player.dashHitCount = 0;
    this.player.vx = Math.cos(this.player.facing) * this.rules.dashSpeed;
    this.player.vy = Math.sin(this.player.facing) * this.rules.dashSpeed;

    this.sound.playDash();
    this.triggerShake(0.1, 4.5);

    // Impact ring at dash start
    this.particles.push({
      x: this.player.x,
      y: this.player.y,
      vx: 0,
      vy: 0,
      size: this.player.radius * 1.25,
      angle: 0,
      spin: 0,
      life: 0.28,
      maxLife: 0.28,
      kind: "ring",
      fill: "ink",
    });
    this.particles.push({
      x: this.player.x,
      y: this.player.y,
      vx: 0,
      vy: 0,
      size: this.player.radius * 0.9,
      angle: 0,
      spin: 0,
      life: 0.22,
      maxLife: 0.22,
      kind: "ring",
      fill: "gold",
    });
    this.emitHud();
  }

  private hasMutator(id: string): boolean {
    return Boolean(this.spec?.mutators.includes(id as WorldSpec["mutators"][number]));
  }

  private makeInitialPlayer(): PlayerEntity {
    return {
      x: WORLD_SIZE / 2,
      y: WORLD_SIZE / 2,
      vx: 0,
      vy: 0,
      facing: -Math.PI / 2,
      radius: 22,
      hp: MAX_HP,
      maxHp: MAX_HP,
      invulnTimer: 1.2,
      dashTimer: 0,
      dashCooldown: 0,
      dashMaxCooldown: DASH_COOLDOWN,
      dashHitCount: 0,
    };
  }

  private makeInitialThreat(): ThreatEntity {
    return {
      active: false,
      x: 150,
      y: 150,
      vx: 0,
      vy: 0,
      radius: 66,
      angle: 0,
      walkPhase: 0,
      attackCooldown: 3.4,
      windupGlow: 0,
    };
  }

  private readonly handleResize = (): void => {
    this.resizeCanvas();
  };

  private resizeCanvas(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    this.viewW = Math.max(280, Math.floor(rect.width));
    this.viewH = Math.max(280, Math.floor(rect.height));

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Show ~440 logical px across portrait mobile width; balanced zoom on desktop
    const minSide = Math.min(this.viewW, this.viewH);
    this.zoom = Math.max(0.76, Math.min(1.22, minSide / 435));
  }

  private bindInputs(): void {
    window.addEventListener("keydown", (e) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      this.sound.unlock();
      if (
        ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD", "Space"].includes(
          e.code
        )
      ) {
        if (this.running && !this.finished) e.preventDefault();
      }
      if (e.code === "Space" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
        if (!e.repeat) this.triggerDash();
        return;
      }
      this.keys.add(e.code);
    });

    window.addEventListener("keyup", (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener("pointerdown", (e) => {
      this.sound.unlock();
      if (!this.running || this.finished || this.pendingFinish) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      this.canvas.setPointerCapture(e.pointerId);
      this.stickPointerId = e.pointerId;
      this.pointerDownTime = performance.now();
      this.stick = { active: true, originX: x, originY: y, curX: x, curY: y };
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.stick.active || this.stickPointerId !== e.pointerId) return;
      e.preventDefault();
      const rect = this.canvas.getBoundingClientRect();
      this.stick.curX = e.clientX - rect.left;
      this.stick.curY = e.clientY - rect.top;
    });

    const endStick = (e: PointerEvent) => {
      if (this.stickPointerId !== e.pointerId) return;
      const elapsedMs = performance.now() - this.pointerDownTime;
      const dx = this.stick.curX - this.stick.originX;
      const dy = this.stick.curY - this.stick.originY;
      const dist = Math.hypot(dx, dy);

      this.stick.active = false;
      this.stickPointerId = null;

      // One-thumb dash gestures: quick tap (<=220ms) OR brisk flick (<=280ms & >=22px)
      if (e.type === "pointerup" && this.running && !this.finished && !this.pendingFinish) {
        if (elapsedMs <= 220 && dist <= 18) {
          this.triggerDash();
        } else if (elapsedMs <= 280 && dist >= 22) {
          const fx = this.reverseActive ? -dx : dx;
          this.triggerDash(Math.atan2(dy, fx));
        }
      }
    };
    this.canvas.addEventListener("pointerup", endStick);
    this.canvas.addEventListener("pointercancel", endStick);
  }

  private getInputVector(): { x: number; y: number; len: number } {
    let x = 0;
    let y = 0;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) y -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) y += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) x += 1;

    if (x === 0 && y === 0 && this.stick.active) {
      const dx = this.stick.curX - this.stick.originX;
      const dy = this.stick.curY - this.stick.originY;
      const dist = Math.hypot(dx, dy);
      if (dist > 7) {
        const mag = Math.min(1, dist / 46);
        x = (dx / dist) * mag;
        y = (dy / dist) * mag;
      }
    } else if (x !== 0 || y !== 0) {
      const len = Math.hypot(x, y);
      x /= len;
      y /= len;
    }

    if (this.reverseActive) {
      // Spec: horizontal (left-right) inversion only
      x = -x;
    }

    return { x, y, len: Math.hypot(x, y) };
  }

  private resetWorld(spec: WorldSpec): void {
    this.player = this.makeInitialPlayer();
    this.player.radius = this.rules.playerRadius;

    this.cameraX = this.player.x;
    this.cameraY = this.player.y;
    this.hitstopTimer = 0;
    this.shakeTime = 0;
    this.shakePower = 0;
    this.hitFlash = 0;
    this.slowMoTimer = 0;
    this.pendingFinish = false;

    this.elapsed = 0;
    this.duration =
      spec.objective.type === "survive_time" || spec.objective.type === "reach_goal"
        ? spec.objective.target_value
        : 40;
    this.score = 0;
    this.combo = 0;
    this.comboTimer = 0;
    this.destroyedBuildings = 0;
    this.knockedNpcs = 0;
    this.collected = 0;
    this.finished = false;
    this.won = false;
    this.finishReason = "";
    this.rainTimer = 3.2;
    this.reverseTimer = 9.0;
    this.reverseActive = false;
    this.darkFlashAlpha = 0;
    this.darkFlashTimer = 6.5;

    this.afterimages = [];
    this.attacks = [];
    this.particles = [];
    this.popups = [];
    this.collectibles = [];
    this.pendingChains = [];

    this.buildCity();
    this.spawnNpcs();
    this.initThreat(spec);
    this.initObjective(spec);
  }

  private buildCity(): void {
    this.buildings = [];
    const blockOrigins = [48, 288, 528, 768];
    let id = 1;
    for (const bx of blockOrigins) {
      for (const by of blockOrigins) {
        const slots = [
          { dx: 6, dy: 6, w: 62, h: 58 },
          { dx: 80, dy: 10, w: 58, h: 54 },
          { dx: 10, dy: 78, w: 58, h: 60 },
          { dx: 78, dy: 76, w: 62, h: 62 },
        ];
        for (const s of slots) {
          const x = bx + s.dx;
          const y = by + s.dy;
          const cx = x + s.w / 2;
          const cy = y + s.h / 2;
          if (Math.hypot(cx - WORLD_SIZE / 2, cy - WORLD_SIZE / 2) < 115) continue;
          if (id % 6 === 0) {
            id++;
            continue;
          }
          this.buildings.push({
            id: id++,
            x,
            y,
            w: s.w,
            h: s.h,
            hp: 1,
            destroyed: false,
            hitFlash: 0,
            floors: 1 + (id % 3),
          });
        }
      }
    }
  }

  private spawnNpcs(): void {
    this.npcs = [];
    const minDist = this.hasMutator("chase") ? 200 : 120;
    for (let i = 0; i < NPC_COUNT; i++) {
      const pos = this.findOpenSpot(20, minDist);
      const a = Math.random() * Math.PI * 2;
      this.npcs.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(a) * 45,
        vy: Math.sin(a) * 45,
        radius: 16,
        phase: Math.random() * Math.PI * 2,
        wanderAngle: a,
        wanderTimer: 0.7 + Math.random() * 1.5,
        flying: false,
        flyTimer: 0,
        spin: 0,
        angle: 0,
        bounces: 0,
        dead: false,
        respawnTimer: 0,
      });
    }
  }

  private initThreat(spec: WorldSpec): void {
    const active = spec.threat.archetype !== "none";
    const corners = [
      { x: 140, y: 140 },
      { x: WORLD_SIZE - 140, y: 140 },
      { x: 140, y: WORLD_SIZE - 140 },
      { x: WORLD_SIZE - 140, y: WORLD_SIZE - 140 },
    ];
    const start = corners[Math.floor(Math.random() * corners.length)];
    this.threat = {
      active,
      x: start.x,
      y: start.y,
      vx: 0,
      vy: 0,
      radius: spec.threat.archetype === "kaiju" ? 66 : 58,
      angle: Math.atan2(this.player.y - start.y, this.player.x - start.x),
      walkPhase: 0,
      attackCooldown: 3.4,
      windupGlow: 0,
    };
  }

  private initObjective(spec: WorldSpec): void {
    if (spec.objective.type === "reach_goal") {
      const corners = [
        { x: 120, y: 120 },
        { x: WORLD_SIZE - 120, y: 120 },
        { x: 120, y: WORLD_SIZE - 120 },
        { x: WORLD_SIZE - 120, y: WORLD_SIZE - 120 },
      ];
      corners.sort(
        (a, b) =>
          Math.hypot(b.x - this.threat.x, b.y - this.threat.y) -
          Math.hypot(a.x - this.threat.x, a.y - this.threat.y)
      );
      this.goalX = corners[0].x;
      this.goalY = corners[0].y;
    } else if (spec.objective.type === "collect_items") {
      const n = Math.min(4, spec.objective.target_value);
      for (let i = 0; i < n; i++) {
        this.spawnCollectible();
      }
    }
  }

  private spawnCollectible(): void {
    const pos = this.findOpenSpot(24, 110);
    this.collectibles.push({ x: pos.x, y: pos.y, pulse: Math.random() * Math.PI * 2 });
  }

  private findOpenSpot(margin: number, minPlayerDist: number): { x: number; y: number } {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = 44 + Math.random() * (WORLD_SIZE - 88);
      const y = 44 + Math.random() * (WORLD_SIZE - 88);
      if (Math.hypot(x - this.player.x, y - this.player.y) < minPlayerDist) continue;
      let blocked = false;
      for (const b of this.buildings) {
        if (b.destroyed) continue;
        if (x + margin > b.x && x - margin < b.x + b.w && y + margin > b.y && y - margin < b.y + b.h) {
          blocked = true;
          break;
        }
      }
      if (!blocked) return { x, y };
    }
    return { x: 240, y: 240 };
  }

  private getCurrentPhase(): GamePhase {
    if (this.pendingFinish || this.finished) return "finish";
    if (this.elapsed < 8) return "intro";
    if (this.elapsed < 25) return "mid";
    return "rush";
  }

  private getPhaseLabel(phase: GamePhase): string {
    if (phase === "intro") return "第一報";
    if (phase === "mid") return "拡大中";
    if (phase === "rush") return "最終局面";
    return "決着";
  }

  private readonly loop = (now: number): void => {
    if (!this.running) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.spec) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
        this.updateShake(rawDt);
      } else if (this.pendingFinish) {
        // Dramatic slow-motion ending
        const slowDt = rawDt * 0.18;
        this.slowMoTimer -= rawDt;
        this.updateParticles(slowDt);
        this.updatePopups(slowDt);
        this.updateNpcs(slowDt);
        this.updateShake(rawDt);
        if (this.slowMoTimer <= 0) {
          this.pendingFinish = false;
          this.finished = true;
          this.emitHud();
        }
      } else if (!this.finished) {
        this.update(rawDt, this.spec);
      } else {
        this.updateParticles(rawDt);
        this.updatePopups(rawDt);
      }

      this.draw(this.spec);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number, spec: WorldSpec): void {
    const simDt = dt * this.rules.simSpeedFactor;

    this.elapsed += dt;
    this.score += dt * 15;
    if (this.player.invulnTimer > 0) this.player.invulnTimer = Math.max(0, this.player.invulnTimer - dt);
    if (this.player.dashCooldown > 0) this.player.dashCooldown = Math.max(0, this.player.dashCooldown - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 3.5);
    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 0;
    }

    this.updateShake(dt);
    this.sound.setBgmScene(this.getCurrentPhase() === "rush" ? "rush" : "game");
    this.updateMutatorTimers(dt);
    this.updatePlayer(simDt);
    this.updatePendingChains(dt);
    this.updateNpcs(simDt);
    this.updateThreat(simDt, spec);
    this.updateAttacks(simDt);
    this.updateObjective(dt, spec);
    this.updateParticles(simDt);
    this.updatePopups(dt);
    this.updateCamera(dt);

    for (const b of this.buildings) {
      if (b.hitFlash > 0) b.hitFlash = Math.max(0, b.hitFlash - dt * 6);
    }

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06 || this.pendingFinish) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateShake(dt: number): void {
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }
  }

  private triggerShake(duration: number, power: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakePower = Math.max(this.shakePower, power);
  }

  private triggerHitstop(seconds: number): void {
    this.hitstopTimer = Math.max(this.hitstopTimer, seconds);
  }

  private updateMutatorTimers(dt: number): void {
    if (this.hasMutator("rain_of_stuff") && this.elapsed > 4) {
      this.rainTimer -= dt;
      if (this.rainTimer <= 0) {
        const phase = this.getCurrentPhase();
        this.rainTimer = phase === "rush" ? 1.55 : 2.35;
        this.spawnFallingDebris(phase === "rush" ? 3 : 2);
      }
    }

    if (this.hasMutator("reverse_controls") && this.elapsed > 6) {
      this.reverseTimer -= dt;
      if (this.reverseTimer <= 0) {
        this.reverseActive = !this.reverseActive;
        this.reverseTimer = this.reverseActive ? 3.5 : 8.5;
        if (this.reverseActive) {
          this.sound.playTelegraph();
          this.addPopup(this.player.x, this.player.y - 34, "左右反転!", undefined, true);
        }
      }
    }

    if (this.rules.dark) {
      if (this.darkFlashAlpha > 0) {
        this.darkFlashAlpha = Math.max(0, this.darkFlashAlpha - dt * 2.4);
      }
      this.darkFlashTimer -= dt;
      if (this.darkFlashTimer <= 0) {
        this.darkFlashAlpha = 1;
        this.darkFlashTimer = 6 + Math.random() * 3.5;
      }
    }
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    const r = this.rules;
    const input = this.getInputVector();
    const dashing = p.dashTimer > 0;

    if (dashing) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      this.afterimageAccum += dt;
      if (this.afterimageAccum >= 0.032) {
        this.afterimageAccum = 0;
        this.afterimages.push({
          x: p.x,
          y: p.y,
          facing: p.facing,
          radius: p.radius,
          life: 0.18,
          maxLife: 0.18,
        });
      }
      if (input.len > 0.2) {
        p.vx += input.x * 480 * dt;
        p.vy += input.y * 480 * dt;
      }
      const dashDrag = Math.pow(r.dashDrag, dt * 60);
      p.vx *= dashDrag;
      p.vy *= dashDrag;
    } else {
      p.vx += input.x * r.playerAccel * dt;
      p.vy += input.y * r.playerAccel * dt;

      const damp = Math.pow(r.playerFriction, dt * 60);
      p.vx *= damp;
      p.vy *= damp;

      const speed = Math.hypot(p.vx, p.vy);
      if (speed > r.playerMaxSpeed) {
        p.vx = (p.vx / speed) * r.playerMaxSpeed;
        p.vy = (p.vy / speed) * r.playerMaxSpeed;
      }
    }

    const curSpeed = Math.hypot(p.vx, p.vy);
    if (curSpeed > 22) {
      const targetAngle = Math.atan2(p.vy, p.vx);
      const diff = normalizeAngle(targetAngle - p.facing);
      p.facing += diff * Math.min(1, dt * (r.iceFloor ? 8 : 14));
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    const bounce = r.wallBounce;
    if (p.x < p.radius + 4) {
      p.x = p.radius + 4;
      p.vx = Math.abs(p.vx) * bounce;
    } else if (p.x > WORLD_SIZE - p.radius - 4) {
      p.x = WORLD_SIZE - p.radius - 4;
      p.vx = -Math.abs(p.vx) * bounce;
    }
    if (p.y < p.radius + 4) {
      p.y = p.radius + 4;
      p.vy = Math.abs(p.vy) * bounce;
    } else if (p.y > WORLD_SIZE - p.radius - 4) {
      p.y = WORLD_SIZE - p.radius - 4;
      p.vy = -Math.abs(p.vy) * bounce;
    }

    // Building collisions: normal = slide/bump; DASHING = SMASH!
    for (const b of this.buildings) {
      if (b.destroyed) continue;
      const hitRadius = dashing ? p.radius + r.dashSmashRadiusBonus : p.radius;
      const res = resolveCircleRect(p.x, p.y, hitRadius, b);
      if (!res) continue;

      if (dashing) {
        this.smashBuilding(b, true, 1);
        p.vx *= 0.88;
        p.vy *= 0.88;
      } else {
        p.x += res.nx * res.overlap;
        p.y += res.ny * res.overlap;
        const dot = p.vx * res.nx + p.vy * res.ny;
        if (dot < 0) {
          p.vx -= (1 + bounce) * dot * res.nx;
          p.vy -= (1 + bounce) * dot * res.ny;
        }
      }
    }

    // Update dash afterimages
    const nextImgs: DashAfterimage[] = [];
    for (const img of this.afterimages) {
      img.life -= dt;
      if (img.life > 0) nextImgs.push(img);
    }
    this.afterimages = nextImgs;
  }

  private smashBuilding(b: BuildingBlock, byPlayer: boolean, chainDepth: number): void {
    if (b.destroyed) return;
    b.destroyed = true;
    // Only player dash & chain collapses count toward player destruction objectives/stats
    if (byPlayer) {
      this.destroyedBuildings++;
    }

    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;

    if (byPlayer) {
      this.combo++;
      this.comboTimer = 2.0;
      const mult = Math.min(5, 1 + Math.floor((this.combo - 1) / 2));
      const pts = 120 * mult;
      this.score += pts;
      this.sound.playSmash(chainDepth);
      this.triggerHitstop(chainDepth === 1 ? 0.042 : 0.025);
      this.triggerShake(0.16, chainDepth === 1 ? 8 : 5.5);
      this.addPopup(
        cx,
        cy - 10,
        `+${pts}`,
        chainDepth > 1 ? `連鎖 ${chainDepth}!` : this.combo >= 3 ? `${this.combo} 連続!` : undefined,
        chainDepth > 1 || this.combo >= 3
      );

      // Chain collapse if fragile_city mutator active (capped at depth 4)
      if (this.hasMutator("fragile_city") && chainDepth < 4) {
        for (const other of this.buildings) {
          if (other.destroyed || other.id === b.id) continue;
          const dist = Math.hypot(other.x + other.w / 2 - cx, other.y + other.h / 2 - cy);
          if (dist < 102) {
            this.pendingChains.push({
              buildingId: other.id,
              delay: 0.085,
              depth: chainDepth + 1,
            });
          }
        }
      }
    } else {
      this.triggerShake(0.1, 4);
    }

    // Spawn flying print-styled debris chunks
    const lowG = this.hasMutator("low_gravity");
    const count = byPlayer ? 10 : 6;
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (90 + Math.random() * 210) * (lowG ? 1.35 : 1);
      this.particles.push({
        x: cx + (Math.random() - 0.5) * b.w * 0.5,
        y: cy + (Math.random() - 0.5) * b.h * 0.5,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 7 + Math.random() * 9,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 14,
        life: (0.45 + Math.random() * 0.35) * (lowG ? 1.5 : 1),
        maxLife: 0.85 * (lowG ? 1.5 : 1),
        kind: "chunk",
        fill: i % 4 === 0 ? "gold" : i % 3 === 0 ? "ink" : "paper",
      });
    }
    this.particles.push({
      x: cx,
      y: cy,
      vx: 0,
      vy: 0,
      size: 28,
      angle: 0,
      spin: 0,
      life: 0.25,
      maxLife: 0.25,
      kind: "ring",
      fill: byPlayer ? "gold" : "ink",
    });
  }

  private updatePendingChains(dt: number): void {
    if (this.pendingChains.length === 0) return;
    const remain: typeof this.pendingChains = [];
    for (const c of this.pendingChains) {
      c.delay -= dt;
      if (c.delay <= 0) {
        const target = this.buildings.find((b) => b.id === c.buildingId);
        if (target && !target.destroyed) {
          this.smashBuilding(target, true, c.depth);
        }
      } else {
        remain.push(c);
      }
    }
    this.pendingChains = remain;
  }

  private updateNpcs(dt: number): void {
    const isPanic = this.rules.panic;
    const isChase = this.rules.chase;
    const isWorship = this.rules.worship;
    const isMagnet = this.rules.magnet;
    const dashing = this.player.dashTimer > 0;

    for (const npc of this.npcs) {
      if (npc.dead) {
        npc.respawnTimer -= dt;
        if (npc.respawnTimer <= 0) {
          const spot = this.findOpenSpot(20, 220);
          npc.x = spot.x;
          npc.y = spot.y;
          npc.vx = 0;
          npc.vy = 0;
          npc.flying = false;
          npc.dead = false;
          npc.bounces = 0;
        }
        continue;
      }

      if (npc.flying) {
        npc.flyTimer -= dt;
        npc.angle += npc.spin * dt;
        npc.x += npc.vx * dt;
        npc.y += npc.vy * dt;
        const drag = Math.pow(this.rules.npcFlyDrag, dt * 60);
        npc.vx *= drag;
        npc.vy *= drag;

        let bounced = false;
        if (npc.x < npc.radius || npc.x > WORLD_SIZE - npc.radius) {
          npc.x = Math.max(npc.radius, Math.min(WORLD_SIZE - npc.radius, npc.x));
          npc.vx = -npc.vx * 0.85;
          bounced = true;
        }
        if (npc.y < npc.radius || npc.y > WORLD_SIZE - npc.radius) {
          npc.y = Math.max(npc.radius, Math.min(WORLD_SIZE - npc.radius, npc.y));
          npc.vy = -npc.vy * 0.85;
          bounced = true;
        }
        for (const b of this.buildings) {
          if (b.destroyed) continue;
          const res = resolveCircleRect(npc.x, npc.y, npc.radius, b);
          if (res) {
            npc.x += res.nx * res.overlap;
            npc.y += res.ny * res.overlap;
            const dot = npc.vx * res.nx + npc.vy * res.ny;
            if (dot < 0) {
              npc.vx -= 1.85 * dot * res.nx;
              npc.vy -= 1.85 * dot * res.ny;
              bounced = true;
            }
          }
        }
        if (bounced) {
          npc.bounces++;
          this.spawnSparkBurst(npc.x, npc.y, "ink", 4);
        }

        if (npc.flyTimer <= 0 || npc.bounces >= this.rules.npcMaxBounces) {
          npc.dead = true;
          npc.respawnTimer = 2.4;
          this.spawnSparkBurst(npc.x, npc.y, "gold", 7);
          this.particles.push({
            x: npc.x,
            y: npc.y,
            vx: 0,
            vy: 0,
            size: 20,
            angle: 0,
            spin: 0,
            life: 0.22,
            maxLife: 0.22,
            kind: "ring",
            fill: "accent",
          });
        }
        continue;
      }

      npc.phase += dt * 7;
      npc.wanderTimer -= dt;
      if (npc.wanderTimer <= 0) {
        npc.wanderAngle = Math.random() * Math.PI * 2;
        npc.wanderTimer = 0.7 + Math.random() * 1.4;
      }

      const baseSpeed = 125;
      if (isChase) {
        const dx = this.player.x - npc.x;
        const dy = this.player.y - npc.y;
        const dist = Math.hypot(dx, dy) || 1;
        npc.vx += (dx / dist) * baseSpeed * 3.4 * dt;
        npc.vy += (dy / dist) * baseSpeed * 3.4 * dt;
      } else if (isWorship) {
        const dx = this.player.x - npc.x;
        const dy = this.player.y - npc.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist > 64) {
          npc.vx += (dx / dist) * baseSpeed * 3.8 * dt;
          npc.vy += (dy / dist) * baseSpeed * 3.8 * dt;
        } else {
          npc.vx += (-dy / dist) * baseSpeed * 2.5 * dt;
          npc.vy += (dx / dist) * baseSpeed * 2.5 * dt;
        }
      } else if (isPanic && this.threat.active) {
        const dx = npc.x - this.threat.x;
        const dy = npc.y - this.threat.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 360) {
          npc.vx += (dx / dist) * baseSpeed * 4.2 * dt;
          npc.vy += (dy / dist) * baseSpeed * 4.2 * dt;
        } else {
          npc.vx += Math.cos(npc.wanderAngle) * baseSpeed * 2.2 * dt;
          npc.vy += Math.sin(npc.wanderAngle) * baseSpeed * 2.2 * dt;
        }
      } else {
        npc.vx += Math.cos(npc.wanderAngle) * baseSpeed * 2.2 * dt;
        npc.vy += Math.sin(npc.wanderAngle) * baseSpeed * 2.2 * dt;
      }

      if (isMagnet) {
        const dx = this.player.x - npc.x;
        const dy = this.player.y - npc.y;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 280) {
          npc.vx += (dx / dist) * 460 * dt;
          npc.vy += (dy / dist) * 460 * dt;
        }
      }

      const damp = Math.pow(0.9, dt * 60);
      npc.vx *= damp;
      npc.vy *= damp;
      const spd = Math.hypot(npc.vx, npc.vy);
      if (spd > 190) {
        npc.vx = (npc.vx / spd) * 190;
        npc.vy = (npc.vy / spd) * 190;
      }

      npc.x += npc.vx * dt;
      npc.y += npc.vy * dt;
      npc.x = Math.max(npc.radius, Math.min(WORLD_SIZE - npc.radius, npc.x));
      npc.y = Math.max(npc.radius, Math.min(WORLD_SIZE - npc.radius, npc.y));

      for (const b of this.buildings) {
        if (b.destroyed) continue;
        const res = resolveCircleRect(npc.x, npc.y, npc.radius, b);
        if (res) {
          npc.x += res.nx * res.overlap;
          npc.y += res.ny * res.overlap;
        }
      }

      // Player-NPC collision
      const dx = npc.x - this.player.x;
      const dy = npc.y - this.player.y;
      const dist = Math.hypot(dx, dy);
      const minD = npc.radius + this.player.radius + (dashing ? 8 : 0);
      if (dist > 0.01 && dist < minD) {
        const nx = dx / dist;
        const ny = dy / dist;
        if (dashing) {
          // Send NPC spinning & flying!
          npc.flying = true;
          npc.flyTimer = this.rules.npcFlyDuration;
          npc.bounces = 0;
          npc.spin = (Math.random() > 0.5 ? 1 : -1) * 18;
          const launch = this.rules.npcLaunchSpeed;
          npc.vx = nx * launch + this.player.vx * 0.25;
          npc.vy = ny * launch + this.player.vy * 0.25;

          this.knockedNpcs++;
          this.player.dashHitCount++;
          this.combo++;
          this.comboTimer = 2.2;
          const pts = (isPanic ? 140 : 100) * Math.min(5, this.combo);
          this.score += pts;

          this.sound.playCombo(this.combo);
          this.triggerShake(0.1, 5);
          if (this.player.dashHitCount >= 2) {
            this.triggerHitstop(0.032);
          }
          this.spawnSparkBurst(npc.x, npc.y, "gold", 6);
          this.addPopup(
            npc.x,
            npc.y - 16,
            `+${pts}`,
            this.player.dashHitCount >= 2 ? `${this.player.dashHitCount}体同時!` : this.combo >= 3 ? `${this.combo}コンボ!` : undefined,
            this.player.dashHitCount >= 2 || this.combo >= 3
          );
        } else if (isChase) {
          this.damagePlayer(1, "群衆に囲まれた！");
          npc.vx = nx * 240;
          npc.vy = ny * 240;
        } else {
          // Gentle bump
          const push = (minD - dist) * 0.5;
          npc.x += nx * push;
          npc.y += ny * push;
          npc.vx += nx * 160;
          npc.vy += ny * 160;
        }
      }
    }
  }

  private updateThreat(dt: number, spec: WorldSpec): void {
    if (!this.threat.active) return;
    const t = this.threat;
    const phase = this.getCurrentPhase();

    const dx = this.player.x - t.x;
    const dy = this.player.y - t.y;
    const dist = Math.hypot(dx, dy) || 1;
    const activeBeam = this.attacks.find((a) => a.kind === "heat_beam");

    if (activeBeam) {
      // Plant feet while charging & firing heat beam so threat never overlaps its own beam
      t.vx = 0;
      t.vy = 0;
      t.angle = activeBeam.angle;
    } else {
      const desired = Math.atan2(dy, dx);
      t.angle += normalizeAngle(desired - t.angle) * Math.min(1, dt * 3.5);

      const baseSpeed = phase === "intro" ? 72 : phase === "mid" ? 105 : 132;
      t.vx = (dx / dist) * baseSpeed;
      t.vy = (dy / dist) * baseSpeed;
      t.x = Math.max(t.radius, Math.min(WORLD_SIZE - t.radius, t.x + t.vx * dt));
      t.y = Math.max(t.radius, Math.min(WORLD_SIZE - t.radius, t.y + t.vy * dt));

      const prevStep = Math.floor(t.walkPhase / Math.PI);
      t.walkPhase += dt * (phase === "rush" ? 4.8 : 3.2);
      if (Math.floor(t.walkPhase / Math.PI) !== prevStep) {
        if (dist < 380) {
          this.triggerShake(0.11, 3.2);
        }
      }
    }

    if (t.windupGlow > 0) {
      t.windupGlow = Math.max(0, t.windupGlow - dt);
    }

    // Threat crushes buildings in its path
    for (const b of this.buildings) {
      if (b.destroyed) continue;
      if (resolveCircleRect(t.x, t.y, t.radius * 0.85, b)) {
        this.smashBuilding(b, false, 1);
      }
    }

    // Black hole applies continuous pull across nearby area
    if (spec.threat.archetype === "black_hole") {
      if (dist < 420) {
        const pull = (1 - dist / 420) * 520;
        this.player.vx -= (dx / dist) * pull * dt;
        this.player.vy -= (dy / dist) * pull * dt;
      }
      for (const npc of this.npcs) {
        if (npc.dead) continue;
        const ndx = t.x - npc.x;
        const ndy = t.y - npc.y;
        const nd = Math.hypot(ndx, ndy) || 1;
        if (nd < 420) {
          npc.vx += (ndx / nd) * 460 * dt;
          npc.vy += (ndy / nd) * 460 * dt;
        }
      }
    }

    // Direct contact check (only hurts if player runs right into threat core; gives pushback)
    if (dist < t.radius * 0.72 + this.player.radius) {
      const nx = (this.player.x - t.x) / dist;
      const ny = (this.player.y - t.y) / dist;
      this.player.vx = nx * 420;
      this.player.vy = ny * 420;
      this.damagePlayer(1, `${spec.threat.name || "脅威"}に弾き飛ばされた！`);
    }

    // Schedule telegraphed attacks according to pacing curve
    if (spec.threat.attack_type !== "none") {
      t.attackCooldown -= dt;
      if (t.attackCooldown <= 0) {
        this.fireThreatPattern(spec, phase);
        t.attackCooldown = phase === "intro" ? 4.1 : phase === "mid" ? 2.75 : 1.9;
      }
    }
  }

  private fireThreatPattern(spec: WorldSpec, phase: GamePhase): void {
    const t = this.threat;
    const primary = spec.threat.attack_type;
    if (primary === "none") return;

    // Mix attacks in mid/rush so gameplay stays dynamic & readable
    let chosen: TelegraphAttack["kind"] = primary;
    if (phase === "mid" && Math.random() < 0.35) {
      chosen = primary === "heat_beam" ? "shockwave" : primary;
    } else if (phase === "rush") {
      const r = Math.random();
      if (r < 0.45) chosen = primary;
      else if (r < 0.75) chosen = primary === "heat_beam" ? "shockwave" : "heat_beam";
      else chosen = "falling_debris";
    }

    t.windupGlow = 0.75;
    this.sound.playTelegraph();

    if (chosen === "heat_beam") {
      const aimAngle = Math.atan2(this.player.y - t.y, this.player.x - t.x);
      t.angle = aimAngle;
      const beamAngles =
        phase === "rush" && Math.random() < 0.45
          ? [aimAngle - 0.28, aimAngle + 0.28]
          : [aimAngle];

      for (const ang of beamAngles) {
        const muzzleDist = t.radius * 0.94;
        this.attacks.push({
          kind: "heat_beam",
          x: t.x + Math.cos(ang) * muzzleDist,
          y: t.y + Math.sin(ang) * muzzleDist,
          angle: ang,
          radius: 0,
          maxRadius: 960,
          beamWidth: phase === "rush" ? 30 : 26,
          age: 0,
          telegraph: 0.72,
          duration: 0.65,
          fired: false,
        });
      }
    } else if (chosen === "shockwave") {
      const waves = phase === "rush" ? 2 : 1;
      for (let w = 0; w < waves; w++) {
        this.attacks.push({
          kind: "shockwave",
          x: t.x,
          y: t.y,
          angle: 0,
          radius: t.radius * 0.7,
          maxRadius: phase === "rush" ? 280 : 235,
          beamWidth: 0,
          age: -w * 0.36,
          telegraph: 0.68,
          duration: 0.7,
          fired: false,
        });
      }
    } else if (chosen === "falling_debris") {
      this.spawnFallingDebris(phase === "rush" ? 4 : 3, phase === "rush" && Math.random() < 0.5);
    } else if (chosen === "vortex") {
      this.attacks.push({
        kind: "vortex",
        x: t.x,
        y: t.y,
        angle: 0,
        radius: 260,
        maxRadius: 270,
        beamWidth: 0,
        age: 0,
        telegraph: 0.6,
        duration: 2.0,
        fired: false,
      });
    }
  }

  private spawnFallingDebris(count: number, lineBarrage = false): void {
    this.sound.playTelegraph();
    const baseAngle = this.player.facing;
    for (let i = 0; i < count; i++) {
      let tx: number;
      let ty: number;
      if (lineBarrage) {
        const step = (i - (count - 1) / 2) * 86;
        tx = clamp(this.player.x + Math.cos(baseAngle) * 70 + Math.cos(baseAngle + Math.PI / 2) * step, 65, WORLD_SIZE - 65);
        ty = clamp(this.player.y + Math.sin(baseAngle) * 70 + Math.sin(baseAngle + Math.PI / 2) * step, 65, WORLD_SIZE - 65);
      } else {
        tx =
          i === 0
            ? clamp(this.player.x + this.player.vx * 0.35, 65, WORLD_SIZE - 65)
            : clamp(this.player.x + (Math.random() - 0.5) * 320, 65, WORLD_SIZE - 65);
        ty =
          i === 0
            ? clamp(this.player.y + this.player.vy * 0.35, 65, WORLD_SIZE - 65)
            : clamp(this.player.y + (Math.random() - 0.5) * 320, 65, WORLD_SIZE - 65);
      }

      this.attacks.push({
        kind: "falling_debris",
        x: tx,
        y: ty,
        angle: 0,
        radius: 52,
        maxRadius: 52,
        beamWidth: 0,
        age: -i * 0.14,
        telegraph: 0.72,
        duration: 0.32,
        fired: false,
      });
    }
  }

  private updateAttacks(dt: number): void {
    const next: TelegraphAttack[] = [];
    for (const a of this.attacks) {
      a.age += dt;
      if (a.age < 0) {
        next.push(a);
        continue;
      }

      if (a.kind === "vortex" && this.threat.active) {
        a.x = this.threat.x;
        a.y = this.threat.y;
      }

      const activeAge = a.age - a.telegraph;
      if (activeAge >= 0 && activeAge <= a.duration) {
        if (!a.fired) {
          a.fired = true;
          this.sound.playAttackFire();
          this.triggerShake(0.24, a.kind === "heat_beam" ? 9 : 7);
        }

        if (a.kind === "heat_beam") {
          const cos = Math.cos(a.angle);
          const sin = Math.sin(a.angle);
          const rx = this.player.x - a.x;
          const ry = this.player.y - a.y;
          const proj = rx * cos + ry * sin;
          if (proj > 0 && proj < a.maxRadius) {
            const perp = Math.abs(-rx * sin + ry * cos);
            if (perp < a.beamWidth * 0.8 + this.player.radius * 0.75) {
              this.damagePlayer(1, "熱線の直撃を受けた！");
            }
          }
          for (const b of this.buildings) {
            if (b.destroyed) continue;
            const bx = b.x + b.w / 2 - a.x;
            const by = b.y + b.h / 2 - a.y;
            const pb = bx * cos + by * sin;
            if (pb > 0 && pb < a.maxRadius && Math.abs(-bx * sin + by * cos) < a.beamWidth + 24) {
              this.smashBuilding(b, false, 1);
            }
          }
        } else if (a.kind === "shockwave") {
          const startR = this.threat.radius * 0.7;
          a.radius = startR + (a.maxRadius - startR) * (activeAge / a.duration);
          const d = Math.hypot(this.player.x - a.x, this.player.y - a.y);
          if (Math.abs(d - a.radius) < 16 + this.player.radius * 0.6) {
            const nx = (this.player.x - a.x) / (d || 1);
            const ny = (this.player.y - a.y) / (d || 1);
            this.player.vx += nx * 380;
            this.player.vy += ny * 380;
            this.damagePlayer(1, "衝撃波に吹き飛ばされた！");
          }
          for (const b of this.buildings) {
            if (b.destroyed) continue;
            if (Math.hypot(b.x + b.w / 2 - a.x, b.y + b.h / 2 - a.y) < a.radius) {
              this.smashBuilding(b, false, 1);
            }
          }
        } else if (a.kind === "falling_debris") {
          if (activeAge < 0.08) {
            const d = Math.hypot(this.player.x - a.x, this.player.y - a.y);
            if (d < a.radius + this.player.radius * 0.5) {
              this.damagePlayer(1, "落下物に直撃した！");
            }
            for (const b of this.buildings) {
              if (b.destroyed) continue;
              if (Math.hypot(b.x + b.w / 2 - a.x, b.y + b.h / 2 - a.y) < a.radius + 20) {
                this.smashBuilding(b, false, 1);
              }
            }
          }
        } else if (a.kind === "vortex") {
          const dx = a.x - this.player.x;
          const dy = a.y - this.player.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < a.maxRadius) {
            const pull = (1 - d / a.maxRadius) * 680;
            this.player.vx += (dx / d) * pull * dt;
            this.player.vy += (dy / d) * pull * dt;
          }
        }
      }

      if (a.age < a.telegraph + a.duration) {
        next.push(a);
      }
    }
    this.attacks = next;
  }

  private updateObjective(dt: number, spec: WorldSpec): void {
    const obj = spec.objective;

    if (obj.type === "survive_time") {
      if (this.elapsed >= obj.target_value) {
        this.beginFinish(true, `${obj.target_value}秒間、街で生き抜いた！`);
      }
    } else if (obj.type === "destroy_blocks") {
      if (this.destroyedBuildings >= obj.target_value) {
        this.beginFinish(true, `自らの突進で${obj.target_value}棟を粉砕！`);
      } else if (this.elapsed >= this.duration) {
        this.beginFinish(false, "制限時間内に目標棟数へ届かなかった");
      } else {
        // Ensure enemy destruction never soft-locks the player's destroy objective
        const standing = this.buildings.filter((b) => !b.destroyed).length;
        const needed = obj.target_value - this.destroyedBuildings;
        if (standing < needed + 4) {
          for (const b of this.buildings) {
            if (!b.destroyed) continue;
            const cx = b.x + b.w / 2;
            const cy = b.y + b.h / 2;
            const farFromPlayer = Math.hypot(cx - this.player.x, cy - this.player.y) > 220;
            const farFromThreat = !this.threat.active || Math.hypot(cx - this.threat.x, cy - this.threat.y) > 180;
            if (farFromPlayer && farFromThreat) {
              b.destroyed = false;
              b.hitFlash = 0.6;
              break;
            }
          }
        }
      }
    } else if (obj.type === "reach_goal") {
      if (Math.hypot(this.player.x - this.goalX, this.player.y - this.goalY) < 36 + this.player.radius) {
        this.score += Math.round((this.duration - this.elapsed) * 50);
        this.beginFinish(true, "無事に避難地点へ到達した！");
      } else if (this.elapsed >= this.duration) {
        this.beginFinish(false, "時間切れで避難できなかった");
      }
    } else if (obj.type === "collect_items") {
      const remain: CollectibleItem[] = [];
      for (const item of this.collectibles) {
        item.pulse += dt * 6;
        if (this.rules.magnet) {
          const dx = this.player.x - item.x;
          const dy = this.player.y - item.y;
          const d = Math.hypot(dx, dy) || 1;
          if (d < 210) {
            item.x += (dx / d) * 140 * dt;
            item.y += (dy / d) * 140 * dt;
          }
        }
        if (Math.hypot(this.player.x - item.x, this.player.y - item.y) < 20 + this.player.radius) {
          this.collected++;
          this.score += 220;
          this.sound.playCombo(Math.min(8, this.collected + 1));
          this.spawnSparkBurst(item.x, item.y, "gold", 10);
          this.addPopup(item.x, item.y - 16, "+220", "スクープ!", true);
        } else {
          remain.push(item);
        }
      }
      this.collectibles = remain;

      if (this.collected >= obj.target_value) {
        this.beginFinish(true, `全${obj.target_value}個のスクープを回収！`);
      } else if (this.elapsed >= this.duration) {
        this.beginFinish(false, "制限時間内に回収しきれなかった");
      } else {
        const needed = obj.target_value - this.collected;
        while (this.collectibles.length < Math.min(4, needed)) {
          this.spawnCollectible();
        }
      }
    }
  }

  private damagePlayer(amount: number, reason: string): void {
    if (this.player.invulnTimer > 0 || this.pendingFinish || this.finished) return;
    this.player.hp = Math.max(0, this.player.hp - amount);
    this.player.invulnTimer = 1.5;
    this.hitFlash = 1;
    this.combo = 0;
    this.sound.playHurt();
    this.triggerHitstop(0.065); // ~4 frames hitstop on hurt
    this.triggerShake(0.32, 12);
    this.spawnSparkBurst(this.player.x, this.player.y, "accent", 14);
    this.addPopup(this.player.x, this.player.y - 24, "被弾!", undefined, true);

    if (this.player.hp <= 0) {
      this.beginFinish(false, reason);
    }
    this.emitHud();
  }

  private beginFinish(won: boolean, reason: string): void {
    if (this.pendingFinish || this.finished) return;
    this.pendingFinish = true;
    this.slowMoTimer = 0.85;
    this.won = won;
    this.finishReason = reason;
    this.sound.stopBgm();
    if (won) {
      this.score += 600 + this.player.hp * 250;
      this.sound.playWin();
      this.spawnSparkBurst(this.player.x, this.player.y, "gold", 18);
    } else {
      this.sound.playLose();
    }
    this.emitHud();
  }

  private spawnSparkBurst(
    x: number,
    y: number,
    fill: DebrisParticle["fill"],
    count: number
  ): void {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.4;
      const spd = 90 + Math.random() * 190;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 6 + Math.random() * 6,
        angle: a,
        spin: 0,
        life: 0.28 + Math.random() * 0.22,
        maxLife: 0.5,
        kind: i % 2 === 0 ? "spark" : "dust",
        fill,
      });
    }
  }

  private addPopup(
    x: number,
    y: number,
    text: string,
    subText?: string,
    emphasize = false
  ): void {
    this.popups.push({
      x,
      y,
      vy: -54,
      text,
      subText,
      life: emphasize ? 0.95 : 0.72,
      maxLife: emphasize ? 0.95 : 0.72,
      emphasize,
    });
  }

  private updateParticles(dt: number): void {
    const next: DebrisParticle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.angle += p.spin * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      next.push(p);
    }
    this.particles = next;
  }

  private updatePopups(dt: number): void {
    const next: FloatingPopup[] = [];
    for (const pop of this.popups) {
      pop.life -= dt;
      if (pop.life <= 0) continue;
      pop.y += pop.vy * dt;
      pop.vy *= 0.94;
      next.push(pop);
    }
    this.popups = next;
  }

  private updateCamera(dt: number): void {
    // Follow player with gentle velocity lookahead, clamped softly near map edges
    const targetX = this.player.x + this.player.vx * 0.12;
    const targetY = this.player.y + this.player.vy * 0.12;
    const lerp = Math.min(1, dt * 7.5);
    this.cameraX += (targetX - this.cameraX) * lerp;
    this.cameraY += (targetY - this.cameraY) * lerp;

    const halfViewW = (this.viewW / 2) / this.zoom;
    const halfViewH = (this.viewH / 2) / this.zoom;
    if (halfViewW < WORLD_SIZE / 2) {
      this.cameraX = clamp(this.cameraX, halfViewW - 24, WORLD_SIZE - halfViewW + 24);
    } else {
      this.cameraX = WORLD_SIZE / 2;
    }
    if (halfViewH < WORLD_SIZE / 2) {
      this.cameraY = clamp(this.cameraY, halfViewH - 24, WORLD_SIZE - halfViewH + 24);
    } else {
      this.cameraY = WORLD_SIZE / 2;
    }
  }

  private emitHud(): void {
    if (!this.spec) return;
    const obj = this.spec.objective;
    const phase = this.getCurrentPhase();
    let progressText = "";
    let metricText = "";

    if (obj.type === "survive_time" || obj.type === "reach_goal") {
      const rem = Math.max(0, this.duration - this.elapsed);
      progressText = `${rem.toFixed(1)}秒`;
      metricText = `${this.elapsed.toFixed(1)}秒`;
    } else if (obj.type === "destroy_blocks") {
      progressText = `${this.destroyedBuildings}/${obj.target_value}棟`;
      metricText = `${this.destroyedBuildings}棟破壊`;
    } else {
      progressText = `${this.collected}/${obj.target_value}`;
      metricText = `${this.collected}/${obj.target_value}回収`;
    }

    this.onHudUpdate({
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      score: Math.round(this.score),
      combo: this.combo,
      elapsed: this.elapsed,
      duration: this.duration,
      phase,
      phaseLabel: this.getPhaseLabel(phase),
      progressText,
      metricText,
      dashCooldownRatio: Math.min(1, Math.max(0, this.player.dashCooldown / this.player.dashMaxCooldown)),
      destroyedBuildings: this.destroyedBuildings,
      knockedNpcs: this.knockedNpcs,
      finished: this.finished,
      won: this.won,
      finishReason: this.finishReason,
      reverseActive: this.reverseActive,
    });
  }

  private draw(spec: WorldSpec): void {
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTime > 0) {
      const mag = this.shakePower * Math.min(1, this.shakeTime / 0.25);
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }

    const input = this.getInputVector();
    renderGame(this.ctx, this.viewW, this.viewH, {
      worldSize: WORLD_SIZE,
      spec,
      palette: this.palette,
      patterns: this.patterns,
      cameraX: this.cameraX,
      cameraY: this.cameraY,
      zoom: this.zoom,
      shakeX,
      shakeY,
      elapsed: this.elapsed,
      phase: this.getCurrentPhase(),
      hitFlash: this.hitFlash,
      slowMoActive: this.pendingFinish,
      player: this.player,
      afterimages: this.afterimages,
      buildings: this.buildings,
      npcs: this.npcs,
      threat: this.threat,
      attacks: this.attacks,
      particles: this.particles,
      popups: this.popups,
      collectibles: this.collectibles,
      goalX: this.goalX,
      goalY: this.goalY,
      stick: this.stick,
      inputDirX: input.x,
      inputDirY: input.y,
      inputActive: input.len > 0.12,
      hasIceFloor: this.rules.iceFloor,
      hasDarkness: this.rules.dark,
      darkFlashAlpha: this.darkFlashAlpha,
      npcMood: this.rules.chase
        ? "chase"
        : this.rules.worship
          ? "worship"
          : this.rules.panic
            ? "panic"
            : "normal",
      reverseActive: this.reverseActive,
    });
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function normalizeAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function resolveCircleRect(
  cx: number,
  cy: number,
  radius: number,
  rect: { x: number; y: number; w: number; h: number }
): { nx: number; ny: number; overlap: number } | null {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.w));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.h));
  const dx = cx - closestX;
  const dy = cy - closestY;
  const distSq = dx * dx + dy * dy;
  if (distSq >= radius * radius) return null;

  const dist = Math.sqrt(distSq);
  if (dist > 0.0001) {
    return { nx: dx / dist, ny: dy / dist, overlap: radius - dist };
  }
  const left = cx - rect.x;
  const right = rect.x + rect.w - cx;
  const top = cy - rect.y;
  const bottom = rect.y + rect.h - cy;
  const minSide = Math.min(left, right, top, bottom);
  if (minSide === left) return { nx: -1, ny: 0, overlap: left + radius };
  if (minSide === right) return { nx: 1, ny: 0, overlap: right + radius };
  if (minSide === top) return { nx: 0, ny: -1, overlap: top + radius };
  return { nx: 0, ny: 1, overlap: bottom + radius };
}
