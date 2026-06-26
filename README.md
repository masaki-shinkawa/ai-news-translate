# AI News Translate

RSSからAI関連技術情報を収集し、Webエンジニアが試せる実装入口を持つ技術トピックだけを日本語の技術要約として表示する Google Apps Script アプリです。

仕様の詳細は [docs/spec.md](docs/spec.md) を参照してください。

## Target Users

- `@adglobe.co.jp` ドメインの Google アカウントを持つ社内利用者
- WebアプリケーションやWebサービスにAI関連技術を組み込むWebエンジニア

## Overview

このアプリは、管理フィードとして登録されたRSS/Atomから収集記事を10分ごとに蓄積し、別のAI処理バッチで実装候補判定と日本語の技術要約生成を行います。実装候補と判定された1件の収集記事から1件の技術トピックを作り、出典リンクと一緒に表示します。

初期段階では Google スプレッドシートを正本データとして扱います。記事本文や全文翻訳は保存せず、保存・表示する主成果物は技術要約と出典リンクです。

## Core Concepts

- 管理フィード: 収集元として登録するRSS/Atomフィード
- 収集記事: 管理フィードから見つかった記事候補
- 実装候補記事: Webエンジニアが数時間から数日で試作・検証できるAI関連技術を扱う記事
- 技術トピック: 1件の実装候補記事から作る、実装入口を示す公開単位
- 公開技術トピック: 実装入口があると自動判定され、利用者へ表示される技術トピック
- 出典リンク: 技術トピックの根拠として紐づく収集記事へのリンク
- 一次出典リンク: 公式発表、公式ドキュメント、リリースノート、公式リポジトリ、論文ページなどの公式性が高い出典リンク

用語の扱いは [CONTEXT.md](CONTEXT.md) に従います。

## Data Store

Google スプレッドシートに次のシートを持ちます。

- `Feeds`: 管理フィード
- `CollectedArticles`: 収集記事
- `TechTopics`: 技術トピック
- `TopicSources`: 技術トピックと収集記事の紐づけ
- `OpenAiCache`: Gemini応答キャッシュ（既存環境との互換性のためシート名を維持）
- `OpenAiUsage`: Gemini呼び出し記録（既存環境との互換性のためシート名を維持）

主なIDは次の通りです。

- `Feeds.feedId`: UUID
- `CollectedArticles.articleId`: 正規URLから生成したhash
- `TechTopics.topicId`: UUID
- `TopicSources`: `topicId` + `articleId` の組み合わせで一意

列名はコードとJSONに合わせて英語の安定キーにします。

## Processing Flow

1. 管理フィードを追加・編集する
2. 10分ごとのRSS収集バッチで新規の収集記事を`pending`として保存する
3. 別の10分トリガーで、AI処理待ちが5件以上なら古い順に最大20件を選ぶ
4. 記事本文取得を試み、5件ずつGemini APIへ渡す
5. 1回のAPI呼び出しで実装候補判定と候補記事の技術要約生成を行う
6. 実装候補の1収集記事から1公開技術トピックを作る

同じバッチ内ではリトライしません。AI処理に失敗した収集記事は次回バッチで再試行し、3回失敗すると自動処理対象から外れます。1〜4件の端数は次の記事が収集されるまで待機します。

## Publication

表示の主役は公開技術トピックです。個別の収集記事は、技術トピックの出典リンクとして扱います。

一覧では次を表示します。

- `topicDate`
- `title`
- `summary`
- `implementationIdea`
- 一次出典リンク
- 出典リンク数

初期は詳細ページを作らず、一覧内で展開表示します。展開時は `entryPoint`、`cautions`、実装候補理由、全ての出典リンクを表示します。

検索はキーワード検索のみとし、対象は `title`、`summary`、`implementationIdea`、`entryPoint` です。

## Feed Management

公開技術トピック一覧と同じ画面内に `Topics` と `Feeds` のタブを持ちます。

`Feeds` タブでは次を行います。

- 管理フィード一覧を見る
- 管理フィードを追加する
- `displayName`, `feedUrl`, `sourceType`, `enabled` を編集する
- 管理フィードを無効化する
- `lastFetchedAt`, `failureCount`, `lastFailureReason` を見る
- RSS収集バッチとAI処理バッチを手動実行する

管理フィードは削除せず、無効化によって今後の収集対象から外します。

## Access Control

Apps Script のデプロイ設定に加えて、アプリ内でもログインユーザーのメールドメインを確認します。

- 許可ドメイン: `adglobe.co.jp`
- 対象外ユーザーには技術トピック一覧や管理フィードを返しません
- 初期は許可ドメイン内の全員が管理フィードを編集できます

## Configuration

Apps Script の Script Properties に次の値を設定します。

