type SourceType = "official" | "media" | "community";
type ArticleStatus = "pending" | "published" | "unpublished" | "merged";
type UnpublishedReason =
  | "not_implementation_candidate"
  | "insufficient_information"
  | "duplicate_article"
  | "merged_into_topic"
  | "fetch_failed"
  | "ai_failed";

type FeedRow = {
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

type CollectedArticleRow = {
  articleId: string;
  canonicalUrl: string;
  title: string;
  publishedAt: string;
  feedId: string;
  feedDisplayName: string;
  sourceType: SourceType;
  rssSummary: string;
  status: ArticleStatus;
  unpublishedReason: UnpublishedReason | "";
  failureCount: number;
  lastFailureReason: string;
  candidateReason: string;
  implementationEntry: string;
  createdAt: string;
  updatedAt: string;
};

type TechTopicRow = {
  topicId: string;
  topicDate: string;
  title: string;
  summary: string;
  implementationIdea: string;
  entryPoint: string;
  cautions: string;
  candidateReason: string;
  implementationEntry: string;
  technologyTags: string;
  primarySourceUrl: string;
  sourceCount: number;
  createdAt: string;
  updatedAt: string;
};

type TopicSourceRow = {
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

type TopicWithSources = Omit<TechTopicRow, "technologyTags"> & {
  technologyTags: string[];
  sources: TopicSourceRow[];
};

type FeedInput = {
  feedId?: string;
  displayName?: string;
  feedUrl: string;
  sourceType: SourceType;
  enabled?: boolean;
};

type AiArticleResult = {
  articleId: string;
  isAiRelated: boolean | null;
  isImplementationCandidate: boolean | null;
  candidateReason: string;
  title: string;
  summary: string;
  implementationIdea: string;
  entryPoint: string;
  cautions: string;
  technologyTags: string[];
};

type TopicPublishability = {
  publishable: boolean;
  unpublishedReason: UnpublishedReason | "";
  candidateReason: string;
  implementationEntry: string;
};

type OpenAiCacheRow = {
  cacheKey: string;
  task: string;
  model: string;
  promptHash: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

type OpenAiUsageRow = {
  usageId: string;
  task: string;
  model: string;
  cacheKey: string;
  cacheHit: boolean;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
  promptChars: number;
  completionChars: number;
  createdAt: string;
};

class GeminiRetryableApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GeminiRetryableApiError";
  }
}

type ScriptPropertiesSyncResult = {
  updated: number;
  deleted: number;
  skipped: number;
};

const SHEETS = {
  feeds: "Feeds",
  articles: "CollectedArticles",
  topics: "TechTopics",
  sources: "TopicSources",
  openAiCache: "OpenAiCache",
  openAiUsage: "OpenAiUsage"
} as const;

const HEADERS = {
  [SHEETS.feeds]: [
    "feedId",
    "displayName",
    "feedUrl",
    "sourceType",
    "enabled",
    "lastFetchedAt",
    "failureCount",
    "lastFailureReason",
    "createdAt",
    "updatedAt"
  ],
  [SHEETS.articles]: [
    "articleId",
    "canonicalUrl",
    "title",
    "publishedAt",
    "feedId",
    "feedDisplayName",
    "sourceType",
    "rssSummary",
    "status",
    "unpublishedReason",
    "failureCount",
    "lastFailureReason",
    "candidateReason",
    "implementationEntry",
    "createdAt",
    "updatedAt"
  ],
  [SHEETS.topics]: [
    "topicId",
    "topicDate",
    "title",
    "summary",
    "implementationIdea",
    "entryPoint",
    "cautions",
    "candidateReason",
    "implementationEntry",
    "primarySourceUrl",
    "sourceCount",
    "createdAt",
    "updatedAt",
    "technologyTags"
  ],
  [SHEETS.sources]: [
    "topicId",
    "articleId",
    "canonicalUrl",
    "title",
    "sourceType",
    "publishedAt",
    "feedDisplayName",
    "isPrimary",
    "createdAt"
  ],
  [SHEETS.openAiCache]: [
    "cacheKey",
    "task",
    "model",
    "promptHash",
    "content",
    "createdAt",
    "updatedAt"
  ],
  [SHEETS.openAiUsage]: [
    "usageId",
    "task",
    "model",
    "cacheKey",
    "cacheHit",
    "promptTokens",
    "completionTokens",
    "totalTokens",
    "cachedTokens",
    "reasoningTokens",
    "promptChars",
    "completionChars",
    "createdAt"
  ]
} as const;

const DEFAULT_TOPIC_RETENTION_DAYS = 365;
const DEFAULT_UNPUBLISHED_ARTICLE_RETENTION_DAYS = 90;
const DEFAULT_GEMINI_CACHE_RETENTION_DAYS = 30;
const DEFAULT_GEMINI_USAGE_RETENTION_DAYS = 180;
const MAX_RSS_SUMMARY_LENGTH = 2000;
const DEFAULT_AI_RSS_SUMMARY_MAX_CHARS = 1200;
const DEFAULT_AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS = 10000;
const DEFAULT_GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS = 4500;
const MAX_RETRY_COUNT = 3;
const MAX_TECHNOLOGY_TAGS = 5;
const MAX_TECHNOLOGY_TAG_LENGTH = 40;
const DEFAULT_COLLECTION_MAX_RUNTIME_MS = 90 * 1000;
const AI_TECHNOLOGY_SIGNAL_PATTERNS = [
  /\bai\b/i,
  /\bartificial intelligence\b/i,
  /\bgenerative ai\b/i,
  /\bgenai\b/i,
  /\bmachine learning\b/i,
  /\bdeep learning\b/i,
  /\bneural network(s)?\b/i,
  /\bllm(s)?\b/i,
  /\blarge language model(s)?\b/i,
  /\blanguage model(s)?\b/i,
  /\bfoundation model(s)?\b/i,
  /\bmultimodal\b/i,
  /\btransformer(s)?\b/i,
  /\bdiffusion model(s)?\b/i,
  /\bfine[- ]?tun(e|ing|ed)\b/i,
  /\bembedding(s)?\b/i,
  /\bvector search\b/i,
  /\bvector database\b/i,
  /\brag\b/i,
  /\bretrieval[- ]augmented generation\b/i,
  /\bprompt engineering\b/i,
  /\btool calling\b/i,
  /\bfunction calling\b/i,
  /\bmodel context protocol\b/i,
  /\bmcp\b/i,
  /\bopenai\b/i,
  /\bchatgpt\b/i,
  /\bgpt[-\w.]*/i,
  /\banthropic\b/i,
  /\bclaude\b/i,
  /\bgemini\b/i,
  /\bdeepmind\b/i,
  /\bmistral\b/i,
  /\bcohere\b/i,
  /\bperplexity\b/i,
  /\bhugging ?face\b/i,
  /\blangchain\b/i,
  /\blanggraph\b/i,
  /\bllamaindex\b/i,
  /\bllama\b/i,
  /\bvllm\b/i,
  /\bollama\b/i,
  /\bopenrouter\b/i,
  /\bvertex ai\b/i,
  /\bamazon bedrock\b/i,
  /\bgithub copilot\b/i,
  /\bcopilot chat\b/i,
  /\bcursor\b/i,
  /生成AI/i,
  /人工知能/i,
  /機械学習/i,
  /深層学習/i,
  /ニューラルネット/i,
  /大規模言語モデル/i,
  /言語モデル/i,
  /基盤モデル/i,
  /マルチモーダル/i,
  /拡散モデル/i,
  /ファインチューニング/i,
  /埋め込み/i,
  /ベクトル検索/i,
  /ベクトルデータベース/i,
  /検索拡張生成/i,
  /プロンプトエンジニアリング/i,
  /ツール呼び出し/i,
  /関数呼び出し/i,
  /モデルコンテキストプロトコル/i,
  /AIエージェント/i,
  /画像生成/i,
  /音声認識/i,
  /音声合成/i
];
const DEFAULT_COLLECTION_MAX_FEEDS_PER_RUN = 10;
const DEFAULT_COLLECTION_MAX_ITEMS_PER_RUN = 100;
const DEFAULT_AI_PROCESSING_MAX_RUNTIME_MS = 5 * 60 * 1000;
const DEFAULT_AI_BATCH_SIZE = 5;
const DEFAULT_AI_MAX_CALLS_PER_RUN = 4;
const LOCK_WAIT_MS = 1000;
const ENV_SYNC_TOKEN_PROPERTY = "ENV_SYNC_TOKEN";
const SYNCABLE_SCRIPT_PROPERTIES = [
  "GEMINI_API_KEY",
  "GEMINI_MODEL_PROCESSOR",
  "ALLOWED_EMAIL_DOMAIN",
  "TOPIC_RETENTION_DAYS",
  "UNPUBLISHED_ARTICLE_RETENTION_DAYS",
  "GEMINI_CACHE_RETENTION_DAYS",
  "GEMINI_USAGE_RETENTION_DAYS",
  "AI_RSS_SUMMARY_MAX_CHARS",
  "AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS",
  "GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS",
  "COLLECTION_MAX_RUNTIME_MS",
  "COLLECTION_MAX_FEEDS_PER_RUN",
  "COLLECTION_MAX_ITEMS_PER_RUN",
  "AI_PROCESSING_MAX_RUNTIME_MS",
  "AI_BATCH_SIZE",
  "AI_MAX_CALLS_PER_RUN"
];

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

function doGet(): GoogleAppsScript.HTML.HtmlOutput {
  return HtmlService.createHtmlOutputFromFile("index")
    .setTitle("AIニュース要約")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function doPost(event: GoogleAppsScript.Events.DoPost): GoogleAppsScript.Content.TextOutput {
  const payload = JSON.parse(event.postData?.contents || "{}") as {
    action?: string;
    token?: string;
    bootstrap?: boolean;
    values?: Record<string, unknown>;
  };

  if (payload.action !== "syncScriptPropertiesFromEnv") {
    return jsonOutput({ ok: false, error: "Unknown action." });
  }

  try {
    const properties = PropertiesService.getScriptProperties();

    if (!properties.getProperty(ENV_SYNC_TOKEN_PROPERTY) && payload.bootstrap) {
      bootstrapEnvSyncTokenForRequest(payload.token || "");
    }

    const result = syncScriptPropertiesFromEnv(payload.token || "", payload.values || {});
    const keys = Object.keys(properties.getProperties()).sort();
    return jsonOutput({ ok: true, result, keys });
  } catch (error) {
    return jsonOutput({ ok: false, error: errorMessage(error) });
  }
}

function getInitialData(query?: string) {
  assertAuthorized();

  return {
    userEmail: getCurrentUserEmail(),
    topics: listTopics(query ?? ""),
    feeds: listFeeds()
  };
}

function saveFeed(input: FeedInput): FeedRow {
  assertAuthorized();
  const normalized = validateAndNormalizeFeed(input);
  const table = tableFor<FeedRow>(SHEETS.feeds);
  const now = nowIso();
  const feeds = table.readAll();
  const duplicate = feeds.find(
    (feed) => feed.feedUrl === normalized.feedUrl && feed.feedId !== input.feedId
  );

  if (duplicate) {
    throw new Error("同じ管理フィードURLは登録できません。");
  }

  if (input.feedId) {
    const existing = feeds.find((feed) => feed.feedId === input.feedId);

    if (!existing) {
      throw new Error("管理フィードが見つかりません。");
    }

    const updated: FeedRow = {
      ...existing,
      displayName: normalized.displayName,
      feedUrl: normalized.feedUrl,
      sourceType: normalized.sourceType,
      enabled: input.enabled ?? existing.enabled,
      updatedAt: now
    };
    table.updateByKey("feedId", input.feedId, updated);
    return updated;
  }

  const feed: FeedRow = {
    feedId: Utilities.getUuid(),
    displayName: normalized.displayName,
    feedUrl: normalized.feedUrl,
    sourceType: normalized.sourceType,
    enabled: input.enabled ?? true,
    lastFetchedAt: "",
    failureCount: 0,
    lastFailureReason: "",
    createdAt: now,
    updatedAt: now
  };
  table.append(feed);
  return feed;
}

function disableFeed(feedId: string): FeedRow {
  assertAuthorized();
  const table = tableFor<FeedRow>(SHEETS.feeds);
  const feed = table.readAll().find((row) => row.feedId === feedId);

  if (!feed) {
    throw new Error("管理フィードが見つかりません。");
  }

  const updated = { ...feed, enabled: false, updatedAt: nowIso() };
  table.updateByKey("feedId", feedId, updated);
  return updated;
}

function runFeedCollectionBatch(): FeedCollectionBatchResult {
  assertAuthorized({ allowEffectiveUser: true });
  const lock = LockService.getScriptLock();
  const result: FeedCollectionBatchResult = {
    collected: 0,
    skippedDuplicates: 0,
    failedFeeds: 0,
    checkedFeeds: 0,
    checkedItems: 0,
    stoppedEarly: false,
    stopReason: "",
    lockSkipped: false
  };

  if (!lock.tryLock(LOCK_WAIT_MS)) {
    result.lockSkipped = true;
    result.stopReason = "別のバッチが実行中のためスキップしました。";
    return result;
  }

  try {
    return runFeedCollectionBatchLocked(result);
  } finally {
    lock.releaseLock();
  }
}

function runCollectionBatch(): FeedCollectionBatchResult {
  return runFeedCollectionBatch();
}

function runFeedCollectionBatchLocked(result: FeedCollectionBatchResult): FeedCollectionBatchResult {
  const startedAt = Date.now();
  const maxRuntimeMs = getNumberProperty("COLLECTION_MAX_RUNTIME_MS", DEFAULT_COLLECTION_MAX_RUNTIME_MS);
  const maxFeeds = getNumberProperty("COLLECTION_MAX_FEEDS_PER_RUN", DEFAULT_COLLECTION_MAX_FEEDS_PER_RUN);
  const maxItems = getNumberProperty("COLLECTION_MAX_ITEMS_PER_RUN", DEFAULT_COLLECTION_MAX_ITEMS_PER_RUN);
  const feedsTable = tableFor<FeedRow>(SHEETS.feeds);
  const feeds = feedsTable.readAll().filter((feed) => feed.enabled).sort(compareFeedsForCollection);
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
  const existingArticleIds = new Set(articleTable.readAll().map((article) => article.articleId));
  const seenArticleIds = new Set<string>();

  for (const feed of feeds) {
    if (result.checkedFeeds >= maxFeeds) {
      stopCollection(result, `フィード処理上限に到達しました（${maxFeeds}件）。`);
      break;
    }

    if (isCollectionTimeLimitReached(startedAt, maxRuntimeMs)) {
      stopCollection(result, "実行時間上限に到達しました。");
      break;
    }

    result.checkedFeeds += 1;
    try {
      const parsed = fetchFeed(feed.feedUrl);

      for (const item of parsed.items) {
        if (result.checkedItems >= maxItems) {
          stopCollection(result, `記事処理上限に到達しました（${maxItems}件）。`);
          break;
        }

        if (isCollectionTimeLimitReached(startedAt, maxRuntimeMs)) {
          stopCollection(result, "実行時間上限に到達しました。");
          break;
        }

        result.checkedItems += 1;
        const collected = collectFeedItem(feed, item, articleTable, existingArticleIds, seenArticleIds);
        result.collected += collected.collected;
        result.skippedDuplicates += collected.skippedDuplicates;
      }

      feedsTable.updateByKey("feedId", feed.feedId, {
        ...feed,
        displayName: feed.displayName || parsed.title,
        feedUrl: parsed.finalUrl,
        failureCount: 0,
        lastFetchedAt: nowIso(),
        lastFailureReason: "",
        updatedAt: nowIso()
      });

      if (result.stoppedEarly) {
        break;
      }
    } catch (error) {
      result.failedFeeds += 1;
      feedsTable.updateByKey("feedId", feed.feedId, {
        ...feed,
        failureCount: Number(feed.failureCount || 0) + 1,
        lastFailureReason: errorMessage(error),
        updatedAt: nowIso()
      });
    }
  }

  return result;
}

function isCollectionTimeLimitReached(startedAt: number, maxRuntimeMs: number): boolean {
  return Date.now() - startedAt >= maxRuntimeMs;
}

function stopCollection(result: FeedCollectionBatchResult, reason: string): void {
  result.stoppedEarly = true;
  result.stopReason = reason;
}

function compareFeedsForCollection(left: FeedRow, right: FeedRow): number {
  const leftTime = collectionSortTime(left.lastFetchedAt);
  const rightTime = collectionSortTime(right.lastFetchedAt);

  if (leftTime !== rightTime) {
    return leftTime - rightTime;
  }

  return left.displayName.localeCompare(right.displayName) || left.feedUrl.localeCompare(right.feedUrl);
}

function collectionSortTime(value: string): number {
  if (!value) {
    return Number.NEGATIVE_INFINITY;
  }

  const time = new Date(value).getTime();
  return Number.isNaN(time) ? Number.NEGATIVE_INFINITY : time;
}

function runAiProcessingBatch(): AiProcessingBatchResult {
  assertAuthorized({ allowEffectiveUser: true });
  const lock = LockService.getScriptLock();
  const result: AiProcessingBatchResult = {
    processed: 0,
    published: 0,
    unpublished: 0,
    failed: 0,
    calls: 0,
    pending: 0,
    stoppedEarly: false,
    stopReason: "",
    lockSkipped: false
  };

  if (!lock.tryLock(LOCK_WAIT_MS)) {
    result.lockSkipped = true;
    result.stopReason = "別のバッチが実行中のためスキップしました。";
    return result;
  }

  try {
    return runAiProcessingBatchLocked(result);
  } finally {
    lock.releaseLock();
  }
}

function runAiProcessingBatchLocked(result: AiProcessingBatchResult): AiProcessingBatchResult {
  const startedAt = Date.now();
  const maxRuntimeMs = getNumberProperty("AI_PROCESSING_MAX_RUNTIME_MS", DEFAULT_AI_PROCESSING_MAX_RUNTIME_MS);
  const batchSize = Math.max(1, Math.floor(getNumberProperty("AI_BATCH_SIZE", DEFAULT_AI_BATCH_SIZE)));
  const maxCalls = Math.max(1, Math.floor(getNumberProperty("AI_MAX_CALLS_PER_RUN", DEFAULT_AI_MAX_CALLS_PER_RUN)));
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
  const candidates = articleTable
    .readAll()
    .filter(isAiProcessingCandidate)
    .sort((left, right) => left.createdAt.localeCompare(right.createdAt));
  const processableCount = Math.min(
    Math.floor(candidates.length / batchSize) * batchSize,
    batchSize * maxCalls
  );
  const articles = candidates.slice(0, processableCount);
  result.pending = candidates.length;

  if (articles.length < batchSize) {
    result.stopReason = `AI処理待ちが${batchSize}件未満のため処理しませんでした。`;
    return result;
  }

  for (let offset = 0; offset < articles.length; offset += batchSize) {
    if (Date.now() - startedAt >= maxRuntimeMs) {
      result.stoppedEarly = true;
      result.stopReason = "AI処理の実行時間上限に到達しました。";
      break;
    }

    const batch = articles.slice(offset, offset + batchSize);
    const inputs = batch.map((article) => ({
      article,
      articleText: fetchArticleTextSafely(article.canonicalUrl)
    }));

    result.calls += 1;
    try {
      const aiResults = processArticleBatch(inputs);
      batch.forEach((article) => {
        const matches = aiResults.filter((candidate) => candidate.articleId === article.articleId);

        if (matches.length !== 1 || !isValidAiArticleResult(matches[0])) {
          markAiProcessingFailure(articleTable, article, "AI応答に対応する有効な結果がありません。");
          result.failed += 1;
          result.processed += 1;
          return;
        }

        const aiResult = matches[0];
        const input = inputs.find((candidate) => candidate.article.articleId === article.articleId);
        const publishability = evaluateTopicPublishability(article, aiResult, input?.articleText || "");

        if (!publishability.publishable) {
          saveArticleState(articleTable, article, {
            status: "unpublished",
            unpublishedReason: publishability.unpublishedReason,
            failureCount: 0,
            lastFailureReason: "",
            candidateReason: publishability.candidateReason,
            implementationEntry: publishability.implementationEntry
          });
          result.unpublished += 1;
          result.processed += 1;
          return;
        }

        createTopic(article, aiResult);
        saveArticleState(articleTable, article, {
          status: "published",
          unpublishedReason: "",
          failureCount: 0,
          lastFailureReason: "",
          candidateReason: aiResult.candidateReason,
          implementationEntry: aiResult.entryPoint
        });
        result.published += 1;
        result.processed += 1;
      });
    } catch (error) {
      if (isGeminiRetryableApiError(error)) {
        result.stoppedEarly = true;
        result.stopReason = errorMessage(error);
        break;
      }

      batch.forEach((article) => {
        markAiProcessingFailure(articleTable, article, errorMessage(error));
        result.failed += 1;
        result.processed += 1;
      });
    }
  }

  result.pending = articleTable.readAll().filter(isAiProcessingCandidate).length;
  return result;
}

function isAiProcessingCandidate(article: CollectedArticleRow): boolean {
  return article.status === "pending" ||
    (article.status === "unpublished" &&
      article.failureCount < MAX_RETRY_COUNT &&
      ["fetch_failed", "ai_failed"].includes(article.unpublishedReason));
}

function runRetentionMaintenance(): {
  deletedTopics: number;
  deletedArticles: number;
  deletedSources: number;
  deletedOpenAiCacheRows: number;
  deletedOpenAiUsageRows: number;
} {
  assertAuthorized({ allowEffectiveUser: true });
  const topicRetention = getNumberProperty("TOPIC_RETENTION_DAYS", DEFAULT_TOPIC_RETENTION_DAYS);
  const unpublishedRetention = getNumberProperty(
    "UNPUBLISHED_ARTICLE_RETENTION_DAYS",
    DEFAULT_UNPUBLISHED_ARTICLE_RETENTION_DAYS
  );
  const openAiCacheRetention = getNumberProperty("GEMINI_CACHE_RETENTION_DAYS", DEFAULT_GEMINI_CACHE_RETENTION_DAYS);
  const openAiUsageRetention = getNumberProperty("GEMINI_USAGE_RETENTION_DAYS", DEFAULT_GEMINI_USAGE_RETENTION_DAYS);
  const topicCutoff = addDays(new Date(), -topicRetention).toISOString();
  const articleCutoff = addDays(new Date(), -unpublishedRetention).toISOString();
  const openAiCacheCutoff = addDays(new Date(), -openAiCacheRetention).toISOString();
  const openAiUsageCutoff = addDays(new Date(), -openAiUsageRetention).toISOString();
  const topicTable = tableFor<TechTopicRow>(SHEETS.topics);
  const sourceTable = tableFor<TopicSourceRow>(SHEETS.sources);
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
  const openAiCacheTable = tableFor<OpenAiCacheRow>(SHEETS.openAiCache);
  const openAiUsageTable = tableFor<OpenAiUsageRow>(SHEETS.openAiUsage);
  const oldTopics = topicTable.readAll().filter((topic) => topic.topicDate && topic.topicDate < topicCutoff);
  const oldTopicIds = new Set(oldTopics.map((topic) => topic.topicId));
  const oldSources = sourceTable.readAll().filter((source) => oldTopicIds.has(source.topicId));
  const oldSourceArticleIds = new Set(oldSources.map((source) => source.articleId));
  const oldArticles = articleTable
    .readAll()
    .filter(
      (article) =>
        oldSourceArticleIds.has(article.articleId) ||
        (article.status === "unpublished" && article.updatedAt && article.updatedAt < articleCutoff)
    );
  const oldOpenAiCacheRows = openAiCacheTable.readAll().filter((row) => row.updatedAt && row.updatedAt < openAiCacheCutoff);
  const oldOpenAiUsageRows = openAiUsageTable.readAll().filter((row) => row.createdAt && row.createdAt < openAiUsageCutoff);

  oldTopics.forEach((topic) => topicTable.deleteByKey("topicId", topic.topicId));
  oldSources.forEach((source) => sourceTable.deleteByCompositeKey(["topicId", "articleId"], [source.topicId, source.articleId]));
  oldArticles.forEach((article) => articleTable.deleteByKey("articleId", article.articleId));
  oldOpenAiCacheRows.forEach((row) => openAiCacheTable.deleteByKey("cacheKey", row.cacheKey));
  oldOpenAiUsageRows.forEach((row) => openAiUsageTable.deleteByKey("usageId", row.usageId));

  return {
    deletedTopics: oldTopics.length,
    deletedArticles: oldArticles.length,
    deletedSources: oldSources.length,
    deletedOpenAiCacheRows: oldOpenAiCacheRows.length,
    deletedOpenAiUsageRows: oldOpenAiUsageRows.length
  };
}

function installTimeBasedTriggers(): { collection: string; aiProcessing: string; retention: string } {
  assertAuthorized();
  const triggers = ScriptApp.getProjectTriggers();

  triggers
    .filter((trigger) => trigger.getHandlerFunction() === "runCollectionBatch")
    .forEach((trigger) => ScriptApp.deleteTrigger(trigger));

  const existingHandlers = new Set(
    ScriptApp.getProjectTriggers().map((trigger) => trigger.getHandlerFunction())
  );

  if (!existingHandlers.has("runFeedCollectionBatch")) {
    ScriptApp.newTrigger("runFeedCollectionBatch").timeBased().everyMinutes(10).create();
  }

  if (!existingHandlers.has("runAiProcessingBatch")) {
    ScriptApp.newTrigger("runAiProcessingBatch").timeBased().everyMinutes(10).create();
  }

  if (!existingHandlers.has("runRetentionMaintenance")) {
    ScriptApp.newTrigger("runRetentionMaintenance").timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(9).create();
  }

  return {
    collection: "RSS収集: 10分ごと",
    aiProcessing: "AI処理: 10分ごと",
    retention: "保持期間メンテナンス: 日曜 09:00"
  };
}

function getTriggerStatus(): {
  runFeedCollectionBatch: boolean;
  runAiProcessingBatch: boolean;
  runRetentionMaintenance: boolean;
} {
  assertAuthorized();
  const existingHandlers = new Set(ScriptApp.getProjectTriggers().map((trigger) => trigger.getHandlerFunction()));

  return {
    runFeedCollectionBatch: existingHandlers.has("runFeedCollectionBatch"),
    runAiProcessingBatch: existingHandlers.has("runAiProcessingBatch"),
    runRetentionMaintenance: existingHandlers.has("runRetentionMaintenance")
  };
}

function listTopics(query = "") {
  assertAuthorized();
  const loweredQuery = query.trim().toLowerCase();
  const topics = tableFor<TechTopicRow>(SHEETS.topics).readAll();
  const sources = tableFor<TopicSourceRow>(SHEETS.sources).readAll();

  return topics
    .map((topic) => ({
      ...topic,
      technologyTags: normalizeTechnologyTags(topic.technologyTags),
      sources: sources
        .filter((source) => source.topicId === topic.topicId)
        .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
    }))
    .filter((topic) => hasAiTechnologySignalForTopic(topic))
    .filter((topic) => {
      if (!loweredQuery) {
        return true;
      }
      return [topic.title, topic.summary, topic.implementationIdea, topic.entryPoint, ...topic.technologyTags]
        .map((value) => textFromAiValue(value, ""))
        .join("\n")
        .toLowerCase()
        .includes(loweredQuery);
    })
    .sort((a, b) => (a.topicDate < b.topicDate ? 1 : -1));
}

function listFeeds(): FeedRow[] {
  assertAuthorized();
  return tableFor<FeedRow>(SHEETS.feeds)
    .readAll()
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

function initializeDataStore(): void {
  assertAuthorized();
  getSpreadsheet();
}

function bootstrapEnvSyncToken(token: string): { configured: boolean } {
  const activeUserEmail = Session.getActiveUser().getEmail();

  if (!activeUserEmail) {
    throw new Error("ENV sync bootstrap requires an authenticated active user.");
  }

  if (!token || token.length < 32) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} must be at least 32 characters.`);
  }

  const properties = PropertiesService.getScriptProperties();

  if (properties.getProperty(ENV_SYNC_TOKEN_PROPERTY)) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} is already configured.`);
  }

  properties.setProperty(ENV_SYNC_TOKEN_PROPERTY, token);
  return { configured: true };
}

