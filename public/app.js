const urlInput = document.querySelector("#reelUrl");
const resolveBtn = document.querySelector("#resolveBtn");
const message = document.querySelector("#message");
const result = document.querySelector("#result");
const caption = document.querySelector("#caption");
const downloadBtn = document.querySelector("#downloadBtn");
const preview = document.querySelector("#preview");
let activeUrl = null;

function showMessage(text, isError = false) {
  message.textContent = text;
  message.classList.remove("hidden", "error");
  if (isError) message.classList.add("error");
}
function clearMessage() { message.classList.add("hidden"); }

resolveBtn.addEventListener("click", async () => {
  const url = urlInput.value.trim();
  clearMessage(); result.classList.add("hidden"); activeUrl = null;
  if (!url) return showMessage("Paste an Instagram Reel link first.", true);
  resolveBtn.disabled = true;
  resolveBtn.querySelector("span").textContent = "Checking…";
  try {
    const response = await fetch("/api/resolve", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Unable to find this Reel.");
    activeUrl = url;
    caption.textContent = data.title || "Instagram Reel";
    preview.innerHTML = data.thumbnail
      ? `<img src="${data.thumbnail}" alt="Reel thumbnail" style="width:100%;height:100%;object-fit:cover;border-radius:8px">`
      : '<div class="play">▶</div>';
    result.classList.remove("hidden");
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    resolveBtn.disabled = false;
    resolveBtn.querySelector("span").textContent = "Find video";
  }
});

downloadBtn.addEventListener("click", async () => {
  if (!activeUrl) return;
  downloadBtn.disabled = true;
  downloadBtn.textContent = "Preparing download…";
  try {
    const response = await fetch("/api/download", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url: activeUrl })
    });
    if (!response.ok) {
      const data = await response.json();
      throw new Error(data.error || "Download failed.");
    }
    const blob = await response.blob();
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = objectUrl; link.download = "wist-reel.mp4";
    document.body.appendChild(link); link.click(); link.remove();
    URL.revokeObjectURL(objectUrl);
  } catch (error) {
    showMessage(error.message, true);
  } finally {
    downloadBtn.disabled = false;
    downloadBtn.textContent = "↓  Download MP4";
  }
});
urlInput.addEventListener("keydown", event => {
  if (event.key === "Enter") resolveBtn.click();
});

fetch("/api/status").then(r => r.json()).then(s => {
  if (!s.configured) showMessage("yt-dlp isn't installed yet. Follow the setup instructions to enable downloads.", true);
}).catch(() => {});
