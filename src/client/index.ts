declare const google: {
  script: {
    run: {
      withFailureHandler(handler: (error: Error) => void): typeof google.script.run;
      withSuccessHandler(handler: (result: string) => void): typeof google.script.run;
      translateNews(text: string): void;
    };
  };
};

const sourceText = document.querySelector<HTMLTextAreaElement>("#sourceText");
const resultText = document.querySelector<HTMLOutputElement>("#resultText");
const translateButton = document.querySelector<HTMLButtonElement>("#translateButton");

function setResult(value: string): void {
  if (resultText) {
    resultText.value = value;
    resultText.textContent = value;
  }
}

translateButton?.addEventListener("click", () => {
  const text = sourceText?.value ?? "";
  translateButton.disabled = true;
  setResult("Translating...");

  google.script.run
    .withSuccessHandler((result) => {
      translateButton.disabled = false;
      setResult(result);
    })
    .withFailureHandler((error) => {
      translateButton.disabled = false;
      setResult(error.message);
    })
    .translateNews(text);
});
