import "./style.css";
import { SoundEngine } from "./audio";
import { MoshimoEngine } from "./game/engine";
import { generateMockSpec, PRESETS } from "./mock";
import { PALETTES } from "./palettes";
import {
  buildShareUrl,
  createExtraEditionCanvas,
  decodeWorldShareParam,
  isLikelyInAppBrowser,
  isLineInAppBrowser,
} from "./share";
import { sanitizeWorldSpec, type GameHudState, type WorldSpec } from "./types";

const USE_MOCK = import.meta.env.VITE_USE_MOCK === "true";

const canvas = document.getElementById("game-canvas") as HTMLCanvasElement;
const hudEl = document.getElementById("hud") as HTMLElement;
const hudHpEl = document.getElementById("hud-hp") as HTMLElement;
const hudObjectiveEl = document.getElementById("hud-objective") as HTMLElement;
const hudTimeEl = document.getElementById("hud-time") as HTMLElement;
const btnBack = document.getElementById("btn-back") as HTMLButtonElement;
const tickerTextEl = document.getElementById("ticker-text") as HTMLElement;
const muteButtons = Array.from(document.querySelectorAll<HTMLButtonElement>(".js-mute-btn"));

const btnDash = document.getElementById("btn-dash") as HTMLButtonElement;
const dashFillEl = document.getElementById("dash-fill") as HTMLElement;
const noticeBarEl = document.getElementById("notice-bar") as HTMLElement;

const overlayStart = document.getElementById("overlay-start") as HTMLElement;
const overlayLoading = document.getElementById("overlay-loading") as HTMLElement;
const overlayResult = document.getElementById("overlay-result") as HTMLElement;
const paperDateEl = document.getElementById("paper-date") as HTMLElement;

const form = document.getElementById("whatif-form") as HTMLFormElement;
const inputEl = document.getElementById("whatif-input") as HTMLInputElement;
const formErrorEl = document.getElementById("form-error") as HTMLElement;
const btnSubmit = document.getElementById("btn-submit") as HTMLButtonElement;
const presetListEl = document.getElementById("preset-list") as HTMLElement;

const resultStampEl = document.getElementById("result-stamp") as HTMLElement;
const resultHeadlineEl = document.getElementById("result-headline") as HTMLElement;
const resultReasonEl = document.getElementById("result-reason") as HTMLElement;
const extraPreviewImg = document.getElementById("extra-preview-img") as HTMLImageElement;
const saveHintEl = document.getElementById("save-hint") as HTMLElement;
const btnRetry = document.getElementById("btn-retry") as HTMLButtonElement;
const btnShareX = document.getElementById("btn-share-x") as HTMLButtonElement;
const btnSaveImg = document.getElementById("btn-save-img") as HTMLButtonElement;
const btnCopyLink = document.getElementById("btn-copy-link") as HTMLButtonElement;
const btnOther = document.getElementById("btn-other") as HTMLButtonElement;

const sound = new SoundEngine();
const engine = new MoshimoEngine(canvas, sound, handleHudUpdate);

let activeSpec: WorldSpec = PRESETS[0].spec;
let lastResultState: GameHudState | null = null;
let lastExtraCanvas: HTMLCanvasElement | null = null;
let lastRenderedHp = -1;
let noticeTimer = 0;
let rateLimitTimer = 0;
let rateLimitRemaining = 0;

// Start title BGM on first user gesture (satisfies mobile autoplay policies)
const unlockAudioOnce = () => {
  sound.unlock();
  if (!overlayStart.classList.contains("hidden")) {
    sound.setBgmScene("title");
  }
};
window.addEventListener("pointerdown", unlockAudioOnce, { once: true });
window.addEventListener("keydown", unlockAudioOnce, { once: true });

{
  const now = new Date();
  paperDateEl.textContent = `${now.getMonth() + 1}月${now.getDate()}日・号外`;
}

function syncMuteButtons(): void {
  const label = sound.isMuted() ? "音切" : "音入";
  for (const btn of muteButtons) {
    btn.textContent = label;
  }
}

for (const btn of muteButtons) {
  btn.addEventListener("click", () => {
    sound.unlock();
    sound.toggleMute();
    syncMuteButtons();
  });
}

function applyPaletteTheme(spec: WorldSpec): void {
  const pal = PALETTES[spec.palette_variant] ?? PALETTES.standard;
  const root = document.documentElement.style;
  root.setProperty("--paper", pal.paper);
  root.setProperty("--ink", pal.ink);
  root.setProperty("--accent", pal.accent);
  root.setProperty("--gold", pal.gold);
}

