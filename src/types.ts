/// <reference types="vite/client" />

export type MutatorId =
  | "ice_floor"
  | "low_gravity"
  | "magnet"
  | "worship"
  | "panic"
  | "giant_player"
  | "fragile_city"
  | "rain_of_stuff"
  | "reverse_controls"
  | "speed_up"
  | "chase"
  | "dark";

export type ThreatArchetype =
  | "kaiju"
  | "mecha"
  | "ufo"
  | "insect_queen"
  | "black_hole"
  | "none";

export type ThreatAttackType =
  | "heat_beam"
  | "shockwave"
  | "falling_debris"
  | "vortex"
  | "none";

export type ObjectiveType =
  | "survive_time"
  | "destroy_blocks"
  | "collect_items"
  | "reach_goal";

export type PaletteVariant =
  | "standard"
  | "crimson_paper"
  | "teal_ink"
  | "ochre_extra";

export interface WorldSpec {
  world_title: string;
  news_headline: string;
  mutators: MutatorId[];
  threat: {
    archetype: ThreatArchetype;
    attack_type: ThreatAttackType;
    name: string;
  };
  objective: {
    type: ObjectiveType;
    target_value: number;
    description: string;
  };
  palette_variant: PaletteVariant;
}

export type GamePhase = "intro" | "mid" | "rush" | "finish";

export interface GameHudState {
  hp: number;
  maxHp: number;
  score: number;
  combo: number;
  elapsed: number;
  duration: number;
  phase: GamePhase;
  phaseLabel: string;
  progressText: string;
  metricText: string;
  dashCooldownRatio: number; // 0 = ready, 1 = just used
  destroyedBuildings: number;
  knockedNpcs: number;
  finished: boolean;
  won: boolean;
  finishReason: string;
  reverseActive: boolean;
}

export const MUTATOR_IDS: readonly MutatorId[] = [
  "ice_floor",
  "low_gravity",
  "magnet",
  "worship",
  "panic",
  "giant_player",
  "fragile_city",
  "rain_of_stuff",
  "reverse_controls",
  "speed_up",
  "chase",
  "dark",
];

export const THREAT_ARCHETYPES: readonly ThreatArchetype[] = [
  "kaiju",
  "mecha",
  "ufo",
  "insect_queen",
  "black_hole",
  "none",
];

export const THREAT_ATTACK_TYPES: readonly ThreatAttackType[] = [
  "heat_beam",
  "shockwave",
  "falling_debris",
  "vortex",
  "none",
];

export const OBJECTIVE_TYPES: readonly ObjectiveType[] = [
  "survive_time",
  "destroy_blocks",
  "collect_items",
  "reach_goal",
];

export const PALETTE_VARIANTS: readonly PaletteVariant[] = [
  "standard",
  "crimson_paper",
  "teal_ink",
  "ochre_extra",
];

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

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)));
}

export function sanitizeWorldSpec(raw: unknown): WorldSpec {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const threatObj = (obj.threat && typeof obj.threat === "object" ? obj.threat : {}) as Record<string, unknown>;
  const objectiveObj = (obj.objective && typeof obj.objective === "object" ? obj.objective : {}) as Record<string, unknown>;

  const rawMutators = Array.isArray(obj.mutators) ? obj.mutators : [];
  const mutators: MutatorId[] = [];
  for (const item of rawMutators) {
    if (typeof item === "string" && (MUTATOR_IDS as readonly string[]).includes(item)) {
      const m = item as MutatorId;
      if (!mutators.includes(m)) mutators.push(m);
    }
    if (mutators.length >= 3) break;
  }
  if (mutators.length === 0) {
    mutators.push("panic", "fragile_city");
  }

  const archetype = pickEnum(threatObj.archetype, THREAT_ARCHETYPES, "kaiju");
  const attackType =
    archetype === "none"
      ? "none"
      : pickEnum(threatObj.attack_type, THREAT_ATTACK_TYPES, "heat_beam");

  const objType = pickEnum(objectiveObj.type, OBJECTIVE_TYPES, "survive_time");
  const targetVal =
    objType === "survive_time"
      ? clampInt(objectiveObj.target_value, 30, 45, 38)
      : objType === "destroy_blocks"
        ? clampInt(objectiveObj.target_value, 8, 28, 16)
        : objType === "collect_items"
          ? clampInt(objectiveObj.target_value, 5, 14, 8)
          : clampInt(objectiveObj.target_value, 28, 42, 35);

  return {
    world_title: sanitizeText(obj.world_title, "怪獣ガジラ都心上陸", 28),
    news_headline: sanitizeText(
      obj.news_headline,
      "都心に巨大怪獣ガジラ出現！熱線と衝撃波に警戒、ビルを突破して生き延びよ！",
      90
    ),
    mutators,
    threat: {
      archetype,
      attack_type: attackType,
      name: sanitizeText(threatObj.name, archetype === "none" ? "" : "怪獣ガジラ", 16),
    },
    objective: {
      type: objType,
      target_value: targetVal,
      description: sanitizeText(
        objectiveObj.description,
        objType === "survive_time"
          ? `${targetVal}秒間、街で生き延びろ`
          : objType === "destroy_blocks"
            ? `突進で建物を${targetVal}棟砕け`
            : objType === "collect_items"
              ? `スクープ印を${targetVal}個回収せよ`
              : `時間内に避難地点へ到達せよ`,
        48
      ),
    },
    palette_variant: pickEnum(obj.palette_variant, PALETTE_VARIANTS, "standard"),
  };
}