function bootstrapEnvSyncTokenForRequest(token: string): void {
  if (!token || token.length < 32) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} must be at least 32 characters.`);
  }

  const properties = PropertiesService.getScriptProperties();

  if (properties.getProperty(ENV_SYNC_TOKEN_PROPERTY)) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} is already configured.`);
  }

  properties.setProperty(ENV_SYNC_TOKEN_PROPERTY, token);
}

function syncScriptPropertiesFromEnv(
  token: string,
  values: Record<string, unknown>
): ScriptPropertiesSyncResult {
  const properties = PropertiesService.getScriptProperties();
  const expectedToken = properties.getProperty(ENV_SYNC_TOKEN_PROPERTY);

  if (!expectedToken) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} is not configured in Script Properties.`);
  }

  if (!token || token !== expectedToken) {
    throw new Error("Script Properties sync token is invalid.");
  }

  if (!values || typeof values !== "object" || Array.isArray(values)) {
    throw new Error("Script Properties payload must be an object.");
  }

  let updated = 0;
  let deleted = 0;
  const allowedKeys = new Set(SYNCABLE_SCRIPT_PROPERTIES);

  Object.keys(values).forEach((key) => {
    if (!allowedKeys.has(key)) {
      return;
    }

    const value = values[key];

    if (value === null) {
      properties.deleteProperty(key);
      deleted += 1;
      return;
    }

    if (typeof value !== "string") {
      throw new Error(`${key} must be a string or null.`);
    }

    properties.setProperty(key, value);
    updated += 1;
  });

  const missingKeys = SYNCABLE_SCRIPT_PROPERTIES.filter(
    (key) => key in values && values[key] !== "" && !properties.getProperty(key)
  );

  if (missingKeys.length) {
    throw new Error(`Script Properties sync failed for ${missingKeys.length} key(s).`);
  }

  return {
    updated,
    deleted,
    skipped: Object.keys(values).filter((key) => !allowedKeys.has(key)).length
  };
}

function listScriptPropertyKeys(token: string): string[] {
  const properties = PropertiesService.getScriptProperties();
  const expectedToken = properties.getProperty(ENV_SYNC_TOKEN_PROPERTY);

  if (!expectedToken) {
    throw new Error(`${ENV_SYNC_TOKEN_PROPERTY} is not configured in Script Properties.`);
  }

  if (!token || token !== expectedToken) {
    throw new Error("Script Properties sync token is invalid.");
  }

  const keys = Object.keys(properties.getProperties()).sort();
  console.log(JSON.stringify(keys));
  return keys;
}

function diagnoseScriptPropertyKeys(token: string): void {
  const keys = listScriptPropertyKeys(token);
  throw new Error(`SCRIPT_PROPERTY_KEYS=${keys.join(",")}`);
}

type Table<T extends Record<string, unknown>> = {
  readAll(): T[];
  append(row: T): void;
  updateByKey(key: keyof T & string, value: string, row: T): void;
  deleteByKey(key: keyof T & string, value: string): void;
  deleteByCompositeKey(keys: (keyof T & string)[], values: string[]): void;
};

function tableFor<T extends Record<string, unknown>>(sheetName: keyof typeof HEADERS): Table<T> {
  const sheet = getSheet(sheetName);
  const headers = HEADERS[sheetName] as readonly string[];

  function valuesToRows(): T[] {
    const lastRow = sheet.getLastRow();

    if (lastRow < 2) {
      return [];
    }

    return sheet
      .getRange(2, 1, lastRow - 1, headers.length)
      .getValues()
      .map((values) => rowFromValues<T>(headers, values));
  }

  function replaceRows(rows: T[]): void {
    const lastRow = sheet.getLastRow();

    if (lastRow > 1) {
      sheet.getRange(2, 1, lastRow - 1, headers.length).clearContent();
    }

    if (rows.length) {
      sheet.getRange(2, 1, rows.length, headers.length).setValues(rows.map((row) => valuesFromRow(headers, row)));
    }
  }

  return {
    readAll: valuesToRows,
    append(row: T): void {
      sheet.appendRow(valuesFromRow(headers, row));
    },
    updateByKey(key: keyof T & string, value: string, row: T): void {
      const rows = valuesToRows();
      const index = rows.findIndex((candidate) => String(candidate[key]) === value);

      if (index < 0) {
        throw new Error(`${String(key)}=${value} was not found.`);
      }

      rows[index] = row;
      replaceRows(rows);
    },
    deleteByKey(key: keyof T & string, value: string): void {
      replaceRows(valuesToRows().filter((row) => String(row[key]) !== value));
    },
    deleteByCompositeKey(keys: (keyof T & string)[], values: string[]): void {
      replaceRows(
        valuesToRows().filter((row) =>
          !keys.every((key, index) => String(row[key]) === values[index])
        )
      );
    }
  };
}

function getSpreadsheet(): GoogleAppsScript.Spreadsheet.Spreadsheet {
  const properties = PropertiesService.getScriptProperties();
  const spreadsheetId = properties.getProperty("SPREADSHEET_ID");
  const spreadsheet = spreadsheetId
    ? SpreadsheetApp.openById(spreadsheetId)
    : SpreadsheetApp.getActiveSpreadsheet() || SpreadsheetApp.create("AI News Translate Data");

  if (!spreadsheetId) {
    properties.setProperty("SPREADSHEET_ID", spreadsheet.getId());
  }

  (Object.keys(HEADERS) as (keyof typeof HEADERS)[]).forEach((sheetName) => ensureSheet(spreadsheet, sheetName));
  return spreadsheet;
}

function ensureSheet(spreadsheet: GoogleAppsScript.Spreadsheet.Spreadsheet, sheetName: keyof typeof HEADERS): void {
  const sheet = spreadsheet.getSheetByName(sheetName) || spreadsheet.insertSheet(sheetName);
  const headers = HEADERS[sheetName] as readonly string[];
  const current = sheet.getRange(1, 1, 1, headers.length).getValues()[0].map(String);

  if (current.join("\t") !== headers.join("\t")) {
    sheet.getRange(1, 1, 1, headers.length).setValues([[...headers]]);
    sheet.setFrozenRows(1);
  }
}

function getSheet(sheetName: keyof typeof HEADERS): GoogleAppsScript.Spreadsheet.Sheet {
  const sheet = getSpreadsheet().getSheetByName(sheetName);

  if (!sheet) {
    throw new Error(`${sheetName} sheet was not initialized.`);
  }

  return sheet;
}

function rowFromValues<T extends Record<string, unknown>>(headers: readonly string[], values: unknown[]): T {
  return headers.reduce<Record<string, unknown>>((row, header, index) => {
    const value = values[index];
    row[header] = value instanceof Date ? value.toISOString() : value;
    return row;
  }, {}) as T;
}

function valuesFromRow<T extends Record<string, unknown>>(headers: readonly string[], row: T): unknown[] {
  return headers.map((header) => row[header] ?? "");
}

function validateAndNormalizeFeed(input: FeedInput): FeedRow {
  if (!input.feedUrl) {
    throw new Error("管理フィードURLは必須です。");
  }

  if (!["official", "media", "community"].includes(input.sourceType)) {
    throw new Error("管理フィード種別が不正です。");
  }

  const parsedUrl = parseAbsoluteUrl(input.feedUrl);

  if (!["http:", "https:"].includes(parsedUrl.protocol)) {
    throw new Error("管理フィードURLはHTTPまたはHTTPSで指定してください。");
  }

  const feed = fetchFeed(parsedUrl.href);
  const now = nowIso();
  return {
    feedId: input.feedId || "",
    displayName: (input.displayName || feed.title || parsedUrl.hostname).trim(),
    feedUrl: feed.finalUrl,
    sourceType: input.sourceType,
    enabled: input.enabled ?? true,
    lastFetchedAt: "",
    failureCount: 0,
    lastFailureReason: "",
    createdAt: now,
    updatedAt: now
  };
}

type ParsedFeed = {
  title: string;
  finalUrl: string;
  items: ParsedFeedItem[];
};

type ParsedFeedItem = {
  title: string;
  link: string;
  publishedAt: string;
  summary: string;
};

function fetchFeed(url: string): ParsedFeed {
  const fetched = fetchWithRedirects(url);
  const response = fetched.response;
  const code = response.getResponseCode();

  if (code < 200 || code >= 300) {
    throw new Error(`HTTP ${code}で管理フィードを取得できません。`);
  }

  const document = XmlService.parse(response.getContentText());
  const root = document.getRootElement();
  const rootName = root.getName().toLowerCase();
  const feed = rootName === "rss" ? parseRss(root) : rootName === "feed" ? parseAtom(root) : null;

  if (!feed || feed.items.length === 0) {
    throw new Error("RSSまたはAtomとしてパースできません。");
  }

  return { ...feed, finalUrl: fetched.finalUrl };
}

function parseRss(root: GoogleAppsScript.XML_Service.Element): Omit<ParsedFeed, "finalUrl"> {
  const channel = root.getChild("channel");

  if (!channel) {
    throw new Error("RSS channel が見つかりません。");
  }

  return {
    title: childText(channel, "title"),
    items: channel.getChildren("item").map((item) => ({
      title: childText(item, "title"),
      link: childText(item, "link"),
      publishedAt: normalizeDate(childText(item, "pubDate") || childText(item, "date")),
      summary: stripHtml(childText(item, "description") || childText(item, "summary")).slice(0, MAX_RSS_SUMMARY_LENGTH)
    }))
  };
}

function parseAtom(root: GoogleAppsScript.XML_Service.Element): Omit<ParsedFeed, "finalUrl"> {
  return {
    title: childText(root, "title"),
    items: root.getChildren().filter((child) => child.getName() === "entry").map((entry) => ({
      title: childText(entry, "title"),
      link: atomEntryLink(entry),
      publishedAt: normalizeDate(childText(entry, "published") || childText(entry, "updated")),
      summary: stripHtml(childText(entry, "summary") || childText(entry, "content")).slice(0, MAX_RSS_SUMMARY_LENGTH)
    }))
  };
}

function collectFeedItem(
  feed: FeedRow,
  item: ParsedFeedItem,
  articleTable: Table<CollectedArticleRow>,
  existingArticleIds: Set<string>,
  seenArticleIds: Set<string>
): { collected: number; skippedDuplicates: number } {
  const result = { collected: 0, skippedDuplicates: 0 };

  if (!item.link) {
    return result;
  }

  const canonicalUrl = canonicalizeUrl(item.link);
  const articleId = hashUrl(canonicalUrl);

  if (seenArticleIds.has(articleId) || existingArticleIds.has(articleId)) {
    result.skippedDuplicates += 1;
    return result;
  }

  seenArticleIds.add(articleId);
  existingArticleIds.add(articleId);

  const now = nowIso();
  const article: CollectedArticleRow = {
    articleId,
    canonicalUrl,
    title: item.title,
    publishedAt: item.publishedAt || now,
    feedId: feed.feedId,
    feedDisplayName: feed.displayName,
    sourceType: feed.sourceType,
    rssSummary: stripHtml(item.summary).slice(0, MAX_RSS_SUMMARY_LENGTH),
    status: "pending",
    unpublishedReason: "",
    failureCount: 0,
    lastFailureReason: "",
    candidateReason: "",
    implementationEntry: "",
    createdAt: now,
    updatedAt: now
  };
  articleTable.append(article);
  result.collected += 1;
  return result;
}

function markAiProcessingFailure(
  table: Table<CollectedArticleRow>,
  article: CollectedArticleRow,
  reason: string
): void {
  const failureCount = Number(article.failureCount || 0) + 1;
  saveArticleState(table, article, {
    status: failureCount >= MAX_RETRY_COUNT ? "unpublished" : "pending",
    unpublishedReason: failureCount >= MAX_RETRY_COUNT ? "ai_failed" : "",
    failureCount,
    lastFailureReason: reason
  });
}

function saveArticleState(
  table: Table<CollectedArticleRow>,
  article: CollectedArticleRow,
  patch: Partial<CollectedArticleRow>
): void {
  const updated = { ...article, ...patch, updatedAt: nowIso() };
  table.updateByKey("articleId", article.articleId, updated);
}

function fetchArticleText(url: string): string {
  const response = fetchWithRedirects(url).response;
  const code = response.getResponseCode();

  if (code < 200 || code >= 300) {
    return "";
  }

  return compactText(response.getContentText(), DEFAULT_AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS);
}

function fetchArticleTextSafely(url: string): string {
  try {
    return fetchArticleText(url);
  } catch (error) {
    return "";
  }
}

function fetchWithRedirects(url: string): { response: GoogleAppsScript.URL_Fetch.HTTPResponse; finalUrl: string } {
  let currentUrl = url;

  for (let redirectCount = 0; redirectCount < 6; redirectCount += 1) {
    const response = UrlFetchApp.fetch(currentUrl, {
      followRedirects: false,
      muteHttpExceptions: true,
      headers: { "User-Agent": "AI News Translate Apps Script" }
    });
    const code = response.getResponseCode();
    const headers = response.getAllHeaders() as Record<string, unknown>;
    const location = headerValue(headers, "Location");

    if (![301, 302, 303, 307, 308].includes(code) || !location) {
      return { response, finalUrl: currentUrl };
    }

    currentUrl = resolveUrl(location, currentUrl);
  }

  throw new Error("リダイレクト回数が上限を超えました。");
}

function headerValue(headers: Record<string, unknown>, name: string): string {
  const foundKey = Object.keys(headers).find((key) => key.toLowerCase() === name.toLowerCase());
  const value = foundKey ? headers[foundKey] : "";
  return Array.isArray(value) ? String(value[0] || "") : String(value || "");
}

function processArticleBatch(
  inputs: Array<{ article: CollectedArticleRow; articleText: string }>
): AiArticleResult[] {
  const articles = inputs.map(({ article, articleText }) => ({
    articleId: article.articleId,
    title: article.title,
    canonicalUrl: article.canonicalUrl,
    publishedAt: article.publishedAt,
    feedDisplayName: article.feedDisplayName,
    sourceType: article.sourceType,
    rssSummary: compactText(
      article.rssSummary,
      getNumberProperty("AI_RSS_SUMMARY_MAX_CHARS", DEFAULT_AI_RSS_SUMMARY_MAX_CHARS)
    ),
    articleText: compactText(
      articleText,
      getNumberProperty("AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS", DEFAULT_AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS)
    ),
    previousFailureCount: Number(article.failureCount || 0)
  }));
  const prompt = [
    "あなたはAI関連技術情報をWebエンジニア向けに選別し、日本語の技術要約を作る処理器です。",
    "入力された各収集記事について、最初に記事の主題がAI関連技術かをisAiRelatedで判定してください。",
    "AI関連技術とは、AI/機械学習/生成AI/LLM/モデル推論/RAG/AIエージェント/AI API・SDK/AI開発ツール/MLOpsなど、WebエンジニアがAI機能の実装や検証に使える技術です。",
    "AI関連ではない一般的なWeb開発、クラウド、セキュリティ、SaaS、データベース、ビジネス、資金調達、人事、業績、業界論だけの記事は必ずisAiRelated=falseかつisImplementationCandidate=falseにしてください。",
    "isAiRelated=trueの記事だけ、Webエンジニアが数時間から数日で試せる実装入口があるかをisImplementationCandidateで判定してください。",
    "実装候補ではない記事も必ずarticleId、isAiRelated、isImplementationCandidate、判定理由、空のtechnologyTagsを返し、要約項目は空文字にしてください。",
    "実装候補の記事は、全文翻訳ではなく、何が新しいか、何を作れるか、試すための入口、注意点を日本語で整理してください。",
    "出力文はAI関連技術に詳しくないWebエンジニア初学者にも分かる、簡単で具体的な書き方にしてください。",
    "専門用語を使う場合は、初出でかっこ書きの短い説明を添えてください。例: RAG（検索した情報を使って回答する仕組み）。",
    "読みやすい日本語表現（主語と述語をはっきりさせ、1文が長くなりすぎないようにする）を維持しつつも、技術的な背景や具体的な仕組みまで省略せずに、十分に詳しく、詳細に説明してください。抽象的な記述を避け、初学者が動作イメージや構築手順を正確に掴める情報量を確保してください。",
    "summaryは4〜6文（目安として200〜300文字程度）で、何の技術か、なぜ開発者に関係するか、どんな場面で役立つか、および従来技術と比べて何が画期的なのかを詳細に説明してください。",
    "implementationIdeaは4〜6文（目安として200〜300文字程度）で、初学者が作れそうな具体的な小さい実装例、動かすための大まかな処理フロー、最初に使うAPI・SDK・ツールの具体的な名称や設定方法などを詳しく説明してください。",
    "entryPointは2〜4文（目安として100〜150文字程度）で、最初に読むべき公式ドキュメントやGitHubリポジトリの名称、試すべき公式サンプル、作るべき最小機能の構築ステップを明確かつ詳細に書いてください。",
    "cautionsは2〜4文（目安として100〜150文字程度）で、かかる費用（無料枠の有無など）、APIキーの取得方法や制限、必要な権限、生成精度やハルシネーションのリスク、入力データの二次利用やプライバシーに関する注意点など、試す前に気をつけるべきポイントを網羅的かつ詳細に書いてください。",
    "candidateReasonは2〜3文（目安として80〜120文字程度）で、なぜこれがWebエンジニア初学者にとって実装候補として適しているのかを詳しく説明してください。",
    "technologyTagsには、記事の主題に直接関係する具体的な技術、フレームワーク、言語、クラウド、API、SDK、ライブラリ、モデル、開発ツール、サービス名を最大5件入れてください。例: Next.js, Django, AWS, OpenAI API, LangChain。",
    "technologyTagsには一般語のAI、機械学習、技術、サービス、APIだけを単独で入れず、表記は公式名に近い短い英数字または日本語名にしてください。",
    "titleは内容が分かる短い日本語タイトルにし、固有名詞や製品名は英語のままで構いません。",
    "cautionsで特筆すべき注意点がない場合は「現時点で特筆すべき注意点は見つからない」としてください。",
    "入力されたarticleIdを変更せず、各articleIdを重複なく1回ずつresultsに含めてください。",
    "次のJSON形式だけを返してください。",
    '{"results":[{"articleId":"...","isAiRelated":true,"isImplementationCandidate":true,"candidateReason":"...","title":"...","summary":"...","implementationIdea":"...","entryPoint":"...","cautions":"...","technologyTags":["Next.js","AWS"]}]}',
    "",
    `収集記事: ${JSON.stringify(articles)}`
  ].join("\n");
  const json = callGeminiJson(
    "article_batch",
    prompt,
    getStringProperty("GEMINI_MODEL_PROCESSOR", "gemini-3.5-flash-lite"),
    getNumberProperty("GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS", DEFAULT_GEMINI_PROCESSOR_MAX_OUTPUT_TOKENS)
  );

  if (!Array.isArray(json.results)) {
    throw new Error("Gemini API response did not contain a results array.");
  }

  return json.results.map((value) => normalizeAiArticleResult(value));
}

function normalizeAiArticleResult(value: unknown): AiArticleResult {
  const record = objectValue(value);
  return {
    articleId: String(record.articleId || ""),
    isAiRelated:
      record.isAiRelated === true
        ? true
        : record.isAiRelated === false
          ? false
          : null,
    isImplementationCandidate:
      record.isImplementationCandidate === true
        ? true
        : record.isImplementationCandidate === false
          ? false
          : null,
    candidateReason: textFromAiValue(record.candidateReason, ""),
    title: textFromAiValue(record.title, ""),
    summary: textFromAiValue(record.summary, ""),
    implementationIdea: textFromAiValue(record.implementationIdea, ""),
    entryPoint: textFromAiValue(record.entryPoint, ""),
    cautions: textFromAiValue(record.cautions, ""),
    technologyTags: normalizeTechnologyTags(record.technologyTags)
  };
}

function isValidAiArticleResult(result: AiArticleResult | undefined): result is AiArticleResult {
  if (
    !result ||
    !result.articleId ||
    !result.candidateReason ||
    result.isAiRelated === null ||
    result.isImplementationCandidate === null
  ) {
    return false;
  }

  if (!result.isAiRelated && result.isImplementationCandidate) {
    return false;
  }

  if (!result.isImplementationCandidate) {
    return true;
  }

  return Boolean(
    result.title &&
    result.summary &&
    result.implementationIdea &&
    result.entryPoint &&
    result.cautions
  );
}

function evaluateTopicPublishability(
  article: CollectedArticleRow,
  aiResult: AiArticleResult,
  articleText: string
): TopicPublishability {
  if (aiResult.isAiRelated !== true) {
    return {
      publishable: false,
      unpublishedReason: "not_implementation_candidate",
      candidateReason: aiResult.candidateReason || "AI関連技術ではないため公開対象外です。",
      implementationEntry: ""
    };
  }

  if (aiResult.isImplementationCandidate !== true) {
    return {
      publishable: false,
      unpublishedReason: articleText ? "not_implementation_candidate" : "insufficient_information",
      candidateReason: aiResult.candidateReason,
      implementationEntry: aiResult.entryPoint
    };
  }

  if (!hasAiTechnologySignal(article, aiResult, articleText)) {
    return {
      publishable: false,
      unpublishedReason: "not_implementation_candidate",
      candidateReason: "AI関連技術として確認できる具体的な記述が不足しているため公開対象外です。",
      implementationEntry: aiResult.entryPoint
    };
  }

  return {
    publishable: true,
    unpublishedReason: "",
    candidateReason: aiResult.candidateReason,
    implementationEntry: aiResult.entryPoint
  };
}

function hasAiTechnologySignal(article: CollectedArticleRow, aiResult: AiArticleResult, articleText: string): boolean {
  const text = [
    article.title,
    article.rssSummary,
    articleText,
    article.canonicalUrl,
    article.feedDisplayName,
    aiResult.title,
    aiResult.summary,
    aiResult.implementationIdea,
    aiResult.entryPoint,
    aiResult.candidateReason,
    ...aiResult.technologyTags
  ].join("\n");

  return AI_TECHNOLOGY_SIGNAL_PATTERNS.some((pattern) => pattern.test(text));
}

function hasAiTechnologySignalForTopic(topic: TopicWithSources): boolean {
  const text = [
    topic.title,
    topic.summary,
    topic.implementationIdea,
    topic.entryPoint,
    topic.cautions,
    topic.candidateReason,
    topic.implementationEntry,
    ...topic.technologyTags,
    topic.primarySourceUrl,
    ...topic.sources.flatMap((source) => [
      source.title,
      source.canonicalUrl,
      source.feedDisplayName
    ])
  ].join("\n");

  return AI_TECHNOLOGY_SIGNAL_PATTERNS.some((pattern) => pattern.test(text));
}

function normalizeTechnologyTags(value: unknown): string[] {
  const values = technologyTagValues(value);
  const seen = new Set<string>();
  const tags: string[] = [];

  for (const value of values) {
    const tag = value.replace(/\s+/g, " ").trim();

    if (!tag || tag.length > MAX_TECHNOLOGY_TAG_LENGTH) {
      continue;
    }

    const key = tag.toLowerCase();

    if (seen.has(key)) {
      continue;
    }

    seen.add(key);
    tags.push(tag);

    if (tags.length >= MAX_TECHNOLOGY_TAGS) {
      break;
    }
  }

  return tags;
}

function technologyTagValues(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => textFromAiValue(item, "")).filter(Boolean);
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
          return parsed.map((item) => textFromAiValue(item, "")).filter(Boolean);
        }
      } catch (error) {
        // Fall through to delimiter-based parsing.
      }
    }

    return trimmed
      .split(/[\n,、]/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return [];
}

function textFromAiValue(value: unknown, fallback: string): string {
  if (value === null || value === undefined || value === "") {
    return fallback;
  }

  if (typeof value === "string") {
    return value;
  }

  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }

  if (Array.isArray(value)) {
    const joined = value.map((item) => textFromAiValue(item, "")).filter(Boolean).join("\n");
    return joined || fallback;
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    const preferred = ["text", "content", "value", "summary", "description", "ja", "ja_JP", "japanese"];

    for (const key of preferred) {
      const text = textFromAiValue(record[key], "");

      if (text) {
        return text;
      }
    }

    const joined = Object.keys(record)
      .sort()
      .map((key) => textFromAiValue(record[key], ""))
      .filter(Boolean)
      .join("\n");
    return joined || fallback;
  }

  return fallback;
}

function callGeminiJson(task: string, prompt: string, model: string, maxOutputTokens: number): Record<string, unknown> {
  const apiKey = getStringProperty("GEMINI_API_KEY", "");

  if (!apiKey) {
    throw new Error("Gemini API key is not configured.");
  }

  const promptHash = hashText(prompt);
  const cacheKey = hashText([task, model, maxOutputTokens, promptHash].join("\n"));
  const cached = readOpenAiCache(cacheKey);

  if (cached) {
    recordOpenAiUsage({
      task,
      model,
      cacheKey,
      cacheHit: true,
      promptChars: prompt.length,
      completionChars: cached.content.length
    });
    return JSON.parse(cached.content) as Record<string, unknown>;
  }

  const response = UrlFetchApp.fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    {
      method: "post",
      contentType: "application/json",
      muteHttpExceptions: true,
      headers: {
        "x-goog-api-key": apiKey
      },
      payload: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: prompt }]
          }
        ],
        generationConfig: {
          maxOutputTokens,
          responseMimeType: "application/json",
          responseSchema: {
            type: "object",
            properties: {
              results: {
                type: "array",
                items: {
                  type: "object",
                  properties: {
                    articleId: { type: "string" },
                    isAiRelated: { type: "boolean" },
                    isImplementationCandidate: { type: "boolean" },
                    candidateReason: { type: "string" },
                    title: { type: "string" },
                    summary: { type: "string" },
                    implementationIdea: { type: "string" },
                    entryPoint: { type: "string" },
                    cautions: { type: "string" },
                    technologyTags: {
                      type: "array",
                      items: { type: "string" }
                    }
                  },
                  required: [
                    "articleId",
                    "isAiRelated",
                    "isImplementationCandidate",
                    "candidateReason",
                    "title",
                    "summary",
                    "implementationIdea",
                    "entryPoint",
                    "cautions",
                    "technologyTags"
                  ]
                }
              }
            },
            required: ["results"]
          }
        }
      })
    }
  );
  const code = response.getResponseCode();
  const body = response.getContentText();

  if (code < 200 || code >= 300) {
    if ([429, 503].includes(code)) {
      throw new GeminiRetryableApiError(`Gemini API failed: HTTP ${code} ${body.slice(0, 500)}`);
    }

    throw new Error(`Gemini API failed: HTTP ${code} ${body.slice(0, 500)}`);
  }

  const parsed = JSON.parse(body);
  const content = parsed.candidates?.[0]?.content?.parts
    ?.map((part: { text?: unknown }) => typeof part.text === "string" ? part.text : "")
    .join("");

  if (!content) {
    const blockReason = parsed.promptFeedback?.blockReason;
    const finishReason = parsed.candidates?.[0]?.finishReason;
    throw new Error(
      `Gemini API response did not contain JSON content.${blockReason ? ` blockReason=${blockReason}` : ""}${finishReason ? ` finishReason=${finishReason}` : ""}`
    );
  }

  const json = JSON.parse(content) as Record<string, unknown>;
  writeOpenAiCache({
    cacheKey,
    task,
    model,
    promptHash,
    content: JSON.stringify(json),
    createdAt: nowIso(),
    updatedAt: nowIso()
  });
  recordOpenAiUsage({
    task,
    model,
    cacheKey,
    cacheHit: false,
    promptChars: prompt.length,
    completionChars: content.length,
    usage: parsed.usageMetadata
  });
  return json;
}

function readOpenAiCache(cacheKey: string): OpenAiCacheRow | null {
  return tableFor<OpenAiCacheRow>(SHEETS.openAiCache)
    .readAll()
    .find((row) => row.cacheKey === cacheKey) || null;
}

function writeOpenAiCache(row: OpenAiCacheRow): void {
  const table = tableFor<OpenAiCacheRow>(SHEETS.openAiCache);
  const existing = table.readAll().find((candidate) => candidate.cacheKey === row.cacheKey);

  if (existing) {
    table.updateByKey("cacheKey", row.cacheKey, { ...row, createdAt: existing.createdAt, updatedAt: nowIso() });
    return;
  }

  table.append(row);
}

type OpenAiUsageInput = {
  task: string;
  model: string;
  cacheKey: string;
  cacheHit: boolean;
  promptChars: number;
  completionChars: number;
  usage?: unknown;
};

function recordOpenAiUsage(input: OpenAiUsageInput): void {
  const usage = openAiUsageValues(input.usage);
  tableFor<OpenAiUsageRow>(SHEETS.openAiUsage).append({
    usageId: Utilities.getUuid(),
    task: input.task,
    model: input.model,
    cacheKey: input.cacheKey,
    cacheHit: input.cacheHit,
    promptTokens: usage.promptTokens,
    completionTokens: usage.completionTokens,
    totalTokens: usage.totalTokens,
    cachedTokens: usage.cachedTokens,
    reasoningTokens: usage.reasoningTokens,
    promptChars: input.promptChars,
    completionChars: input.completionChars,
    createdAt: nowIso()
  });
}

function openAiUsageValues(usage: unknown): {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cachedTokens: number;
  reasoningTokens: number;
} {
  if (!usage || typeof usage !== "object") {
    return {
      promptTokens: 0,
      completionTokens: 0,
      totalTokens: 0,
      cachedTokens: 0,
      reasoningTokens: 0
    };
  }

  const record = usage as Record<string, unknown>;
  return {
    promptTokens: numberValue(record.promptTokenCount),
    completionTokens: numberValue(record.candidatesTokenCount),
    totalTokens: numberValue(record.totalTokenCount),
    cachedTokens: numberValue(record.cachedContentTokenCount),
    reasoningTokens: numberValue(record.thoughtsTokenCount)
  };
}

function objectValue(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function numberValue(value: unknown): number {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}

function createTopic(article: CollectedArticleRow, aiResult: AiArticleResult): void {
  const topicId = Utilities.getUuid();
  const now = nowIso();
  const primarySourceUrl = article.sourceType === "official" ? article.canonicalUrl : "";
  const topic: TechTopicRow = {
    topicId,
    topicDate: article.publishedAt || now,
    title: aiResult.title,
    summary: aiResult.summary,
    implementationIdea: aiResult.implementationIdea,
    entryPoint: aiResult.entryPoint,
    cautions: aiResult.cautions,
    candidateReason: aiResult.candidateReason,
    implementationEntry: aiResult.entryPoint,
    technologyTags: JSON.stringify(aiResult.technologyTags),
    primarySourceUrl,
    sourceCount: 1,
    createdAt: now,
    updatedAt: now
  };
  tableFor<TechTopicRow>(SHEETS.topics).append(topic);
  appendTopicSource(topicId, article);
}

function appendTopicSource(topicId: string, article: CollectedArticleRow): void {
  const sourceTable = tableFor<TopicSourceRow>(SHEETS.sources);
  const exists = sourceTable
    .readAll()
    .some((source) => source.topicId === topicId && source.articleId === article.articleId);

  if (exists) {
    return;
  }

  sourceTable.append({
    topicId,
    articleId: article.articleId,
    canonicalUrl: article.canonicalUrl,
    title: article.title,
    sourceType: article.sourceType,
    publishedAt: article.publishedAt,
    feedDisplayName: article.feedDisplayName,
    isPrimary: article.sourceType === "official",
    createdAt: nowIso()
  });
}

function assertAuthorized(_options: { allowEffectiveUser?: boolean } = {}): void {
  return;
}

function getCurrentUserEmail(): string {
  return Session.getActiveUser().getEmail() || "";
}

function getExecutionUserEmail(): string {
  return getCurrentUserEmail() || Session.getEffectiveUser().getEmail() || "";
}

function getStringProperty(name: string, fallback: string): string {
  return PropertiesService.getScriptProperties().getProperty(name) || fallback;
}

function getNumberProperty(name: string, fallback: number): number {
  const value = Number(PropertiesService.getScriptProperties().getProperty(name));
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function childText(element: GoogleAppsScript.XML_Service.Element, childName: string): string {
  const child = element.getChildren().find((candidate) => candidate.getName() === childName);
  return child?.getText().trim() || "";
}

function atomEntryLink(entry: GoogleAppsScript.XML_Service.Element): string {
  const links = entry.getChildren().filter((child) => child.getName() === "link");
  const alternate = links.find((link) => link.getAttribute("rel")?.getValue() === "alternate") || links[0];
  return alternate?.getAttribute("href")?.getValue() || alternate?.getText().trim() || "";
}

function resolveCanonicalUrl(url: string): string {
  try {
    return canonicalizeUrl(fetchWithRedirects(url).finalUrl);
  } catch (error) {
    return canonicalizeUrl(url);
  }
}

type ParsedUrlParts = {
  protocol: string;
  authority: string;
  hostname: string;
  pathname: string;
  search: string;
  hash: string;
  origin: string;
  href: string;
};

function parseAbsoluteUrl(value: string): ParsedUrlParts {
  const trimmed = value.trim();
  const match = trimmed.match(/^([a-z][a-z0-9+.-]*:)?\/\/([^/?#]+)([^?#]*)(\?[^#]*)?(#.*)?$/i);

  if (!match || !match[1]) {
    throw new Error("Invalid absolute URL.");
  }

  const protocol = match[1].toLowerCase();
  const authority = match[2];
  const pathname = match[3] || "/";
  const search = match[4] || "";
  const hash = match[5] || "";
  const host = authority.includes("@") ? authority.slice(authority.lastIndexOf("@") + 1) : authority;
  const hostname = host.startsWith("[") ? host.slice(1, host.indexOf("]")) : host.split(":")[0];
  const origin = `${protocol}//${authority}`;

  return {
    protocol,
    authority,
    hostname,
    pathname,
    search,
    hash,
    origin,
    href: `${origin}${pathname}${search}${hash}`
  };
}

