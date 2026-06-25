import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { build } from "esbuild";

const root = process.cwd();
const srcDir = path.join(root, "src");
const distDir = path.join(root, "dist");
const watch = process.argv.includes("--watch");
const serverEntrypoints = [
  "doGet",
  "doPost",
  "getInitialData",
  "saveFeed",
  "disableFeed",
  "runFeedCollectionBatch",
  "runAiProcessingBatch",
  "runCollectionBatch",
  "runRetentionMaintenance",
  "installTimeBasedTriggers",
  "getTriggerStatus",
  "listTopics",
  "listFeeds",
  "initializeDataStore",
  "bootstrapEnvSyncToken",
  "syncScriptPropertiesFromEnv",
  "listScriptPropertyKeys",
  "diagnoseScriptPropertyKeys"
];

async function cleanDist() {
  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
}

async function buildServer() {
  const result = await build({
    entryPoints: [path.join(srcDir, "server", "Code.ts")],
    bundle: true,
    write: false,
    platform: "browser",
    target: "es2020",
    format: "iife",
    globalName: "AppsScriptBundle",
    banner: {
      js: "var global = this;"
    }
  });
  const wrappers = serverEntrypoints
    .map(
      (name) =>
        `function ${name}() { return globalThis.AiNewsTranslateServer.${name}.apply(null, arguments); }`
    )
    .join("\n");
  await writeFile(path.join(distDir, "Code.js"), `${result.outputFiles[0].text}\n${wrappers}\n`);
}

async function buildClient() {
  const [html, css, clientJs] = await Promise.all([
    readFile(path.join(srcDir, "client", "index.html"), "utf8"),
    readFile(path.join(srcDir, "client", "styles.css"), "utf8"),
    build({
      entryPoints: [path.join(srcDir, "client", "index.tsx")],
      bundle: true,
      write: false,
      platform: "browser",
      target: "es2020",
      format: "iife",
      jsx: "automatic",
      minify: true,
      define: {
        "process.env.NODE_ENV": '"production"'
      }
    })
  ]);

  const js = clientJs.outputFiles[0].text;
  const rendered = html
    .replace("<!-- styles -->", () => `<style>\n${css}\n</style>`)
    .replace("<!-- scripts -->", () => `<script>\n${js}\n</script>`);

  await writeFile(path.join(distDir, "index.html"), rendered);
}

async function copyManifest() {
  const manifest = await readFile(path.join(srcDir, "appsscript.json"), "utf8");
  await writeFile(path.join(distDir, "appsscript.json"), manifest);
}

async function runBuild() {
  await cleanDist();
  await Promise.all([buildServer(), buildClient(), copyManifest()]);
}

await runBuild();

if (watch) {
  const { watch: watchFiles } = await import("node:fs");
  let timer;
  watchFiles(srcDir, { recursive: true }, () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      runBuild().catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
    }, 100);
  });
  console.log("Watching src...");
}