- `GEMINI_API_KEY`
- `GEMINI_MODEL_PROCESSOR` (default: `gemini-3.5-flash`)
- `ALLOWED_EMAIL_DOMAIN`
- `TOPIC_RETENTION_DAYS`
- `UNPUBLISHED_ARTICLE_RETENTION_DAYS`
- `GEMINI_CACHE_RETENTION_DAYS` (default: `30`)
- `GEMINI_USAGE_RETENTION_DAYS` (default: `180`)
- `AI_RSS_SUMMARY_MAX_CHARS` (default: `1200`)
- `AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS` (default: `10000`)
- `GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS` (default: `4500`)
- `COLLECTION_MAX_RUNTIME_MS` (default: `90000`)
- `COLLECTION_MAX_FEEDS_PER_RUN` (default: `10`)
- `COLLECTION_MAX_ITEMS_PER_RUN` (default: `100`)
- `AI_PROCESSING_MAX_RUNTIME_MS` (default: `300000`)
- `AI_BATCH_SIZE` (default: `5`)
- `AI_MAX_CALLS_PER_RUN` (default: `4`)

OpenAI版から移行する場合は、ローカルの `.env` から `OPENAI_*` を削除し、上記の
`GEMINI_*` を追加してください。Gemini APIキーは Google AI Studio で発行し、
設定後に `npm.cmd run env:push` を実行します。

`clasp push` does not upload `.env` values into Apps Script runtime configuration. Keep secrets in
Apps Script Script Properties. Use `.env.example` only as the list of required keys, and do not
commit `.env`.

To sync local `.env` values into Script Properties, run:

```bat
npm.cmd run env:push
```

The first run creates `ENV_SYNC_TOKEN` in `.env` and bootstraps the same token into Script
Properties through the deployed web app. The sync command does not print `.env` values. It only
reports counts. To print synced key names without values:

```bat
node scripts/env-push.mjs --list-keys
```

## Retention

古くなったデータ削除はRSS収集バッチとは別のメンテナンスバッチで行います。バックアップや論理削除は行わず、保持期間を過ぎたデータは物理削除します。

デフォルト保持期間:

- 公開技術トピック: 365日
- `TopicSources`: 紐づく公開技術トピックと同じ期間
- 公開技術トピックに紐づいた収集記事: 365日
- 未公開の収集記事: 90日
- 管理フィード: 削除しない

## Project Structure

- `src/server/Code.ts`: Apps Script server entrypoints
- `src/client/index.html`: HtmlService template
- `src/client/index.ts`: Browser-side TypeScript
- `src/client/styles.css`: Browser-side CSS
- `src/appsscript.json`: Apps Script manifest copied into `dist`
- `scripts/build.mjs`: Build script
- `dist/`: Generated clasp push target
- `docs/spec.md`: Product and behavior specification
- `docs/adr/`: Architectural decision records

## Setup

1. Install dependencies:

   ```sh
   npm install
   ```

2. Login to clasp:

   ```sh
   npm run clasp:login
   ```

3. Create or copy clasp config:

   ```sh
   npm run clasp:create
   ```

   For an existing Apps Script project, copy `.clasp.example.json` to `.clasp.json` and set `scriptId`.

4. Configure Script Properties in Apps Script.

5. Build:

   ```sh
   npm run build
   ```

6. Push:

   ```sh
   npm run clasp:push
   ```

7. Deploy:

   ```sh
   npm run clasp:deploy
   ```

   This updates the fixed web app deployment so the `/exec` URL stays stable:

   ```text
   https://script.google.com/macros/s/AKfycbzVi_3-7LnbHR0xyckS1hZnuFk9ZZ8ROJt-erhmQ14L-onaNMFbSLEVO8cuQ7C2nEQmYw/exec
   ```

The build step bundles server TypeScript to `dist/Code.js` and injects client CSS/TypeScript into `dist/index.html`.

## Build and Deploy Checklist

Use `npm.cmd` / `npx.cmd` on Windows PowerShell if script execution policy blocks `npm.ps1` or `npx.ps1`.

Recommended one-command deploy:

```bat
scripts\deploy.cmd
```

Equivalent manual steps:

```bat
npm.cmd run verify
npx.cmd clasp push --force
npx.cmd clasp deploy --deploymentId AKfycbzVi_3-7LnbHR0xyckS1hZnuFk9ZZ8ROJt-erhmQ14L-onaNMFbSLEVO8cuQ7C2nEQmYw
npx.cmd clasp deployments
```

Important checks:

- `npm run verify` must run both TypeScript checks and the production client build.
- `clasp push --force` is intentional because manifest changes can be skipped by normal push.
- `clasp deployments` must show the fixed `/exec` deployment ID at the new version.
- Verify the public `/exec` URL in a browser after deploy, not only the local `dist/index.html`.
