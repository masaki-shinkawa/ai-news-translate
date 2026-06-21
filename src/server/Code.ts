type SourceType = "official" | "media" | "community";
type ArticleStatus = "published" | "unpublished" | "merged";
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

type FeedInput = {
  feedId?: string;
  displayName?: string;
  feedUrl: string;
  sourceType: SourceType;
  enabled?: boolean;
};

type ClassifierResult = {
  isImplementationCandidate: boolean;
  candidateReason: string;
  implementationEntry: string;
  matchedTopicId: string | null;
  topicMatchReason: string;
};

type SummarizerResult = {
  title: string;
  summary: string;
  implementationIdea: string;
  entryPoint: string;
  cautions: string;
};

type ScriptPropertiesSyncResult = {
  updated: number;
  deleted: number;
  skipped: number;
};

const SHEETS = {
  feeds: "Feeds",
  articles: "CollectedArticles",
  topics: "TechTopics",
  sources: "TopicSources"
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
    "updatedAt"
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
  ]
} as const;

const DEFAULT_TOPIC_RETENTION_DAYS = 365;
const DEFAULT_UNPUBLISHED_ARTICLE_RETENTION_DAYS = 90;
const DEFAULT_TOPIC_MATCH_WINDOW_DAYS = 30;
const DEFAULT_TOPIC_MATCH_LIMIT = 50;
const MAX_RSS_SUMMARY_LENGTH = 2000;
const MAX_RETRY_COUNT = 3;
const DEFAULT_COLLECTION_MAX_RUNTIME_MS = 90 * 1000;
const DEFAULT_COLLECTION_MAX_FEEDS_PER_RUN = 5;
const DEFAULT_COLLECTION_MAX_ITEMS_PER_RUN = 20;
const ENV_SYNC_TOKEN_PROPERTY = "ENV_SYNC_TOKEN";
const SYNCABLE_SCRIPT_PROPERTIES = [
  "OPENAI_API_KEY",
  "OPENAI_MODEL_CLASSIFIER",
  "OPENAI_MODEL_SUMMARIZER",
  "ALLOWED_EMAIL_DOMAIN",
  "TOPIC_RETENTION_DAYS",
  "UNPUBLISHED_ARTICLE_RETENTION_DAYS",
  "TOPIC_MATCH_WINDOW_DAYS",
  "TOPIC_MATCH_LIMIT",
  "COLLECTION_MAX_RUNTIME_MS",
  "COLLECTION_MAX_FEEDS_PER_RUN",
  "COLLECTION_MAX_ITEMS_PER_RUN"
];

