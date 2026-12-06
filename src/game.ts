import type { GameHudState, WhatIfWorldConfig } from "./types";

const WORLD_SIZE = 800;
const MAX_HP = 3;

interface Building {
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  roofColor: string;
  wallColor: string;
  hasWindows: boolean;
}

interface Npc {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  angle: number;
  phase: number;
  wanderAngle: number;
  wanderTimer: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  color: string;
  shape: "circle" | "square" | "heart" | "ring";
}

interface WeatherDrop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  alpha: number;
}

interface Collectible {
  x: number;
  y: number;
  pulse: number;
}

interface HazardZone {
  kind: "beam" | "shockwave" | "meteor" | "abduction";
  sourceIndex: number;
  x: number;
  y: number;
  angle: number;
  radius: number;
  maxRadius: number;
  age: number;
  telegraph: number;
  duration: number;
  exploded: boolean;
}

interface GiantState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  walkPhase: number;
  attackCooldown: number;
}

interface SuctionDebris {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  angle: number;
  spin: number;
  color: string;
  scale: number;
  targetIndex: number;
}

export class MoshimoGame {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly onHudUpdate: (state: GameHudState) => void;

  private config: WhatIfWorldConfig | null = null;
  private rafId = 0;
  private lastTime = 0;
  private running = false;

  // Player state
  private px = 400;
  private py = 400;
  private pvx = 0;
  private pvy = 0;
  private pRadius = 14;
  private pFacing = 0;
  private hp = MAX_HP;
  private invulnTimer = 0;
  private hitFlash = 0;

  // Input state
  private readonly keys = new Set<string>();
  private pointerActive = false;
  private pointerId: number | null = null;
  private pointerX = 400;
  private pointerY = 400;

  // World entities
  private buildings: Building[] = [];
  private npcs: Npc[] = [];
  private particles: Particle[] = [];
  private weatherDrops: WeatherDrop[] = [];
  private collectibles: Collectible[] = [];
  private hazards: HazardZone[] = [];
  private giants: GiantState[] = [];
  private suctionDebris: SuctionDebris[] = [];

  // Objective & stats
  private goalX = 680;
  private goalY = 120;
  private collected = 0;
  private elapsed = 0;
  private score = 0;
  private destroyedBuildings = 0;
  private finished = false;
  private won = false;
  private finishReason = "";
  private shakeTime = 0;
  private shakeIntensity = 0;
  private lightningAlpha = 0;
  private hudEmitAccum = 0;

  constructor(canvas: HTMLCanvasElement, onHudUpdate: (state: GameHudState) => void) {
    this.canvas = canvas;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D context is unavailable");
    }
    this.ctx = context;
    this.onHudUpdate = onHudUpdate;

