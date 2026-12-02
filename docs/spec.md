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
- `OpenAiCache`: Gemini応答キャッシュ（既存環境との互換性のためシート名を維持）
- `OpenAiUsage`: Gemini呼び出し記録（既存環境との互換性のためシート名を維持）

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

RSS収集バッチは10分ごとに実行する。RSSに残っている直近記事を毎回見て、未収集の正規URLだけを`pending`として保存する。RSS収集バッチでは記事本文取得とGemini API呼び出しを行わない。

1回のデフォルト上限は管理フィード10件、収集記事候補100件、実行時間90秒とする。未取得時間が古い管理フィードを優先し、上限を超えた分は次回へ送る。

収集記事は、タイトル、正規URL、公開日時、配信元、RSS summaryを保存する。リンク先本文は判定・要約に使うが保存しない。RSS summaryはHTMLタグを除去してプレーンテキスト化し、2,000文字まで保存する。

本文取得はAI処理バッチで行う。取得に失敗しても、RSSのタイトル・summary・URLをAIへ渡す。情報不足の場合は公開技術トピックにしないが、収集記事としては残す。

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

判定はGemini APIで完全自動化する。管理者による承認や除外運用は置かない。

サービス側の判定基準は、AI関連技術であることと、Webエンジニアが試せる実装入口があることの両方に置く。AI関連ではない一般的なWeb開発、クラウド、セキュリティ、SaaS、データベース、ビジネス、資金調達、人事、業績、業界論だけの記事は公開技術トピックにしない。

判定と技術要約生成は1回のGemini API呼び出しで行う。1回に5件の収集記事を渡し、各記事の候補判定と、候補記事の技術要約を同時に返させる。

AI処理バッチは10分ごとに実行する。AI処理待ち収集記事が5件未満なら何も処理しない。5件以上なら古い`createdAt`から最大20件を選び、5件ずつ最大4回呼び出す。1〜4件の端数を処理する日次バッチは設けない。

Gemini APIの応答はJSON形式で固定する。

### Batch Result

```json
{
  "results": [
    {
      "articleId": "...",
      "isAiRelated": true,
      "isImplementationCandidate": true,
      "candidateReason": "...",
      "title": "...",
      "summary": "...",
      "implementationIdea": "...",
      "entryPoint": "...",
      "cautions": "...",
      "technologyTags": ["Next.js", "AWS"]
    }
  ]
}
```

各入力`articleId`を重複なく1回返す。AI関連ではない記事は`isAiRelated=false`かつ`isImplementationCandidate=false`にする。非候補では要約項目を空文字にし、`technologyTags`は空配列にする。対応結果の欠落、重複、不正な候補要約、`isAiRelated=false`かつ`isImplementationCandidate=true`の矛盾応答は、その収集記事だけをAI処理失敗として扱う。API呼び出し自体が失敗した場合は、対象5件すべてをAI処理失敗として扱う。ただしGemini APIのHTTP 429/503は一時的な失敗として扱い、失敗回数を増やさず次回バッチで再実行する。

実装候補記事の生成文は、AI関連技術に詳しくないWebエンジニア初学者にも分かる文体にする。専門用語は初出で短く補足し、一文を短く、何を試せるかが具体的に分かるように書く。`summary`は2〜4文、`implementationIdea`は2〜4文、`entryPoint`は1〜3文、`cautions`は1〜3文、`candidateReason`は1〜2文を目安にする。

候補記事の`technologyTags`は、記事の主題に直接関係する具体的な技術、フレームワーク、言語、クラウド、API、SDK、ライブラリ、モデル、開発ツール、サービス名を最大5件保存する。例: `Next.js`, `Django`, `AWS`, `OpenAI API`, `LangChain`。

Geminiが候補と判定した場合でも、記事情報または生成要約内にAI関連技術として確認できる具体的な記述がない場合は、公開技術トピックを作らず`unpublished / not_implementation_candidate`として保存する。

`cautions`で特筆すべき注意点が見つからない場合は、「現時点で特筆すべき注意点は見つからない」と明記する。

## Topic Creation

