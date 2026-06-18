# AI News Translate Spec

## Purpose

AI関連技術情報をRSSから収集し、Webエンジニアが試せる実装入口を持つ技術トピックだけを日本語の技術要約として表示する。

## Audience

- `@adglobe.co.jp`ドメインのGoogleアカウントを持つ社内利用者。
- 利用者はWebアプリケーションやWebサービスへAI関連技術を組み込むWebエンジニア。

## Data Store

初期段階ではGoogleスプレッドシートを正本データとする。

### Sheets

- `Feeds`: 管理フィード
- `CollectedArticles`: 収集記事
- `TechTopics`: 技術トピック
- `TopicSources`: 技術トピックと収集記事の紐づけ

### IDs

- `Feeds.feedId`: UUID
- `CollectedArticles.articleId`: 正規URLから生成したhash
- `TechTopics.topicId`: UUID
- `TopicSources`: `topicId` + `articleId`の組み合わせで一意

列名はコードとJSONに合わせて英語の安定キーにする。

## Feeds

管理フィードは社内利用者全員が追加・編集できる。削除は行わず、無効化で今後の収集対象から外す。

### Feed Fields

- `feedId`
- `displayName`
- `feedUrl`
- `sourceType`: `official` / `media` / `community`
- `enabled`
- `lastFetchedAt`
- `failureCount`
- `lastFailureReason`
- `createdAt`
- `updatedAt`

`displayName`はRSS/Atomのタイトルから自動補完し、編集可能にする。

### Feed Validation

管理フィードの追加・編集時に次を検証する。

- URL形式が正しい
- HTTP取得できる
- RSSまたはAtomとしてパースでき、少なくとも1件のitem/entryがある

リダイレクトがある場合は、リダイレクト後のURLを`feedUrl`として保存する。同じ`feedUrl`の重複登録は、有効・無効を問わず保存時にブロックする。

RSSフィード自体の取得に失敗しても、自動では無効化しない。失敗回数と最終失敗理由を記録し、取得対象には残す。

## Collection

RSS収集バッチは1日1回実行する。RSSに残っている直近記事を毎回見て、未処理の正規URLだけを処理する。

収集記事は、タイトル、正規URL、公開日時、配信元、RSS summaryを保存する。リンク先本文は判定・要約に使うが保存しない。RSS summaryはHTMLタグを除去してプレーンテキスト化し、2,000文字まで保存する。

本文取得に失敗しても、RSSのタイトル・summary・リンク先メタ情報だけで判定できる場合は処理する。情報不足の場合は公開技術トピックにしないが、収集記事としては残す。

### CollectedArticle Fields

- `articleId`
- `canonicalUrl`
- `title`
- `publishedAt`
- `feedId`
- `feedDisplayName`
- `sourceType`
- `rssSummary`
- `status`
- `unpublishedReason`
- `failureCount`
- `lastFailureReason`
- `candidateReason`
- `implementationEntry`
- `createdAt`
- `updatedAt`

## Candidate Judgement

判定はOpenAI APIで完全自動化する。管理者による承認や除外運用は置かない。

サービス側の判定基準はカテゴリではなく、Webエンジニアが試せる実装入口があるかどうかに置く。対象分野の細かい選定は管理フィードの登録内容に委ねる。

判定と技術要約生成は2段階にする。

1. 軽量モデルで実装候補か判定し、既存技術トピックへの統合可否を見る
2. 実装候補だけ技術要約を生成する

OpenAI APIの応答はJSON形式で固定する。

### Classifier Result

```json
{
  "isImplementationCandidate": true,
  "candidateReason": "...",
  "implementationEntry": "...",
  "matchedTopicId": "uuid or null",
  "topicMatchReason": "..."
}
```

`matchedTopicId`があっても`topicMatchReason`が空なら、新規技術トピックとして扱う。

### Summarizer Result

```json
{
  "title": "...",
  "summary": "...",
  "implementationIdea": "...",
  "entryPoint": "...",
  "cautions": "..."
}
```

