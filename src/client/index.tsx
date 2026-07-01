import React, { FormEvent, KeyboardEvent, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";

type SourceType = "official" | "media" | "community";

type Feed = {
  feedId: string;
  displayName: string;
  feedUrl: string;
  sourceType: SourceType;
  enabled: boolean;
  lastFetchedAt: string;
  failureCount: number;
  lastFailureReason: string;
  createdAt: string;
  updatedAt: string;
};

type TopicSource = {
  topicId: string;
  articleId: string;
  canonicalUrl: string;
  title: string;
  sourceType: SourceType;
  publishedAt: string;
  feedDisplayName: string;
  isPrimary: boolean;
  createdAt: string;
};

type Topic = {
  topicId: string;
  topicDate: string;
  title: unknown;
  summary: unknown;
  implementationIdea: unknown;
  entryPoint: unknown;
  cautions: unknown;
  candidateReason: unknown;
  implementationEntry: unknown;
  technologyTags: unknown;
  primarySourceUrl: string;
  sourceCount: number;
  sources: TopicSource[];
};

type InitialData = {
  userEmail: string;
  topics: Topic[];
  feeds: Feed[];
};

type FeedFormState = {
  feedId: string;
  displayName: string;
  feedUrl: string;
  sourceType: SourceType;
  enabled: boolean;
};

type OperationKey =
  | "load"
  | "saveFeed"
  | "disableFeed"
  | "runFeedCollection"
  | "runAiProcessing"
  | "installTriggers";
type OperationPhase = "idle" | "running" | "success" | "error";

type OperationState = {
  phase: OperationPhase;
  message: string;
  updatedAt: Date | null;
};

type FeedCollectionBatchResult = {
  collected: number;
  skippedDuplicates: number;
  failedFeeds: number;
  checkedFeeds: number;
  checkedItems: number;
  stoppedEarly: boolean;
  stopReason: string;
  lockSkipped: boolean;
};

type AiProcessingBatchResult = {
  processed: number;
  published: number;
  unpublished: number;
  failed: number;
  calls: number;
  pending: number;
  stoppedEarly: boolean;
  stopReason: string;
  lockSkipped: boolean;
};

type ServerRunner<T> = {
  withFailureHandler(handler: (error: Error) => void): ServerRunner<T>;
  withSuccessHandler(handler: (result: T) => void): ServerRunner<T>;
  getInitialData(query?: string): void;
  saveFeed(input: Partial<Feed> & { feedUrl: string; sourceType: SourceType }): void;
  disableFeed(feedId: string): void;
  runFeedCollectionBatch(): void;
  runAiProcessingBatch(): void;
  installTimeBasedTriggers(): void;
};

declare const google: {
  script: {
    run: ServerRunner<unknown>;
  };
};

const operationLabels: Record<OperationKey, string> = {
  load: "更新",
  saveFeed: "保存",
  disableFeed: "無効化",
  runFeedCollection: "RSS収集",
  runAiProcessing: "AI処理",
  installTriggers: "トリガー"
};

const initialData: InitialData = {
  userEmail: "",
  topics: [],
  feeds: []
};

const emptyFeedForm: FeedFormState = {
  feedId: "",
  displayName: "",
  feedUrl: "",
  sourceType: "official",
  enabled: true
};

const initialOperations: Record<OperationKey, OperationState> = {
  load: { phase: "idle", message: "", updatedAt: null },
  saveFeed: { phase: "idle", message: "", updatedAt: null },
  disableFeed: { phase: "idle", message: "", updatedAt: null },
  runFeedCollection: { phase: "idle", message: "", updatedAt: null },
  runAiProcessing: { phase: "idle", message: "", updatedAt: null },
  installTriggers: { phase: "idle", message: "", updatedAt: null }
};

function App(): React.ReactElement {
  const [data, setData] = useState<InitialData>(initialData);
  const [activeTab, setActiveTab] = useState<"topics" | "feeds">("topics");
  const [query, setQuery] = useState("");
  const [feedForm, setFeedForm] = useState<FeedFormState>(emptyFeedForm);
  const [operations, setOperations] = useState<Record<OperationKey, OperationState>>(initialOperations);

  const runningOperation = useMemo(() => getRunningOperation(operations), [operations]);
  const isBusy = Boolean(runningOperation);

  useEffect(() => {
    document.body.classList.toggle("busy", isBusy);
    document.body.setAttribute("aria-busy", String(isBusy));
  }, [isBusy]);

  useEffect(() => {
    loadData("");
  }, []);

  function setOperation(operation: OperationKey, phase: OperationPhase, message: string): void {
    setOperations((current) => ({
      ...current,
      [operation]: {
        phase,
        message,
        updatedAt: new Date()
      }
    }));
  }

  function beginOperation(operation: OperationKey, message: string): boolean {
    if (getRunningOperation(operations)) {
      return false;
    }

    setOperation(operation, "running", message);
    return true;
  }

  function completeOperation(operation: OperationKey, message: string): void {
    setOperation(operation, "success", message);
  }

  function failOperation(operation: OperationKey, error: Error): void {
    setOperation(operation, "error", error.message || "操作に失敗しました。");
  }

  function loadData(searchQuery = query): void {
    if (!beginOperation("load", "データを読み込んでいます...")) {
      return;
    }

    serverCall<InitialData>("getInitialData", searchQuery)
      .then((result) => {
        setData(result);
        completeOperation("load", "データを更新しました。");
      })
      .catch((error: Error) => failOperation("load", error));
  }

  function refreshData(searchQuery = query): void {
    serverCall<InitialData>("getInitialData", searchQuery)
      .then((result) => setData(result))
      .catch((error: Error) => failOperation("load", error));
  }

  function saveFeed(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    if (!feedForm.feedUrl || !beginOperation("saveFeed", "フィードを保存しています...")) {
      return;
    }

    serverCall<Feed>("saveFeed", {
      feedId: feedForm.feedId || undefined,
      displayName: feedForm.displayName || undefined,
      feedUrl: feedForm.feedUrl,
      sourceType: feedForm.sourceType,
      enabled: feedForm.enabled
    })
      .then(() => {
        completeOperation("saveFeed", "フィードを保存しました。");
        setFeedForm(emptyFeedForm);
        refreshData(query);
      })
      .catch((error: Error) => failOperation("saveFeed", error));
  }

  function runFeedCollection(): void {
    if (!beginOperation("runFeedCollection", "RSSを収集しています...")) {
      return;
    }

    serverCall<FeedCollectionBatchResult>("runFeedCollectionBatch")
      .then((result) => {
        completeOperation("runFeedCollection", feedCollectionResultMessage(result));
        refreshData(query);
      })
      .catch((error: Error) => failOperation("runFeedCollection", error));
  }

  function runAiProcessing(): void {
    if (!beginOperation("runAiProcessing", "AI処理を実行しています...")) {
      return;
    }

    serverCall<AiProcessingBatchResult>("runAiProcessingBatch")
      .then((result) => {
        completeOperation("runAiProcessing", aiProcessingResultMessage(result));
        refreshData(query);
      })
      .catch((error: Error) => failOperation("runAiProcessing", error));
  }

  function installTriggers(): void {
    if (!beginOperation("installTriggers", "トリガーを設定しています...")) {
      return;
    }

    serverCall<{ collection: string; aiProcessing: string; retention: string }>("installTimeBasedTriggers")
      .then((result) =>
        completeOperation("installTriggers", `${result.collection}; ${result.aiProcessing}; ${result.retention}`)
      )
      .catch((error: Error) => failOperation("installTriggers", error));
  }

  function editFeed(feed: Feed): void {
    setFeedForm({
      feedId: feed.feedId,
      displayName: feed.displayName,
      feedUrl: feed.feedUrl,
      sourceType: feed.sourceType,
      enabled: Boolean(feed.enabled)
    });
    document.querySelector("#feedForm")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function disableFeed(feed: Feed): void {
    if (!beginOperation("disableFeed", "フィードを無効化しています...")) {
      return;
    }

    serverCall<Feed>("disableFeed", feed.feedId)
      .then(() => {
        completeOperation("disableFeed", "フィードを無効化しました。");
        refreshData(query);
      })
      .catch((error: Error) => failOperation("disableFeed", error));
  }

  function submitSearch(): void {
    loadData(query);
  }

  function handleSearchKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "Enter") {
      submitSearch();
    }
  }

  return (
    <main className="app">
      <header className="topbar">
        <div>
          <h1>AIニュース要約</h1>
          <p className="muted">{data.userEmail}</p>
        </div>
        <button type="button" disabled={isBusy} onClick={() => loadData(query)}>
          {runningOperation === "load" ? "更新中..." : "更新"}
        </button>
      </header>

      <nav className="tabs" aria-label="メインビュー">
        <button
          className={`tab ${activeTab === "topics" ? "active" : ""}`}
          id="topicsTab"
          type="button"
          onClick={() => setActiveTab("topics")}
        >
          トピック
        </button>
        <button
          className={`tab ${activeTab === "feeds" ? "active" : ""}`}
          id="feedsTab"
          type="button"
          onClick={() => setActiveTab("feeds")}
        >
          フィード
        </button>
      </nav>

      <OperationStatus operations={operations} />

      <section className={`panel ${activeTab === "topics" ? "active" : ""}`} aria-labelledby="topicsTab">
        <div className="toolbar">
          <label className="search">
            <span>検索</span>
            <input
              type="search"
              value={query}
              placeholder="タイトル、要約、実装案、試す入口、技術タグ"
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
          </label>
          <button type="button" disabled={isBusy} onClick={submitSearch}>
            検索
          </button>
        </div>
        <TopicList topics={data.topics} />
      </section>

      <section className={`panel ${activeTab === "feeds" ? "active" : ""}`} aria-labelledby="feedsTab">
        <form id="feedForm" className="feed-form" onSubmit={saveFeed}>
          <label>
            <span>表示名</span>
            <input
              type="text"
              value={feedForm.displayName}
              placeholder="RSS/Atomのタイトルから自動補完"
              onChange={(event) => setFeedForm({ ...feedForm, displayName: event.target.value })}
            />
          </label>
          <label>
            <span>フィードURL</span>
            <input
              type="url"
              required
              value={feedForm.feedUrl}
              placeholder="https://example.com/feed.xml"
              onChange={(event) => setFeedForm({ ...feedForm, feedUrl: event.target.value })}
            />
          </label>
          <label>
            <span>種別</span>
            <select
              required
              value={feedForm.sourceType}
              onChange={(event) => setFeedForm({ ...feedForm, sourceType: event.target.value as SourceType })}
            >
              <option value="official">公式</option>
              <option value="media">メディア</option>
              <option value="community">コミュニティ</option>
            </select>
          </label>
          <label className="check">
            <input
              type="checkbox"
              checked={feedForm.enabled}
              onChange={(event) => setFeedForm({ ...feedForm, enabled: event.target.checked })}
            />
            <span>有効</span>
          </label>
          <div className="form-actions">
            <button type="submit" disabled={isBusy}>
              {runningOperation === "saveFeed" ? "保存中..." : "保存"}
            </button>
            <button type="button" disabled={isBusy} onClick={() => setFeedForm(emptyFeedForm)}>
              新規
            </button>
            <button type="button" disabled={isBusy} onClick={runFeedCollection}>
              {runningOperation === "runFeedCollection" ? "RSS収集中..." : "RSS収集"}
            </button>
            <button type="button" disabled={isBusy} onClick={runAiProcessing}>
              {runningOperation === "runAiProcessing" ? "AI処理中..." : "AI処理"}
            </button>
            <button type="button" disabled={isBusy} onClick={installTriggers}>
              {runningOperation === "installTriggers" ? "設定中..." : "トリガー設定"}
            </button>
          </div>
        </form>
        <FeedList feeds={data.feeds} isBusy={isBusy} onEdit={editFeed} onDisable={disableFeed} />
      </section>
    </main>
  );
}

