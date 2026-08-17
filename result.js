const parameters = new URLSearchParams(location.search);
const preview = document.querySelector("#preview");
const metadata = document.querySelector("#meta");
const quality = document.querySelector("#quality");
const qualityValue = document.querySelector("#qualityValue");
const pageTitle = parameters.get("title") || "Full-page capture";

preview.src = parameters.get("src");

function cleanFilename(value) {
  return (
    value
      .replace(/[<>:"/\\|?*\x00-\x1f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 150) || "Full-page capture"
  );
}

function timestamp() {
  const date = new Date();
  const hour24 = date.getHours();
  const hour12 = hour24 % 12 || 12;
  const period = hour24 >= 12 ? "PM" : "AM";

  return (
    `${date.getMonth() + 1}-${date.getDate()}-${date.getFullYear()} ` +
    `${hour12}-${String(date.getMinutes()).padStart(2, "0")}-` +
    `${String(date.getSeconds()).padStart(2, "0")} ${period}`
  );
}

const baseFilename = `${cleanFilename(pageTitle)} ${timestamp()}`;
metadata.textContent =
  `${pageTitle} | ${parameters.get("w")} x ${parameters.get("h")} pixels`;

quality.addEventListener("input", () => {
  qualityValue.textContent = quality.value;
});

async function exportCapture(format) {
  const buttonId = format === "png" ? "#png" : format === "jpeg" ? "#jpeg" : "#pdf";
  const button = document.querySelector(buttonId);
  const originalText = button.textContent;

  button.disabled = true;
  button.textContent = "Encoding...";

  try {
    const result = await chrome.runtime.sendMessage({
      type: format === "pdf" ? "EXPORT_PDF" : "EXPORT_IMAGE",
      format,
      quality: Number(quality.value) / 100
    });

    if (!result?.ok) throw new Error(result?.error || "Export failed.");

    if (format !== "pdf") preview.src = result.url;

    const downloadLink = document.createElement("a");
    downloadLink.href = result.url;
    downloadLink.download =
      `${baseFilename}.${format === "jpeg" ? "jpg" : format}`;
    downloadLink.click();

    metadata.textContent =
      `${pageTitle} | ${result.width} x ${result.height} pixels | ` +
      `${(result.bytes / 1048576).toFixed(2)} MB | ${format.toUpperCase()}`;
  } catch (error) {
    alert(error.message);
  } finally {
    button.disabled = false;
    button.textContent = originalText;
  }
}

document.querySelector("#png").addEventListener("click", () => exportCapture("png"));
document.querySelector("#jpeg").addEventListener("click", () => exportCapture("jpeg"));
document.querySelector("#pdf").addEventListener("click", () => exportCapture("pdf"));
