# FullPage Capture

A local-only Chrome extension that captures an entire scrolling webpage and exports it as PNG, JPEG, or a multi-page PDF.

**Version:** 1.3.0  
**Requires:** Google Chrome 109 or later  
**Manifest:** V3

This project is not published in, affiliated with, or endorsed by the Chrome Web Store or Google (at this point in time).

## Features

- Capture the complete scrollable height of the active webpage
- Export captures as PNG, JPEG, or multi-page PDF
- Open the completed capture in a dedicated local result tab
- Use normal browser options such as right-click **Save image as** for image results
- Generate filenames from the webpage title and a local timestamp
- Hide the browser scrollbar during capture
- Detect and temporarily hide fixed or sticky elements to reduce repeated headers, navigation bars, sidebars, and overlays
- Traverse open shadow DOM trees used by component-heavy sites such as Reddit
- Restore the original page scroll position and temporarily modified elements when capture finishes
- Enable an optional diagnostic log when troubleshooting a difficult page

## Privacy

FullPage Capture is designed to run locally in your browser.

- It does not upload screenshots or page contents to an external server.
- It does not use analytics, tracking, or remote code.
- Captures are processed locally in the browser using an offscreen document.

## Installation

This extension is installed manually through Chrome Developer Mode.

1. Download `FullPage-Capture-v1.3.0.zip` from the latest GitHub Release.
2. Extract the ZIP to a permanent local folder.
3. In Chrome, open `chrome://extensions`.
4. Enable **Developer mode** in the upper-right corner.
5. Select **Load unpacked**.
6. Choose the unzipped `fullpage-capture-extension-v1.3.0` folder you just extracted.
7. Pin **FullPage Capture** from the Chrome Extensions menu if desired.

Chrome's unpacked-extension workflow requires selecting the internal folder that contains the extension manifest, not the ZIP file itself.

## Usage

1. Open the webpage you want to capture.
2. Select the **FullPage Capture** extension icon.
3. Start a capture.
4. Wait for the capture and stitching process to complete.
5. Choose PNG, JPEG, or PDF export from the result page.

## Limitations

- Chrome restricts capture of certain internal and protected pages, including `chrome://` pages and the Chrome Web Store.
- Very tall pages can sometimes exceed Chrome canvas limits. If that happens, try reducing your browser zoom or capture a smaller page.
- Websites with animated, lazy-loaded, canvas-rendered, cross-origin, virtualized, or highly dynamic content may not capture perfectly.
- Fixed and sticky elements are temporarily hidden during capture to avoid duplication. The extension restores them afterward.
- Closed shadow roots cannot be inspected by extensions, so a floating element inside one may still repeat.
- This project is distributed as an unpacked extension and is not currently installed or updated through the Chrome Web Store (maybe soon).

## Permissions

- `activeTab`: Allows the extension interact with the currently active tab after you activate it.
- `scripting`: Lets the extension inject the page helper used to scroll and prepare the page for capture.
- `offscreen`: Gives the extension what it needs to stitch screenshot frames and generate export files locally.

## Development

To test from source:

1. Clone or download this repository.
2. Open `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the repository folder containing `manifest.json`.
6. After making changes, click the refresh icon for the extension on the Extensions page.

The source deliberately uses plain HTML, CSS, and JavaScript with no build step or third-party runtime dependencies.

## Release notes

### v1.3.0 (First build for the public)

- Added deep traversal of open shadow DOM trees for sites built with web components
- Added a second fixed and sticky element scan after each scroll
- Improved handling of dynamically recreated sidebars, navigation rails, headers, and floating buttons
- Added comments and human-readable formatting throughout the source files
- Updated project documentation for a GitHub release

### v1.2.1 (Internal build)

- Added PNG, JPEG, and multi-page PDF export
- Added an optional diagnostic log
- Cropped the right-side browser scrollbar from captures
- Used the webpage title and local timestamp for export names
- Opened results in a dedicated tab
- Re-scanned for fixed and sticky elements after scrolling
- Handled dynamically recreated headers more reliably

(*We all miss GoFullPage dearly, and this will have to get the job done for now*)

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
