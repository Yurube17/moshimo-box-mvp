import "./style.css";
import { MoshimoGame } from "./game";
import { generateMockWorld, PRESETS } from "./mock";
import {
  AI_STATES,
  GIANT_ARCHETYPES,
  GIANT_ATTACK_TYPES,
  NPC_VISUALS,
  OBJECTIVE_TYPES,
  sanitizeWorldConfig,
  WEATHER_TYPES,
  type GameHudState,
  type WhatIfWorldConfig,
} from "./types";

const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

// DOM references
const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const hudEl = document.getElementById("hud") as HTMLElement;
const newsHeadlineEl = document.getElementById("news-headline") as HTMLElement;
const hudHpEl = document.getElementById("hud-hp") as HTMLElement;
const hudObjectiveEl = document.getElementById("hud-objective") as HTMLElement;
const hudProgressEl = document.getElementById("hud-progress") as HTMLElement;
const btnChangeWhatif = document.getElementById("btn-change-whatif") as HTMLButtonElement;

const overlayStart = document.getElementById("overlay-start") as HTMLElement;
const overlayLoading = document.getElementById("overlay-loading") as HTMLElement;
const overlayResult = document.getElementById("overlay-result") as HTMLElement;
const modeBadge = document.getElementById("mode-badge") as HTMLElement;

const form = document.getElementById("whatif-form") as HTMLFormElement;
const inputEl = document.getElementById("whatif-input") as HTMLInputElement;
const charCountEl = document.getElementById("char-count") as HTMLElement;
const formErrorEl = document.getElementById("form-error") as HTMLElement;
const btnSubmit = document.getElementById("btn-submit") as HTMLButtonElement;
const presetListEl = document.getElementById("preset-list") as HTMLElement;

const resultBadgeEl = document.getElementById("result-badge") as HTMLElement;
const resultTitleEl = document.getElementById("result-title") as HTMLElement;
const resultDescEl = document.getElementById("result-desc") as HTMLElement;
const resultScoreEl = document.getElementById("result-score") as HTMLElement;
const resultMetricEl = document.getElementById("result-metric") as HTMLElement;
const resultBuildingsEl = document.getElementById("result-buildings") as HTMLElement;
const btnRetry = document.getElementById("btn-retry") as HTMLButtonElement;
const btnShareX = document.getElementById("btn-share-x") as HTMLButtonElement;
const btnCopyUrl = document.getElementById("btn-copy-url") as HTMLButtonElement;
const btnNewWhatif = document.getElementById("btn-new-whatif") as HTMLButtonElement;
const toastEl = document.getElementById("toast") as HTMLElement;

let currentConfig: WhatIfWorldConfig | null = null;
let currentPrompt = "";
let toastTimer = 0;
let rateLimitTimer = 0;
let rateLimitRemaining = 0;

const game = new MoshimoGame(canvas, handleHudUpdate);

modeBadge.textContent = USE_MOCK ? "MOCK MODE" : "AI LIVE";

function showToast(message: string, durationMs = 2800): void {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toastEl.classList.add("hidden");
  }, durationMs);
}

// Base64URL + optional deflate-raw compression for ?w= sharing
function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function packConfig(c: WhatIfWorldConfig): unknown[] {
  return [
    c.world_title,
    c.news_headline,
    Math.round(c.physics.friction * 1000),
    Math.round(c.physics.bounciness * 100),
    Math.round(c.physics.speed_multiplier * 100),
    Math.max(0, AI_STATES.indexOf(c.npc_behavior.ai_state)),
    Math.round(c.npc_behavior.speed_multiplier * 100),
    Math.round(c.npc_behavior.scale_multiplier * 100),
    c.giant_entity.spawn ? 1 : 0,
    Math.max(0, GIANT_ARCHETYPES.indexOf(c.giant_entity.archetype)),
    c.giant_entity.color_hex.replace("#", ""),
    Math.max(0, GIANT_ATTACK_TYPES.indexOf(c.giant_entity.attack_type)),
    Math.round(c.giant_entity.scale * 100),
    Math.max(0, WEATHER_TYPES.indexOf(c.environment.weather)),
    c.environment.camera_shake ? 1 : 0,
    c.environment.bg_tint_hex.replace("#", ""),
    Math.max(0, OBJECTIVE_TYPES.indexOf(c.objective.type)),
    c.objective.target_value,
    c.objective.description,
    Math.max(0, NPC_VISUALS.indexOf(c.npc_behavior.visual)),
    c.npc_behavior.count,
    c.npc_behavior.color_hex.replace("#", ""),
    c.giant_entity.count,
  ];
}