function resolveUrl(location: string, baseUrl: string): string {
  const trimmed = location.trim();

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)) {
    return parseAbsoluteUrl(trimmed).href;
  }

  const base = parseAbsoluteUrl(baseUrl);

  if (trimmed.startsWith("//")) {
    return parseAbsoluteUrl(`${base.protocol}${trimmed}`).href;
  }

  if (trimmed.startsWith("#")) {
    return `${base.origin}${base.pathname}${base.search}${trimmed}`;
  }

  if (trimmed.startsWith("?")) {
    return `${base.origin}${base.pathname}${trimmed}`;
  }

  const path = trimmed.startsWith("/")
    ? trimmed
    : `${base.pathname.slice(0, base.pathname.lastIndexOf("/") + 1)}${trimmed}`;
  return `${base.origin}${normalizePath(path)}`;
}

function normalizePath(path: string): string {
  const [pathWithoutHash, hash = ""] = path.split("#", 2);
  const [pathname, search = ""] = pathWithoutHash.split("?", 2);
  const segments: string[] = [];

  pathname.split("/").forEach((segment) => {
    if (!segment || segment === ".") {
      return;
    }
    if (segment === "..") {
      segments.pop();
      return;
    }
    segments.push(segment);
  });

  return `/${segments.join("/")}${search ? `?${search}` : ""}${hash ? `#${hash}` : ""}`;
}

