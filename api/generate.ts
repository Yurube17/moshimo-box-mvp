import { createHash } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { Ratelimit } from "@upstash/ratelimit";
import { Redis } from "@upstash/redis";

const CACHE_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days

const MUTATOR_IDS = [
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
] as const;

const THREAT_ARCHETYPES = [
  "kaiju",
  "mecha",
  "ufo",
  "insect_queen",
  "black_hole",
  "none",
] as const;

const THREAT_ATTACK_TYPES = [
  "heat_beam",
  "shockwave",
  "falling_debris",
  "vortex",
  "none",
] as const;

const OBJECTIVE_TYPES = [
  "survive_time",
  "destroy_blocks",
  "collect_items",
  "reach_goal",
] as const;

const PALETTE_VARIANTS = [
  "standard",
  "crimson_paper",
  "teal_ink",
  "ochre_extra",
] as const;

type MutatorId = (typeof MUTATOR_IDS)[number];

interface WorldSpec {
  world_title: string;
  news_headline: string;
  mutators: MutatorId[];
  threat: {
    archetype: (typeof THREAT_ARCHETYPES)[number];
    attack_type: (typeof THREAT_ATTACK_TYPES)[number];
    name: string;
  };
  objective: {
    type: (typeof OBJECTIVE_TYPES)[number];
    target_value: number;
    description: string;
  };
  palette_variant: (typeof PALETTE_VARIANTS)[number];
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

function clampInt(value: unknown, min: number, max: number, fallback: number): number {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.round(Math.min(max, Math.max(min, num)));
}

function sanitizeWorldSpec(raw: unknown): WorldSpec {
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
        ? clampInt(objectiveObj.target_value, 8, 24, 14)
        : objType === "collect_items"
          ? clampInt(objectiveObj.target_value, 5, 12, 8)
          : clampInt(objectiveObj.target_value, 28, 42, 35);

  return {
    world_title: sanitizeText(obj.world_title, "怪獣ガジラ都心上陸", 28),
    news_headline: sanitizeText(
      obj.news_headline,
      "市内全域で前代未聞の異変発生。突進で建物を砕きながら切り抜けよ。",
      90
    ),
    mutators,
    threat: {
      archetype,
      attack_type: attackType,
      name: sanitizeText(threatObj.name, archetype === "none" ? "" : "謎の巨大脅威", 16),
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
              ? `スクープを${targetVal}個回収せよ`
              : `時間内に避難地点へ到達せよ`,
        48
      ),
    },
    palette_variant: pickEnum(obj.palette_variant, PALETTE_VARIANTS, "standard"),
  };
}

const SYSTEM_INSTRUCTION = `あなたは号外新聞風2Dアクションゲーム「もしも号外」の編集長AIです。
ユーザーの「もしも」入力を読み取り、遊び方が最も面白く変化するよう **2〜3個のミューテーター(ルール部品)** と脅威・目標・紙面見出しを JSON (WorldSpec) のみで出力してください。

必須ルール:
1. 実在の版権キャラクター・作品名・企業名・著名人名などの固有名詞が含まれる場合、必ずユーモラスで分かりやすいパロディ名へ変換して world_title / news_headline / threat.name に反映すること（例: ゴジラ→ガジラ、ガンダム→ガンダモ、地球防衛軍→地球守り隊 等）。
2. 新聞の号外らしい歯切れの良い日本語にすること（絵文字禁止）。world_title は18文字前後、news_headline は35〜65文字程度。
3. mutators は以下から入力内容に最も合うものを **必ず2〜3個** 選ぶこと（強度数値はゲーム側で固定される）:
   - ice_floor: 床が氷で滑る
   - low_gravity: 低重力・ロングダッシュ・ふわふわ飛ぶ
   - magnet: NPCがプレイヤーへ引き寄せられる
   - worship: NPCがプレイヤーを囲んで崇拝追従
   - panic: NPCが脅威から逃げ回る
   - giant_player: プレイヤーが巨大化し破壊力上昇
   - fragile_city: 建物が一撃で連鎖崩壊する
   - rain_of_stuff: 空から落下物が降る（隕石・アリ・瓦礫など）
   - reverse_controls: 時おり左右操作が反転する
   - speed_up: 全体テンポが加速
   - chase: NPCが一斉にプレイヤーを追跡（巨大虫の大群・ゾンビ等）
   - dark: 停電・暗闇でプレイヤー周囲だけ見える
4. threat.archetype は kaiju / mecha / ufo / insect_queen / black_hole / none から最も合う1つを選ぶ（大群中心で巨大敵が不要なら none も可）。
5. objective.type は survive_time (32〜42秒) / destroy_blocks (10〜18棟) / collect_items (6〜10個) / reach_goal (32〜40秒) から遊びに合うものを大胆に使い分けること（同じ survive_time ばかり選ばない）。objective.description はスマホHUDで潰れないよう 10〜14文字以内の短い目標文（例:「36秒生き延びろ」「自力で14棟砕け」「スクープ8個回収」「避難先へ駆け込め」）にすること。
6. palette_variant は standard（王道）/ crimson_paper（災害・怪獣）/ teal_ink（氷・SF・宇宙）/ ochre_extra（カオス・群衆）から1つ選ぶ。`;

const WORLD_SPEC_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    world_title: { type: Type.STRING },
    news_headline: { type: Type.STRING },
    mutators: {
      type: Type.ARRAY,
      items: { type: Type.STRING, enum: [...MUTATOR_IDS] },
      minItems: "2",
      maxItems: "3",
    },
    threat: {
      type: Type.OBJECT,
      properties: {
        archetype: { type: Type.STRING, enum: [...THREAT_ARCHETYPES] },
        attack_type: { type: Type.STRING, enum: [...THREAT_ATTACK_TYPES] },
        name: { type: Type.STRING },
      },
      required: ["archetype", "attack_type", "name"],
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
    palette_variant: { type: Type.STRING, enum: [...PALETTE_VARIANTS] },
  },
  required: [
    "world_title",
    "news_headline",
    "mutators",
    "threat",
    "objective",
    "palette_variant",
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
  return `moshimo:world:v5:${hash}`;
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
      const cached = await redis.get<WorldSpec>(cacheKey);
      if (cached) {
        const sanitized = sanitizeWorldSpec(cached);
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
        responseSchema: WORLD_SPEC_SCHEMA,
        temperature: 0.85,
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API");
    }

    const parsed = JSON.parse(text);
    const sanitized = sanitizeWorldSpec(parsed);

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
    res.status(502).json({ error: "Failed to generate world spec" });
  }
}
