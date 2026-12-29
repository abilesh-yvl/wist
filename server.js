
require("dotenv").config();
const express = require("express");
const path = require("path");
const os = require("os");
const fs = require("fs");
const fsp = require("fs/promises");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const YTDLP = process.env.YTDLP_PATH || (process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");
const MAX_FILE_BYTES = 200 * 1024 * 1024;

app.use(express.json({ limit: "16kb" }));
app.use(express.static(path.join(__dirname, "public")));

function getSupportedPlatform(value) {
  try {
    const u = new URL(value);
    if (u.protocol !== "https:") return null;

    const host = u.hostname.toLowerCase();

    if (["instagram.com", "www.instagram.com"].includes(host)) {
      return /^\/(reel|reels|p|tv)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)
        ? "Instagram" : null;
    }

    if (["tiktok.com", "www.tiktok.com", "vm.tiktok.com", "vt.tiktok.com"].includes(host)) {
      const valid =
        /^\/@[A-Za-z0-9._-]+\/video\/\d+\/?$/.test(u.pathname) ||
        /^\/t\/[A-Za-z0-9_-]+\/?$/.test(u.pathname) ||
        /^\/\d+\/?$/.test(u.pathname);

      return valid ? "TikTok" : null;
    }

    return null;
  } catch {
    return null;
  }
}

function runYtDlp(args, timeoutMs = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(YTDLP, ["--ignore-config", "--no-playlist", ...args], {
      windowsHide: true
    });

    let stdout = "", stderr = "";

    const timer = setTimeout(() => {
      child.kill();
      reject(new Error("The request timed out. Try again later."));
    }, timeoutMs);

    child.stdout.on("data", chunk => {
      stdout += chunk.toString();
      if (stdout.length > 2000000) child.kill();
    });

    child.stderr.on("data", chunk => {
      stderr += chunk.toString();
      if (stderr.length > 12000) stderr = stderr.slice(-12000);
    });

    child.on("error", () => {
      clearTimeout(timer);
      reject(new Error("Could not start yt-dlp. Check its installation."));
    });

    child.on("close", code => {
      clearTimeout(timer);
      if (code === 0) resolve({ stdout, stderr });
      else reject(new Error(
        (stderr.trim().split("\n").slice(-3).join(" ") ||
        "yt-dlp could not retrieve this video. It may be private, unavailable, or blocked.").slice(0, 700)
      ));
    });
  });
}

app.get("/api/status", async (_req, res) => {
  try {
    await runYtDlp(["--version"], 10000);
    res.json({ configured: true, downloader: "yt-dlp" });
  } catch {
    res.json({ configured: false, downloader: "yt-dlp" });
  }
});

app.post("/api/resolve", async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const platform = getSupportedPlatform(url);

  if (!platform) {
    return res.status(400).json({
      error: "Enter a valid HTTPS Instagram Reel or TikTok video link."
    });
  }

  try {
    const { stdout } = await runYtDlp([
      "--dump-single-json", "--skip-download", "--no-warnings", url
    ]);

    const info = JSON.parse(stdout.trim().split("\n").pop());

    if (!info || !info.id) throw new Error("No video information was returned.");

    res.json({
      id: info.id,
      platform,
      title: (info.title || `${platform} Video`).slice(0, 180),
      thumbnail: info.thumbnail || null,
      duration: info.duration || null,
      uploader: info.uploader || info.channel || null,
      downloadReady: true
    });
  } catch (error) {
    res.status(422).json({ error: error.message });
  }
});

app.post("/api/download", async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const platform = getSupportedPlatform(url);

  if (!platform) {
    return res.status(400).json({
      error: "Enter a valid HTTPS Instagram Reel or TikTok video link."
    });
  }

  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "wist-"));

  try {
    await runYtDlp([
      "--no-warnings",
      "--no-progress",
      "--max-filesize", String(MAX_FILE_BYTES),
      "-f", "best[ext=mp4]/best",
      "--merge-output-format", "mp4",
      "-o", path.join(dir, "%(id)s.%(ext)s"),
      url
    ], 180000);

    const files = await fsp.readdir(dir);
    const video = files.find(name => /\.(mp4|mkv|webm|mov)$/i.test(name));

    if (!video) throw new Error("No downloadable video file was produced.");

    const filePath = path.join(dir, video);
    const stat = await fsp.stat(filePath);

    if (stat.size > MAX_FILE_BYTES) {
      throw new Error("This video exceeds the 200 MB download limit.");
    }

    const ext = path.extname(video).toLowerCase();

    res.setHeader("Content-Type",
      ext === ".mp4" ? "video/mp4" : "application/octet-stream");
    res.setHeader("Content-Length", stat.size);
    res.setHeader("Content-Disposition",
      `attachment; filename="wist-video${ext}"`);

    const stream = fs.createReadStream(filePath);

    stream.on("error", () => {
      if (!res.headersSent) res.status(500).end("Download failed.");
    });

    res.on("finish", () =>
      fsp.rm(dir, { recursive: true, force: true }).catch(() => {})
    );

    res.on("close", () =>
      fsp.rm(dir, { recursive: true, force: true }).catch(() => {})
    );

    stream.pipe(res);
  } catch (error) {
    await fsp.rm(dir, { recursive: true, force: true }).catch(() => {});
    if (!res.headersSent) res.status(422).json({ error: error.message });
  }
});

app.listen(PORT, "0.0.0.0", () =>
  console.log(`Wist running on port ${PORT}`)
);