function unpackConfig(parsed: unknown): WhatIfWorldConfig {
  if (!Array.isArray(parsed) || parsed.length < 19) {
    return sanitizeWorldConfig(parsed);
  }
  return sanitizeWorldConfig({
    world_title: parsed[0],
    news_headline: parsed[1],
    physics: {
      friction: Number(parsed[2]) / 1000,
      bounciness: Number(parsed[3]) / 100,
      speed_multiplier: Number(parsed[4]) / 100,
    },
    npc_behavior: {
      ai_state: AI_STATES[Number(parsed[5])] ?? "normal",
      speed_multiplier: Number(parsed[6]) / 100,
      scale_multiplier: Number(parsed[7]) / 100,
      visual: parsed.length >= 20 ? (NPC_VISUALS[Number(parsed[19])] ?? "citizen") : "citizen",
      count: parsed.length >= 21 ? Number(parsed[20]) : 25,
      color_hex:
        parsed.length >= 22 ? `#${String(parsed[21] ?? "fde047").replace("#", "")}` : "#fde047",
    },
    giant_entity: {
      spawn: Boolean(parsed[8]),
      archetype: GIANT_ARCHETYPES[Number(parsed[9])] ?? "none",
      color_hex: `#${String(parsed[10] ?? "ef4444").replace("#", "")}`,
      attack_type: GIANT_ATTACK_TYPES[Number(parsed[11])] ?? "none",
      scale: Number(parsed[12]) / 100,
      count: parsed.length >= 23 ? Number(parsed[22]) : 1,
    },
    environment: {
      weather: WEATHER_TYPES[Number(parsed[13])] ?? "clear",
      camera_shake: Boolean(parsed[14]),
      bg_tint_hex: `#${String(parsed[15] ?? "1e293b").replace("#", "")}`,
    },
    objective: {
      type: OBJECTIVE_TYPES[Number(parsed[16])] ?? "survive_time",
      target_value: Number(parsed[17]),
      description: parsed[18],
    },
  });
}

function findMatchingPresetIndex(c: WhatIfWorldConfig): number {
  const target = JSON.stringify(packConfig(c));
  return PRESETS.findIndex((p) => JSON.stringify(packConfig(p.config)) === target);
}

async function encodeWorldParam(config: WhatIfWorldConfig): Promise<string> {
  const presetIdx = findMatchingPresetIndex(config);
  if (presetIdx >= 0) {
    return `p.${presetIdx}`;
  }

  const jsonBytes = new TextEncoder().encode(JSON.stringify(packConfig(config)));
  if (typeof CompressionStream !== "undefined") {
    try {
      const stream = new Blob([jsonBytes as BlobPart])
        .stream()
        .pipeThrough(new CompressionStream("deflate-raw"));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      if (compressed.length < jsonBytes.length) {
        return `z.${bytesToBase64Url(compressed)}`;
      }
    } catch {
      // Fallback to uncompressed base64url
    }
  }
  return `j.${bytesToBase64Url(jsonBytes)}`;
}

