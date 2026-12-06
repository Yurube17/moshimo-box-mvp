import { PRESETS } from "./mock";
import { MUTATOR_META } from "./mutators";
import { PALETTES } from "./palettes";
import {
  MUTATOR_IDS,
  OBJECTIVE_TYPES,
  PALETTE_VARIANTS,
  sanitizeWorldSpec,
  THREAT_ARCHETYPES,
  THREAT_ATTACK_TYPES,
  type GameHudState,
  type WorldSpec,
} from "./types";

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

function packSpec(s: WorldSpec): unknown[] {
  return [
    4, // schema version marker
    s.world_title,
    s.news_headline,
    s.mutators.map((m) => Math.max(0, MUTATOR_IDS.indexOf(m))),
    Math.max(0, THREAT_ARCHETYPES.indexOf(s.threat.archetype)),
    Math.max(0, THREAT_ATTACK_TYPES.indexOf(s.threat.attack_type)),
    s.threat.name,
    Math.max(0, OBJECTIVE_TYPES.indexOf(s.objective.type)),
    s.objective.target_value,
    s.objective.description,
    Math.max(0, PALETTE_VARIANTS.indexOf(s.palette_variant)),
  ];
}

function unpackSpec(parsed: unknown): WorldSpec | null {
  if (!Array.isArray(parsed) || parsed.length < 11 || parsed[0] !== 4) {
    return null; // Ignore legacy format URLs cleanly
  }
  const mutIdxList = Array.isArray(parsed[3]) ? parsed[3] : [];
  const mutators = mutIdxList
    .map((idx) => MUTATOR_IDS[Number(idx)])
    .filter((m): m is NonNullable<typeof m> => Boolean(m));

  return sanitizeWorldSpec({
    world_title: parsed[1],
    news_headline: parsed[2],
    mutators,
    threat: {
      archetype: THREAT_ARCHETYPES[Number(parsed[4])] ?? "kaiju",
      attack_type: THREAT_ATTACK_TYPES[Number(parsed[5])] ?? "heat_beam",
      name: parsed[6],
    },
    objective: {
      type: OBJECTIVE_TYPES[Number(parsed[7])] ?? "survive_time",
      target_value: Number(parsed[8]),
      description: parsed[9],
    },
    palette_variant: PALETTE_VARIANTS[Number(parsed[10])] ?? "standard",
  });
}

export async function encodeWorldShareParam(spec: WorldSpec): Promise<string> {
  const packed = JSON.stringify(packSpec(spec));
  const presetIdx = PRESETS.findIndex((p) => JSON.stringify(packSpec(p.spec)) === packed);
  if (presetIdx >= 0) {
    return `p.${presetIdx}`;
  }

  const bytes = new TextEncoder().encode(packed);
  if (typeof CompressionStream !== "undefined") {
    try {
      const stream = new Blob([bytes as BlobPart])
        .stream()
        .pipeThrough(new CompressionStream("deflate-raw"));
      const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
      if (compressed.length < bytes.length) {
        return `v4.${bytesToBase64Url(compressed)}`;
      }
    } catch {
      // Fallback to uncompressed v4 JSON
    }
  }
  return `j4.${bytesToBase64Url(bytes)}`;
}

export async function decodeWorldShareParam(param: string): Promise<WorldSpec | null> {
  try {
    if (param.startsWith("p.")) {
      const idx = Number(param.slice(2));
      if (Number.isInteger(idx) && idx >= 0 && idx < PRESETS.length) {
        return sanitizeWorldSpec(PRESETS[idx].spec);
      }
      return null;
    }

    let rawBytes: Uint8Array;
    if (param.startsWith("v4.") && typeof DecompressionStream !== "undefined") {
      const compressed = base64UrlToBytes(param.slice(3));
      const stream = new Blob([compressed])
        .stream()
        .pipeThrough(new DecompressionStream("deflate-raw"));
      rawBytes = new Uint8Array(await new Response(stream).arrayBuffer());
    } else if (param.startsWith("j4.")) {
      rawBytes = base64UrlToBytes(param.slice(3));
    } else {
      return null; // Ignore legacy ?w= URLs per spec
    }

    const parsed = JSON.parse(new TextDecoder().decode(rawBytes));
    return unpackSpec(parsed);
  } catch {
    return null;
  }
}

export async function buildShareUrl(spec: WorldSpec): Promise<string> {
  const encoded = await encodeWorldShareParam(spec);
  const url = new URL(window.location.href);
  url.searchParams.set("w", encoded);
  return url.toString();
}

function wrapJapaneseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const ch of text) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur.length > 0) {
      lines.push(cur);
      cur = ch;
      if (lines.length >= maxLines) break;
    } else {
      cur = test;
    }
  }
  if (cur && lines.length < maxLines) {
    lines.push(cur);
  }
  return lines;
}

// Render a bold, large-type 4:3 newspaper Extra Edition ("号外") image readable even on small phones
export function createExtraEditionCanvas(
  spec: WorldSpec,
  result: GameHudState
): HTMLCanvasElement {
  const W = 800;
  const H = 560;
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;

  const pal = PALETTES[spec.palette_variant] ?? PALETTES.standard;

  // Base paper
  ctx.fillStyle = pal.paper;
  ctx.fillRect(0, 0, W, H);

  // Subtle newsprint halftone dots
  ctx.fillStyle = pal.ink;
  ctx.globalAlpha = 0.06;
  for (let y = 10; y < H; y += 16) {
    for (let x = 10; x < W; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 1.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;

  // Double border
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 7;
  ctx.strokeRect(18, 18, W - 36, H - 36);
  ctx.lineWidth = 2.5;
  ctx.strokeRect(28, 28, W - 56, H - 56);

  // Top bar: large crisp masthead & verdict stamp
  ctx.fillStyle = pal.ink;
  ctx.font = '900 28px "Zen Kaku Gothic New", sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText("もしも号外", 48, 68);

  // Red "号外" badge + outcome stamp
  const outcomeText = result.won ? "生還" : "壊滅";
  ctx.fillStyle = pal.ink;
  ctx.fillRect(W - 204, 44, 156, 54);
  ctx.fillStyle = result.won ? pal.gold : pal.accent;
  ctx.fillRect(W - 210, 38, 156, 54);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(W - 210, 38, 156, 54);
  ctx.fillStyle = result.won ? pal.ink : pal.paper;
  ctx.font = '900 34px "Zen Kaku Gothic New", sans-serif';
  ctx.textAlign = "center";
  ctx.fillText(outcomeText, W - 132, 66);

  // Heavy divider
  ctx.fillStyle = pal.ink;
  ctx.fillRect(46, 108, W - 92, 6);

  // Extra-large Headline (World Title)
  ctx.fillStyle = pal.ink;
  ctx.textAlign = "left";
  ctx.font = '900 50px "Zen Kaku Gothic New", sans-serif';
  const titleLines = wrapJapaneseText(ctx, spec.world_title, W - 104, 2);
  titleLines.forEach((line, i) => {
    ctx.fillText(line, 50, 162 + i * 60);
  });

  // Big Score Banner
  const scoreY = titleLines.length > 1 ? 268 : 234;
  ctx.fillStyle = pal.ink;
  ctx.fillRect(54, scoreY + 6, W - 100, 128);
  ctx.fillStyle = pal.paper;
  ctx.fillRect(48, scoreY, W - 100, 128);
  ctx.strokeStyle = pal.ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(48, scoreY, W - 100, 128);

  // Left half: Score
  ctx.fillStyle = pal.ink;
  ctx.textAlign = "center";
  ctx.font = '700 24px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText("得点", 240, scoreY + 34);
  ctx.fillStyle = pal.accent;
  ctx.font = '900 62px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(result.score.toLocaleString(), 240, scoreY + 88);

  // Vertical rule
  ctx.fillStyle = pal.ink;
  ctx.fillRect(434, scoreY, 3, 128);

  // Right half: Buildings & NPCs
  ctx.fillStyle = pal.ink;
  ctx.font = '700 24px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText("破壊 / 弾き", 590, scoreY + 34);
  ctx.font = '900 42px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(`${result.destroyedBuildings}棟 / ${result.knockedNpcs}人`, 590, scoreY + 86);

  // Bottom bar: large readable rule tags
  const mutatorLine = spec.mutators.map((m) => MUTATOR_META[m].label).join("・");
  ctx.fillStyle = pal.ink;
  ctx.fillRect(48, H - 96, W - 96, 54);
  ctx.fillStyle = pal.gold;
  ctx.textAlign = "center";
  ctx.font = '900 26px "Zen Kaku Gothic New", sans-serif';
  ctx.fillText(mutatorLine, W / 2, H - 68);

  return canvas;
}

export function isLikelyInAppBrowser(): boolean {
  const ua = navigator.userAgent || "";
  return /(Twitter|X\/|Line\/|Instagram|FBAN|FBAV|MicroMessenger)/i.test(ua);
}

export function isLineInAppBrowser(): boolean {
  return /Line\//i.test(navigator.userAgent || "");
}
