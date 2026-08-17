const OFFSCREEN_DOCUMENT = "offscreen.html";
const MINIMUM_CAPTURE_INTERVAL_MS = 650;

let captureInProgress = false;
let lastScreenshotTime = 0;

const wait = (milliseconds) =>
  new Promise((resolve) => setTimeout(resolve, milliseconds));

function reportProgress(message, percent) {
  chrome.runtime
    .sendMessage({ type: "CAPTURE_PROGRESS", message, percent })
    .catch(() => {
      // The popup may close during capture. That should not stop the job.
    });
}

function sendToTab(tabId, message) {
  return chrome.tabs.sendMessage(tabId, message);
}

async function ensureOffscreenDocument() {
  const documentUrl = chrome.runtime.getURL(OFFSCREEN_DOCUMENT);
  const contexts = await chrome.runtime.getContexts({
    contextTypes: ["OFFSCREEN_DOCUMENT"],
    documentUrls: [documentUrl]
  });

  if (contexts.length === 0) {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_DOCUMENT,
      reasons: ["BLOBS"],
      justification: "Stitch screenshots and create local export files."
    });
  }
}

async function captureFullPage({ tabId, windowId, title }) {
  if (captureInProgress) {
    throw new Error("Another capture is already running.");
  }

  captureInProgress = true;

  try {
    reportProgress("Preparing the page...", 2);

    await chrome.scripting.executeScript({
      target: { tabId },
      files: ["content.js"]
    });

    const dimensions = await sendToTab(tabId, {
      type: "INITIALIZE_CAPTURE"
    });

    if (dimensions?.error) throw new Error(dimensions.error);

    reportProgress(
      `Page: ${dimensions.width} x ${dimensions.totalHeight} CSS pixels; ` +
        `DPR ${dimensions.dpr}`,
      5
    );

    await ensureOffscreenDocument();

    let response = await chrome.runtime.sendMessage({
      type: "STITCH_BEGIN",
      width: dimensions.width,
      height: dimensions.totalHeight
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Canvas initialization failed.");
    }

    let targetY = 0;
    let frameNumber = 0;

    while (targetY < dimensions.totalHeight) {
      const pageState = await sendToTab(tabId, {
        type: "MOVE_FOR_CAPTURE",
        y: targetY,
        hideFloatingElements: frameNumber > 0
      });

      if (pageState?.error) throw new Error(pageState.error);

      // Chrome limits captureVisibleTab calls per second. Enforce a delay
      // between screenshots so long captures stay below the quota.
      const remainingDelay = Math.max(
        0,
        MINIMUM_CAPTURE_INTERVAL_MS - (Date.now() - lastScreenshotTime)
      );

      if (remainingDelay > 0) await wait(remainingDelay);

      const dataUrl = await chrome.tabs.captureVisibleTab(windowId, {
        format: "png"
      });
      lastScreenshotTime = Date.now();

      response = await chrome.runtime.sendMessage({
        type: "STITCH_FRAME",
        dataUrl,
        cssY: pageState.scrollY,
        cssViewportHeight: pageState.viewportHeight
      });

      if (!response?.ok) {
        throw new Error(response?.error || `Frame ${frameNumber + 1} failed.`);
      }

      frameNumber += 1;
      const percent = Math.min(
        92,
        8 +
          Math.round(
            ((pageState.scrollY + pageState.viewportHeight) /
              dimensions.totalHeight) *
              82
          )
      );

      const hiddenMessage = pageState.hiddenCount
        ? `; hid ${pageState.hiddenCount} floating element(s)`
        : "";

      reportProgress(
        `Captured frame ${frameNumber} at y=${pageState.scrollY}${hiddenMessage}`,
        percent
      );

      const nextY = pageState.scrollY + pageState.viewportHeight;
      if (nextY <= targetY + 1) break;
      targetY = nextY;
    }

    reportProgress("Encoding the PNG preview...", 94);

    response = await chrome.runtime.sendMessage({
      type: "EXPORT_IMAGE",
      format: "png",
      quality: 0.92
    });

    if (!response?.ok) {
      throw new Error(response?.error || "Preview encoding failed.");
    }

    const query = new URLSearchParams({
      src: response.url,
      title: title || "Full-page capture",
      w: String(response.width),
      h: String(response.height)
    });

    await chrome.tabs.create({
      url: `${chrome.runtime.getURL("result.html")}?${query}`
    });

    reportProgress(`Complete: ${frameNumber} frames stitched.`, 100);
    return { ok: true };
  } finally {
    try {
      await sendToTab(tabId, { type: "RESTORE_PAGE" });
    } catch {
      // The source tab may have closed or navigated during capture.
    }

    captureInProgress = false;
  }
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  if (message.type !== "CAPTURE_FULL_PAGE") return;

  captureFullPage(message)
    .then(sendResponse)
    .catch((error) => {
      captureInProgress = false;
      reportProgress(`ERROR: ${error.stack || error.message}`, 0);
      sendResponse({ ok: false, error: error.message });
    });

  return true;
});