async function decodeWorldParam(param: string): Promise<WhatIfWorldConfig | null> {
  try {
    if (param.startsWith("p.")) {
      const idx = Number(param.slice(2));
      if (Number.isInteger(idx) && idx >= 0 && idx < PRESETS.length) {
        return sanitizeWorldConfig(PRESETS[idx].config);
      }
      return null;
    }

    let rawBytes: Uint8Array;
    if (param.startsWith("z.") && typeof DecompressionStream !== "undefined") {
      const compressed = base64UrlToBytes(param.slice(2));
      const stream = new Blob([compressed])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (param.startsWith("j.")) {
      rawBytes = base64UrlToBytes(param.slice(2));
    } else {
      rawBytes = base64UrlToBytes(param);
    }
    const parsed = JSON.parse(new TextDecoder().decode(rawBytes));
    return unpackConfig(parsed);
  } catch {
    return null;
  }
}

async function buildShareUrl(config: WhatIfWorldConfig): Promise<string> {
  const encoded = await encodeWorldParam(config);
  const url = new URL(window.location.href);
  url.searchParams.set("w", encoded);
  return url.toString();
}

function startWorld(config: WhatIfWorldConfig, promptText: string): void {
  currentConfig = sanitizeWorldConfig(config);
  currentPrompt = promptText;

  overlayStart.classList.add("hidden");
  overlayLoading.classList.add("hidden");
  overlayResult.classList.add("hidden");
  hudEl.classList.remove("hidden");

  // Reset marquee animation cleanly
  newsHeadlineEl.textContent = currentConfig.news_headline;
  newsHeadlineEl.style.animation = "none";
  void newsHeadlineEl.offsetWidth;
  newsHeadlineEl.style.animation = "";

  hudObjectiveEl.textContent = `${currentConfig.world_title} ｜ ${currentConfig.objective.description}`;
  game.start(currentConfig);
}

function handleHudUpdate(state: GameHudState): void {
  const fullHearts = "❤️".repeat(state.hp);
  const emptyHearts = "🖤".repeat(Math.max(0, state.maxHp - state.hp));
  hudHpEl.textContent = fullHearts + emptyHearts;
  hudProgressEl.textContent = state.progressText;

  if (state.finished && currentConfig) {
    showResult(state, currentConfig);
  }
}

function showResult(state: GameHudState, config: WhatIfWorldConfig): void {
  resultBadgeEl.textContent = state.won ? "WORLD CLEARED!" : "GAME OVER";
  resultBadgeEl.className = `result-badge ${state.won ? "win" : "lose"}`;
  resultTitleEl.textContent = config.world_title;
  resultDescEl.textContent = state.finishReason;
  resultScoreEl.textContent = state.score.toLocaleString();
  resultMetricEl.textContent = state.metricText;
  resultBuildingsEl.textContent = `${state.destroyedBuildings}棟`;
  overlayResult.classList.remove("hidden");
}

function openStartOverlay(): void {
  game.stop();
  overlayResult.classList.add("hidden");
  overlayLoading.classList.add("hidden");
  overlayStart.classList.remove("hidden");
  formErrorEl.textContent = "";
}

function startRateLimitCountdown(seconds: number): void {
  window.clearInterval(rateLimitTimer);
  rateLimitRemaining = Math.max(1, Math.ceil(seconds));
  const updateText = () => {
    if (rateLimitRemaining > 0) {
      formErrorEl.textContent = `生成制限中です。あと ${rateLimitRemaining} 秒お待ちください。`;
      btnSubmit.disabled = true;
    } else {
      window.clearInterval(rateLimitTimer);
      formErrorEl.textContent = "";
      btnSubmit.disabled = false;
    }
  };
  updateText();
  rateLimitTimer = window.setInterval(() => {
    rateLimitRemaining--;
    updateText();
  }, 1000);
}

async function requestWorldConfig(prompt: string): Promise<WhatIfWorldConfig | null> {
  if (USE_MOCK) {
    return generateMockWorld(prompt);
  }

  overlayStart.classList.add("hidden");
  overlayLoading.classList.remove("hidden");
  btnSubmit.disabled = true;

  try {
    const res = await fetch("/api/generate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prompt }),
    });

    if (res.status === 429) {
      let retryAfter = 30;
      try {
        const body = (await res.json()) as { retryAfter?: number };
        if (typeof body.retryAfter === "number" && body.retryAfter > 0) {
          retryAfter = Math.ceil(body.retryAfter);
        }
      } catch {
        // ignore parse failure
      }
      overlayLoading.classList.add("hidden");
      overlayStart.classList.remove("hidden");
      startRateLimitCountdown(retryAfter);
      showToast(`リクエスト上限です。あと ${retryAfter} 秒後に再試行できます`, 3600);
      return null;
    }

    if (!res.ok) {
      throw new Error(`API HTTP ${res.status}`);
    }

    const data = await res.json();
    if (res.headers.get("X-Cache") === "HIT") {
      showToast("キャッシュから世界線を高速復元しました！", 2000);
    }
    btnSubmit.disabled = false;
    return sanitizeWorldConfig(data);
  } catch {
    btnSubmit.disabled = false;
    showToast("AI通信に失敗したため、モックで世界を生成しました", 3200);
    return generateMockWorld(prompt);
  }
}

