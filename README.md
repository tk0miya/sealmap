# sealmap

国内のアザラシを公開している水族館・動物園と、そこで暮らす個体をまとめるファン向けデータベースサイト。

- 要求：[docs/requirements.md](docs/requirements.md)
- ドメイン：[docs/domains.md](docs/domains.md)
- 実装上の決定事項：[docs/decisions.md](docs/decisions.md)

## ローカルで動かす

```bash
npm install
cp .dev.vars.example .dev.vars   # Google OAuth と Google Maps のキーなどを設定
npm run db:migrate:local
npm run db:seed:local            # 架空のサンプルデータ（任意）
npm run dev
```

架空のサンプルデータの代わりに、実在の施設データ（`seed/facilities.sql`）を入れることもできる。サンプルデータは ID を固定しているので、両方を同じデータベースに入れない。

```bash
npm run db:seed:facilities:local
```

Google Maps の API キーは、Google Cloud で Maps JavaScript API を有効にして発行し、HTTP リファラーを `http://localhost:8787/*` と `https://sealmap.monochrome.jp/*` に制限する。マップ ID（高度なマーカー用）も作成して `GOOGLE_MAPS_MAP_ID` に設定する。キーが未設定でも、地図以外の機能は動く。

Google OAuth のクライアントには、次を設定する。

- リダイレクト URI に、ログイン用の `/auth/callback` と、Google フォトから写真を選ぶための `/me/google-photos/callback` を登録する。それぞれ `http://localhost:8787` と本番の `https://sealmap.monochrome.jp` の両方
- Google Cloud で Google Photos Picker API を有効にし、OAuth 同意画面のスコープに `https://www.googleapis.com/auth/photospicker.mediaitems.readonly` を加える

## ニュース

ニュースは `news/<年>.jsonl` に書き、PR がマージされると、デプロイのときに変わった年の分が D1 に反映される（`docs/decisions.md`）。ニュースの収集は Claude Code のスキル（`.claude/skills/collect-news/SKILL.md`）で行い、レビューが要らない PR は CI が通ると自動でマージされる。

```bash
npm run news:check               # ファイルを検査する（本番のサイトに施設・個体・種があるかも確かめる）
npm run news:check -- --offline  # 本番のサイトに問い合わせずに検査する
npm run news:sync:local          # ローカルのデータベースに、変わった年のニュースを入れ直す
npm run news:sync:local -- 2026  # 指定した年を必ず入れ直す
```

## テスト

```bash
npm run ci        # lint・型検査・テストをまとめて実行する（CI と同じ）
npm run lint:fix  # フォーマットと lint の自動修正
```

## デプロイ

1. D1 データベースと R2 バケットを作成し、`wrangler.jsonc` の `database_id` を書き換える

   ```bash
   npx wrangler d1 create sealmap
   npx wrangler r2 bucket create sealmap-photos
   ```

2. シークレットと管理者のメールアドレスを設定する

   ```bash
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put ADMIN_EMAILS
   npx wrangler secret put GOOGLE_MAPS_API_KEY
   npx wrangler secret put GOOGLE_MAPS_MAP_ID
   ```

3. GitHub の自動デプロイを設定する

   main にマージされると、GitHub Actions がテストのあとにマイグレーションの適用とデプロイを行う（`.github/workflows/ci.yml`）。リポジトリの Settings → Secrets and variables → Actions で、次のシークレットを登録する。

   - `CLOUDFLARE_API_TOKEN`：Cloudflare で「Edit Cloudflare Workers」テンプレートから作り、D1 の編集権限を足したトークン（ゾーンには `monochrome.jp` を含める）
   - `CLOUDFLARE_ACCOUNT_ID`：Cloudflare のアカウント ID

   `sealmap.monochrome.jp` の DNS レコードと証明書は、デプロイ時に Cloudflare が自動で作る（同じホスト名の DNS レコードが既にあると失敗するので、先に消しておく）。

   手元からデプロイする場合は次のとおり。

   ```bash
   npm run db:migrate:remote
   npm run deploy
   ```

4. 初回だけ、実在の施設データを入れる（既にある施設は上書きしない）

   ```bash
   npm run db:seed:facilities:remote
   ```
