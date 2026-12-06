/// <reference types="vite/client" />

export type NpcAiState =
  | "normal"
  | "panic_flee"
  | "chase_player"
  | "worship"
  | "chaos_bounce";

export type NpcVisualType =
  | "citizen"
  | "insect"
  | "zombie"
  | "slime"
  | "robot"
  | "ufo_mini";

export type GiantArchetype =
  | "none"
  | "kaiju"
  | "mecha"
  | "giant_human"
  | "ufo"
  | "meteor"
  | "insect"
  | "black_hole";

export type GiantAttackType =
  | "none"
  | "heat_beam"
  | "shockwave"
  | "projectile_rain"
  | "abduction";

export type WeatherType =
  | "clear"
  | "fire_ash"
  | "heavy_rain"
  | "alien_sky"
  | "zero_g";

export type ObjectiveType = "survive_time" | "reach_goal" | "collect_items";

export interface WhatIfWorldConfig {
  world_title: string;
  news_headline: string;
  physics: {
    friction: number;
    bounciness: number;
    speed_multiplier: number;
  };
  npc_behavior: {
    ai_state: NpcAiState;
    speed_multiplier: number;
    scale_multiplier: number;
    visual: NpcVisualType;
    count: number;
    color_hex: string;
  };
  giant_entity: {
    spawn: boolean;
    archetype: GiantArchetype;
    color_hex: string;
    attack_type: GiantAttackType;
    scale: number;
    count: number;
  };
  environment: {
    weather: WeatherType;
    camera_shake: boolean;
    bg_tint_hex: string;
  };
  objective: {
    type: ObjectiveType;
    target_value: number;
    description: string;
  };
}

export interface GameHudState {
  hp: number;
  maxHp: number;
  score: number;
  elapsed: number;
  progressText: string;
  metricText: string;
  destroyedBuildings: number;
  finished: boolean;
  won: boolean;
  finishReason: string;
}

export const AI_STATES: readonly NpcAiState[] = [
  "normal",
  "panic_flee",
  "chase_player",
  "worship",
  "chaos_bounce",
];

export const NPC_VISUALS: readonly NpcVisualType[] = [
  "citizen",
  "insect",
  "zombie",
  "slime",
  "robot",
  "ufo_mini",
];

export const GIANT_ARCHETYPES: readonly GiantArchetype[] = [
  "none",
  "kaiju",
  "mecha",
  "giant_human",
  "ufo",
  "meteor",
  "insect",
  "black_hole",
];

export const GIANT_ATTACK_TYPES: readonly GiantAttackType[] = [
  "none",
  "heat_beam",
  "shockwave",
  "projectile_rain",
  "abduction",
];

export const WEATHER_TYPES: readonly WeatherType[] = [
  "clear",
  "fire_ash",
  "heavy_rain",
  "alien_sky",
  "zero_g",
];

export const OBJECTIVE_TYPES: readonly ObjectiveType[] = [
  "survive_time",
  "reach_goal",
  "collect_items",
];

export function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

export function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      return (
        "#" +
        trimmed[1] +
        trimmed[1] +
        trimmed[2] +
        trimmed[2] +
        trimmed[3] +
        trimmed[3]
      );
    }
  }
  return fallback;
}

function pickEnum<T extends string>(value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function sanitizeText(value: unknown, fallback: string, maxLen: number): string {
  if (typeof value !== "string") return fallback;
  const clean = value.replace(/[\r\n\t]+/g, " ").trim();
  return clean.length > 0 ? clean.slice(0, maxLen) : fallback;
}

export function sanitizeWorldConfig(raw: unknown): WhatIfWorldConfig {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const phys = (obj.physics && typeof obj.physics === "object" ? obj.physics : {}) as Record<string, unknown>;
  const npc = (obj.npc_behavior && typeof obj.npc_behavior === "object" ? obj.npc_behavior : {}) as Record<string, unknown>;
  const giant = (obj.giant_entity && typeof obj.giant_entity === "object" ? obj.giant_entity : {}) as Record<string, unknown>;
  const env = (obj.environment && typeof obj.environment === "object" ? obj.environment : {}) as Record<string, unknown>;
  const objective = (obj.objective && typeof obj.objective === "object" ? obj.objective : {}) as Record<string, unknown>;

  const archetype = pickEnum(giant.archetype, GIANT_ARCHETYPES, "none");
  const spawn = Boolean(giant.spawn) && archetype !== "none";
  const attackType = spawn ? pickEnum(giant.attack_type, GIANT_ATTACK_TYPES, "shockwave") : "none";
  const objType = pickEnum(objective.type, OBJECTIVE_TYPES, "survive_time");
  const defaultTarget = objType === "collect_items" ? 8 : 20;
  const npcVisual = pickEnum(npc.visual, NPC_VISUALS, "citizen");
  const defaultNpcColor =
    npcVisual === "insect"
      ? "#27272a"
      : npcVisual === "zombie"
        ? "#84cc16"
        : npcVisual === "slime"
          ? "#38bdf8"
          : npcVisual === "robot"
            ? "#94a3b8"
            : npcVisual === "ufo_mini"
              ? "#c084fc"
              : "#fde047";

  return {
    world_title: sanitizeText(obj.world_title, "不思議なもしもの街", 40),
    news_headline: sanitizeText(obj.news_headline, "【速報】市内全域で原因不明の異変が発生中！市民は冷静に行動してください。", 110),
    physics: {
      friction: clampNumber(phys.friction, 0.7, 0.99, 0.86),
      bounciness: clampNumber(phys.bounciness, 0.0, 1.0, 0.35),
      speed_multiplier: clampNumber(phys.speed_multiplier, 0.3, 3.0, 1.0),
    },
    npc_behavior: {
      ai_state: pickEnum(npc.ai_state, AI_STATES, "normal"),
      speed_multiplier: clampNumber(npc.speed_multiplier, 0.2, 3.0, 1.0),
      scale_multiplier: clampNumber(npc.scale_multiplier, 0.5, 2.5, 1.0),
      visual: npcVisual,
      count: Math.round(clampNumber(npc.count, 10, 65, 25)),
      color_hex: sanitizeHexColor(npc.color_hex, defaultNpcColor),
    },
    giant_entity: {
      spawn,
      archetype: spawn ? archetype : "none",
      color_hex: sanitizeHexColor(giant.color_hex, "#ef4444"),
      attack_type: attackType,
      scale: clampNumber(giant.scale, 1.0, 4.0, 2.0),
      count: spawn ? Math.round(clampNumber(giant.count, 1, 5, 1)) : 0,
    },
    environment: {
      weather: pickEnum(env.weather, WEATHER_TYPES, "clear"),
      camera_shake: Boolean(env.camera_shake),
      bg_tint_hex: sanitizeHexColor(env.bg_tint_hex, "#1e293b"),
    },
    objective: {
      type: objType,
      target_value: Math.round(clampNumber(objective.target_value, 3, 60, defaultTarget)),
      description: sanitizeText(
        objective.description,
        objType === "survive_time"
          ? "指定時間まで生き延びろ！"
          : objType === "reach_goal"
            ? "制限時間内に脱出ビーコンへ到達せよ！"
            : "街に散らばるエネルギーコアを回収せよ！",
        60
      ),
    },
  };
}