// Render preset buttons
for (const preset of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset-btn";
  const textSpan = document.createElement("span");
  textSpan.textContent = `もしも${preset.label}`;
  const tagSpan = document.createElement("span");
  tagSpan.className = "preset-tag";
  tagSpan.textContent = preset.tag;
  btn.append(textSpan, tagSpan);

  btn.addEventListener("click", () => {
    inputEl.value = preset.prompt;
    charCountEl.textContent = `${preset.prompt.length} / 60`;
    formErrorEl.textContent = "";
    startWorld(preset.config, preset.prompt);
  });
  presetListEl.appendChild(btn);
}

inputEl.addEventListener("input", () => {
  charCountEl.textContent = `${inputEl.value.length} / 60`;
  if (formErrorEl.textContent) formErrorEl.textContent = "";
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = inputEl.value.trim();
  if (!prompt) {
    formErrorEl.textContent = "「もしも」の内容を入力してください。";
    return;
  }
  if (prompt.length > 60) {
    formErrorEl.textContent = "60文字以内で入力してください。";
    return;
  }
  formErrorEl.textContent = "";
  const config = await requestWorldConfig(prompt);
  if (config) {
    startWorld(config, prompt);
  }
});

btnChangeWhatif.addEventListener("click", openStartOverlay);
btnNewWhatif.addEventListener("click", openStartOverlay);

btnRetry.addEventListener("click", () => {
  if (currentConfig) {
    startWorld(currentConfig, currentPrompt);
  }
});

btnShareX.addEventListener("click", async () => {
  if (!currentConfig) return;
  const shareUrl = await buildShareUrl(currentConfig);
  const host = window.location.hostname;
  const isPrivateHost =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.startsWith("192.168.") ||
    host.startsWith("10.");
  if (isPrivateHost && shareUrl.length > 180) {
    showToast("ローカルIPはX側でURL短縮されないため長文扱いになります（本番ドメインでは23文字扱い）", 4000);
  }
  const statusWord = resultBadgeEl.classList.contains("win") ? "クリア!" : "崩壊…";
  const shortTitle = currentConfig.world_title.slice(0, 18);
  const text = `「${shortTitle}」${statusWord} スコア${resultScoreEl.textContent} #もしもボックス2D`;
  const intentUrl = `https://twitter.com/intent/tweet?text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
  window.open(intentUrl, "_blank", "noopener,noreferrer");
});

btnCopyUrl.addEventListener("click", async () => {
  if (!currentConfig) return;
  const shareUrl = await buildShareUrl(currentConfig);
  try {
    await navigator.clipboard.writeText(shareUrl);
    showToast("この世界線の共有URLをコピーしました！");
  } catch {
    window.prompt("共有URLをコピーしてください:", shareUrl);
  }
});

// Boot: check ?w= shared world parameter (plays immediately without API call)
async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const shared = params.get("w");
  if (shared) {
    const decoded = await decodeWorldParam(shared);
    if (decoded) {
      showToast(`共有された世界線「${decoded.world_title}」を読み込みました！`);
      startWorld(decoded, decoded.world_title);
      return;
    }
    showToast("共有URLの読み込みに失敗しました。新しく作成してください。");
  }
}

void boot();