`cautions`で特筆すべき注意点が見つからない場合は、「現時点で特筆すべき注意点は見つからない」と明記する。

## Topic Matching

技術トピックは、Webエンジニアが試す実装入口ごとに分ける。

既存技術トピックへの統合判定では、直近30日以内、最大50件の技術トピックだけを候補にする。OpenAI APIに渡す既存トピック情報は、`topicId`, `title`, `summary`, `implementationIdea`, `entryPoint`に絞る。

既存トピックに統合する場合、技術要約やタイトルは更新せず、出典リンクだけ追加する。

技術トピック同士の関連関係は初期では持たせない。

## Sources

出典リンクは収集記事そのものの正規URLのみ保存する。本文中リンクは保存対象にしない。

一次出典リンクは、収集記事が`sourceType=official`の管理フィードから来た場合だけ設定する。一次出典リンクがない技術トピックも公開する。

技術トピックには1つ以上の出典リンクが必要。

## Publication

表示の主役は公開技術トピックとする。個別の収集記事は、技術トピックの出典リンクとして扱う。

公開技術トピックには全文翻訳や本文を保存しない。保存・表示する主成果物は技術要約と出典リンク。

表示順は`topicDate`の新しい順にする。`topicDate`は技術トピックに紐づく収集記事のうち、最も早い公開日とする。

### Topic List Fields

一覧では次を表示する。

- `topicDate`
- `title`
- `summary`
- `implementationIdea`
- 一次出典リンク
- 出典リンク数

初期は詳細ページを作らず、一覧内で展開表示する。展開時は`entryPoint`、`cautions`、実装候補理由、全ての出典リンクを表示する。

検索は初期からキーワード検索のみ入れる。対象は`title`、`summary`、`implementationIdea`、`entryPoint`。

## Feed Management UI

公開技術トピック一覧と同じ画面内に、`Topics`と`Feeds`のタブを持たせる。

`Feeds`タブでは次を行える。

- 管理フィード一覧を見る
- 管理フィードを追加する
- `displayName`, `feedUrl`, `sourceType`, `enabled`を編集する
- 管理フィードを無効化する
- `lastFetchedAt`, `failureCount`, `lastFailureReason`を見る

追加・編集は保存ボタン方式にする。

## Access Control

Apps Scriptのデプロイ設定に加えて、アプリ内でもログインユーザーのメールドメインを確認する。

- 許可ドメイン: `adglobe.co.jp`
- 対象外ユーザーには技術トピック一覧や管理フィードを返さない
- 初期は許可ドメイン内の全員が管理フィードを編集できる

## Retry and Failure Handling

同じバッチ内ではリトライしない。OpenAI APIや本文取得が失敗した収集記事は、次回バッチで再試行する。再試行上限は3回とする。

上限に達した場合は未公開理由を記録する。

未公開理由:

- `not_implementation_candidate`
- `insufficient_information`
- `duplicate_article`
- `merged_into_topic`
- `fetch_failed`
- `ai_failed`

## Retention

古くなったデータ削除はRSS収集バッチとは別のメンテナンスバッチで行う。バックアップや論理削除は行わず、保持期間を過ぎたデータは物理削除する。

デフォルト保持期間:

- 公開技術トピック: 365日
- `TopicSources`: 紐づく公開技術トピックと同じ期間
- 公開技術トピックに紐づいた収集記事: 365日
- 未公開の収集記事: 90日
- 管理フィード: 削除しない

保持期間はScript Propertiesで変更可能にする。

## Configuration

Apps ScriptのScript Propertiesに設定を置く。

- `OPENAI_API_KEY`
- `OPENAI_MODEL_CLASSIFIER`
- `OPENAI_MODEL_SUMMARIZER`
- `ALLOWED_EMAIL_DOMAIN`
- `TOPIC_RETENTION_DAYS`
- `UNPUBLISHED_ARTICLE_RETENTION_DAYS`
- `TOPIC_MATCH_WINDOW_DAYS`
- `TOPIC_MATCH_LIMIT`