function showNotice(msg: string, ms = 3000): void {
  noticeBarEl.textContent = msg;
  noticeBarEl.classList.remove("hidden");
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => {
    noticeBarEl.classList.add("hidden");
  }, ms);
}

function renderHearts(hp: number, maxHp: number): void {
  if (hp === lastRenderedHp) return;
  lastRenderedHp = hp;
  const pal = PALETTES[activeSpec.palette_variant] ?? PALETTES.standard;
  hudHpEl.innerHTML = "";
  for (let i = 0; i < maxHp; i++) {
    const filled = i < hp;
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 20 18");
    svg.setAttribute("class", "heart-icon");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M10 16.2L8.7 15C4 10.8 1 8.1 1 4.8 1 2.2 3 0.5 5.5 0.5c1.5 0 2.9 0.7 4.5 2.1 1.6-1.4 3-2.1 4.5-2.1C17 0.5 19 2.2 19 4.8c0 3.3-3 6-7.7 10.2L10 16.2z"
    );
    path.setAttribute("fill", filled ? pal.accent : pal.paper);
    path.setAttribute("stroke", pal.ink);
    path.setAttribute("stroke-width", "2");
    svg.appendChild(path);
    hudHpEl.appendChild(svg);
  }
}

function startRun(spec: WorldSpec): void {
  sound.unlock();
  activeSpec = sanitizeWorldSpec(spec);
  applyPaletteTheme(activeSpec);
  lastRenderedHp = -1;
  lastResultState = null;
  lastExtraCanvas = null;

  overlayStart.classList.add("hidden");
  overlayLoading.classList.add("hidden");
  overlayResult.classList.add("hidden");
  saveHintEl.classList.add("hidden");
  hudEl.classList.remove("hidden");
  btnDash.classList.remove("hidden");

  hudObjectiveEl.textContent = activeSpec.objective.description;
  tickerTextEl.textContent = activeSpec.news_headline;
  tickerTextEl.style.animation = "none";
  void tickerTextEl.offsetWidth;
  tickerTextEl.style.animation = "";

  engine.start(activeSpec);
}

function openFrontPage(): void {
  engine.stop();
  applyPaletteTheme(PRESETS[0].spec);
  overlayResult.classList.add("hidden");
  overlayLoading.classList.add("hidden");
  hudEl.classList.add("hidden");
  btnDash.classList.add("hidden");
  overlayStart.classList.remove("hidden");
  sound.setBgmScene("title");
  if (rateLimitRemaining <= 0) {
    formErrorEl.textContent = "";
  }
}

function handleHudUpdate(state: GameHudState): void {
  renderHearts(state.hp, state.maxHp);
  hudTimeEl.textContent = state.progressText;

  const ready = state.dashCooldownRatio <= 0.01;
  btnDash.classList.toggle("ready", ready);
  btnDash.classList.toggle("cooling", !ready);
  const scaleY = ready ? 1 : 1 - state.dashCooldownRatio;
  dashFillEl.style.transform = `scaleY(${scaleY.toFixed(3)})`;

  if (state.finished && !lastResultState) {
    lastResultState = state;
    btnDash.classList.add("hidden");
    showResultSheet(state);
  }
}

function showResultSheet(state: GameHudState): void {
  resultStampEl.textContent = state.won ? "生還" : "壊滅";
  resultStampEl.className = `stamp-inline ${state.won ? "win" : ""}`;
  resultHeadlineEl.textContent = activeSpec.world_title;
  resultReasonEl.textContent = state.finishReason;

  const extraCanvas = createExtraEditionCanvas(activeSpec, state);
  lastExtraCanvas = extraCanvas;
  extraPreviewImg.src = extraCanvas.toDataURL("image/png");
  saveHintEl.classList.add("hidden");
  overlayResult.classList.remove("hidden");
  sound.setBgmScene(state.won ? "result_win" : "result_lose");
}

function startRateLimitCountdown(seconds: number): void {
  window.clearInterval(rateLimitTimer);
  rateLimitRemaining = Math.max(1, Math.ceil(seconds));
  const tick = () => {
    if (rateLimitRemaining > 0) {
      formErrorEl.textContent = `制限中：あと ${rateLimitRemaining} 秒`;
      btnSubmit.disabled = true;
    } else {
      window.clearInterval(rateLimitTimer);
      formErrorEl.textContent = "";
      btnSubmit.disabled = false;
    }
  };
  tick();
  rateLimitTimer = window.setInterval(() => {
    rateLimitRemaining--;
    tick();
  }, 1000);
}