function OperationStatus({ operations }: { operations: Record<OperationKey, OperationState> }): React.ReactElement {
  const visibleOperations = (Object.keys(operations) as OperationKey[]).filter((operation) => operations[operation].phase !== "idle");

  return (
    <section className="status" role="status" aria-live="polite">
      {visibleOperations.map((operation) => {
        const item = operations[operation];
        return (
          <div className={`status-row ${item.phase}`} key={operation}>
            <span className="status-label">{operationLabels[operation]}</span>
            <span className="status-message">{item.message}</span>
            <time>{item.updatedAt ? formatStatusTime(item.updatedAt) : ""}</time>
          </div>
        );
      })}
    </section>
  );
}

function TopicList({ topics }: { topics: Topic[] }): React.ReactElement {
  if (topics.length === 0) {
    return (
      <div className="topic-list">
        <p className="empty">公開できる技術トピックはまだありません。</p>
      </div>
    );
  }

  return (
    <div className="topic-list">
      {topics.map((topic) => (
        <TopicItem key={topic.topicId} topic={topic} />
      ))}
    </div>
  );
}

function TopicItem({ topic }: { topic: Topic }): React.ReactElement {
  const tags = technologyTags(topic.technologyTags);

  return (
    <details className="topic">
      <summary className="topic-summary">
        <span className="date">{formatDate(topic.topicDate)}</span>
        <span className="topic-title-block">
          <strong>{displayText(topic.title)}</strong>
          {tags.length ? (
            <span className="tag-list" aria-label="関連技術タグ">
              {tags.map((tag) => (
                <span className="tag" key={tag}>{tag}</span>
              ))}
            </span>
          ) : null}
        </span>
        <span className="source-count">出典 {Number(topic.sourceCount || topic.sources.length)} 件</span>
      </summary>
      <div className="topic-body">
        <section className="topic-overview" aria-label="概要">
          <p>{displayText(topic.summary)}</p>
        </section>

        <div className="topic-sections">
          <section className="topic-section">
            <h3>実装案</h3>
            <p>{displayText(topic.implementationIdea)}</p>
          </section>
          <section className="topic-section">
            <h3>試す入口</h3>
            <p>{displayText(topic.entryPoint)}</p>
          </section>
          <section className="topic-section">
            <h3>注意点</h3>
            <p>{displayText(topic.cautions)}</p>
          </section>
          <section className="topic-section">
            <h3>候補理由</h3>
            <p>{displayText(topic.candidateReason)}</p>
          </section>
        </div>

        <div className="topic-footer">
          <div className="primary-source">
            <span>一次情報</span>
            {topic.primarySourceUrl ? (
              <a href={topic.primarySourceUrl} target="_blank" rel="noreferrer">
                一次情報を開く
              </a>
            ) : (
              <span className="muted">一次情報なし</span>
            )}
          </div>

          <div className="sources" aria-label="出典一覧">
            {topic.sources.map((source) => (
              <a className="source-link" key={`${source.topicId}:${source.articleId}`} href={source.canonicalUrl} target="_blank" rel="noreferrer">
                <span>{source.title || source.canonicalUrl}</span>
                <small>
                  {source.feedDisplayName} · {sourceTypeLabel(source.sourceType)} · {formatDate(source.publishedAt)}
                </small>
              </a>
            ))}
          </div>
        </div>
      </div>
    </details>
  );
}