実装候補と判定された1件の収集記事から、1件の技術トピックを作る。既存技術トピックへの自動統合は行わない。重複した内容の技術トピックが作られることは許容する。

既存の`merged`収集記事、複数出典を持つ技術トピック、`sourceCount > 1`のデータは移行せず、そのまま表示・保持する。

技術トピック同士の関連関係は初期では持たせない。

## Sources

出典リンクは収集記事そのものの正規URLのみ保存する。本文中リンクは保存対象にしない。

一次出典リンクは、収集記事が`sourceType=official`の管理フィードから来た場合だけ設定する。一次出典リンクがない技術トピックも公開する。

技術トピックには1つ以上の出典リンクが必要。

## Publication

表示の主役は公開技術トピックとする。個別の収集記事は、技術トピックの出典リンクとして扱う。

公開技術トピックには全文翻訳や本文を保存しない。保存・表示する主成果物は技術要約と出典リンク。

一覧表示時は、既存データも含めてトピック本文または出典情報にAI関連技術として確認できる具体的な記述がないものを除外する。除外は表示上のフィルタとし、`TechTopics`の既存行は削除しない。

表示順は`topicDate`の新しい順にする。`topicDate`は技術トピックに紐づく収集記事のうち、最も早い公開日とする。

### Topic List Fields

一覧では次を表示する。

- `topicDate`
- `title`
- `summary`
- `implementationIdea`
- `technologyTags`
- 一次出典リンク
- 出典リンク数

初期は詳細ページを作らず、一覧内で展開表示する。展開時は`entryPoint`、`cautions`、実装候補理由、全ての出典リンクを表示する。

検索は初期からキーワード検索のみ入れる。対象は`title`、`summary`、`implementationIdea`、`entryPoint`、`technologyTags`。

## Feed Management UI

公開技術トピック一覧と同じ画面内に、`Topics`と`Feeds`のタブを持たせる。

`Feeds`タブでは次を行える。

- 管理フィード一覧を見る
- 管理フィードを追加する
- `displayName`, `feedUrl`, `sourceType`, `enabled`を編集する
- 管理フィードを無効化する
- `lastFetchedAt`, `failureCount`, `lastFailureReason`を見る
- RSS収集バッチを手動実行する
- AI処理バッチを手動実行する

追加・編集は保存ボタン方式にする。

## Access Control

Apps Scriptのデプロイ設定に加えて、アプリ内でもログインユーザーのメールドメインを確認する。

- 許可ドメイン: `adglobe.co.jp`
- 対象外ユーザーには技術トピック一覧や管理フィードを返さない
- 初期は許可ドメイン内の全員が管理フィードを編集できる

## Retry and Failure Handling

同じバッチ内ではリトライしない。AI呼び出しまたは個別のAI応答検証に失敗した収集記事は`pending`のまま次回バッチで再試行する。再試行上限は3回とし、上限に達した場合は`unpublished / ai_failed`として自動処理対象から外す。ただしGemini APIのHTTP 429/503は一時的な失敗として扱い、失敗回数を増やさず次回バッチで再実行する。

RSS収集バッチとAI処理バッチは共通のScript Lockを使用する。ロックを取得できないバッチはその回をスキップし、次の10分周期で再実行する。

上限に達した場合は未公開理由を記録する。

未公開理由:

- `not_implementation_candidate`
- `insufficient_information`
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

- `GEMINI_API_KEY`
- `GEMINI_MODEL_PROCESSOR`
- `ALLOWED_EMAIL_DOMAIN`
- `TOPIC_RETENTION_DAYS`
- `UNPUBLISHED_ARTICLE_RETENTION_DAYS`
- `GEMINI_CACHE_RETENTION_DAYS`
- `GEMINI_USAGE_RETENTION_DAYS`
- `AI_RSS_SUMMARY_MAX_CHARS`
- `AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS`
- `GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS`
- `COLLECTION_MAX_RUNTIME_MS`
- `COLLECTION_MAX_FEEDS_PER_RUN`
- `COLLECTION_MAX_ITEMS_PER_RUN`
- `AI_PROCESSING_MAX_RUNTIME_MS`
- `AI_BATCH_SIZE`
- `AI_MAX_CALLS_PER_RUN`
