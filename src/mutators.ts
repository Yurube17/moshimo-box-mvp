import type { MutatorId } from "./types";

export interface MutatorMeta {
  id: MutatorId;
  label: string;
}

export const MUTATOR_META: Record<MutatorId, MutatorMeta> = {
  ice_floor: { id: "ice_floor", label: "全面凍結" },
  low_gravity: { id: "low_gravity", label: "低重力" },
  magnet: { id: "magnet", label: "群衆吸引" },
  worship: { id: "worship", label: "熱狂崇拝" },
  panic: { id: "panic", label: "住民恐慌" },
  giant_player: { id: "giant_player", label: "自機巨大化" },
  fragile_city: { id: "fragile_city", label: "連鎖崩壊" },
  rain_of_stuff: { id: "rain_of_stuff", label: "空から落下" },
  reverse_controls: { id: "reverse_controls", label: "左右反転" },
  speed_up: { id: "speed_up", label: "倍速進行" },
  chase: { id: "chase", label: "一斉追跡" },
  dark: { id: "dark", label: "停電暗闇" },
};

export interface ResolvedMutatorRules {
  // Fixed, code-controlled gameplay parameters (never raw LLM floats)
  playerRadius: number;
  playerAccel: number;
  playerMaxSpeed: number;
  playerFriction: number;
  wallBounce: number;
  dashSpeed: number;
  dashDuration: number;
  dashDrag: number;
  dashSmashRadiusBonus: number;
  simSpeedFactor: number;
  npcFlyDuration: number;
  npcFlyDrag: number;
  npcLaunchSpeed: number;
  npcMaxBounces: number;
  debrisLifeScale: number;
  debrisSpeedScale: number;
  // Behavioral flags
  iceFloor: boolean;
  lowGravity: boolean;
  magnet: boolean;
  worship: boolean;
  panic: boolean;
  giantPlayer: boolean;
  fragileCity: boolean;
  rainOfStuff: boolean;
  reverseControls: boolean;
  speedUp: boolean;
  chase: boolean;
  dark: boolean;
}

export function resolveMutatorRules(mutators: readonly MutatorId[]): ResolvedMutatorRules {
  const has = (id: MutatorId) => mutators.includes(id);

  const iceFloor = has("ice_floor");
  const lowGravity = has("low_gravity");
  const magnet = has("magnet");
  const worship = has("worship");
  const panic = has("panic");
  const giantPlayer = has("giant_player");
  const fragileCity = has("fragile_city");
  const rainOfStuff = has("rain_of_stuff");
  const reverseControls = has("reverse_controls");
  const speedUp = has("speed_up");
  const chase = has("chase");
  const dark = has("dark");

  return {
    playerRadius: giantPlayer ? 31 : 22,
    playerAccel: iceFloor ? 660 : lowGravity ? 880 : 1480,
    playerMaxSpeed: iceFloor ? 365 : lowGravity ? 335 : 310,
    playerFriction: iceFloor ? 0.974 : lowGravity ? 0.942 : 0.875,
    wallBounce: iceFloor ? 0.8 : lowGravity ? 0.6 : 0.35,
    dashSpeed: (lowGravity ? 830 : iceFloor ? 780 : 730) * (speedUp ? 1.1 : 1),
    dashDuration: lowGravity ? 0.33 : 0.24,
    dashDrag: lowGravity ? 0.982 : iceFloor ? 0.972 : 0.945,
    dashSmashRadiusBonus: giantPlayer ? 14 : 5,
    simSpeedFactor: speedUp ? 1.24 : 1.0,
    npcFlyDuration: lowGravity ? 1.15 : 0.65,
    npcFlyDrag: lowGravity ? 0.988 : 0.96,
    npcLaunchSpeed: lowGravity ? 780 : 620,
    npcMaxBounces: lowGravity ? 3 : 2,
    debrisLifeScale: lowGravity ? 1.6 : 1.0,
    debrisSpeedScale: lowGravity ? 1.35 : 1.0,
    iceFloor,
    lowGravity,
    magnet,
    worship,
    panic,
    giantPlayer,
    fragileCity,
    rainOfStuff,
    reverseControls,
    speedUp,
    chase,
    dark,
  };
}
