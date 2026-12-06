# SPEC.md - もしもボックス 2D箱庭 MVP

## 1. Overview
- ユーザーが「もしも○○だったら」（60文字以内）と自由入力すると、LLM が世界改変パラメータ JSON (`WhatIfWorldConfig`) を生成し、2D見下ろし型の街に即座に反映する PC・スマホ両対応（X アプリ内ブラウザ対応）の Web ゲーム。

## 2. Screen & Controls
- 論理サイズ `800 x 800` の正方形マップを中央フィット描画。
- スマホ縦画面でのスクロール・ズーム暴発を防止 (`touch-action: none`)。
- Pointer Events（タッチ＆マウスドラッグ位置へ移動）および `WASD` / 矢印キー両対応。
- 画像アセット不使用。Canvas 2D 図形・配色・パーティクルのみで道路、破壊可能な建物ブロック、住民 NPC 25体、プレイヤー、巨大脅威を描画。

## 3. Data Schema (`WhatIfWorldConfig`)
- `world_title: string`
- `news_headline: string`
- `physics`: `{ friction: 0.7~0.99, bounciness: 0.0~1.0, speed_multiplier: 0.3~3.0 }`
- `npc_behavior`: `{ ai_state: "normal"|"panic_flee"|"chase_player"|"worship"|"chaos_bounce", speed_multiplier: 0.2~3.0, scale_multiplier: 0.5~2.5 }`
- `giant_entity`: `{ spawn: boolean, archetype: "none"|"kaiju"|"mecha"|"giant_human"|"ufo"|"meteor", color_hex: string, attack_type: "none"|"heat_beam"|"shockwave"|"projectile_rain"|"abduction", scale: 1.0~4.0 }`
- `environment`: `{ weather: "clear"|"fire_ash"|"heavy_rain"|"alien_sky"|"zero_g", camera_shake: boolean, bg_tint_hex: string }`
- `objective`: `{ type: "survive_time"|"reach_goal"|"collect_items", target_value: 3~60, description: string }`

## 4. UI & Sharing
- **起動時オーバーレイ**: 「もしも [60文字以内] だったら」入力欄 + プリセット3種。
- **プレイ中 HUD**: 上部ニュース速報テロップ、目標、HP（初期3・無敵時間あり）、残り時間/進捗、「別のもしも」ボタン。
- **リザルト画面**: 勝敗、世界線タイトル、スコア、「もう一度遊ぶ」「Xでシェア（`?w=` に設定 JSON を圧縮/Base64 で埋め込み、API 消費なしで同一世界線を即プレイ可能）」。
- **モックモード**: `import.meta.env.VITE_USE_MOCK === "true"` または 429 以外の API 失敗時に `src/mock.ts` へフォールバック。

## 5. Backend API (`api/generate.ts`)
- Vercel Serverless Function (`@vercel/node`)。
- Gemini API (`@google/genai`): `process.env.GEMINI_MODEL || "gemini-3.5-flash-lite"`、`responseMimeType: "application/json"` + `responseSchema` (Structured Outputs)。固有名詞・版権名はユーモラスなパロディ名に変換。全数値を安全範囲にクランプ。
- Origin チェック: `process.env.VERCEL` ありの本番環境では同一ホストまたは `ALLOWED_ORIGINS` 以外を `403` で拒否。
- IP レート制限: Upstash Redis (`KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL` 両対応) + `Ratelimit.slidingWindow(3, "1 m")`、超過時は `429` + `retryAfter`。
- 結果キャッシュ: NFKC 正規化 + 小文字化 + SHA-256 ハッシュをキーに Redis へ 7 日間保存、ヒット時は `X-Cache: HIT` で即返却。
- フロント連携: `429` 時はモックへフォールバックせず残り待機秒数を UI 表示。