async function fetchSpec(prompt: string): Promise<WorldSpec | null> {
  if (USE_MOCK) {
    return generateMockSpec(prompt);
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
      return null;
    }

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }

    const data = await res.json();
    btnSubmit.disabled = false;
    return sanitizeWorldSpec(data);
  } catch {
    btnSubmit.disabled = false;
    showNotice("予備の号外で開始しました");
    return generateMockSpec(prompt);
  }
}

// Render 3 crisp 1-line text presets (no tags or badges)
for (const preset of PRESETS) {
  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "preset-row-btn";
  btn.textContent = preset.prompt;
  btn.addEventListener("click", () => {
    inputEl.value = preset.prompt;
    startRun(preset.spec);
  });
  presetListEl.appendChild(btn);
}

inputEl.addEventListener("input", () => {
  if (rateLimitRemaining <= 0) formErrorEl.textContent = "";
});

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const prompt = inputEl.value.trim();
  if (!prompt || prompt.length > 60) {
    formErrorEl.textContent = "60文字以内で入力してください";
    return;
  }
  const spec = await fetchSpec(prompt);
  if (spec) {
    startRun(spec);
  }
});

btnDash.addEventListener("pointerdown", (e) => {
  e.preventDefault();
  e.stopPropagation();
  engine.triggerDash();
});

btnBack.addEventListener("click", openFrontPage);
btnOther.addEventListener("click", openFrontPage);
btnRetry.addEventListener("click", () => startRun(activeSpec));

btnShareX.addEventListener("click", async () => {
  if (!lastResultState) return;
  const shareUrl = await buildShareUrl(activeSpec);
  const verdict = lastResultState.won ? "生還" : "壊滅";
  const title = activeSpec.world_title.slice(0, 18);
  const text = `【号外】「${title}」${verdict} 得点${lastResultState.score.toLocaleString()} #もしも号外`;
  const query = `text=${encodeURIComponent(text)}&url=${encodeURIComponent(shareUrl)}`;
  const intentUrl = `https://x.com/intent/tweet?${query}`;

  // In LINE's isolated WebView, prefer OS share sheet so the logged-in X app can be picked directly
  if (isLineInAppBrowser() && typeof navigator.share === "function") {
    try {
      const shareData: ShareData = {
        title: `もしも号外｜${activeSpec.world_title}`,
        text,
        url: shareUrl,
      };
      if (lastExtraCanvas && typeof navigator.canShare === "function") {
        const blob = await new Promise<Blob | null>((resolve) =>
          lastExtraCanvas?.toBlob(resolve, "image/png")
        );
        if (blob) {
          const file = new File([blob], "moshimo-gogai.png", { type: "image/png" });
          if (navigator.canShare({ files: [file] })) {
            shareData.files = [file];
          }
        }
      }
      await navigator.share(shareData);
      return;
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
      // Fall through to app/web intent if OS share fails
    }
  }

  if (isLineInAppBrowser()) {
    const isAndroid = /Android/i.test(navigator.userAgent || "");
    if (isAndroid) {
      // Launch X Android app with standard https /intent/tweet path so text & url prefill reliably
      window.location.href = `intent://x.com/intent/tweet?${query}#Intent;scheme=https;package=com.twitter.android;S.browser_fallback_url=${encodeURIComponent(intentUrl)};end`;
    } else {
      const postMessage = encodeURIComponent(`${text}\n${shareUrl}`);
      window.location.href = `twitter://post?message=${postMessage}`;
    }
    return;
  }

  window.open(intentUrl, "_blank", "noopener,noreferrer");
});

btnSaveImg.addEventListener("click", () => {
  if (!lastExtraCanvas) return;
  if (isLikelyInAppBrowser()) {
    saveHintEl.classList.remove("hidden");
    return;
  }

  try {
    lastExtraCanvas.toBlob((blob) => {
      if (!blob) {
        saveHintEl.classList.remove("hidden");
        return;
      }
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = "moshimo-gogai.png";
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      showNotice("号外画像を保存しました");
    }, "image/png");
  } catch {
    saveHintEl.classList.remove("hidden");
  }
});

btnCopyLink.addEventListener("click", async () => {
  const shareUrl = await buildShareUrl(activeSpec);
  try {
    await navigator.clipboard.writeText(shareUrl);
    showNotice("共有リンクをコピーしました");
  } catch {
    window.prompt("共有リンクをコピーしてください", shareUrl);
  }
});

async function boot(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const shared = params.get("w");
  if (!shared) {
    sound.setBgmScene("title");
    return;
  }
  const decoded = await decodeWorldShareParam(shared);
  if (decoded) {
    startRun(decoded);
  } else {
    sound.setBgmScene("title");
  }
}

void boot();
