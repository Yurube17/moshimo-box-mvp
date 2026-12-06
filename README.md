# もしも号外（moshimo-box-mvp）

「もしも○○だったら／したら」と自由入力すると、AI（またはモック）が **12種のミューテーター（ルール部品）** と脅威・目標・号外見出しを選び、4色印刷の「号外新聞」風 2D 突進破壊アクションとして即座に遊べる PC・スマホ両対応 Web ゲームです。

## 主な特徴
- **動詞:** 慣性移動 ＋ 突進体当たり（ビル粉砕・連鎖崩壊・市民吹き飛ばしコンボ）
- **操作:**
  - スマホ（親指1本完結）：ドラッグ移動 ＋ 短タップ / フリックで突進（右下「突進」ボタン併用可）
  - PC：`WASD` / 矢印キー移動 ＋ `Space` / `Shift` で突進
- **アートディレクション:** 紙・インク・赤・黄の固定4色パレット、太輪郭線、ぼかしなしオフセット影、Canvas網点・ハッチング、`Zen Kaku Gothic New`
- **サウンド:** 音源ファイル不使用の WebAudio API 合成（効果音 ＋ タイトル/インゲーム/ラッシュ/リザルト各シーンのループBGM）
- **シェア:** Canvas で 4:3「号外」PNG 画像を生成（プレビュー長押し保存・ダウンロード対応）＋ `?w=` による設定共有

## ディレクトリ構成
- `index.html`, `src/style.css` — 号外新聞レイアウトUI
- `src/types.ts` — `WorldSpec` 型定義・サニタイザ
- `src/mutators.ts` — 12種ミューテーターの固定物理・ルール定義
- `src/palettes.ts` — 4色パレット・網点/ハッチング Canvas パターン
- `src/audio.ts` — WebAudio 合成 SE & シーン別ループ BGM
- `src/game/` (`entities.ts`, `engine.ts`, `renderer.ts`) — ゲーム物理・起承転結フェーズ・追従ズームカメラ・号外印刷描画
- `src/mock.ts` — 3種のプリセット＆キーワード判定モック
- `src/share.ts` — `?w=` 圧縮共有＆号外PNG画像生成
- `src/main.ts` — 画面制御・API連携・429ハンドリング
- `api/generate.ts` — Vercel Serverless Function（Gemini Structured Outputs / Originチェック / Upstash Redis IPレート制限・7日間キャッシュ `v5`）

## ローカル開発（モックモード）
```powershell
npm install
$env:VITE_USE_MOCK="true"; npm run dev -- --host
```

## Vercel デプロイ & Upstash Redis 連携
1. GitHub リポジトリを Vercel にインポート（Framework Preset: `Vite`）。
2. Vercel ダッシュボード **Storage** → **Upstash for Redis** を作成しプロジェクトへ接続（`KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL` 両対応）。
3. **Environment Variables** に以下を設定：
   - `GEMINI_API_KEY`（Secret）: Google AI Studio の API キー
   - `GEMINI_MODEL`（任意）: `gemini-3.5-flash-lite`
   - `VITE_USE_MOCK`: `false`
   - `ALLOWED_ORIGINS`（任意）: カスタムドメイン追加時のみカンマ区切りで指定
4. `main` ブランチへプッシュすると自動デプロイされます。