function FeedList({
  feeds,
  isBusy,
  onEdit,
  onDisable
}: {
  feeds: Feed[];
  isBusy: boolean;
  onEdit(feed: Feed): void;
  onDisable(feed: Feed): void;
}): React.ReactElement {
  if (feeds.length === 0) {
    return (
      <div className="feed-list">
        <p className="empty">管理対象フィードはまだありません。</p>
      </div>
    );
  }

  return (
    <div className="feed-list">
      {feeds.map((feed) => (
        <article className={`feed ${feed.enabled ? "" : "disabled"}`} key={feed.feedId}>
          <div>
            <h2>{feed.displayName || feed.feedUrl}</h2>
            <a href={feed.feedUrl} target="_blank" rel="noreferrer">
              {feed.feedUrl}
            </a>
            <p className="muted">
              {sourceTypeLabel(feed.sourceType)} · {feed.enabled ? "有効" : "無効"}
            </p>
            <p className="muted">
              最終取得: {formatDateTime(feed.lastFetchedAt) || "未取得"} · 失敗: {Number(feed.failureCount || 0)}
            </p>
            {feed.lastFailureReason ? <p className="error-text">{feed.lastFailureReason}</p> : null}
          </div>
          <div className="feed-actions">
            <button type="button" disabled={isBusy} onClick={() => onEdit(feed)}>
              編集
            </button>
            <button type="button" disabled={isBusy || !feed.enabled} onClick={() => onDisable(feed)}>
              無効化
            </button>
          </div>
        </article>
      ))}
    </div>
  );
}