type CollectionBatchResult = {
  processed: number;
  published: number;
  merged: number;
  failed: number;
  checkedFeeds: number;
  checkedItems: number;
  stoppedEarly: boolean;
  stopReason: string;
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

function runCollectionBatch(): CollectionBatchResult {
  assertAuthorized({ allowEffectiveUser: true });
  const startedAt = Date.now();
  const maxRuntimeMs = getNumberProperty("COLLECTION_MAX_RUNTIME_MS", DEFAULT_COLLECTION_MAX_RUNTIME_MS);
  const maxFeeds = getNumberProperty("COLLECTION_MAX_FEEDS_PER_RUN", DEFAULT_COLLECTION_MAX_FEEDS_PER_RUN);
  const maxItems = getNumberProperty("COLLECTION_MAX_ITEMS_PER_RUN", DEFAULT_COLLECTION_MAX_ITEMS_PER_RUN);
  const feedsTable = tableFor<FeedRow>(SHEETS.feeds);
  const feeds = feedsTable.readAll().filter((feed) => feed.enabled).sort(compareFeedsForCollection);
  const seenArticleIds = new Set<string>();
  const result: CollectionBatchResult = {
    processed: 0,
    published: 0,
    merged: 0,
    failed: 0,
    checkedFeeds: 0,
    checkedItems: 0,
    stoppedEarly: false,
    stopReason: ""
  };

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
        const processed = processFeedItem(feed, item, seenArticleIds);
        result.processed += processed.processed;
        result.published += processed.published;
        result.merged += processed.merged;
        result.failed += processed.failed;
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
      result.failed += 1;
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

function stopCollection(result: CollectionBatchResult, reason: string): void {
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

function runRetentionMaintenance(): { deletedTopics: number; deletedArticles: number; deletedSources: number } {
  assertAuthorized({ allowEffectiveUser: true });
  const topicRetention = getNumberProperty("TOPIC_RETENTION_DAYS", DEFAULT_TOPIC_RETENTION_DAYS);
  const unpublishedRetention = getNumberProperty(
    "UNPUBLISHED_ARTICLE_RETENTION_DAYS",
    DEFAULT_UNPUBLISHED_ARTICLE_RETENTION_DAYS
  );
  const topicCutoff = addDays(new Date(), -topicRetention).toISOString();
  const articleCutoff = addDays(new Date(), -unpublishedRetention).toISOString();
  const topicTable = tableFor<TechTopicRow>(SHEETS.topics);
  const sourceTable = tableFor<TopicSourceRow>(SHEETS.sources);
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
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

  oldTopics.forEach((topic) => topicTable.deleteByKey("topicId", topic.topicId));
  oldSources.forEach((source) => sourceTable.deleteByCompositeKey(["topicId", "articleId"], [source.topicId, source.articleId]));
  oldArticles.forEach((article) => articleTable.deleteByKey("articleId", article.articleId));

  return {
    deletedTopics: oldTopics.length,
    deletedArticles: oldArticles.length,
    deletedSources: oldSources.length
  };
}

function installTimeBasedTriggers(): { collection: string; retention: string } {
  assertAuthorized();
  const existingHandlers = new Set(ScriptApp.getProjectTriggers().map((trigger) => trigger.getHandlerFunction()));

  if (!existingHandlers.has("runCollectionBatch")) {
    ScriptApp.newTrigger("runCollectionBatch").timeBased().everyDays(1).atHour(8).create();
  }

  if (!existingHandlers.has("runRetentionMaintenance")) {
    ScriptApp.newTrigger("runRetentionMaintenance").timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(9).create();
  }

  return {
    collection: "収集: 毎日 08:00",
    retention: "保持期間メンテナンス: 日曜 09:00"
  };
}

function getTriggerStatus(): { runCollectionBatch: boolean; runRetentionMaintenance: boolean } {
  assertAuthorized();
  const existingHandlers = new Set(ScriptApp.getProjectTriggers().map((trigger) => trigger.getHandlerFunction()));

  return {
    runCollectionBatch: existingHandlers.has("runCollectionBatch"),
    runRetentionMaintenance: existingHandlers.has("runRetentionMaintenance")
  };
}

function listTopics(query = "") {
  assertAuthorized();
  const loweredQuery = query.trim().toLowerCase();
  const topics = tableFor<TechTopicRow>(SHEETS.topics).readAll();
  const sources = tableFor<TopicSourceRow>(SHEETS.sources).readAll();

  return topics
    .filter((topic) => {
      if (!loweredQuery) {
        return true;
      }
      return [topic.title, topic.summary, topic.implementationIdea, topic.entryPoint]
        .map((value) => textFromAiValue(value, ""))
        .join("\n")
        .toLowerCase()
        .includes(loweredQuery);
    })
    .map((topic) => ({
      ...topic,
      sources: sources
        .filter((source) => source.topicId === topic.topicId)
        .sort((a, b) => (a.publishedAt < b.publishedAt ? 1 : -1))
    }))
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

function processFeedItem(
  feed: FeedRow,
  item: ParsedFeedItem,
  seenArticleIds: Set<string>
): { processed: number; published: number; merged: number; failed: number } {
  const result = { processed: 0, published: 0, merged: 0, failed: 0 };

  if (!item.link) {
    return result;
  }

  const canonicalUrl = resolveCanonicalUrl(item.link);
  const articleId = hashUrl(canonicalUrl);

  if (seenArticleIds.has(articleId)) {
    return result;
  }

  seenArticleIds.add(articleId);
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
  const existing = articleTable.readAll().find((article) => article.articleId === articleId);

  if (existing) {
    if (existing.status === "unpublished" && existing.failureCount < MAX_RETRY_COUNT && ["fetch_failed", "ai_failed"].includes(existing.unpublishedReason)) {
      return retryArticle(existing, feed, item);
    }
    return result;
  }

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
    status: "unpublished",
    unpublishedReason: "",
    failureCount: 0,
    lastFailureReason: "",
    candidateReason: "",
    implementationEntry: "",
    createdAt: now,
    updatedAt: now
  };
  articleTable.append(article);
  return evaluateArticle(article, true);
}

function retryArticle(
  article: CollectedArticleRow,
  feed: FeedRow,
  item: ParsedFeedItem
): { processed: number; published: number; merged: number; failed: number } {
  const retryCandidate = {
    ...article,
    title: article.title || item.title,
    feedDisplayName: article.feedDisplayName || feed.displayName,
    sourceType: article.sourceType || feed.sourceType,
    rssSummary: article.rssSummary || stripHtml(item.summary).slice(0, MAX_RSS_SUMMARY_LENGTH),
    updatedAt: nowIso()
  };
  return evaluateArticle(retryCandidate, false);
}

function evaluateArticle(
  article: CollectedArticleRow,
  isNewArticle: boolean
): { processed: number; published: number; merged: number; failed: number } {
  const articleTable = tableFor<CollectedArticleRow>(SHEETS.articles);
  const result = { processed: 1, published: 0, merged: 0, failed: 0 };

  try {
    const articleText = fetchArticleText(article.canonicalUrl);
    const classifier = classifyArticle(article, articleText);

    if (!classifier.isImplementationCandidate) {
      saveArticleState(articleTable, article, {
        status: "unpublished",
        unpublishedReason: articleText ? "not_implementation_candidate" : "insufficient_information",
        failureCount: 0,
        lastFailureReason: "",
        candidateReason: classifier.candidateReason,
        implementationEntry: classifier.implementationEntry
      }, isNewArticle);
      return result;
    }

    if (classifier.matchedTopicId && classifier.topicMatchReason) {
      addSourceToTopic(classifier.matchedTopicId, article, classifier);
      saveArticleState(articleTable, article, {
        status: "merged",
        unpublishedReason: "merged_into_topic",
        failureCount: 0,
        lastFailureReason: "",
        candidateReason: classifier.candidateReason,
        implementationEntry: classifier.implementationEntry
      }, isNewArticle);
      result.merged += 1;
      return result;
    }

    const summary = summarizeArticle(article, articleText, classifier);
    createTopic(article, classifier, summary);
    saveArticleState(articleTable, article, {
      status: "published",
      unpublishedReason: "",
      failureCount: 0,
      lastFailureReason: "",
      candidateReason: classifier.candidateReason,
      implementationEntry: classifier.implementationEntry
    }, isNewArticle);
    result.published += 1;
    return result;
  } catch (error) {
    result.failed += 1;
    saveArticleState(articleTable, article, {
      status: "unpublished",
      unpublishedReason: String(errorMessage(error)).includes("OpenAI") ? "ai_failed" : "fetch_failed",
      failureCount: Number(article.failureCount || 0) + 1,
      lastFailureReason: errorMessage(error)
    }, isNewArticle);
    return result;
  }
}

function saveArticleState(
  table: Table<CollectedArticleRow>,
  article: CollectedArticleRow,
  patch: Partial<CollectedArticleRow>,
  isNewArticle: boolean
): void {
  const updated = { ...article, ...patch, updatedAt: nowIso() };

  if (isNewArticle) {
    table.updateByKey("articleId", article.articleId, updated);
  } else {
    table.updateByKey("articleId", article.articleId, updated);
  }
}

function fetchArticleText(url: string): string {
  const response = fetchWithRedirects(url).response;
  const code = response.getResponseCode();

  if (code < 200 || code >= 300) {
    return "";
  }

  return stripHtml(response.getContentText()).slice(0, 12000);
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

function classifyArticle(article: CollectedArticleRow, articleText: string): ClassifierResult {
  const candidates = recentTopicCandidates();
  const prompt = [
    "あなたはAI関連技術情報をWebエンジニア向けに選別する分類器です。",
    "カテゴリではなく、Webエンジニアが数時間から数日で試せる実装入口があるかを判定してください。",
    "資金調達、人事、業績、一般的な業界論だけの記事は実装候補ではありません。",
    "既存技術トピックへ統合できる場合だけmatchedTopicIdとtopicMatchReasonを返してください。",
    "JSONだけを返してください。",
    "",
    `収集記事: ${JSON.stringify({
      title: article.title,
      canonicalUrl: article.canonicalUrl,
      publishedAt: article.publishedAt,
      feedDisplayName: article.feedDisplayName,
      sourceType: article.sourceType,
      rssSummary: article.rssSummary,
      articleText
    })}`,
    `既存技術トピック候補: ${JSON.stringify(candidates)}`
  ].join("\n");
  const json = callOpenAiJson(prompt, getStringProperty("OPENAI_MODEL_CLASSIFIER", "gpt-4.1-mini"));

  return {
    isImplementationCandidate: Boolean(json.isImplementationCandidate),
    candidateReason: String(json.candidateReason || ""),
    implementationEntry: String(json.implementationEntry || ""),
    matchedTopicId: json.matchedTopicId ? String(json.matchedTopicId) : null,
    topicMatchReason: String(json.topicMatchReason || "")
  };
}

function summarizeArticle(
  article: CollectedArticleRow,
  articleText: string,
  classifier: ClassifierResult
): SummarizerResult {
  const prompt = [
    "あなたはAI関連技術情報をWebエンジニアが試す判断をしやすい日本語の技術要約に整理します。",
    "全文翻訳ではなく、何が新しいか、何を作れるか、試すための入口、注意点を要約してください。",
    "title, summary, implementationIdea, entryPoint, cautionsの全項目を自然な日本語で返してください。",
    "titleは元記事タイトルの直訳ではなく、内容が分かる短い日本語タイトルにしてください。固有名詞や製品名だけ英語のまま残して構いません。",
    "cautionsで特筆すべき注意点が見つからない場合は「現時点で特筆すべき注意点は見つからない」と書いてください。",
    "JSONだけを返してください。",
    "",
    `判定結果: ${JSON.stringify(classifier)}`,
    `収集記事: ${JSON.stringify({
      title: article.title,
      canonicalUrl: article.canonicalUrl,
      rssSummary: article.rssSummary,
      articleText
    })}`
  ].join("\n");
  const json = callOpenAiJson(prompt, getStringProperty("OPENAI_MODEL_SUMMARIZER", "gpt-4.1-mini"));

  return {
    title: textFromAiValue(json.title, article.title),
    summary: textFromAiValue(json.summary, ""),
    implementationIdea: textFromAiValue(json.implementationIdea, ""),
    entryPoint: textFromAiValue(json.entryPoint, classifier.implementationEntry),
    cautions: textFromAiValue(json.cautions, "現時点で特筆すべき注意点は見つからない")
  };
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

function callOpenAiJson(prompt: string, model: string): Record<string, unknown> {
  const apiKey = getStringProperty("OPENAI_API_KEY", "");

  if (!apiKey) {
    throw new Error("OpenAI API key is not configured.");
  }

  const response = UrlFetchApp.fetch("https://api.openai.com/v1/chat/completions", {
    method: "post",
    contentType: "application/json",
    muteHttpExceptions: true,
    headers: {
      Authorization: `Bearer ${apiKey}`
    },
    payload: JSON.stringify({
      model,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "user",
          content: prompt
        }
      ]
    })
  });
  const code = response.getResponseCode();
  const body = response.getContentText();

  if (code < 200 || code >= 300) {
    throw new Error(`OpenAI API failed: HTTP ${code} ${body.slice(0, 500)}`);
  }

  const parsed = JSON.parse(body);
  const content = parsed.choices?.[0]?.message?.content;

  if (!content) {
    throw new Error("OpenAI API response did not contain JSON content.");
  }

  return JSON.parse(content);
}

function recentTopicCandidates() {
  const windowDays = getNumberProperty("TOPIC_MATCH_WINDOW_DAYS", DEFAULT_TOPIC_MATCH_WINDOW_DAYS);
  const limit = getNumberProperty("TOPIC_MATCH_LIMIT", DEFAULT_TOPIC_MATCH_LIMIT);
  const cutoff = addDays(new Date(), -windowDays).toISOString();

  return tableFor<TechTopicRow>(SHEETS.topics)
    .readAll()
    .filter((topic) => topic.topicDate >= cutoff)
    .sort((a, b) => (a.topicDate < b.topicDate ? 1 : -1))
    .slice(0, limit)
    .map((topic) => ({
      topicId: topic.topicId,
      title: textFromAiValue(topic.title, ""),
      summary: textFromAiValue(topic.summary, ""),
      implementationIdea: textFromAiValue(topic.implementationIdea, ""),
      entryPoint: textFromAiValue(topic.entryPoint, "")
    }));
}

function createTopic(article: CollectedArticleRow, classifier: ClassifierResult, summary: SummarizerResult): void {
  const topicId = Utilities.getUuid();
  const now = nowIso();
  const primarySourceUrl = article.sourceType === "official" ? article.canonicalUrl : "";
  const topic: TechTopicRow = {
    topicId,
    topicDate: article.publishedAt || now,
    title: summary.title,
    summary: summary.summary,
    implementationIdea: summary.implementationIdea,
    entryPoint: summary.entryPoint,
    cautions: summary.cautions,
    candidateReason: classifier.candidateReason,
    implementationEntry: classifier.implementationEntry,
    primarySourceUrl,
    sourceCount: 1,
    createdAt: now,
    updatedAt: now
  };
  tableFor<TechTopicRow>(SHEETS.topics).append(topic);
  appendTopicSource(topicId, article);
}

function addSourceToTopic(topicId: string, article: CollectedArticleRow, classifier: ClassifierResult): void {
  const topicTable = tableFor<TechTopicRow>(SHEETS.topics);
  const topic = topicTable.readAll().find((row) => row.topicId === topicId);

  if (!topic) {
    throw new Error("統合先の技術トピックが見つかりません。");
  }

  appendTopicSource(topicId, article);
  const sources = tableFor<TopicSourceRow>(SHEETS.sources).readAll().filter((source) => source.topicId === topicId);
  const topicDate = sources.map((source) => source.publishedAt).filter(Boolean).sort()[0] || topic.topicDate;
  topicTable.updateByKey("topicId", topicId, {
    ...topic,
    topicDate,
    primarySourceUrl: topic.primarySourceUrl || (article.sourceType === "official" ? article.canonicalUrl : ""),
    sourceCount: sources.length,
    candidateReason: topic.candidateReason || classifier.candidateReason,
    implementationEntry: topic.implementationEntry || classifier.implementationEntry,
    updatedAt: nowIso()
  });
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

function jsonOutput(value: unknown): GoogleAppsScript.Content.TextOutput {
  return ContentService.createTextOutput(JSON.stringify(value)).setMimeType(ContentService.MimeType.JSON);
}

Object.assign((globalThis as typeof globalThis & { AiNewsTranslateServer?: Record<string, unknown> }).AiNewsTranslateServer = {}, {
  doGet,
  doPost,
  getInitialData,
  saveFeed,
  disableFeed,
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
