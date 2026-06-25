import { appendFile, readFile, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";

const root = process.cwd();
const envPath = path.join(root, ".env");
const webAppUrl =
  "https://script.google.com/macros/s/AKfycbzVi_3-7LnbHR0xyckS1hZnuFk9ZZ8ROJt-erhmQ14L-onaNMFbSLEVO8cuQ7C2nEQmYw/exec";
const syncTokenKey = "ENV_SYNC_TOKEN";

const syncableKeys = new Set([
  "OPENAI_API_KEY",
  "OPENAI_MODEL_PROCESSOR",
  "OPENAI_MODEL_CLASSIFIER",
  "OPENAI_MODEL_SUMMARIZER",
  "ALLOWED_EMAIL_DOMAIN",
  "TOPIC_RETENTION_DAYS",
  "UNPUBLISHED_ARTICLE_RETENTION_DAYS",
  "OPENAI_CACHE_RETENTION_DAYS",
  "OPENAI_USAGE_RETENTION_DAYS",
  "AI_RSS_SUMMARY_MAX_CHARS",
  "AI_SUMMARIZER_ARTICLE_TEXT_MAX_CHARS",
  "OPENAI_PROCESSOR_MAX_TOKENS",
  "COLLECTION_MAX_RUNTIME_MS",
  "COLLECTION_MAX_FEEDS_PER_RUN",
  "COLLECTION_MAX_ITEMS_PER_RUN",
  "AI_PROCESSING_MAX_RUNTIME_MS",
  "AI_BATCH_SIZE",
  "AI_MAX_CALLS_PER_RUN"
]);

function parseEnv(source) {
  const values = {};

  source.split(/\r?\n/).forEach((line, index) => {
    const trimmed = line.trim();

    if (!trimmed || trimmed.startsWith("#")) {
      return;
    }

    const normalized = trimmed.startsWith("export ") ? trimmed.slice("export ".length).trim() : trimmed;
    const separator = normalized.indexOf("=");

    if (separator < 1) {
      throw new Error(`Invalid .env line ${index + 1}.`);
    }

    const key = normalized.slice(0, separator).trim();
    let value = normalized.slice(separator + 1).trim();

    if (!/^[A-Z0-9_]+$/.test(key)) {
      throw new Error(`Invalid .env key at line ${index + 1}.`);
    }

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    values[key] = value;
  });

  return values;
}

function replaceEnvToken(source, token) {
  const line = `${syncTokenKey}=${token}`;

  if (new RegExp(`^${syncTokenKey}=.*$`, "m").test(source)) {
    return source.replace(new RegExp(`^${syncTokenKey}=.*$`, "m"), line);
  }

  return `${source.replace(/\s*$/, "")}\n${line}\n`;
}

async function postEnv(payload) {
  const response = await fetch(webAppUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify(payload),
    redirect: "follow"
  });

  if (!response.ok) {
    throw new Error(`Web app sync request failed with HTTP ${response.status}.`);
  }

  const result = await response.json();

  if (!result.ok) {
    throw new Error(result.error || "Web app sync failed.");
  }

  return result;
}

let envSource = await readFile(envPath, "utf8");
const env = parseEnv(envSource);
let token = env[syncTokenKey];

if (!token) {
  token = randomBytes(32).toString("base64url");
  await appendFile(envPath, `${envSource.endsWith("\n") ? "" : "\n"}${syncTokenKey}=${token}\n`, "utf8");
}

const payload = {};
let skipped = 0;

Object.keys(env).forEach((key) => {
  if (!syncableKeys.has(key)) {
    skipped += key === syncTokenKey ? 0 : 1;
    return;
  }

  if (env[key] === "") {
    skipped += 1;
    return;
  }

  payload[key] = env[key];
});

try {
  await postEnv({
    action: "syncScriptPropertiesFromEnv",
    token,
    bootstrap: true,
    values: payload
  });
} catch (error) {
  if (!String(error.message || "").includes(`${syncTokenKey} is not configured`)) {
    throw error;
  }

  token = randomBytes(32).toString("base64url");
  envSource = replaceEnvToken(await readFile(envPath, "utf8"), token);
  await writeFile(envPath, envSource, "utf8");

  await postEnv({
    action: "syncScriptPropertiesFromEnv",
    token,
    bootstrap: true,
    values: payload
  });
}
const count = Object.keys(payload).length;

console.log(`Synced Script Properties from .env. Sent ${count} value(s); skipped ${skipped} value(s).`);

if (process.argv.includes("--list-keys")) {
  const result = await postEnv({
    action: "syncScriptPropertiesFromEnv",
    token,
    bootstrap: false,
    values: {}
  });
  console.log(`SCRIPT_PROPERTY_KEYS=${result.keys.join(",")}`);
}