function canonicalizeUrl(url: string): string {
  const parsed = parseAbsoluteUrl(url);
  const removable = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "fbclid", "gclid"];
  const query = parsed.search
    ? parsed.search
        .slice(1)
        .split("&")
        .filter((part) => part && !removable.includes(queryParamName(part)))
        .sort((left, right) => queryParamName(left).localeCompare(queryParamName(right)) || left.localeCompare(right))
        .join("&")
    : "";

  return `${parsed.origin}${parsed.pathname}${query ? `?${query}` : ""}`;
}

function queryParamName(part: string): string {
  const rawName = part.split("=", 1)[0].replace(/\+/g, " ");

  try {
    return decodeURIComponent(rawName);
  } catch (error) {
    return rawName;
  }
}

function hashUrl(url: string): string {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, url)
    .map((byte) => (byte < 0 ? byte + 256 : byte).toString(16).padStart(2, "0"))
    .join("");
}

function hashText(value: string): string {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value)
    .map((byte) => (byte < 0 ? byte + 256 : byte).toString(16).padStart(2, "0"))
    .join("");
}

function compactText(value: string, maxLength: number): string {
  const text = stripHtml(value || "");

  if (text.length <= maxLength) {
    return text;
  }

  return text.slice(0, maxLength).trim();
}

function stripHtml(value: string): string {
  return value
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeDate(value: string): string {
  const date = value ? new Date(value) : new Date();
  return Number.isNaN(date.getTime()) ? nowIso() : date.toISOString();
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 24 * 60 * 60 * 1000);
}

function nowIso(): string {
  return new Date().toISOString();
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isGeminiRetryableApiError(error: unknown): boolean {
  return error instanceof GeminiRetryableApiError ||
    (error instanceof Error && ["429", "503"].some((code) => error.message.startsWith(`Gemini API failed: HTTP ${code}`)));
}

function jsonOutput(value: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

Object.assign((globalThis as typeof globalThis & { AiNewsTranslateServer?: Record<string, unknown> }).AiNewsTranslateServer = {}, {
  doGet,
  doPost,
  getInitialData,
  saveFeed,
  disableFeed,
  runFeedCollectionBatch,
  runAiProcessingBatch,
  runCollectionBatch,
  runRetentionMaintenance,
  installTimeBasedTriggers,
  getTriggerStatus,
  listTopics,
  listFeeds,
  initializeDataStore,
  bootstrapEnvSyncToken,
  syncScriptPropertiesFromEnv,
  listScriptPropertyKeys,
  diagnoseScriptPropertyKeys
});

export {};
