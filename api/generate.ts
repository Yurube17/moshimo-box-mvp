import { createHash } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";
import {
  AI_STATES,
  GIANT_ARCHETYPES,
  GIANT_ATTACK_TYPES,
  OBJECTIVE_TYPES,
  sanitizeWorldConfig,
  WEATHER_TYPES,
  type WhatIfWorldConfig,
} from "../src/types";

const CACHE_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const SYSTEM_INSTRUCTION = `あなたは2D見下ろし型アクション箱庭ゲーム「もしもボックス 2D」の世界改変パラメータ生成AIです。
ユーザーの「もしも○○だったら」という入力を解釈し、ゲームが最も楽しくカオスで納得感のある展開になる JSON (WhatIfWorldConfig) のみを出力してください。

必須ルール:
1. 実在の版権キャラクター・作品名・企業名・著名人名などの固有名詞が含まれる場合、必ずユーモラスで分かりやすいパロディ名へ変換して world_title / news_headline / description に反映すること（例: ゴジラ→ガジラ、ガンダム→ガンダモ 等）。
2. world_title は20文字前後のキャッチーな日本語タイトル、news_headline は臨場感ある緊急速報テロップ（40〜75文字程度）、objective.description は簡潔な日本語クリア条件にすること。
3. 以下の数値範囲を厳守すること:
   - physics.friction: 0.7〜0.99（氷・無重力なら 0.96〜0.99、通常は 0.82〜0.88）
   - physics.bounciness: 0.0〜1.0（スーパーボール・無重力なら 0.85〜1.0）
   - physics.speed_multiplier: 0.3〜3.0
   - npc_behavior.speed_multiplier: 0.2〜3.0
   - npc_behavior.scale_multiplier: 0.5〜2.5
   - giant_entity.scale: 1.0〜4.0（spawn=false なら archetype="none", attack_type="none"）
   - objective.target_value: 3〜60（survive_time / reach_goal は 15〜30秒、collect_items は 5〜12個が目安）
4. color_hex / bg_tint_hex は必ず #RRGGBB 形式にすること。`;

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
      },
      required: ["ai_state", "speed_multiplier", "scale_multiplier"],
    },
    giant_entity: {
      type: Type.OBJECT,
      properties: {
        spawn: { type: Type.BOOLEAN },
        archetype: { type: Type.STRING, enum: [...GIANT_ARCHETYPES] },
        color_hex: { type: Type.STRING },
        attack_type: { type: Type.STRING, enum: [...GIANT_ATTACK_TYPES] },
        scale: { type: Type.NUMBER },
      },
      required: ["spawn", "archetype", "color_hex", "attack_type", "scale"],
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

  // Check explicit ALLOWED_ORIGINS allowlist
  const envAllowed = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  if (envAllowed.includes(normalizedOrigin)) {
    return true;
  }

  // Check same-host match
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
  return `moshimo:world:v1:${hash}`;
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

  // Parse & validate prompt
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

  // IP Rate Limit (3 requests / 1 minute sliding window)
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

  // Cache lookup (7-day TTL)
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

    const response = await ai.models.generateContent({
      model,
      contents: `もしも「${prompt}」だったら`,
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
