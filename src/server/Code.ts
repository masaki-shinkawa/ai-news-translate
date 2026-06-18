function doGet(): GoogleAppsScript.HTML.HtmlOutput {
  return HtmlService.createHtmlOutputFromFile("index")
    .setTitle("AI News Translate")
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function translateNews(text: string): string {
  const trimmed = text.trim();

  if (!trimmed) {
    throw new Error("Text is required.");
  }

  return `Translated: ${trimmed}`;
}

Object.assign(globalThis, {
  doGet,
  translateNews
});
