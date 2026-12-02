# 現行実装フロー

この文書は、`src/server/Code.ts`、`src/client/index.tsx`、`scripts/build.mjs`、
`scripts/env-push.mjs` の現在の実装を基準にしています。

## 全体構成

```mermaid
flowchart LR
    User["利用者"]
    UI["React UI"]
    GAS["Apps Script"]
    Sheets[("Google スプレッドシート")]
    Feeds["RSS / Atom"]
    Pages["収集記事ページ"]
    Gemini["Gemini API"]
    Triggers["時間主導トリガー"]
    Props[("Script Properties")]

    User --> UI
    UI -->|"google.script.run"| GAS
    Triggers --> GAS
    GAS --> Feeds
    GAS --> Pages
    GAS --> Gemini
    GAS --> Sheets
    GAS --> Props
```

収集とAI処理は独立したバッチです。両バッチは同じ Script Lock を使用し、同時に
スプレッドシートを更新しません。

## データストア

| シート | 用途 | 主キー |
| --- | --- | --- |
| `Feeds` | 管理フィードと取得状態 | `feedId` |
| `CollectedArticles` | 収集記事、AI処理状態、判定結果 | `articleId` |
| `TechTopics` | 公開する技術トピック | `topicId` |
| `TopicSources` | 技術トピックと収集記事の関連 | `topicId` + `articleId` |
| `OpenAiCache` | Gemini JSON応答キャッシュ（互換性のため旧シート名を維持） | `cacheKey` |
| `OpenAiUsage` | API・キャッシュ利用記録 | `usageId` |

新規収集記事は `pending` で保存します。新規処理では、1件の実装候補記事から1件の
技術トピックと1件の出典リンクを作ります。過去の `merged` 記事や複数出典トピックは
移行せず、そのまま読み取ります。

## 定期実行

```mermaid
flowchart LR
    FeedTrigger["10分ごと"] --> Collect["runFeedCollectionBatch"]
    AiTrigger["10分ごと"] --> Process["runAiProcessingBatch"]
    RetentionTrigger["日曜 09:00"] --> Retention["runRetentionMaintenance"]

    Collect --> Lock{"共通ロック"}
    Process --> Lock
    Lock -- "取得失敗" --> Skip["その回をスキップ"]
```

旧 `runCollectionBatch` トリガーは、トリガー再設定時に削除します。関数自体は
`runFeedCollectionBatch` の互換エイリアスとして残します。

## RSS収集バッチ

```mermaid
flowchart TD
    Start["runFeedCollectionBatch"]
    Lock{"Script Lockを取得できたか"}
    Load["有効な管理フィードを取得<br/>lastFetchedAtが古い順"]
    Feed{"次の管理フィード"}
    Limits{"10フィード・100記事・90秒<br/>の上限内か"}
    Fetch["RSS / Atomを取得"]
    Item{"次のitem / entry"}
    Normalize["URLを正規化してarticleIdを生成"]
    Duplicate{"既存または同一バッチ内に<br/>articleIdがあるか"}
    Save["CollectedArticlesへ<br/>status=pendingで追加"]
    FeedState["Feedsの取得状態を更新"]
    Result["件数を返す"]

    Start --> Lock
    Lock -- "いいえ" --> Result
    Lock -- "はい" --> Load --> Feed
    Feed -- "なし" --> Result
    Feed -- "あり" --> Limits
    Limits -- "上限超過" --> Result
    Limits -- "上限内" --> Fetch --> Item
    Item -- "なし" --> FeedState --> Feed
    Item -- "あり" --> Normalize --> Duplicate
    Duplicate -- "はい" --> Item
    Duplicate -- "いいえ" --> Save --> Item
```

収集バッチは記事本文取得とGemini API呼び出しを行いません。開始時に既存の
`articleId` を一括で読み込み、記事ごとの全件検索を避けます。

管理フィード取得失敗は `Feeds.failureCount` と `lastFailureReason` に記録し、
他の管理フィードの収集を継続します。

## AI処理バッチ

```mermaid
flowchart TD
    Start["runAiProcessingBatch"]
    Lock{"Script Lockを取得できたか"}
    Load["pendingと再試行対象を<br/>createdAtが古い順に取得"]
    Enough{"5件以上あるか"}
    Select["最大20件を選択"]
    Batch["5件の記事本文を個別取得"]
    Call["5件を1回のGemini呼び出しへ渡す"]
    Validate["articleIdごとに応答を検証"]
    More{"次の5件があるか<br/>最大4呼び出し"}
    Result["処理件数と残件数を返す"]

    Start --> Lock
    Lock -- "いいえ" --> Result
    Lock -- "はい" --> Load --> Enough
    Enough -- "いいえ" --> Result
    Enough -- "はい" --> Select --> Batch --> Call --> Validate --> More
    More -- "はい" --> Batch
    More -- "いいえ" --> Result
```

