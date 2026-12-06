import { createHash } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const CACHE_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const AI_STATES = [
  "normal",
  "panic_flee",
  "chase_player",
  "worship",
  "chaos_bounce",
] as const;

const NPC_VISUALS = [
  "citizen",
  "insect",
  "zombie",
  "slime",
  "robot",
  "ufo_mini",
] as const;

const GIANT_ARCHETYPES = [
  "none",
  "kaiju",
  "mecha",
  "giant_human",
  "ufo",
  "meteor",
  "insect",
  "black_hole",
] as const;

const GIANT_ATTACK_TYPES = [
  "none",
  "heat_beam",
  "shockwave",
  "projectile_rain",
  "abduction",
] as const;

const WEATHER_TYPES = [
  "clear",
  "fire_ash",
  "heavy_rain",
  "alien_sky",
  "zero_g",
] as const;

const OBJECTIVE_TYPES = ["survive_time", "reach_goal", "collect_items"] as const;

interface WhatIfWorldConfig {
  world_title: string;
  news_headline: string;
  physics: {
    friction: number;
    bounciness: number;
    speed_multiplier: number;
  };
  npc_behavior: {
    ai_state: (typeof AI_STATES)[number];
    speed_multiplier: number;
    scale_multiplier: number;
    visual: (typeof NPC_VISUALS)[number];
    count: number;
    color_hex: string;
  };
  giant_entity: {
    spawn: boolean;
    archetype: (typeof GIANT_ARCHETYPES)[number];
    color_hex: string;
    attack_type: (typeof GIANT_ATTACK_TYPES)[number];
    scale: number;
    count: number;
  };
  environment: {
    weather: (typeof WEATHER_TYPES)[number];
    camera_shake: boolean;
    bg_tint_hex: string;
  };
  objective: {
    type: (typeof OBJECTIVE_TYPES)[number];
    target_value: number;
    description: string;
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function sanitizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) return trimmed;
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
      return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`;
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

function sanitizeWorldConfig(raw: unknown): WhatIfWorldConfig {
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
    news_headline: sanitizeText(
      obj.news_headline,
      "【速報】市内全域で原因不明の異変が発生中！市民は冷静に行動してください。",
      110
    ),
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

const SYSTEM_INSTRUCTION = `あなたは2D見下ろし型アクション箱庭ゲーム「もしもボックス 2D」の世界改変パラメータ生成AIです。
ユーザーの「もしも○○」という入力を解釈し、ゲームが最も楽しくカオスで納得感のある展開になる JSON (WhatIfWorldConfig) のみを出力してください。

必須ルール:
1. 実在の版権キャラクター・作品名・企業名・著名人名などの固有名詞が含まれる場合、必ずユーモラスで分かりやすいパロディ名へ変換して world_title / news_headline / description に反映すること（例: ゴジラ→ガジラ、ガンダム→ガンダモ、地球防衛軍→地球守り隊 等）。
2. world_title は20文字前後のキャッチーな日本語タイトル、news_headline は臨場感ある緊急速報テロップ（40〜75文字程度）、objective.description は簡潔な日本語クリア条件にすること。
3. 「大量」「大群」「無数」「群れ」「埋め尽くす」といった多数出現の表現がある場合、1体のボスだけにせず必ず大群感を演出すること:
   - npc_behavior.count を 45〜65 に設定し、適切な npc_behavior.visual を選ぶ:
     * アリ・蜘蛛・ハチ・虫 → visual="insect", color_hex="#27272a" や "#991b1b" 等
     * ゾンビ・亡霊 → visual="zombie", color_hex="#84cc16"
     * スライム・プリン・ゼリー → visual="slime", color_hex="#facc15" や "#38bdf8"
     * 小型ロボ・ドローン → visual="robot", color_hex="#94a3b8"
     * UFO軍団 → visual="ufo_mini", color_hex="#c084fc"
     * 通常の人間・市民 → visual="citizen"
   - 敵の大群が襲ってくる場合は npc_behavior.ai_state="chase_player"、巨大虫なら scale_multiplier=1.5〜2.2 にする。
   - さらに親玉・女王個体・複数ボスが似合う場合は giant_entity.count を 2〜4（単体ボスなら 1、不要なら spawn=false & count=0）に設定する。虫の親玉は archetype="insect" を使う。
   - ブラックホール・重力崩壊・竜巻・渦・すべてを吸い込む異変の場合は必ず giant_entity.archetype="black_hole", giant_entity.attack_type="abduction", giant_entity.color_hex="#a855f7"（または"#f97316"）, environment.weather="zero_g" または "alien_sky" を選ぶこと（自機・住民・建物すべてを強力に吸い込む演出になる）。
4. 数値範囲を厳守すること:
   - physics.friction: 0.7〜0.99（氷・無重力なら 0.96〜0.99、通常は 0.82〜0.88）
   - physics.bounciness: 0.0〜1.0（スーパーボール・無重力・プリンなら 0.80〜1.0）
   - physics.speed_multiplier: 0.3〜3.0
   - npc_behavior.speed_multiplier: 0.2〜3.0（大群 chase_player 時は逃げ切れるよう 0.9〜1.35 が快適）
   - npc_behavior.scale_multiplier: 0.5〜2.5
   - npc_behavior.count: 10〜65（通常市民は 25、大群は 45〜65）
   - giant_entity.scale: 1.0〜4.0（複数体 count>=2 のときは 1.4〜2.4 程度が見やすい）
   - giant_entity.count: 1〜5（spawn=false なら 0, archetype="none", attack_type="none"）
   - objective.target_value: 3〜60（survive_time / reach_goal は 15〜30秒、collect_items は 5〜12個が目安）
5. color_hex / bg_tint_hex は必ず #RRGGBB 形式にすること。`;

const WORLD_CONFIG_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    world_title: { type: Type.STRING },
    news_headline: { type: Type.STRING },
    physics: {
      type: Type.OBJECT,
      properties: {
        friction: { type: Type.NUMBER },
        bounciness: { type: Type.NUMBER },
        speed_multiplier: { type: Type.NUMBER },
      },
      required: ["friction", "bounciness", "speed_multiplier"],
    },
    npc_behavior: {
      type: Type.OBJECT,
      properties: {
        ai_state: { type: Type.STRING, enum: [...AI_STATES] },
        speed_multiplier: { type: Type.NUMBER },
        scale_multiplier: { type: Type.NUMBER },
        visual: { type: Type.STRING, enum: [...NPC_VISUALS] },
        count: { type: Type.INTEGER },
        color_hex: { type: Type.STRING },
      },
      required: ["ai_state", "speed_multiplier", "scale_multiplier", "visual", "count", "color_hex"],
    },
    giant_entity: {
      type: Type.OBJECT,
      properties: {
        spawn: { type: Type.BOOLEAN },
        archetype: { type: Type.STRING, enum: [...GIANT_ARCHETYPES] },
        color_hex: { type: Type.STRING },
        attack_type: { type: Type.STRING, enum: [...GIANT_ATTACK_TYPES] },
        scale: { type: Type.NUMBER },
        count: { type: Type.INTEGER },
      },
      required: ["spawn", "archetype", "color_hex", "attack_type", "scale", "count"],
    },
    environment: {
      type: Type.OBJECT,
      properties: {
        weather: { type: Type.STRING, enum: [...WEATHER_TYPES] },
        camera_shake: { type: Type.BOOLEAN },
        bg_tint_hex: { type: Type.STRING },
      },
      required: ["weather", "camera_shake", "bg_tint_hex"],
    },
    objective: {
      type: Type.OBJECT,
      properties: {
        type: { type: Type.STRING, enum: [...OBJECTIVE_TYPES] },
        target_value: { type: Type.INTEGER },
        description: { type: Type.STRING },
      },
      required: ["type", "target_value", "description"],
    },
  },
  required: [
    "world_title",
    "news_headline",
    "physics",
    "npc_behavior",
    "giant_entity",
    "environment",
    "objective",
  ],
};

