# GEMINI.md - Project Rules

## Core Constraints
1. **No external UI or game frameworks**: Use only Vite + Vanilla TypeScript + HTML5 Canvas 2D. Do not add React, Vue, Tailwind CSS, PixiJS, Three.js, etc.
2. **Minimal file structure**: Keep application source files to the 7 core files:
   - `index.html`
   - `src/style.css`
   - `src/types.ts`
   - `src/mock.ts`
   - `src/game.ts`
   - `src/main.ts`
   - `api/generate.ts`
3. **Secrets protection**: Never commit `.env` or `.env.local`, and never embed API keys or tokens in source code or Git history.
4. **No image assets**: Render all visuals procedurally using Canvas 2D primitives, colors, and particles.
5. **Verification**: Always run `npx tsc --noEmit` and `npm run build` with zero errors before finishing each milestone.