1〜4件の端数は処理せず、次の収集記事が追加されるまで `pending` のまま待機します。
日次の端数処理はありません。

本文取得に失敗しても、タイトル、RSS要約、URLと空の本文をAIへ渡します。

## 一括判定・要約

1回のGemini呼び出しで、5件すべてについてAI関連技術かどうか、実装候補かどうか、
候補記事の技術要約を生成します。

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

実装候補記事の生成文は、AI関連技術に詳しくないWebエンジニア初学者にも分かる文体にします。
専門用語は短く補足し、概要、実装案、試す入口、注意点、候補理由が具体的に伝わるようにします。

```mermaid
flowchart TD
    Response["Gemini応答"]
    Match{"対象articleIdの結果が<br/>ちょうど1件か"}
    Valid{"候補記事の要約項目が<br/>すべてあるか"}
    AiRelated{"AI関連技術か"}
    AiSignal{"AI関連の具体的記述があるか"}
    Candidate{"実装候補か"}
    Unpublished["unpublished<br/>非候補または情報不足"]
    Topic["TechTopicsを作成<br/>TopicSourcesを追加"]
    Published["published"]
    Failure["失敗回数を加算"]
    Retry{"3回未満か"}
    Pending["pendingのまま再試行"]
    AiFailed["unpublished / ai_failed"]

    Response --> Match
    Match -- "いいえ" --> Failure
    Match -- "はい" --> Valid
    Valid -- "いいえ" --> Failure
    Valid -- "はい" --> AiRelated
    AiRelated -- "いいえ" --> Unpublished
    AiRelated -- "はい" --> Candidate
    Candidate -- "いいえ" --> Unpublished
    Candidate -- "はい" --> AiSignal
    AiSignal -- "いいえ" --> Unpublished
    AiSignal -- "はい" --> Topic --> Published
    Failure --> Retry
    Retry -- "はい" --> Pending
    Retry -- "いいえ" --> AiFailed
```

API呼び出し自体が失敗した場合は、その5件すべてを失敗として扱います。ただしGemini APIの
HTTP 429/503は一時的な失敗として扱い、失敗回数を増やさず次回バッチで再実行します。部分的な応答欠落や
不正な要約、AI関連ではない記事を実装候補とする矛盾応答は、該当記事だけを失敗として扱います。
候補応答でもAI関連技術として確認できる具体的な記述がなければ公開せず、既存技術トピックとの
照合・統合は行いません。

候補記事では、記事の主題に直接関係する具体的な技術名を`technologyTags`として最大5件保存します。
非候補記事の`technologyTags`は空配列として扱います。

## Geminiキャッシュ

タスク名、モデル、最大出力トークン数、プロンプトハッシュから `cacheKey` を作ります。
一致する `OpenAiCache` があればAPIを呼ばず、キャッシュJSONを返します。API利用・
キャッシュヒットのどちらも、互換性のため旧シート名を維持している `OpenAiUsage` に記録します。

再試行回数をAI入力に含めるため、失敗後の再試行は異なるキャッシュキーになります。

## UI

Feedsタブの手動操作は次のとおりです。

- 管理フィードの追加・編集・無効化
- `RSS収集`: `runFeedCollectionBatch` を実行
- `AI処理`: `runAiProcessingBatch` を実行
- `トリガー設定`: 2つの10分トリガーと週次メンテナンスを設定

UIは同時に1操作だけ実行し、処理中は他の操作を無効化します。

トピック一覧取得時は、既存データも含めてAI関連技術として確認できる具体的な記述がある
トピックだけを返します。このフィルタは表示用で、スプレッドシート上の既存行は削除しません。
`technologyTags`は一覧内でチップ表示し、キーワード検索の対象にも含めます。

## 保持期間メンテナンス

技術トピック、関連出典、対象収集記事、Geminiキャッシュ、Gemini利用記録を保持期間に従って
物理削除します。デフォルトは技術トピック365日、未公開記事90日、キャッシュ30日、
利用記録180日です。

## ビルド

```mermaid
flowchart LR
    Server["src/server/Code.ts"] --> Build["scripts/build.mjs"]
    Client["src/client/index.tsx"] --> Build
    Html["src/client/index.html"] --> Build
    Css["src/client/styles.css"] --> Build
    Manifest["src/appsscript.json"] --> Build
    Build --> Code["dist/Code.js"]
    Build --> Index["dist/index.html"]
    Build --> AppManifest["dist/appsscript.json"]
```

## 現行実装上の注意

- `assertAuthorized()` は空実装で、`ALLOWED_EMAIL_DOMAIN` を認可に使用していません。
- Webアプリ設定は `ANYONE_ANONYMOUS` で、コード上のドメイン制限はありません。
- スプレッドシートの行更新・削除は全行を読み直して書き戻します。
- 1〜4件のAI処理待ち収集記事は、追加記事が来ない限り処理されません。
