# AI News Translate

RSSからAI関連技術情報を収集し、Webエンジニアが試せる実装入口を持つ技術トピックだけを日本語の技術要約として表示する Google Apps Script アプリです。

仕様の詳細は [docs/spec.md](docs/spec.md) を参照してください。

## Target Users

- `@adglobe.co.jp` ドメインの Google アカウントを持つ社内利用者
- WebアプリケーションやWebサービスにAI関連技術を組み込むWebエンジニア

## Overview

このアプリは、管理フィードとして登録されたRSS/Atomから収集記事を取得し、OpenAI APIで実装候補かどうかを判定します。実装候補と判定された収集記事は、日本語の技術要約として技術トピックにまとめられ、出典リンクと一緒に表示されます。

初期段階では Google スプレッドシートを正本データとして扱います。記事本文や全文翻訳は保存せず、保存・表示する主成果物は技術要約と出典リンクです。

## Core Concepts

- 管理フィード: 収集元として登録するRSS/Atomフィード
- 収集記事: 管理フィードから見つかった記事候補
- 実装候補記事: Webエンジニアが数時間から数日で試作・検証できるAI関連技術を扱う記事
- 技術トピック: 実装入口ごとにAI関連技術、リリース、実装手法、開発者向け機能をまとめる単位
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

主なIDは次の通りです。

- `Feeds.feedId`: UUID
- `CollectedArticles.articleId`: 正規URLから生成したhash
- `TechTopics.topicId`: UUID
- `TopicSources`: `topicId` + `articleId` の組み合わせで一意

列名はコードとJSONに合わせて英語の安定キーにします。

## Processing Flow

1. 管理フィードを追加・編集する
2. 1日1回のRSS収集バッチで直近の収集記事を取得する
3. 正規URLで未処理の記事だけを処理する
4. 本文取得を試み、RSSのタイトル、summary、リンク先メタ情報と合わせて判定材料にする
5. OpenAI APIの軽量モデルで実装候補か判定し、既存技術トピックへの統合可否を見る
6. 実装候補だけ技術要約を生成する
7. 既存技術トピックに統合する場合は要約やタイトルを更新せず、出典リンクだけを追加する
8. 新規の公開技術トピックとして表示する

同じバッチ内ではリトライしません。OpenAI APIや本文取得が失敗した収集記事は次回バッチで再試行し、再試行上限は3回です。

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

管理フィードは削除せず、無効化によって今後の収集対象から外します。

## Access Control

Apps Script のデプロイ設定に加えて、アプリ内でもログインユーザーのメールドメインを確認します。

- 許可ドメイン: `adglobe.co.jp`
- 対象外ユーザーには技術トピック一覧や管理フィードを返しません
- 初期は許可ドメイン内の全員が管理フィードを編集できます

## Configuration

Apps Script の Script Properties に次の値を設定します。

- `OPENAI_API_KEY`
- `OPENAI_MODEL_CLASSIFIER`
- `OPENAI_MODEL_SUMMARIZER`
- `ALLOWED_EMAIL_DOMAIN`
- `TOPIC_RETENTION_DAYS`
- `UNPUBLISHED_ARTICLE_RETENTION_DAYS`
- `TOPIC_MATCH_WINDOW_DAYS`
- `TOPIC_MATCH_LIMIT`
- `COLLECTION_MAX_RUNTIME_MS` (default: `90000`)
- `COLLECTION_MAX_FEEDS_PER_RUN` (default: `5`)
- `COLLECTION_MAX_ITEMS_PER_RUN` (default: `20`)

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
