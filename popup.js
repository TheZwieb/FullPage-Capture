const captureButton = document.querySelector("#capture");
const status = document.querySelector("#status");
const progress = document.querySelector("#progress");
const log = document.querySelector("#log");
const debugEnabled = document.querySelector("#debugEnabled");
const debugPanel = document.querySelector("#debugPanel");

// Remember the diagnostic preference without requesting storage permission.
const savedDebugPreference = localStorage.getItem("debugEnabled") === "true";
debugEnabled.checked = savedDebugPreference;
debugPanel.hidden = !savedDebugPreference;

debugEnabled.addEventListener("change", () => {
  localStorage.setItem("debugEnabled", String(debugEnabled.checked));
  debugPanel.hidden = !debugEnabled.checked;
});

function appendLog(message) {
  const timestamp = new Date().toLocaleTimeString();
  if (log.textContent === "Waiting to start.") log.textContent = "";

  log.textContent += `[${timestamp}] ${message}\n`;
  log.scrollTop = log.scrollHeight;
}

chrome.runtime.onMessage.addListener((message) => {
  if (message.type !== "CAPTURE_PROGRESS") return;

  appendLog(message.message);
  status.textContent = message.message;

  if (Number.isFinite(message.percent)) {
    progress.value = message.percent;
  }
});

document.querySelector("#copy").addEventListener("click", async () => {
  await navigator.clipboard.writeText(log.textContent);
  appendLog("Diagnostic log copied.");
});

captureButton.addEventListener("click", async () => {
  captureButton.disabled = true;
  progress.value = 0;
  log.textContent = "";
  appendLog(`Browser: ${navigator.userAgent}`);

  try {
    const [tab] = await chrome.tabs.query({
      active: true,
      currentWindow: true
    });

    if (!tab?.id || !/^https?:/.test(tab.url || "")) {
      throw new Error("Open a normal http or https webpage first.");
    }

    const result = await chrome.runtime.sendMessage({
      type: "CAPTURE_FULL_PAGE",
      tabId: tab.id,
      windowId: tab.windowId,
      title: tab.title || "page"
    });

    if (!result?.ok) {
      throw new Error(result?.error || "Unknown capture error.");
    }

    status.textContent = "Result opened in a new tab.";
    progress.value = 100;
  } catch (error) {
    appendLog(`ERROR: ${error.message}`);
    status.textContent = error.message;
  } finally {
    captureButton.disabled = false;
  }
});
