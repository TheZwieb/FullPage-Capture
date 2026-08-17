(() => {
  // The content script can be injected more than once after an extension reload.
  // This guard prevents duplicate message listeners from being registered.
  if (globalThis.__fullPageCaptureV130) return;
  globalThis.__fullPageCaptureV130 = true;

  let captureState = null;

  const wait = (milliseconds) =>
    new Promise((resolve) => setTimeout(resolve, milliseconds));

  function getPageDimensions() {
    return {
      width: document.documentElement.clientWidth,
      viewportHeight: window.innerHeight,
      totalHeight: Math.max(
        document.body.scrollHeight,
        document.documentElement.scrollHeight
      ),
      scrollY: window.scrollY,
      dpr: window.devicePixelRatio || 1
    };
  }

  // querySelectorAll does not cross shadow DOM boundaries. Reddit and other
  // component-heavy sites place navigation elements inside open shadow roots,
  // so walk the regular DOM and every open shadow root we can reach.
  function getAllElementsDeep() {
    const elements = [];
    const roots = [document];

    while (roots.length > 0) {
      const root = roots.pop();

      for (const element of root.querySelectorAll("*")) {
        elements.push(element);

        if (element.shadowRoot) {
          roots.push(element.shadowRoot);
        }
      }
    }

    return elements;
  }

  function rememberAndHide(element) {
    if (!captureState || captureState.hiddenElements.has(element)) return false;

    captureState.hiddenElements.add(element);
    captureState.hiddenStyles.push({
      element,
      value: element.style.getPropertyValue("visibility"),
      priority: element.style.getPropertyPriority("visibility")
    });

    element.style.setProperty("visibility", "hidden", "important");
    return true;
  }

  function hideFloatingElements() {
    let hiddenCount = 0;

    for (const element of getAllElementsDeep()) {
      if (!element.isConnected) continue;

      const style = getComputedStyle(element);
      const rectangle = element.getBoundingClientRect();
      const isFloating = style.position === "fixed" || style.position === "sticky";
      const isVisible =
        style.visibility !== "hidden" &&
        style.display !== "none" &&
        rectangle.width > 0 &&
        rectangle.height > 0;

      if (isFloating && isVisible && rememberAndHide(element)) {
        hiddenCount += 1;
      }
    }

    return hiddenCount;
  }

  function installCaptureStyles() {
    const style = document.createElement("style");
    style.id = "__full_page_capture_styles";
    style.textContent = `
      html {
        scrollbar-width: none !important;
        scroll-behavior: auto !important;
      }

      html::-webkit-scrollbar,
      body::-webkit-scrollbar,
      *::-webkit-scrollbar {
        display: none !important;
        width: 0 !important;
        height: 0 !important;
      }
    `;

    document.documentElement.appendChild(style);
    return style;
  }

  async function initializeCapture() {
    captureState = {
      originalX: window.scrollX,
      originalY: window.scrollY,
      htmlScrollBehavior: document.documentElement.style.scrollBehavior,
      bodyScrollBehavior: document.body.style.scrollBehavior,
      hiddenElements: new WeakSet(),
      hiddenStyles: [],
      captureStyle: installCaptureStyles()
    };

    document.documentElement.style.scrollBehavior = "auto";
    document.body.style.scrollBehavior = "auto";

    window.scrollTo(0, 0);
    await wait(350);

    return getPageDimensions();
  }

  async function moveForCapture(targetY, shouldHideFloatingElements) {
    window.scrollTo(0, targetY);

    // Let sites update sticky state, virtualized content, and shadow DOM.
    await wait(400);

    let hiddenCount = 0;
    if (shouldHideFloatingElements) {
      hiddenCount = hideFloatingElements();

      // Some sites recreate a header immediately after it is hidden. A second
      // pass catches replacement nodes and nested sticky children.
      await wait(150);
      hiddenCount += hideFloatingElements();
    }

    if (hiddenCount > 0) await wait(100);

    return {
      ...getPageDimensions(),
      hiddenCount
    };
  }

  function restorePage() {
    if (!captureState) return;

    for (const saved of captureState.hiddenStyles) {
      if (!saved.element.isConnected) continue;

      if (saved.value) {
        saved.element.style.setProperty(
          "visibility",
          saved.value,
          saved.priority
        );
      } else {
        saved.element.style.removeProperty("visibility");
      }
    }

    captureState.captureStyle?.remove();
    document.documentElement.style.scrollBehavior =
      captureState.htmlScrollBehavior;
    document.body.style.scrollBehavior = captureState.bodyScrollBehavior;
    window.scrollTo(captureState.originalX, captureState.originalY);
    captureState = null;
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    (async () => {
      if (message.type === "INITIALIZE_CAPTURE") {
        sendResponse(await initializeCapture());
      }

      if (message.type === "MOVE_FOR_CAPTURE") {
        sendResponse(
          await moveForCapture(message.y, message.hideFloatingElements)
        );
      }

      if (message.type === "RESTORE_PAGE") {
        restorePage();
        sendResponse({ ok: true });
      }
    })().catch((error) => {
      sendResponse({ error: error.stack || error.message });
    });

    return true;
  });
})();
