import type { PaletteVariant } from "./types";

export interface NewspaperPalette {
  paper: string;
  ink: string;
  accent: string; // danger / highlight red (or teal in teal_ink)
  gold: string; // score / combo yellow
}

// Strict 4-color newspaper print system (variants alter at most 1 color)
export const PALETTES: Record<PaletteVariant, NewspaperPalette> = {
  standard: {
    paper: "#F1E9D8",
    ink: "#1B1A17",
    accent: "#D7261E",
    gold: "#F2B705",
  },
  crimson_paper: {
    paper: "#F3DFD6",
    ink: "#1B1A17",
    accent: "#D7261E",
    gold: "#F2B705",
  },
  teal_ink: {
    paper: "#F1E9D8",
    ink: "#1B1A17",
    accent: "#0F766E",
    gold: "#F2B705",
  },
  ochre_extra: {
    paper: "#E9DEC0",
    ink: "#1B1A17",
    accent: "#D7261E",
    gold: "#F2B705",
  },
};

export interface PrintPatterns {
  paperDots: CanvasPattern | null;
  roadDots: CanvasPattern | null;
  roofHatch: CanvasPattern | null;
  dangerHatch: CanvasPattern | null;
  iceHatch: CanvasPattern | null;
}

function makePattern(
  size: number,
  draw: (pctx: CanvasRenderingContext2D, s: number) => void,
  targetCtx: CanvasRenderingContext2D
): CanvasPattern | null {
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const pctx = c.getContext("2d");
  if (!pctx) return null;
  draw(pctx, size);
  return targetCtx.createPattern(c, "repeat");
}

export function createPrintPatterns(
  ctx: CanvasRenderingContext2D,
  palette: NewspaperPalette
): PrintPatterns {
  // Subtle newsprint halftone dots for city ground
  const paperDots = makePattern(
    12,
    (p, s) => {
      p.fillStyle = palette.paper;
      p.fillRect(0, 0, s, s);
      p.fillStyle = palette.ink;
      p.globalAlpha = 0.08;
      p.beginPath();
      p.arc(3, 3, 1.1, 0, Math.PI * 2);
      p.arc(9, 9, 1.1, 0, Math.PI * 2);
      p.fill();
    },
    ctx
  );

  // Denser halftone screen for asphalt roads
  const roadDots = makePattern(
    10,
    (p, s) => {
      p.fillStyle = palette.paper;
      p.fillRect(0, 0, s, s);
      p.fillStyle = palette.ink;
      p.globalAlpha = 0.17;
      p.beginPath();
      p.arc(2.5, 2.5, 1.5, 0, Math.PI * 2);
      p.arc(7.5, 7.5, 1.5, 0, Math.PI * 2);
      p.fill();
    },
    ctx
  );

  // Diagonal ink hatching for building roofs
  const roofHatch = makePattern(
    10,
    (p, s) => {
      p.fillStyle = palette.paper;
      p.fillRect(0, 0, s, s);
      p.strokeStyle = palette.ink;
      p.globalAlpha = 0.22;
      p.lineWidth = 1.6;
      p.beginPath();
      p.moveTo(-2, s + 2);
      p.lineTo(s + 2, -2);
      p.moveTo(-2, 2);
      p.lineTo(2, -2);
      p.moveTo(s - 2, s + 2);
      p.lineTo(s + 2, s - 2);
      p.stroke();
    },
    ctx
  );

  // Red diagonal stripes for attack telegraphs
  const dangerHatch = makePattern(
    14,
    (p, s) => {
      p.clearRect(0, 0, s, s);
      p.fillStyle = palette.accent;
      p.globalAlpha = 0.16;
      p.fillRect(0, 0, s, s);
      p.strokeStyle = palette.accent;
      p.globalAlpha = 0.55;
      p.lineWidth = 2.4;
      p.beginPath();
      p.moveTo(-2, s + 2);
      p.lineTo(s + 2, -2);
      p.stroke();
    },
    ctx
  );

  // Cross-hatch for ice floor mutator
  const iceHatch = makePattern(
    18,
    (p, s) => {
      p.fillStyle = palette.paper;
      p.fillRect(0, 0, s, s);
      p.strokeStyle = palette.accent;
      p.globalAlpha = 0.2;
      p.lineWidth = 1.4;
      p.beginPath();
      p.moveTo(0, s);
      p.lineTo(s, 0);
      p.moveTo(0, 0);
      p.lineTo(s, s);
      p.stroke();
    },
    ctx
  );

  return { paperDots, roadDots, roofHatch, dangerHatch, iceHatch };
}