    this.bindInputs();
    this.resizeCanvas();
    window.addEventListener("resize", this.handleResize);
  }

  public start(config: WhatIfWorldConfig): void {
    this.stop();
    this.config = config;
    this.resizeCanvas();
    this.resetWorld(config);
    this.running = true;
    this.lastTime = performance.now();
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    this.pointerActive = false;
    this.pointerId = null;
    this.keys.clear();
  }

  public destroy(): void {
    this.stop();
    window.removeEventListener("resize", this.handleResize);
    window.removeEventListener("keydown", this.handleKeyDown);
    window.removeEventListener("keyup", this.handleKeyUp);
  }

  private readonly handleResize = (): void => {
    this.resizeCanvas();
  };

  private resizeCanvas(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const cssSize = Math.max(240, Math.floor(Math.min(rect.width - 12, rect.height - 12)));
    this.canvas.style.width = `${cssSize}px`;
    this.canvas.style.height = `${cssSize}px`;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const backing = Math.round(WORLD_SIZE * Math.min(dpr, 1.5));
    if (this.canvas.width !== backing || this.canvas.height !== backing) {
      this.canvas.width = backing;
      this.canvas.height = backing;
    }
  }

  private bindInputs(): void {
    window.addEventListener("keydown", this.handleKeyDown, { passive: false });
    window.addEventListener("keyup", this.handleKeyUp);

    this.canvas.addEventListener("pointerdown", (e) => {
      if (!this.running || this.finished) return;
      e.preventDefault();
      this.canvas.setPointerCapture(e.pointerId);
      this.pointerActive = true;
      this.pointerId = e.pointerId;
      this.updatePointerCoords(e);
    });

    this.canvas.addEventListener("pointermove", (e) => {
      if (!this.pointerActive || this.pointerId !== e.pointerId) return;
      e.preventDefault();
      this.updatePointerCoords(e);
    });

    const releasePointer = (e: PointerEvent) => {
      if (this.pointerId === e.pointerId) {
        this.pointerActive = false;
        this.pointerId = null;
      }
    };
    this.canvas.addEventListener("pointerup", releasePointer);
    this.canvas.addEventListener("pointercancel", releasePointer);
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    const target = e.target as HTMLElement | null;
    if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
    if (
      ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "KeyW", "KeyA", "KeyS", "KeyD"].includes(
        e.code
      )
    ) {
      if (this.running && !this.finished) {
        e.preventDefault();
      }
      this.keys.add(e.code);
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private updatePointerCoords(e: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerX = Math.max(0, Math.min(WORLD_SIZE, ((e.clientX - rect.left) / rect.width) * WORLD_SIZE));
    this.pointerY = Math.max(0, Math.min(WORLD_SIZE, ((e.clientY - rect.top) / rect.height) * WORLD_SIZE));
  }

  private resetWorld(config: WhatIfWorldConfig): void {
    this.px = 400;
    this.py = 400;
    this.pvx = 0;
    this.pvy = 0;
    this.pFacing = -Math.PI / 2;
    this.hp = MAX_HP;
    this.invulnTimer = 1.2;
    this.hitFlash = 0;

    this.elapsed = 0;
    this.score = 0;
    this.collected = 0;
    this.destroyedBuildings = 0;
    this.finished = false;
    this.won = false;
    this.finishReason = "";
    this.shakeTime = 0;
    this.shakeIntensity = 0;
    this.lightningAlpha = 0;
    this.particles = [];
    this.hazards = [];
    this.collectibles = [];
    this.suctionDebris = [];

    this.generateCityBlocks();
    this.spawnNpcs(config);
    this.initGiants(config);
    this.initWeather(config);
    this.initObjective(config);
  }

  private generateCityBlocks(): void {
    this.buildings = [];
    const blockOrigins = [34, 234, 434, 634];
    const roofPalette = ["#475569", "#334155", "#52525b", "#3f4e68", "#4b5563"];
    const wallPalette = ["#1e293b", "#273449", "#27272a", "#1e3a5f"];

    let idx = 0;
    for (const bx of blockOrigins) {
      for (const by of blockOrigins) {
        const subLayouts = [
          { dx: 4, dy: 4, w: 56, h: 52 },
          { dx: 74, dy: 8, w: 54, h: 48 },
          { dx: 8, dy: 72, w: 52, h: 54 },
          { dx: 72, dy: 70, w: 56, h: 56 },
        ];
        for (const sub of subLayouts) {
          idx++;
          const x = bx + sub.dx;
          const y = by + sub.dy;
          const cx = x + sub.w / 2;
          const cy = y + sub.h / 2;
          if (Math.hypot(cx - 400, cy - 400) < 95) continue;
          if (idx % 7 === 0) continue;

          this.buildings.push({
            x,
            y,
            w: sub.w,
            h: sub.h,
            hp: 3,
            maxHp: 3,
            destroyed: false,
            roofColor: roofPalette[idx % roofPalette.length],
            wallColor: wallPalette[idx % wallPalette.length],
            hasWindows: idx % 2 === 0,
          });
        }
      }
    }
  }

  private spawnNpcs(config: WhatIfWorldConfig): void {
    this.npcs = [];
    const citizenColors = ["#fde047", "#fb923c", "#f472b6", "#a78bfa", "#4ade80", "#60a5fa", "#f8fafc"];
    const baseRadius = 8 * config.npc_behavior.scale_multiplier;
    const count = config.npc_behavior.count;
    const isHostile = config.npc_behavior.ai_state === "chase_player";
    const minDist = isHostile ? 185 : 105;

    for (let i = 0; i < count; i++) {
      const pos = this.findOpenSpot(baseRadius + 2, minDist);
      const angle = Math.random() * Math.PI * 2;
      const initSpeed = config.npc_behavior.ai_state === "chaos_bounce" ? 170 : 40;
      const color =
        config.npc_behavior.visual === "citizen"
          ? citizenColors[i % citizenColors.length]
          : config.npc_behavior.color_hex;

      this.npcs.push({
        x: pos.x,
        y: pos.y,
        vx: Math.cos(angle) * initSpeed,
        vy: Math.sin(angle) * initSpeed,
        radius: Math.max(5, Math.min(20, baseRadius)),
        color,
        angle,
        phase: Math.random() * Math.PI * 2,
        wanderAngle: angle,
        wanderTimer: 0.6 + Math.random() * 1.8,
      });
    }
  }

  private initGiants(config: WhatIfWorldConfig): void {
    this.giants = [];
    const g = config.giant_entity;
    if (!g.spawn || g.archetype === "none" || g.count <= 0) return;

    const radius = 24 * g.scale;
    const spawnPoints =
      g.archetype === "black_hole"
        ? [
            { x: 220, y: 220 },
            { x: 580, y: 580 },
            { x: 580, y: 220 },
            { x: 220, y: 580 },
            { x: 400, y: 170 },
          ]
        : [
            { x: 105, y: 105 },
            { x: 695, y: 695 },
            { x: 695, y: 105 },
            { x: 105, y: 695 },
            { x: 400, y: 85 },
          ];
    const startOffset = Math.floor(Math.random() * spawnPoints.length);

    for (let i = 0; i < g.count; i++) {
      const sp = spawnPoints[(startOffset + i) % spawnPoints.length];
      this.giants.push({
        x: sp.x,
        y: sp.y,
        vx: 0,
        vy: 0,
        radius,
        angle: Math.atan2(400 - sp.y, 400 - sp.x),
        walkPhase: i * 1.3,
        attackCooldown: 1.8 + i * 1.4,
      });
    }
  }

  private initWeather(config: WhatIfWorldConfig): void {
    this.weatherDrops = [];
    const count = config.environment.weather === "heavy_rain" ? 90 : config.environment.weather === "clear" ? 16 : 55;
    for (let i = 0; i < count; i++) {
      this.weatherDrops.push({
        x: Math.random() * WORLD_SIZE,
        y: Math.random() * WORLD_SIZE,
        vx:
          config.environment.weather === "heavy_rain"
            ? -140
            : config.environment.weather === "fire_ash"
              ? -20 + Math.random() * 40
              : -18 + Math.random() * 36,
        vy:
          config.environment.weather === "heavy_rain"
            ? 560 + Math.random() * 180
            : config.environment.weather === "fire_ash"
              ? -55 - Math.random() * 55
              : -15 + Math.random() * 30,
        size: 1.5 + Math.random() * 3,
        alpha: 0.25 + Math.random() * 0.6,
      });
    }
  }

  private initObjective(config: WhatIfWorldConfig): void {
    if (config.objective.type === "reach_goal") {
      const candidates = [
        { x: 100, y: 100 },
        { x: 700, y: 100 },
        { x: 100, y: 700 },
        { x: 700, y: 700 },
      ];
      const refX = this.giants[0]?.x ?? 400;
      const refY = this.giants[0]?.y ?? 400;
      candidates.sort(
        (a, b) => Math.hypot(b.x - refX, b.y - refY) - Math.hypot(a.x - refX, a.y - refY)
      );
      this.goalX = candidates[0].x;
      this.goalY = candidates[0].y;
    } else if (config.objective.type === "collect_items") {
      const initialCount = Math.min(5, config.objective.target_value);
      for (let i = 0; i < initialCount; i++) {
        this.spawnCollectible();
      }
    }
  }

  private spawnCollectible(): void {
    const pos = this.findOpenSpot(20, 90);
    this.collectibles.push({ x: pos.x, y: pos.y, pulse: Math.random() * Math.PI * 2 });
  }

  private findOpenSpot(margin: number, minDistFromPlayer: number): { x: number; y: number } {
    for (let attempt = 0; attempt < 70; attempt++) {
      const x = 36 + Math.random() * (WORLD_SIZE - 72);
      const y = 36 + Math.random() * (WORLD_SIZE - 72);
      if (Math.hypot(x - this.px, y - this.py) < minDistFromPlayer) continue;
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
    return { x: 80, y: 80 };
  }

  private readonly loop = (now: number): void => {
    if (!this.running) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    if (this.config) {
      if (!this.finished) {
        this.update(dt, this.config);
      } else {
        this.updateParticles(dt);
        this.updateWeather(dt, this.config);
      }
      this.render(this.config);
    }

    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number, config: WhatIfWorldConfig): void {
    this.elapsed += dt;
    this.score += dt * 10;
    if (this.invulnTimer > 0) this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    if (this.hitFlash > 0) this.hitFlash = Math.max(0, this.hitFlash - dt * 3);
    if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
    if (this.lightningAlpha > 0) this.lightningAlpha = Math.max(0, this.lightningAlpha - dt * 2.5);

    this.updatePlayer(dt, config);
    this.updateNpcs(dt, config);
    this.updateGiants(dt, config);
    this.updateHazards(dt, config);
    this.updateSuctionDebris(dt);
    this.updateObjective(dt, config);
    this.updateParticles(dt);
    this.updateWeather(dt, config);

    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.08 || this.finished) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updatePlayer(dt: number, config: WhatIfWorldConfig): void {
    let ax = 0;
    let ay = 0;

    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) ay -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) ay += 1;
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) ax -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) ax += 1;

    if (ax === 0 && ay === 0 && this.pointerActive) {
      const dx = this.pointerX - this.px;
      const dy = this.pointerY - this.py;
      const dist = Math.hypot(dx, dy);
      if (dist > 8) {
        const strength = Math.min(1, dist / 48);
        ax = (dx / dist) * strength;
        ay = (dy / dist) * strength;
      }
    } else if (ax !== 0 || ay !== 0) {
      const len = Math.hypot(ax, ay);
      ax /= len;
      ay /= len;
    }

    const speedMult = config.physics.speed_multiplier;
    const isZeroG = config.environment.weather === "zero_g";
    const accel = (isZeroG ? 520 : 1280) * speedMult;

    this.pvx += ax * accel * dt;
    this.pvy += ay * accel * dt;

    const effectiveFriction = isZeroG ? Math.max(config.physics.friction, 0.965) : config.physics.friction;
    const damp = Math.pow(effectiveFriction, dt * 60);
    this.pvx *= damp;
    this.pvy *= damp;

    const maxSpeed = 300 * speedMult;
    const curSpeed = Math.hypot(this.pvx, this.pvy);
    if (curSpeed > maxSpeed) {
      this.pvx = (this.pvx / curSpeed) * maxSpeed;
      this.pvy = (this.pvy / curSpeed) * maxSpeed;
    }
    if (curSpeed > 15) {
      this.pFacing = Math.atan2(this.pvy, this.pvx);
    }

    this.px += this.pvx * dt;
    this.py += this.pvy * dt;

    const bounce = config.physics.bounciness;
    if (this.px < this.pRadius) {
      this.px = this.pRadius;
      this.pvx = Math.abs(this.pvx) * bounce;
    } else if (this.px > WORLD_SIZE - this.pRadius) {
      this.px = WORLD_SIZE - this.pRadius;
      this.pvx = -Math.abs(this.pvx) * bounce;
    }
    if (this.py < this.pRadius) {
      this.py = this.pRadius;
      this.pvy = Math.abs(this.pvy) * bounce;
    } else if (this.py > WORLD_SIZE - this.pRadius) {
      this.py = WORLD_SIZE - this.pRadius;
      this.pvy = -Math.abs(this.pvy) * bounce;
    }

    for (const b of this.buildings) {
      if (b.destroyed) continue;
      const res = this.resolveCircleRect(this.px, this.py, this.pRadius, b);
      if (res) {
        this.px += res.nx * res.overlap;
        this.py += res.ny * res.overlap;
        const dot = this.pvx * res.nx + this.pvy * res.ny;
        if (dot < 0) {
          this.pvx -= (1 + bounce) * dot * res.nx;
          this.pvy -= (1 + bounce) * dot * res.ny;
          if (Math.abs(dot) > 190 && bounce > 0.6) {
            this.spawnBurst(this.px - res.nx * this.pRadius, this.py - res.ny * this.pRadius, "#38bdf8", 5);
          }
        }
      }
    }
  }

  private updateNpcs(dt: number, config: WhatIfWorldConfig): void {
    const ai = config.npc_behavior.ai_state;
    const speed = 110 * config.npc_behavior.speed_multiplier;
    const bounce = Math.max(0.25, config.physics.bounciness);
    const isInsect = config.npc_behavior.visual === "insect";

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      npc.phase += dt * (isInsect ? 14 : 6);
      npc.wanderTimer -= dt;
      if (npc.wanderTimer <= 0) {
        npc.wanderAngle = Math.random() * Math.PI * 2;
        npc.wanderTimer = 0.8 + Math.random() * 1.8;
      }

      if (ai === "normal") {
        npc.vx += Math.cos(npc.wanderAngle) * speed * 2.2 * dt;
        npc.vy += Math.sin(npc.wanderAngle) * speed * 2.2 * dt;
      } else if (ai === "panic_flee") {
        const threat = this.findNearestGiant(npc.x, npc.y);
        const threatX = threat ? threat.x : this.px;
        const threatY = threat ? threat.y : this.py;
        const dx = npc.x - threatX;
        const dy = npc.y - threatY;
        const dist = Math.hypot(dx, dy) || 1;
        if (dist < 320) {
          npc.vx += (dx / dist) * speed * 4.5 * dt;
          npc.vy += (dy / dist) * speed * 4.5 * dt;
        } else {
          npc.vx += Math.cos(npc.wanderAngle) * speed * 2.5 * dt;
          npc.vy += Math.sin(npc.wanderAngle) * speed * 2.5 * dt;
        }
      } else if (ai === "chase_player") {
        const dx = this.px - npc.x;
        const dy = this.py - npc.y;
        // Slight personal weave so swarms fan out organically
        const weave = Math.sin(npc.phase * 0.25 + i) * 0.28;
        const dirAngle = Math.atan2(dy, dx) + weave;
        npc.vx += Math.cos(dirAngle) * speed * 3.6 * dt;
        npc.vy += Math.sin(dirAngle) * speed * 3.6 * dt;
      } else if (ai === "worship") {
        const dx = this.px - npc.x;
        const dy = this.py - npc.y;
        const dist = Math.hypot(dx, dy) || 1;
        const desiredDist = 52 + npc.radius;
        if (dist > desiredDist) {
          npc.vx += (dx / dist) * speed * 3.6 * dt;
          npc.vy += (dy / dist) * speed * 3.6 * dt;
        } else {
          npc.vx += (-dy / dist) * speed * 2.4 * dt;
          npc.vy += (dx / dist) * speed * 2.4 * dt;
          if (Math.random() < dt * 1.4) {
            this.particles.push({
              x: npc.x,
              y: npc.y - npc.radius,
              vx: (Math.random() - 0.5) * 20,
              vy: -35 - Math.random() * 20,
              life: 0.85,
              maxLife: 0.85,
              size: 6,
              color: "#f472b6",
              shape: "heart",
            });
          }
        }
      } else if (ai === "chaos_bounce") {
        const spd = Math.hypot(npc.vx, npc.vy);
        const targetSpd = Math.max(150, speed * 1.6);
        if (spd < 10) {
          const a = Math.random() * Math.PI * 2;
          npc.vx = Math.cos(a) * targetSpd;
          npc.vy = Math.sin(a) * targetSpd;
        } else {
          npc.vx = (npc.vx / spd) * targetSpd;
          npc.vy = (npc.vy / spd) * targetSpd;
        }
      }

      if (ai !== "chaos_bounce") {
        const damp = Math.pow(0.9, dt * 60);
        npc.vx *= damp;
        npc.vy *= damp;
        const maxSpd = speed * (ai === "chase_player" ? 1.45 : 1.65);
        const curSpd = Math.hypot(npc.vx, npc.vy);
        if (curSpd > maxSpd) {
          npc.vx = (npc.vx / curSpd) * maxSpd;
          npc.vy = (npc.vy / curSpd) * maxSpd;
        }
      }

      if (Math.hypot(npc.vx, npc.vy) > 8) {
        npc.angle = Math.atan2(npc.vy, npc.vx);
      }

      npc.x += npc.vx * dt;
      npc.y += npc.vy * dt;

      if (npc.x < npc.radius) {
        npc.x = npc.radius;
        npc.vx = Math.abs(npc.vx) * (ai === "chaos_bounce" ? 1 : bounce);
      } else if (npc.x > WORLD_SIZE - npc.radius) {
        npc.x = WORLD_SIZE - npc.radius;
        npc.vx = -Math.abs(npc.vx) * (ai === "chaos_bounce" ? 1 : bounce);
      }
      if (npc.y < npc.radius) {
        npc.y = npc.radius;
        npc.vy = Math.abs(npc.vy) * (ai === "chaos_bounce" ? 1 : bounce);
      } else if (npc.y > WORLD_SIZE - npc.radius) {
        npc.y = WORLD_SIZE - npc.radius;
        npc.vy = -Math.abs(npc.vy) * (ai === "chaos_bounce" ? 1 : bounce);
      }

      // Giant insects can crawl over buildings; during black holes NPCs are lifted over buildings
      if (!isInsect && config.giant_entity.archetype !== "black_hole") {
        for (const b of this.buildings) {
          if (b.destroyed) continue;
          const res = this.resolveCircleRect(npc.x, npc.y, npc.radius, b);
          if (res) {
            npc.x += res.nx * res.overlap;
            npc.y += res.ny * res.overlap;
            const dot = npc.vx * res.nx + npc.vy * res.ny;
            if (dot < 0) {
              const mult = ai === "chaos_bounce" ? 2 : 1 + bounce;
              npc.vx -= mult * dot * res.nx;
              npc.vy -= mult * dot * res.ny;
            }
          }
        }
      }

      // Player-NPC collision
      const pdx = this.px - npc.x;
      const pdy = this.py - npc.y;
      const pdist = Math.hypot(pdx, pdy);
      const minDist = this.pRadius + npc.radius * 0.88;
      if (pdist > 0.001 && pdist < minDist) {
        const nx = pdx / pdist;
        const ny = pdy / pdist;
        const push = (minDist - pdist) * 0.5;
        this.px += nx * push;
        this.py += ny * push;
        npc.x -= nx * push;
        npc.y -= ny * push;

        const impulse = 120 + 180 * config.physics.bounciness;
        this.pvx += nx * impulse * 0.45;
        this.pvy += ny * impulse * 0.45;
        npc.vx -= nx * impulse;
        npc.vy -= ny * impulse;

        if (ai === "chase_player") {
          const reason = isInsect
            ? "巨大虫の大群に飲み込まれた！"
            : config.npc_behavior.visual === "zombie"
              ? "ゾンビの大群に捕まった！"
              : "追跡する大群に捕まった！";
          this.damagePlayer(1, reason);
        } else if (ai === "chaos_bounce" && Math.hypot(npc.vx, npc.vy) > 210) {
          this.spawnBurst(npc.x, npc.y, npc.color, 4);
        }
      }
    }

    // Soft NPC-NPC separation so large swarms spread out visually like EDF
    for (let i = 0; i < this.npcs.length; i++) {
      const a = this.npcs[i];
      for (let j = i + 1; j < this.npcs.length; j++) {
        const b = this.npcs[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const minD = a.radius + b.radius + 1;
        const distSq = dx * dx + dy * dy;
        if (distSq > 0.01 && distSq < minD * minD) {
          const dist = Math.sqrt(distSq);
          const overlap = (minD - dist) * 0.35;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;
        }
      }
    }
  }

  private findNearestGiant(x: number, y: number): GiantState | null {
    let best: GiantState | null = null;
    let bestDist = Infinity;
    for (const g of this.giants) {
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < bestDist) {
        bestDist = d;
        best = g;
      }
    }
    return best;
  }

  private updateGiants(dt: number, config: WhatIfWorldConfig): void {
    if (this.giants.length === 0) return;

    const archetype = config.giant_entity.archetype;
    const attack = config.giant_entity.attack_type;
    const countFactor = Math.max(1, this.giants.length);

    for (let idx = 0; idx < this.giants.length; idx++) {
      const g = this.giants[idx];
      const dx = this.px - g.x;
      const dy = this.py - g.y;
      const dist = Math.hypot(dx, dy) || 1;
      g.angle = Math.atan2(dy, dx);

      const moveSpeed =
        archetype === "black_hole"
          ? 42
          : archetype === "ufo"
            ? 105
            : archetype === "meteor"
              ? 120
              : archetype === "insect"
                ? 88
                : archetype === "mecha"
                  ? 76
                  : 68;

      g.vx = (dx / dist) * moveSpeed;
      g.vy = (dy / dist) * moveSpeed;
      g.x += g.vx * dt;
      g.y += g.vy * dt;
      g.x = Math.max(g.radius, Math.min(WORLD_SIZE - g.radius, g.x));
      g.y = Math.max(g.radius, Math.min(WORLD_SIZE - g.radius, g.y));

      const prevStep = Math.floor(g.walkPhase / Math.PI);
      g.walkPhase += dt * (archetype === "black_hole" ? 4.5 : archetype === "insect" ? 9 : archetype === "ufo" ? 5 : 3.2);
      const curStep = Math.floor(g.walkPhase / Math.PI);
      if (curStep !== prevStep && config.environment.camera_shake && archetype !== "ufo" && archetype !== "black_hole") {
        this.triggerShake(0.14, 4);
      }

      // Separate multiple giants slightly
      for (let j = idx + 1; j < this.giants.length; j++) {
        const other = this.giants[j];
        const gdx = other.x - g.x;
        const gdy = other.y - g.y;
        const gdist = Math.hypot(gdx, gdy);
        const minG = g.radius + other.radius + 8;
        if (gdist > 0.01 && gdist < minG) {
          const push = (minG - gdist) * 0.5;
          const nx = gdx / gdist;
          const ny = gdy / gdist;
          g.x -= nx * push;
          g.y -= ny * push;
          other.x += nx * push;
          other.y += ny * push;
        }
      }

      if (archetype === "black_hole") {
        // Continuous map-wide gravitational pull sucking player, NPCs, and buildings
        const pullRadius = 780;
        const swallowBuildingRadius = g.radius * 2.5 + Math.min(200, this.elapsed * 14);
        this.applyGravityWell(
          idx,
          g.x,
          g.y,
          pullRadius,
          g.radius * 0.68,
          940 / Math.sqrt(countFactor),
          dt,
          swallowBuildingRadius,
          true
        );
      } else {
        for (const b of this.buildings) {
          if (b.destroyed) continue;
          if (this.resolveCircleRect(g.x, g.y, g.radius * 0.9, b)) {
            this.destroyBuilding(b);
          }
        }

        if (Math.hypot(this.px - g.x, this.py - g.y) < g.radius * 0.82 + this.pRadius) {
          const nx = (this.px - g.x) / dist;
          const ny = (this.py - g.y) / dist;
          this.pvx += nx * 320;
          this.pvy += ny * 320;
          this.damagePlayer(
            1,
            archetype === "insect" ? "巨大女王虫に捕食された！" : "巨大脅威に踏み潰された！"
          );
        }
      }

      if (attack !== "none") {
        g.attackCooldown -= dt;
        if (g.attackCooldown <= 0) {
          this.spawnGiantAttack(idx, g, config);
          const baseCd = attack === "projectile_rain" ? 3.2 : 3.8;
          g.attackCooldown = baseCd * (0.75 + countFactor * 0.35);
        }
      }
    }
  }

  private spawnGiantAttack(sourceIndex: number, g: GiantState, config: WhatIfWorldConfig): void {
    const attack = config.giant_entity.attack_type;

    if (attack === "heat_beam") {
      this.hazards.push({
        kind: "beam",
        sourceIndex,
        x: g.x,
        y: g.y,
        angle: Math.atan2(this.py - g.y, this.px - g.x),
        radius: 16 + config.giant_entity.scale * 5,
        maxRadius: 900,
        age: 0,
        telegraph: 0.95,
        duration: 1.0,
        exploded: false,
      });
    } else if (attack === "shockwave") {
      this.hazards.push({
        kind: "shockwave",
        sourceIndex,
        x: g.x,
        y: g.y,
        angle: 0,
        radius: g.radius * 0.6,
        maxRadius: 175 + config.giant_entity.scale * 40,
        age: 0,
        telegraph: 0.75,
        duration: 0.85,
        exploded: false,
      });
    } else if (attack === "projectile_rain") {
      const count = this.giants.length > 1 ? 3 : 4 + Math.min(3, Math.floor(config.giant_entity.scale));
      for (let i = 0; i < count; i++) {
        const tx =
          i === 0
            ? Math.max(50, Math.min(WORLD_SIZE - 50, this.px + (Math.random() - 0.5) * 80))
            : 55 + Math.random() * (WORLD_SIZE - 110);
        const ty =
          i === 0
            ? Math.max(50, Math.min(WORLD_SIZE - 50, this.py + (Math.random() - 0.5) * 80))
            : 55 + Math.random() * (WORLD_SIZE - 110);
        this.hazards.push({
          kind: "meteor",
          sourceIndex,
          x: tx,
          y: ty,
          angle: 0,
          radius: 38 + Math.random() * 14,
          maxRadius: 52,
          age: -i * 0.14,
          telegraph: 1.05,
          duration: 0.35,
          exploded: false,
        });
      }
    } else if (attack === "abduction") {
      const isBlackHole = config.giant_entity.archetype === "black_hole";
      this.hazards.push({
        kind: "abduction",
        sourceIndex,
        x: g.x,
        y: g.y,
        angle: 0,
        radius: isBlackHole ? 520 : 250 + config.giant_entity.scale * 32,
        maxRadius: isBlackHole ? 520 : 340,
        age: 0,
        telegraph: 0.45,
        duration: isBlackHole ? 2.4 : 2.3,
        exploded: false,
      });
    }
  }

  private updateHazards(dt: number, config: WhatIfWorldConfig): void {
    const remaining: HazardZone[] = [];

    for (const h of this.hazards) {
      h.age += dt;
      if (h.age < 0) {
        remaining.push(h);
        continue;
      }

      const sourceGiant = this.giants[h.sourceIndex];
      if (h.kind === "abduction" && sourceGiant) {
        h.x = sourceGiant.x;
        h.y = sourceGiant.y;
      }

      const activeAge = h.age - h.telegraph;
      if (activeAge >= 0 && activeAge <= h.duration) {
        if (h.kind === "beam") {
          if (!h.exploded) {
            h.exploded = true;
            this.triggerShake(0.45, config.environment.camera_shake ? 9 : 4);
          }
          const cos = Math.cos(h.angle);
          const sin = Math.sin(h.angle);
          const relX = this.px - h.x;
          const relY = this.py - h.y;
          const proj = relX * cos + relY * sin;
          if (proj > 0 && proj < h.maxRadius) {
            const perp = Math.abs(-relX * sin + relY * cos);
            if (perp < h.radius * 0.72 + this.pRadius) {
              this.damagePlayer(1, "熱線ビームに焼かれた！");
            }
          }
          for (const b of this.buildings) {
            if (b.destroyed) continue;
            const bcx = b.x + b.w / 2 - h.x;
            const bcy = b.y + b.h / 2 - h.y;
            const projB = bcx * cos + bcy * sin;
            if (projB > 0 && projB < h.maxRadius) {
              const perpB = Math.abs(-bcx * sin + bcy * cos);
              if (perpB < h.radius + 20) {
                this.destroyBuilding(b);
              }
            }
          }
        } else if (h.kind === "shockwave") {
          if (!h.exploded) {
            h.exploded = true;
            this.triggerShake(0.35, config.environment.camera_shake ? 10 : 5);
          }
          const startR = (sourceGiant?.radius ?? 40) * 0.6;
          const t = activeAge / h.duration;
          h.radius = startR + (h.maxRadius - startR) * t;
          const dist = Math.hypot(this.px - h.x, this.py - h.y);
          if (Math.abs(dist - h.radius) < 18 + this.pRadius * 0.6) {
            const nx = (this.px - h.x) / (dist || 1);
            const ny = (this.py - h.y) / (dist || 1);
            this.pvx += nx * 360;
            this.pvy += ny * 360;
            this.damagePlayer(1, "巨大衝撃波に吹き飛ばされた！");
          }
          for (const b of this.buildings) {
            if (b.destroyed) continue;
            const bdist = Math.hypot(b.x + b.w / 2 - h.x, b.y + b.h / 2 - h.y);
            if (bdist < h.radius) {
              this.destroyBuilding(b);
            }
          }
        } else if (h.kind === "meteor") {
          if (!h.exploded) {
            h.exploded = true;
            this.triggerShake(0.25, config.environment.camera_shake ? 8 : 4);
            this.spawnBurst(h.x, h.y, "#fb923c", 14);
            this.spawnBurst(h.x, h.y, "#fef08a", 6);
            if (Math.hypot(this.px - h.x, this.py - h.y) < h.radius + this.pRadius * 0.6) {
              this.damagePlayer(
                1,
                config.giant_entity.archetype === "insect"
                  ? "巨大虫の酸液弾に直撃した！"
                  : "落下してきた弾幕に直撃した！"
              );
            }
            for (const b of this.buildings) {
              if (b.destroyed) continue;
              if (Math.hypot(b.x + b.w / 2 - h.x, b.y + b.h / 2 - h.y) < h.radius + 24) {
                this.destroyBuilding(b);
              }
            }
          }
        } else if (h.kind === "abduction") {
          const isBlackHole = config.giant_entity.archetype === "black_hole";
          if (!h.exploded) {
            h.exploded = true;
            this.triggerShake(0.35, config.environment.camera_shake ? 7 : 3);
          }
          const coreR = sourceGiant ? sourceGiant.radius * 0.68 : 34;
          this.applyGravityWell(
            h.sourceIndex,
            h.x,
            h.y,
            h.radius,
            coreR,
            isBlackHole ? 620 : 920,
            dt,
            isBlackHole ? h.radius * 0.65 : h.radius * 0.55,
            isBlackHole
          );
        }
      }

      if (h.age < h.telegraph + h.duration) {
        remaining.push(h);
      }
    }

    this.hazards = remaining;
  }

  private applyGravityWell(
    sourceIndex: number,
    gx: number,
    gy: number,
    pullRadius: number,
    coreRadius: number,
    strength: number,
    dt: number,
    swallowBuildingRadius: number,
    isBlackHole: boolean
  ): void {
    // 1. Pull player strongly with slight orbital swirl
    const pdx = gx - this.px;
    const pdy = gy - this.py;
    const pdist = Math.hypot(pdx, pdy) || 1;
    if (pdist < pullRadius) {
      const ratio = 1 - pdist / pullRadius;
      const pull = (0.28 + ratio * ratio * 1.15) * strength;
      const nx = pdx / pdist;
      const ny = pdy / pdist;
      // Add subtle swirl perpendicular to radial pull
      this.pvx += (nx * pull - ny * pull * 0.22) * dt;
      this.pvy += (ny * pull + nx * pull * 0.22) * dt;

      if (pdist < coreRadius + this.pRadius) {
        this.damagePlayer(
          1,
          isBlackHole
            ? "ブラックホールの事象の地平面に飲み込まれた！"
            : "強烈な吸い込みビームに飲み込まれた！"
        );
        // Eject player outward during invulnerability so they can recover
        this.pvx = -nx * 440;
        this.pvy = -ny * 440;
        this.px = gx - nx * (coreRadius + this.pRadius + 16);
        this.py = gy - ny * (coreRadius + this.pRadius + 16);
      }
    }

    // 2. Pull NPCs in spiral trajectory and swallow them at the event horizon
    for (const npc of this.npcs) {
      const ndx = gx - npc.x;
      const ndy = gy - npc.y;
      const ndist = Math.hypot(ndx, ndy) || 1;
      if (ndist < pullRadius) {
        const ratio = 1 - ndist / pullRadius;
        const npull = (0.45 + ratio * ratio * 1.7) * strength;
        const nx = ndx / ndist;
        const ny = ndy / ndist;
        npc.vx += (nx * npull - ny * npull * 0.42) * dt;
        npc.vy += (ny * npull + nx * npull * 0.42) * dt;

        // Swallowed by the core -> flash & respawn at outer edge
        if (ndist < coreRadius + npc.radius * 0.5) {
          this.spawnBurst(gx, gy, isBlackHole ? "#c084fc" : "#fef08a", 5);
          this.particles.push({
            x: gx,
            y: gy,
            vx: 0,
            vy: 0,
            life: 0.28,
            maxLife: 0.28,
            size: coreRadius * 0.9,
            color: "#e9d5ff",
            shape: "ring",
          });
          // Respawn citizen at farthest world edge so suction spectacle continues
          const edge = Math.floor(Math.random() * 4);
          if (edge === 0) {
            npc.x = 20 + Math.random() * (WORLD_SIZE - 40);
            npc.y = 18;
          } else if (edge === 1) {
            npc.x = 20 + Math.random() * (WORLD_SIZE - 40);
            npc.y = WORLD_SIZE - 18;
          } else if (edge === 2) {
            npc.x = 18;
            npc.y = 20 + Math.random() * (WORLD_SIZE - 40);
          } else {
            npc.x = WORLD_SIZE - 18;
            npc.y = 20 + Math.random() * (WORLD_SIZE - 40);
          }
          npc.vx = 0;
          npc.vy = 0;
        }
      }
    }

    // 3. Rip buildings from the ground and turn them into swirling suction debris
    for (const b of this.buildings) {
      if (b.destroyed) continue;
      const bcx = b.x + b.w / 2;
      const bcy = b.y + b.h / 2;
      const bdist = Math.hypot(bcx - gx, bcy - gy);
      if (bdist < swallowBuildingRadius) {
        this.swallowBuilding(b, sourceIndex, gx, gy);
      }
    }
  }

  private swallowBuilding(b: Building, targetIndex: number, gx: number, gy: number): void {
    if (b.destroyed) return;
    this.destroyBuilding(b);
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const dx = gx - cx;
    const dy = gy - cy;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = dx / dist;
    const ny = dy / dist;

    // Spawn 3 large swirling building chunks sucked into the black hole
    for (let i = 0; i < 3; i++) {
      const offsetX = (Math.random() - 0.5) * b.w * 0.6;
      const offsetY = (Math.random() - 0.5) * b.h * 0.6;
      this.suctionDebris.push({
        x: cx + offsetX,
        y: cy + offsetY,
        vx: -ny * (85 + Math.random() * 60) + nx * 35,
        vy: nx * (85 + Math.random() * 60) + ny * 35,
        w: 14 + Math.random() * 14,
        h: 12 + Math.random() * 14,
        angle: Math.random() * Math.PI * 2,
        spin: (Math.random() > 0.5 ? 1 : -1) * (4 + Math.random() * 5),
        color: i === 0 ? b.roofColor : b.wallColor,
        scale: 1,
        targetIndex,
      });
    }
  }

  private updateSuctionDebris(dt: number): void {
    if (this.suctionDebris.length === 0) return;
    const next: SuctionDebris[] = [];
    for (const d of this.suctionDebris) {
      const g = this.giants[d.targetIndex] ?? this.giants[0];
      if (!g) continue;
      const dx = g.x - d.x;
      const dy = g.y - d.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = dx / dist;
      const ny = dy / dist;

      // Spiral acceleration into core
      d.vx += (nx * 920 - ny * 260) * dt;
      d.vy += (ny * 920 + nx * 260) * dt;
      d.vx *= 0.96;
      d.vy *= 0.96;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.angle += d.spin * dt;
      d.scale = Math.max(0.15, Math.min(1, dist / (g.radius * 2.4)));

      if (dist < g.radius * 0.55) {
        this.spawnBurst(g.x, g.y, "#f97316", 3);
        continue;
      }
      next.push(d);
    }
    this.suctionDebris = next;
  }

  private updateObjective(dt: number, config: WhatIfWorldConfig): void {
    const obj = config.objective;

    if (obj.type === "survive_time") {
      if (this.elapsed >= obj.target_value) {
        this.finishGame(true, "目標時間を生き延びた！");
      }
    } else if (obj.type === "reach_goal") {
      if (Math.hypot(this.px - this.goalX, this.py - this.goalY) < 34 + this.pRadius) {
        this.score += Math.round((obj.target_value - this.elapsed) * 40);
        this.finishGame(true, "脱出ビーコンに無事到達！");
      } else if (this.elapsed >= obj.target_value) {
        this.finishGame(false, "制限時間内に脱出できなかった…");
      }
    } else if (obj.type === "collect_items") {
      const next: Collectible[] = [];
      for (const item of this.collectibles) {
        item.pulse += dt * 5;
        if (Math.hypot(this.px - item.x, this.py - item.y) < 16 + this.pRadius) {
          this.collected++;
          this.score += 150;
          this.spawnBurst(item.x, item.y, "#38bdf8", 12);
          this.particles.push({
            x: item.x,
            y: item.y,
            vx: 0,
            vy: 0,
            life: 0.4,
            maxLife: 0.4,
            size: 28,
            color: "#7dd3fc",
            shape: "ring",
          });
        } else {
          next.push(item);
        }
      }
      this.collectibles = next;

      if (this.collected >= obj.target_value) {
        this.finishGame(true, `全${obj.target_value}個のコアを回収した！`);
      } else {
        const remainingNeeded = obj.target_value - this.collected;
        while (this.collectibles.length < Math.min(5, remainingNeeded)) {
          this.spawnCollectible();
        }
      }
    }
  }

  private destroyBuilding(b: Building): void {
    if (b.destroyed) return;
    b.destroyed = true;
    this.destroyedBuildings++;
    this.score += 25;
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 40 + Math.random() * 140;
      this.particles.push({
        x: cx + (Math.random() - 0.5) * b.w * 0.6,
        y: cy + (Math.random() - 0.5) * b.h * 0.6,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.6 + Math.random() * 0.5,
        maxLife: 1.1,
        size: 4 + Math.random() * 6,
        color: i % 3 === 0 ? "#fb923c" : "#94a3b8",
        shape: "square",
      });
    }
  }

  private damagePlayer(amount: number, reason: string): void {
    if (this.invulnTimer > 0 || this.finished) return;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 1.5;
    this.hitFlash = 1;
    this.triggerShake(0.28, 10);
    this.spawnBurst(this.px, this.py, "#f43f5e", 16);
    if (this.hp <= 0) {
      this.finishGame(false, reason);
    }
    this.emitHud();
  }

  private finishGame(won: boolean, reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.won = won;
    this.finishReason = reason;
    if (won) {
      this.score += 500 + this.hp * 200;
      this.spawnBurst(this.px, this.py, "#4ade80", 24);
    }
    this.emitHud();
  }

  private triggerShake(duration: number, intensity: number): void {
    this.shakeTime = Math.max(this.shakeTime, duration);
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  private spawnBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 45 + Math.random() * 150;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        life: 0.35 + Math.random() * 0.35,
        maxLife: 0.7,
        size: 3 + Math.random() * 4,
        color,
        shape: "circle",
      });
    }
  }

  private updateParticles(dt: number): void {
    const next: Particle[] = [];
    for (const p of this.particles) {
      p.life -= dt;
      if (p.life <= 0) continue;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      next.push(p);
    }
    this.particles = next;
  }

  private updateWeather(dt: number, config: WhatIfWorldConfig): void {
    if (config.environment.weather === "heavy_rain" && Math.random() < dt * 0.22) {
      this.lightningAlpha = 0.35;
    }
    for (const d of this.weatherDrops) {
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      if (d.x < -10) d.x += WORLD_SIZE + 20;
      if (d.x > WORLD_SIZE + 10) d.x -= WORLD_SIZE + 20;
      if (d.y < -10) d.y += WORLD_SIZE + 20;
      if (d.y > WORLD_SIZE + 10) d.y -= WORLD_SIZE + 20;
    }
  }

  private resolveCircleRect(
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

  private emitHud(): void {
    if (!this.config) return;
    const obj = this.config.objective;
    let progressText = "";
    let metricText = "";

    if (obj.type === "survive_time" || obj.type === "reach_goal") {
      const rem = Math.max(0, obj.target_value - this.elapsed);
      progressText = `${rem.toFixed(1)}s`;
      metricText = `${this.elapsed.toFixed(1)}秒`;
    } else {
      progressText = `${this.collected} / ${obj.target_value}`;
      metricText = `${this.collected} / ${obj.target_value}個`;
    }

    this.onHudUpdate({
      hp: this.hp,
      maxHp: MAX_HP,
      score: Math.round(this.score),
      elapsed: this.elapsed,
      progressText,
      metricText,
      destroyedBuildings: this.destroyedBuildings,
      finished: this.finished,
      won: this.won,
      finishReason: this.finishReason,
    });
  }

  private render(config: WhatIfWorldConfig): void {
    const ctx = this.ctx;
    const scale = this.canvas.width / WORLD_SIZE;

    ctx.save();
    ctx.scale(scale, scale);

    if (this.shakeTime > 0) {
      const mag = this.shakeIntensity * (this.shakeTime / 0.3);
      ctx.translate((Math.random() - 0.5) * mag * 2, (Math.random() - 0.5) * mag * 2);
    }

    ctx.fillStyle = config.environment.bg_tint_hex;
    ctx.fillRect(-20, -20, WORLD_SIZE + 40, WORLD_SIZE + 40);

    ctx.fillStyle = "rgba(10, 15, 25, 0.45)";
    ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);

    this.drawRoads(ctx, config);
    this.drawObjectiveGround(ctx, config);
    this.drawBuildings(ctx);
    this.drawHazards(ctx, config);
    this.drawSuctionDebris(ctx);
    this.drawCollectibles(ctx);
    this.drawNpcs(ctx, config);
    this.drawPlayer(ctx);
    this.drawGiants(ctx, config);
    this.drawParticles(ctx);
    this.drawWeather(ctx, config);

    if (this.hitFlash > 0) {
      ctx.fillStyle = `rgba(244, 63, 94, ${this.hitFlash * 0.28})`;
      ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    }

    if (this.lightningAlpha > 0) {
      ctx.fillStyle = `rgba(224, 242, 254, ${this.lightningAlpha})`;
      ctx.fillRect(0, 0, WORLD_SIZE, WORLD_SIZE);
    }

    ctx.restore();
  }

  private drawRoads(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    const isIce = config.environment.weather === "zero_g" || config.physics.friction >= 0.96;
    ctx.fillStyle = isIce ? "rgba(125, 211, 252, 0.22)" : "rgba(30, 41, 59, 0.86)";

    const roadCenters = [200, 400, 600];
    const roadWidth = 56;
    for (const c of roadCenters) {
      ctx.fillRect(c - roadWidth / 2, 0, roadWidth, WORLD_SIZE);
      ctx.fillRect(0, c - roadWidth / 2, WORLD_SIZE, roadWidth);
    }
    ctx.fillRect(0, 0, WORLD_SIZE, 28);
    ctx.fillRect(0, WORLD_SIZE - 28, WORLD_SIZE, 28);
    ctx.fillRect(0, 0, 28, WORLD_SIZE);
    ctx.fillRect(WORLD_SIZE - 28, 0, 28, WORLD_SIZE);

    ctx.save();
    ctx.strokeStyle = isIce ? "rgba(224, 242, 254, 0.45)" : "rgba(226, 232, 240, 0.28)";
    ctx.lineWidth = 2;
    ctx.setLineDash([14, 14]);
    for (const c of roadCenters) {
      ctx.beginPath();
      ctx.moveTo(c, 0);
      ctx.lineTo(c, WORLD_SIZE);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(0, c);
      ctx.lineTo(WORLD_SIZE, c);
      ctx.stroke();
    }
    ctx.restore();

    ctx.beginPath();
    ctx.arc(400, 400, 46, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.12)";
    ctx.fill();
    ctx.strokeStyle = "rgba(56, 189, 248, 0.35)";
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  private drawObjectiveGround(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    if (config.objective.type !== "reach_goal") return;
    const pulse = 0.5 + 0.5 * Math.sin(this.elapsed * 6);
    ctx.save();
    ctx.beginPath();
    ctx.arc(this.goalX, this.goalY, 34 + pulse * 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(34, 197, 94, 0.22)";
    ctx.fill();
    ctx.strokeStyle = "#4ade80";
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(this.goalX, this.goalY, 16, 0, Math.PI * 2);
    ctx.fillStyle = "#22c55e";
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("GOAL", this.goalX, this.goalY - 42);
    ctx.restore();
  }

  private drawBuildings(ctx: CanvasRenderingContext2D): void {
    for (const b of this.buildings) {
      if (b.destroyed) {
        ctx.fillStyle = "rgba(15, 23, 42, 0.6)";
        ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 8);
        ctx.fillStyle = "rgba(100, 116, 139, 0.35)";
        ctx.fillRect(b.x + 10, b.y + 12, 12, 8);
        ctx.fillRect(b.x + b.w - 22, b.y + b.h - 18, 10, 9);
        continue;
      }

      ctx.fillStyle = "rgba(0, 0, 0, 0.38)";
      ctx.fillRect(b.x + 5, b.y + 6, b.w, b.h);

      ctx.fillStyle = b.wallColor;
      ctx.fillRect(b.x, b.y, b.w, b.h);

      ctx.fillStyle = b.roofColor;
      ctx.fillRect(b.x + 4, b.y + 4, b.w - 8, b.h - 10);

      ctx.strokeStyle = "rgba(226, 232, 240, 0.16)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(b.x + 4, b.y + 4, b.w - 8, b.h - 10);

      if (b.hasWindows) {
        ctx.fillStyle = "rgba(254, 240, 138, 0.55)";
        for (let wx = b.x + 8; wx < b.x + b.w - 10; wx += 12) {
          ctx.fillRect(wx, b.y + b.h - 5, 6, 3);
        }
      }
    }
  }

  private drawCollectibles(ctx: CanvasRenderingContext2D): void {
    for (const item of this.collectibles) {
      const s = 10 + Math.sin(item.pulse) * 2.5;
      ctx.save();
      ctx.translate(item.x, item.y);
      ctx.beginPath();
      ctx.arc(0, 0, s + 6, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(56, 189, 248, 0.24)";
      ctx.fill();

      ctx.rotate(item.pulse * 0.6);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(-s * 0.65, -s * 0.65, s * 1.3, s * 1.3);
      ctx.fillStyle = "#e0f2fe";
      ctx.fillRect(-s * 0.3, -s * 0.3, s * 0.6, s * 0.6);
      ctx.restore();
    }
  }

  private drawInsectBody(
    ctx: CanvasRenderingContext2D,
    r: number,
    color: string,
    phase: number,
    isGiant: boolean
  ): void {
    const legSwing = Math.sin(phase) * r * 0.32;

    // 6 jointed legs scurrying
    ctx.strokeStyle = isGiant ? "#fca5a5" : "#a1a1aa";
    ctx.lineWidth = Math.max(1.4, r * 0.14);
    ctx.lineCap = "round";
    for (const side of [-1, 1]) {
      for (let leg = -1; leg <= 1; leg++) {
        const alt = (leg === 0 ? -1 : 1) * side;
        const swing = legSwing * alt;
        const baseX = leg * r * 0.35;
        ctx.beginPath();
        ctx.moveTo(baseX, side * r * 0.2);
        ctx.lineTo(baseX + swing * 0.6, side * r * 0.85);
        ctx.lineTo(baseX + swing * 1.2 + leg * r * 0.18, side * r * 1.22);
        ctx.stroke();
      }
    }

    // Abdomen (rear)
    ctx.beginPath();
    ctx.ellipse(-r * 0.62, 0, r * 0.56, r * 0.42, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
    ctx.lineWidth = Math.max(1, r * 0.08);
    ctx.stroke();

    // Thorax (middle)
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.36, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();

    // Head (front)
    ctx.beginPath();
    ctx.arc(r * 0.56, 0, r * 0.34, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.stroke();

    // Mandibles & antennae
    ctx.strokeStyle = isGiant ? "#fef08a" : "#e4e4e7";
    ctx.lineWidth = Math.max(1.2, r * 0.11);
    for (const side of [-1, 1]) {
      // Antenna
      ctx.beginPath();
      ctx.moveTo(r * 0.78, side * r * 0.14);
      ctx.lineTo(r * 1.18, side * r * 0.48 + legSwing * 0.25);
      ctx.stroke();

      // Pincer jaw
      ctx.beginPath();
      ctx.moveTo(r * 0.82, side * r * 0.12);
      ctx.lineTo(r * 1.06, side * r * 0.04);
      ctx.stroke();
    }

    // Glowing red compound eyes
    ctx.fillStyle = "#ef4444";
    ctx.beginPath();
    ctx.arc(r * 0.66, -r * 0.18, Math.max(1.6, r * 0.12), 0, Math.PI * 2);
    ctx.arc(r * 0.66, r * 0.18, Math.max(1.6, r * 0.12), 0, Math.PI * 2);
    ctx.fill();
  }

  private drawNpcs(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    const ai = config.npc_behavior.ai_state;
    const visual = config.npc_behavior.visual;

    for (const npc of this.npcs) {
      const bob = Math.sin(npc.phase) * 1.6;
      const r = npc.radius;

      // Shadow
      ctx.beginPath();
      ctx.ellipse(npc.x, npc.y + r * 0.7, r * 0.9, r * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.35)";
      ctx.fill();

      if (visual === "insect") {
        ctx.save();
        ctx.translate(npc.x, npc.y);
        ctx.rotate(npc.angle);
        this.drawInsectBody(ctx, r, npc.color, npc.phase, false);
        ctx.restore();
      } else if (visual === "slime") {
        const squish = 1 + Math.sin(npc.phase) * 0.16;
        ctx.save();
        ctx.translate(npc.x, npc.y);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * squish, r / squish, 0, 0, Math.PI * 2);
        ctx.fillStyle = npc.color;
        ctx.fill();
        ctx.strokeStyle = "rgba(255, 255, 255, 0.4)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(-r * 0.25, -r * 0.25, r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(255, 255, 255, 0.65)";
        ctx.fill();
        ctx.restore();
      } else if (visual === "robot") {
        ctx.save();
        ctx.translate(npc.x, npc.y);
        ctx.rotate(npc.angle);
        ctx.fillStyle = npc.color;
        ctx.fillRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-r * 0.85, -r * 0.85, r * 1.7, r * 1.7);
        ctx.fillStyle = "#ef4444";
        ctx.fillRect(r * 0.2, -r * 0.45, r * 0.45, r * 0.9);
        ctx.restore();
      } else if (visual === "ufo_mini") {
        ctx.save();
        ctx.translate(npc.x, npc.y + bob);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = "#475569";
        ctx.fill();
        ctx.strokeStyle = npc.color;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.45, 0, Math.PI * 2);
        ctx.fillStyle = npc.color;
        ctx.fill();
        ctx.restore();
      } else if (visual === "zombie") {
        ctx.save();
        ctx.translate(npc.x, npc.y);
        ctx.rotate(npc.angle);
        ctx.strokeStyle = npc.color;
        ctx.lineWidth = Math.max(2.5, r * 0.35);
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.65);
        ctx.lineTo(r * 1.25, -r * 0.45);
        ctx.moveTo(0, r * 0.65);
        ctx.lineTo(r * 1.25, r * 0.45);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = npc.color;
        ctx.fill();
        ctx.strokeStyle = "rgba(15, 23, 42, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = "#dc2626";
        ctx.beginPath();
        ctx.arc(r * 0.35, -r * 0.25, 2, 0, Math.PI * 2);
        ctx.arc(r * 0.35, r * 0.25, 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else {
        // citizen
        ctx.beginPath();
        ctx.arc(npc.x, npc.y + bob, r, 0, Math.PI * 2);
        ctx.fillStyle = ai === "chase_player" ? "#a3e635" : npc.color;
        ctx.fill();
        ctx.strokeStyle = "rgba(15, 23, 42, 0.7)";
        ctx.lineWidth = 1.5;
        ctx.stroke();

        if (ai === "panic_flee") {
          ctx.fillStyle = "#fef08a";
          ctx.font = "bold 11px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("!", npc.x, npc.y - r - 3);
        } else if (ai === "chase_player") {
          ctx.fillStyle = "#dc2626";
          ctx.beginPath();
          ctx.arc(npc.x - r * 0.3, npc.y + bob - 1, 2, 0, Math.PI * 2);
          ctx.arc(npc.x + r * 0.3, npc.y + bob - 1, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    if (this.pointerActive && !this.finished) {
      ctx.save();
      ctx.strokeStyle = "rgba(56, 189, 248, 0.4)";
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.moveTo(this.px, this.py);
      ctx.lineTo(this.pointerX, this.pointerY);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(this.pointerX, this.pointerY, 12, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
      ctx.stroke();
      ctx.restore();
    }

    const blink = this.invulnTimer > 0 && Math.floor(this.invulnTimer * 14) % 2 === 0;
    if (blink) return;

    ctx.beginPath();
    ctx.arc(this.px, this.py, this.pRadius + 8, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(56, 189, 248, 0.25)";
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(this.px, this.py + 10, 12, 6, 0, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(this.px, this.py, this.pRadius, 0, Math.PI * 2);
    ctx.fillStyle = "#38bdf8";
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 3;
    ctx.stroke();

    const vx = this.px + Math.cos(this.pFacing) * 7;
    const vy = this.py + Math.sin(this.pFacing) * 7;
    ctx.beginPath();
    ctx.arc(vx, vy, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = "#ffffff";
    ctx.fill();
  }

  private drawSuctionDebris(ctx: CanvasRenderingContext2D): void {
    for (const d of this.suctionDebris) {
      ctx.save();
      ctx.translate(d.x, d.y);
      ctx.rotate(d.angle);
      ctx.scale(d.scale, d.scale);
      ctx.fillStyle = d.color;
      ctx.fillRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.strokeStyle = "rgba(248, 250, 252, 0.45)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(-d.w / 2, -d.h / 2, d.w, d.h);
      ctx.restore();
    }
  }

  private drawGiants(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    const color = config.giant_entity.color_hex;
    const arch = config.giant_entity.archetype;

    for (const g of this.giants) {
      const r = g.radius;
      ctx.save();
      ctx.translate(g.x, g.y);

      if (arch === "black_hole") {
        // Gravity well dark halo
        const halo = ctx.createRadialGradient(0, 0, r * 0.5, 0, 0, r * 3.6);
        halo.addColorStop(0, "rgba(0, 0, 0, 0.92)");
        halo.addColorStop(0.32, "rgba(88, 28, 135, 0.48)");
        halo.addColorStop(0.68, "rgba(168, 85, 247, 0.16)");
        halo.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.beginPath();
        ctx.arc(0, 0, r * 3.6, 0, Math.PI * 2);
        ctx.fillStyle = halo;
        ctx.fill();

        // Swirling gravitational inflow streaks
        ctx.save();
        ctx.rotate(g.walkPhase * 0.9);
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const phase = ((this.elapsed * 1.4 + i * 0.23) % 1);
          const outerR = r * (3.1 - phase * 2.1);
          const innerR = Math.max(r * 0.72, outerR - r * 0.75);
          ctx.strokeStyle = i % 2 === 0 ? "rgba(251, 146, 60, 0.55)" : "rgba(192, 132, 252, 0.55)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * outerR, Math.sin(a) * outerR);
          ctx.quadraticCurveTo(
            Math.cos(a + 0.35) * ((outerR + innerR) * 0.5),
            Math.sin(a + 0.35) * ((outerR + innerR) * 0.5),
            Math.cos(a + 0.65) * innerR,
            Math.sin(a + 0.65) * innerR
          );
          ctx.stroke();
        }
        ctx.restore();

        // Rotating accretion disk arcs
        ctx.save();
        ctx.rotate(-g.walkPhase * 1.6);
        for (let ring = 0; ring < 3; ring++) {
          ctx.beginPath();
          ctx.arc(0, 0, r * (0.95 + ring * 0.26), ring * 1.2, ring * 1.2 + Math.PI * 1.45);
          ctx.strokeStyle = ring === 0 ? "#fef08a" : ring === 1 ? "#f97316" : color;
          ctx.lineWidth = ring === 0 ? 4 : 3;
          ctx.stroke();
        }
        ctx.restore();

        // Absolute pitch-black event horizon + glowing photon ring
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.72, 0, Math.PI * 2);
        ctx.fillStyle = "#000000";
        ctx.fill();
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.restore();
        continue;
      }

      ctx.beginPath();
      ctx.ellipse(0, r * 0.55, r * 0.95, r * 0.5, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.45)";
      ctx.fill();

      ctx.rotate(g.angle);
      const sway = Math.sin(g.walkPhase) * 4;

      if (arch === "insect") {
        this.drawInsectBody(ctx, r, color, g.walkPhase, true);
      } else if (arch === "kaiju") {
        ctx.beginPath();
        ctx.moveTo(-r * 0.6, 0);
        ctx.quadraticCurveTo(-r * 1.4, sway * 3, -r * 1.6, sway * 4);
        ctx.strokeStyle = color;
        ctx.lineWidth = r * 0.4;
        ctx.lineCap = "round";
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, sway * 0.3, r * 0.9, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.fillStyle = "#7dd3fc";
        for (let i = -2; i <= 1; i++) {
          ctx.beginPath();
          ctx.moveTo(i * r * 0.32 - 8, 0);
          ctx.lineTo(i * r * 0.32 + 4, -10);
          ctx.lineTo(i * r * 0.32 + 4, 10);
          ctx.closePath();
          ctx.fill();
        }

        ctx.fillStyle = "#fef08a";
        ctx.beginPath();
        ctx.arc(r * 0.48, -r * 0.28, r * 0.14, 0, Math.PI * 2);
        ctx.arc(r * 0.48, r * 0.28, r * 0.14, 0, Math.PI * 2);
        ctx.fill();
      } else if (arch === "mecha") {
        ctx.fillStyle = color;
        ctx.fillRect(-r * 0.75, -r * 0.9, r * 1.5, r * 1.8);
        ctx.strokeStyle = "#e2e8f0";
        ctx.lineWidth = 3;
        ctx.strokeRect(-r * 0.75, -r * 0.9, r * 1.5, r * 1.8);

        ctx.fillStyle = "#334155";
        ctx.fillRect(r * 0.1, -r * 1.05, r * 0.8, r * 0.32);
        ctx.fillRect(r * 0.1, r * 0.73, r * 0.8, r * 0.32);

        ctx.fillStyle = "#38bdf8";
        ctx.fillRect(r * 0.25, -r * 0.38, r * 0.35, r * 0.76);
      } else if (arch === "ufo") {
        ctx.rotate(-g.angle + g.walkPhase * 0.7);
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = "#475569";
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 4;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();

        for (let i = 0; i < 6; i++) {
          const a = (i / 6) * Math.PI * 2;
          ctx.beginPath();
          ctx.arc(Math.cos(a) * r * 0.76, Math.sin(a) * r * 0.76, r * 0.1, 0, Math.PI * 2);
          ctx.fillStyle = i % 2 === 0 ? "#fef08a" : "#38bdf8";
          ctx.fill();
        }
      } else if (arch === "meteor") {
        ctx.rotate(-g.angle + g.walkPhase);
        ctx.beginPath();
        ctx.arc(0, 0, r * 1.15, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(249, 115, 22, 0.32)";
        ctx.fill();

        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2;
          const rad = r * (i % 2 === 0 ? 0.95 : 0.72);
          if (i === 0) ctx.moveTo(Math.cos(a) * rad, Math.sin(a) * rad);
          else ctx.lineTo(Math.cos(a) * rad, Math.sin(a) * rad);
        }
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#fef08a";
        ctx.lineWidth = 3;
        ctx.stroke();
      } else {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(sway * 2.5, -r * 0.85, r * 0.35, 0, Math.PI * 2);
        ctx.arc(-sway * 2.5, r * 0.85, r * 0.35, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.65, r * 0.95, 0, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = "#0f172a";
        ctx.lineWidth = 3;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(r * 0.15, 0, r * 0.48, 0, Math.PI * 2);
        ctx.fillStyle = "#fed7aa";
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawHazards(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    for (const h of this.hazards) {
      if (h.age < 0) continue;
      const inTelegraph = h.age < h.telegraph;

      if (h.kind === "beam") {
        ctx.save();
        ctx.translate(h.x, h.y);
        ctx.rotate(h.angle);
        if (inTelegraph) {
          const t = h.age / h.telegraph;
          ctx.strokeStyle = `rgba(244, 63, 94, ${0.35 + t * 0.55})`;
          ctx.lineWidth = 3 + t * 6;
          ctx.setLineDash([12, 10]);
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(h.maxRadius, 0);
          ctx.stroke();
        } else {
          ctx.fillStyle = "rgba(244, 63, 94, 0.45)";
          ctx.fillRect(0, -h.radius, h.maxRadius, h.radius * 2);
          ctx.fillStyle = "#fef08a";
          ctx.fillRect(0, -h.radius * 0.45, h.maxRadius, h.radius * 0.9);
        }
        ctx.restore();
      } else if (h.kind === "shockwave") {
        ctx.save();
        if (inTelegraph) {
          const t = h.age / h.telegraph;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.maxRadius * t, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
          ctx.lineWidth = 2;
          ctx.setLineDash([8, 8]);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
          ctx.strokeStyle = "#f97316";
          ctx.lineWidth = 10;
          ctx.stroke();
          ctx.strokeStyle = "#fef08a";
          ctx.lineWidth = 3;
          ctx.stroke();
        }
        ctx.restore();
      } else if (h.kind === "meteor") {
        ctx.save();
        if (inTelegraph) {
          const t = h.age / h.telegraph;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(239, 68, 68, ${0.12 + t * 0.22})`;
          ctx.fill();
          ctx.strokeStyle = "#ef4444";
          ctx.lineWidth = 2;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius * t, 0, Math.PI * 2);
          ctx.strokeStyle = "#fef08a";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else {
          const fade = 1 - (h.age - h.telegraph) / h.duration;
          ctx.beginPath();
          ctx.arc(h.x, h.y, h.radius * 1.15, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(251, 146, 60, ${Math.max(0, fade * 0.75)})`;
          ctx.fill();
        }
        ctx.restore();
      } else if (h.kind === "abduction") {
        ctx.save();
        const grad = ctx.createRadialGradient(h.x, h.y, 12, h.x, h.y, h.radius);
        grad.addColorStop(0, "rgba(192, 132, 252, 0.36)");
        grad.addColorStop(0.55, "rgba(168, 85, 247, 0.14)");
        grad.addColorStop(1, "rgba(168, 85, 247, 0)");
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();

        // Inward-collapsing gravity surge rings
        for (let k = 0; k < 3; k++) {
          const prog = ((this.elapsed * 1.5 + k / 3) % 1);
          const ringR = Math.max(12, h.radius * (1 - prog));
          ctx.beginPath();
          ctx.arc(h.x, h.y, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(216, 180, 254, ${0.15 + prog * 0.55})`;
          ctx.lineWidth = 2.5;
          ctx.stroke();
        }

        // Inward suction lines
        ctx.strokeStyle = config.giant_entity.color_hex;
        ctx.globalAlpha = 0.45;
        ctx.lineWidth = 2;
        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + this.elapsed * 2.2;
          const outer = h.radius * 0.92;
          const inner = h.radius * 0.32;
          ctx.beginPath();
          ctx.moveTo(h.x + Math.cos(a) * outer, h.y + Math.sin(a) * outer);
          ctx.lineTo(h.x + Math.cos(a + 0.25) * inner, h.y + Math.sin(a + 0.25) * inner);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      const alpha = Math.max(0, p.life / p.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (p.shape === "square") {
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      } else if (p.shape === "ring") {
        const r = p.size * (1.8 - alpha);
        ctx.beginPath();
        ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.stroke();
      } else if (p.shape === "heart") {
        ctx.fillStyle = p.color;
        ctx.font = "bold 12px sans-serif";
        ctx.textAlign = "center";
        ctx.fillText("♥", p.x, p.y);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawWeather(ctx: CanvasRenderingContext2D, config: WhatIfWorldConfig): void {
    const w = config.environment.weather;
    if (w === "clear") return;

    ctx.save();
    for (const d of this.weatherDrops) {
      ctx.globalAlpha = d.alpha;
      if (w === "heavy_rain") {
        ctx.strokeStyle = "#93c5fd";
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(d.x - 5, d.y + 18);
        ctx.stroke();
      } else if (w === "fire_ash") {
        ctx.fillStyle = d.size > 3 ? "#fb923c" : "#cbd5e1";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size * 0.7, 0, Math.PI * 2);
        ctx.fill();
      } else if (w === "alien_sky") {
        ctx.fillStyle = "#e879f9";
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (w === "zero_g") {
        ctx.strokeStyle = "#7dd3fc";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(d.x, d.y, d.size * 1.4, d.size * 1.4);
      }
    }
    ctx.restore();
  }
}