let cachedRedis: Redis | null | undefined;
let cachedRatelimit: Ratelimit | null | undefined;

function getRedisClient(): Redis | null {
  if (cachedRedis !== undefined) return cachedRedis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) {
    cachedRedis = null;
    return null;
  }
  cachedRedis = new Redis({ url, token });
  return cachedRedis;
}

function getRatelimiter(): Ratelimit | null {
  if (cachedRatelimit !== undefined) return cachedRatelimit;
  const redis = getRedisClient();
  if (!redis) {
    cachedRatelimit = null;
    return null;
  }
  cachedRatelimit = new Ratelimit({
    redis,
    limiter: Ratelimit.slidingWindow(3, "1 m"),
    prefix: "moshimo:rl",
  });
  return cachedRatelimit;
}

function getFirstHeader(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

function isOriginAllowed(req: VercelRequest): boolean {
  if (!process.env.VERCEL) return true;

  let origin = getFirstHeader(req.headers.origin).trim();
  if (!origin) {
    const referer = getFirstHeader(req.headers.referer).trim();
    if (referer) {
      try {
        origin = new URL(referer).origin;
      } catch {
        origin = "";
      }
    }
  }
  if (!origin) return false;

  const normalizedOrigin = origin.replace(/\/+$/, "");

  const envAllowed = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (envAllowed.includes(normalizedOrigin)) {
    return true;
  }

  const rawHost =
    getFirstHeader(req.headers["x-forwarded-host"]).split(",")[0]?.trim() ||
    getFirstHeader(req.headers.host).trim();
  if (!rawHost) return false;

  try {
    const parsedOrigin = new URL(normalizedOrigin);
    return parsedOrigin.host === rawHost;
  } catch {
    return false;
  }
}

function getClientIp(req: VercelRequest): string {
  const forwarded = getFirstHeader(req.headers["x-forwarded-for"]);
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = getFirstHeader(req.headers["x-real-ip"]).trim();
  if (realIp) return realIp;
  return req.socket?.remoteAddress || "unknown";
}

function buildCacheKey(prompt: string): string {
  const normalized = prompt.normalize("NFKC").trim().toLowerCase();
  const hash = createHash("sha256").update(normalized).digest("hex");
  return `moshimo:world:v3:${hash}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse): Promise<void> {
  if (req.method === "OPTIONS") {
    if (!isOriginAllowed(req)) {
      res.status(403).json({ error: "Forbidden origin" });
      return;
    }
    res.status(204).end();
    return;
  }

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!isOriginAllowed(req)) {
    res.status(403).json({ error: "Forbidden origin" });
    return;
  }

  let rawPrompt = "";
  if (req.body && typeof req.body === "object" && "prompt" in req.body) {
    rawPrompt = String((req.body as { prompt?: unknown }).prompt ?? "");
  } else if (typeof req.body === "string") {
    try {
      const parsed = JSON.parse(req.body) as { prompt?: unknown };
      rawPrompt = String(parsed.prompt ?? "");
    } catch {
      res.status(400).json({ error: "Invalid JSON body" });
      return;
    }
  }

  const prompt = rawPrompt.trim();
  if (!prompt || prompt.length > 60) {
    res.status(400).json({ error: "Prompt must be between 1 and 60 characters" });
    return;
  }

  const ratelimit = getRatelimiter();
  if (ratelimit) {
    try {
      const ip = getClientIp(req);
      const { success, reset } = await ratelimit.limit(ip);
      if (!success) {
        const retryAfter = Math.max(1, Math.ceil((reset - Date.now()) / 1000));
        res.setHeader("Retry-After", String(retryAfter));
        res.status(429).json({
          error: "Too many requests",
          retryAfter,
        });
        return;
      }
    } catch (err) {
      console.error("Rate limit error:", err);
    }
  }

  const redis = getRedisClient();
  const cacheKey = buildCacheKey(prompt);
  if (redis) {
    try {
      const cached = await redis.get<WhatIfWorldConfig>(cacheKey);
      if (cached) {
        const sanitized = sanitizeWorldConfig(cached);
        res.setHeader("X-Cache", "HIT");
        res.status(200).json(sanitized);
        return;
      }
    } catch (err) {
      console.error("Redis cache read error:", err);
    }
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "GEMINI_API_KEY is not configured" });
    return;
  }

  try {
    const ai = new GoogleGenAI({ apiKey });
    const model = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
    const promptSentence = /^(もしも|もし)/.test(prompt) ? prompt : `もしも${prompt}`;

    const response = await ai.models.generateContent({
      model,
      contents: `ユーザーの「もしも」設定: ${promptSentence}`,
      config: {
        systemInstruction: SYSTEM_INSTRUCTION,
        responseMimeType: "application/json",
        responseSchema: WORLD_CONFIG_SCHEMA,
        temperature: 0.9,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API");
    }

    const parsed = JSON.parse(text);
    const sanitized = sanitizeWorldConfig(parsed);

    if (redis) {
      try {
        await redis.set(cacheKey, sanitized, { ex: CACHE_TTL_SECONDS });
      } catch (err) {
        console.error("Redis cache write error:", err);
      }
    }

    res.setHeader("X-Cache", "MISS");
    res.status(200).json(sanitized);
  } catch (err) {
    console.error("Gemini generation error:", err);
    res.status(502).json({ error: "Failed to generate world config" });
  }
}
