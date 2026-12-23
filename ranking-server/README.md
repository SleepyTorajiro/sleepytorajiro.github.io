# 中華鍋あおり ランキングサーバー

Cloudflare Workers と D1 で動きます。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/SleepyTorajiro/sleepytorajiro.github.io/tree/main/ranking-server)

## 公開

1. 上のボタンから Cloudflare にログインし、GitHub をつなぎます。
2. `ADMIN_KEY` に管理画面のパスワード(12文字以上)を入れて、デプロイします。データベースは自動で作られます。
3. できた `https://….workers.dev` を、`wok/index.html` の `RANKING_API` に入れます。空のあいだ、ゲームにランキングは表示されません。

ボタンはこのフォルダーの写しを新しいリポジトリに作ります。以後の公開は、その新しいリポジトリへの push で行われます。

## 記録の削除

`https://….workers.dev/admin` を開き、`ADMIN_KEY` のパスワードを入れます。

## しくみ

- `POST /start` 開始時刻に署名した番号を返します。
- `POST /register` 番号、経過時間、粒の数の合計、あおり回数、名前を確かめて登録します。1回のプレイは1度だけ登録できます。
- `GET /ranking?period=today|all` 上位100人と自分の順位を返します。1人1記録(良いほう)、日付は日本時間です。
- 順位は、ちょうど良い%、あおり回数の順に高いほうが上です。同じなら同順位です。

ゲームの1回の長さを変えたら、`wrangler.jsonc` の `MIN_PLAY_SECONDS` も合わせてください。

## 手元で動かす

`npm install` のあと `npm run dev`。テストは `npm test`。