function serverCall<T>(method: keyof ServerRunner<T>, ...args: unknown[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const runner = google.script.run
      .withSuccessHandler((result) => resolve(result as T))
      .withFailureHandler((error) => reject(error));
    (runner[method] as (...methodArgs: unknown[]) => void)(...args);
  });
}

function getRunningOperation(operations: Record<OperationKey, OperationState>): OperationKey | null {
  const running = (Object.keys(operations) as OperationKey[]).find((operation) => operations[operation].phase === "running");
  return running ?? null;
}

function feedCollectionResultMessage(result: FeedCollectionBatchResult): string {
  if (result.lockSkipped) {
    return result.stopReason;
  }

  const base =
    `フィード ${result.checkedFeeds} 件 / 候補 ${result.checkedItems} 件を確認。` +
    `新規収集 ${result.collected} 件、重複 ${result.skippedDuplicates} 件、フィード失敗 ${result.failedFeeds} 件。`;
  return result.stopReason ? `${base} ${result.stopReason}` : base;
}

function aiProcessingResultMessage(result: AiProcessingBatchResult): string {
  if (result.lockSkipped) {
    return result.stopReason;
  }

  const base =
    `AI呼び出し ${result.calls} 回、処理 ${result.processed} 件、公開 ${result.published} 件、` +
    `未公開 ${result.unpublished} 件、失敗 ${result.failed} 件、待機 ${result.pending} 件。`;
  return result.stopReason ? `${base} ${result.stopReason}` : base;
}

