export interface PlayerEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  radius: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  dashTimer: number;
  dashCooldown: number;
  dashMaxCooldown: number;
  dashHitCount: number;
}

export interface DashAfterimage {
  x: number;
  y: number;
  facing: number;
  radius: number;
  life: number;
  maxLife: number;
}

export interface BuildingBlock {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  hp: number;
  destroyed: boolean;
  hitFlash: number;
  floors: number;
}

export interface NpcEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  phase: number;
  wanderAngle: number;
  wanderTimer: number;
  // Knockback / flying state when hit by player dash
  flying: boolean;
  flyTimer: number;
  spin: number;
  angle: number;
  bounces: number;
  dead: boolean;
  respawnTimer: number;
}

export interface ThreatEntity {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  walkPhase: number;
  attackCooldown: number;
  windupGlow: number;
}

export interface TelegraphAttack {
  kind: "heat_beam" | "shockwave" | "falling_debris" | "vortex";
  x: number;
  y: number;
  angle: number;
  radius: number;
  maxRadius: number;
  beamWidth: number;
  age: number;
  telegraph: number;
  duration: number;
  fired: boolean;
}

export interface DebrisParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  angle: number;
  spin: number;
  life: number;
  maxLife: number;
  kind: "chunk" | "ring" | "spark" | "dust";
  fill: "paper" | "ink" | "accent" | "gold";
}

export interface FloatingPopup {
  x: number;
  y: number;
  vy: number;
  text: string;
  subText?: string;
  life: number;
  maxLife: number;
  emphasize: boolean;
}

export interface CollectibleItem {
  x: number;
  y: number;
  pulse: number;
}

export interface StickInputVisual {
  active: boolean;
  originX: number;
  originY: number;
  curX: number;
  curY: number;
}
