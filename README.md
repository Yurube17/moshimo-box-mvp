# もしもボックス 2D (MVP)

「もしも○○だったら」と自由入力すると、LLM が世界改変パラメータ JSON を生成し、2D見下ろし型の街に即座に反映される PC・スマホ両対応の Web ゲームです。

## ローカル開発（モックモード）

```bash
npm install
# PowerShell
$env:VITE_USE_MOCK="true"; npm run dev
```

## Vercel デプロイ & Upstash Redis 連携手順

1. **Vercel プロジェクト作成**
   - GitHub リポジトリを Vercel にインポートします（Framework Preset: `Vite`）。
2. **Upstash Redis を連携**
   - Vercel ダッシュボードの **Storage** → **Create Database** → **Upstash Redis** を追加し、プロジェクトへ接続します。
   - `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`（または `KV_REST_API_URL` / `KV_REST_API_TOKEN`）が自動設定されます。
3. **環境変数を設定（Vercel Project Settings → Environment Variables）**
   - `GEMINI_API_KEY`: Google AI Studio で取得した API キー
   - `GEMINI_MODEL`: `gemini-3.5-flash-lite`（任意・省略時の既定値）
   - `VITE_USE_MOCK`: `false`
   - `ALLOWED_ORIGINS`: カスタムドメイン等を許可したい場合のみカンマ区切りで指定（同一ホストは自動許可）
4. **デプロイ**
   - `main` ブランチへプッシュすると自動デプロイされ、`/api/generate` が Vercel Serverless Function として動作します。