function sourceTypeLabel(value: SourceType): string {
  switch (value) {
    case "official":
      return "公式";
    case "media":
      return "メディア";
    case "community":
      return "コミュニティ";
    default:
      return String(value || "");
  }
}

function technologyTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map(displayText).map((tag) => tag.trim()).filter(Boolean).slice(0, 5);
  }

  if (typeof value === "string") {
    const trimmed = value.trim();

    if (!trimmed) {
      return [];
    }

    if (trimmed.startsWith("[") && trimmed.endsWith("]")) {
      try {
        const parsed = JSON.parse(trimmed);

        if (Array.isArray(parsed)) {
          return parsed.map(displayText).map((tag) => tag.trim()).filter(Boolean).slice(0, 5);
        }
      } catch (error) {
        return [];
      }
    }

    return trimmed.split(/[\n,、]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 5);
  }

  return [];
}

function displayText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (typeof value === "string") {
    return value === "[object Object]" ? "" : value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    return value.map(displayText).filter(Boolean).join("\n");
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const preferred = ["text", "content", "value", "summary", "description", "ja", "ja_JP", "japanese"];

    for (const key of preferred) {
      const text = displayText(record[key]);

      if (text) {
        return text;
      }
    }

    return Object.keys(record)
      .sort()
      .map((key) => displayText(record[key]))
      .filter(Boolean)
      .join("\n");
  }

  return "";
}

function formatDate(value: string): string {
  if (!value) {
    return "";
  }
  return new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium" }).format(new Date(value));
}

function formatDateTime(value: string): string {
  if (!value) {
    return "";
  }
  return new Intl.DateTimeFormat("ja-JP", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value));
}

function formatStatusTime(value: Date): string {
  return new Intl.DateTimeFormat("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" }).format(value);
}

const rootElement = document.querySelector("#root");

if (!rootElement) {
  throw new Error("Reactのルート要素が見つかりません。");
}

createRoot(rootElement).render(<App />);
