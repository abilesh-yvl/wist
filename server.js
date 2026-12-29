
require("dotenv").config();
const express = require("express");
const path = require("path");
const os = require("os");
const fs = require("fs");
const fsp = require("fs/promises");
const { spawn } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;
const YTDLP = process.env.YTDLP_PATH ||
  (process.platform === "win32" ? "yt-dlp.exe" : "yt-dlp");

const MAX_FILE_BYTES = 200 * 1024 * 1024;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_ACTIVE_DOWNLOADS = 2;
const MAX_DOWNLOADS_PER_IP = 1;

app.set("trust proxy", 1);
app.use(express.json({ limit: "16kb" }));
app.use(express.static(path.join(__dirname, "public")));

const rateBuckets = new Map();
const activeDownloadsByIp = new Map();
let activeDownloads = 0;

function getClientIp(req) {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function rateLimit(limit) {
  return (req, res, next) => {
    const key = `${req.path}:${getClientIp(req)}`;
    const now = Date.now();
    let bucket = rateBuckets.get(key);

    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + RATE_WINDOW_MS };
      rateBuckets.set(key, bucket);
    }

    bucket.count++;

    res.setHeader("RateLimit-Limit", limit);
    res.setHeader(
      "RateLimit-Remaining",
      Math.max(0, limit - bucket.count)
    );

    if (bucket.count > limit) {
      res.setHeader(
        "Retry-After",
        Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))
      );

      return res.status(429).json({
        error: "Too many requests. Please wait a minute and try again."
      });
    }

    if (rateBuckets.size > 1000) {
      for (const [entry, value] of rateBuckets) {
        if (now >= value.resetAt) rateBuckets.delete(entry);
      }
    }

    next();
  };
}

function getSupportedPlatform(value) {
  try {
    if (typeof value !== "string" || value.length > 2048) return null;

    const u = new URL(value);

    if (u.protocol !== "https:" || u.username || u.password) {
      return null;
    }

    const host = u.hostname.toLowerCase();

    if (["instagram.com", "www.instagram.com"].includes(host)) {
      return /^\/(reel|reels|p|tv)\/[A-Za-z0-9_-]+\/?$/.test(u.pathname)
        ? "Instagram"
        : null;
    }

    if ([
      "tiktok.com",
      "www.tiktok.com",
      "vm.tiktok.com",
      "vt.tiktok.com"
    ].includes(host)) {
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
    const child = spawn(YTDLP, [
      "--ignore-config",
      "--no-playlist",
      ...args
    ], { windowsHide: true });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      child.kill();
      finish(new Error("The request timed out."));
    }, timeoutMs);

    function finish(error, result) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);

      if (error) reject(error);
      else resolve(result);
    }

    child.stdout.on("data", chunk => {
      stdout += chunk.toString();

      if (stdout.length > 2000000) {
        child.kill();
        finish(new Error("Video information was too large."));
      }
    });

    child.stderr.on("data", chunk => {
      stderr += chunk.toString();

      if (stderr.length > 12000) {
        stderr = stderr.slice(-12000);
      }
    });

    child.on("error", () => {
      finish(new Error("Could not start yt-dlp."));
    });

    child.on("close", code => {
      if (settled) return;

      if (code === 0) {
        finish(null, { stdout, stderr });
      } else {
        finish(new Error(
          stderr.trim().split("\n").slice(-3).join(" ") ||
          "yt-dlp could not retrieve this video."
        ));
      }
    });
  });
}

function friendlyError(error) {
  const message = String(error?.message || "").toLowerCase();

  if (message.includes("timed out")) {
    return "This is taking too long. Please try again.";
  }

  if (
    message.includes("max-filesize") ||
    message.includes("filesize") ||
    message.includes("200 mb")
  ) {
    return "This video exceeds Wist's 200 MB download limit.";
  }

  if (
    message.includes("private") ||
    message.includes("login") ||
    message.includes("sign in") ||
    message.includes("unavailable") ||
    message.includes("not available")
  ) {
    return "This video may be private, unavailable, or restricted. Try a public link.";
  }

  if (
    message.includes("could not start yt-dlp") ||
    message.includes("not found")
  ) {
    return "The downloader is temporarily unavailable. Please try again later.";
  }

  return "Wist couldn't retrieve this video. Check the link and try again.";
}

app.get("/api/status", async (_req, res) => {
  try {
    await runYtDlp(["--version"], 10000);
    res.json({ configured: true, downloader: "yt-dlp" });
  } catch {
    res.json({ configured: false, downloader: "yt-dlp" });
  }
});

app.post("/api/resolve", rateLimit(10), async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const platform = getSupportedPlatform(url);

  if (!platform) {
    return res.status(400).json({
      error: "Enter a valid HTTPS Instagram Reel or supported video link."
    });
  }

  try {
    const { stdout } = await runYtDlp([
      "--dump-single-json",
      "--skip-download",
      "--no-warnings",
      url
    ]);

    const info = JSON.parse(stdout.trim().split("\n").pop());

    if (!info || !info.id) {
      throw new Error("No video information was returned.");
    }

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
    console.error("Wist resolve error:", error.message);
    res.status(422).json({ error: friendlyError(error) });
  }
});

app.post("/api/download", rateLimit(5), async (req, res) => {
  const url = String(req.body?.url || "").trim();
  const platform = getSupportedPlatform(url);

  if (!platform) {
    return res.status(400).json({
      error: "Enter a valid HTTPS Instagram Reel or supported video link."
    });
  }

  const ip = getClientIp(req);
  const ipDownloads = activeDownloadsByIp.get(ip) || 0;

  if (
    activeDownloads >= MAX_ACTIVE_DOWNLOADS ||
    ipDownloads >= MAX_DOWNLOADS_PER_IP
  ) {
    return res.status(429).json({
      error: "Wist is handling other downloads right now. Please try again shortly."
    });
  }

  activeDownloads++;
  activeDownloadsByIp.set(ip, ipDownloads + 1);

  let dir;
  let released = false;

  function releaseDownload() {
    if (released) return;
    released = true;

    activeDownloads = Math.max(0, activeDownloads - 1);

    const remaining = (activeDownloadsByIp.get(ip) || 1) - 1;

    if (remaining > 0) {
      activeDownloadsByIp.set(ip, remaining);
    } else {
      activeDownloadsByIp.delete(ip);
    }
  }

  try {
    dir = await fsp.mkdtemp(path.join(os.tmpdir(), "wist-"));

    await runYtDlp([
      "--no-warnings",
      "--no-progress",
      "--max-filesize",
      String(MAX_FILE_BYTES),
      "-f",
      "best[ext=mp4]/best",
      "--merge-output-format",
      "mp4",
      "-o",
      path.join(dir, "%(id)s.%(ext)s"),
      url
    ], 180000);

    const files = await fsp.readdir(dir);
    const video = files.find(name =>
      /\.(mp4|mkv|webm|mov)$/i.test(name)
    );

    if (!video) {
      throw new Error("No downloadable video file was produced.");
    }

    const filePath = path.join(dir, video);
    const stat = await fsp.stat(filePath);

    if (stat.size > MAX_FILE_BYTES) {
      throw new Error("This video exceeds the 200 MB download limit.");
    }

    const ext = path.extname(video).toLowerCase();

    res.setHeader(
      "Content-Type",
      ext === ".mp4" ? "video/mp4" : "application/octet-stream"
    );

    res.setHeader("Content-Length", stat.size);
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="wist-video${ext}"`
    );

    const cleanup = () => {
      releaseDownload();

      if (dir) {
        fsp.rm(dir, { recursive: true, force: true })
          .catch(() => {});
      }
    };

    res.on("finish", cleanup);
    res.on("close", cleanup);

    const stream = fs.createReadStream(filePath);

    stream.on("error", error => {
      console.error("Wist stream error:", error.message);

      if (!res.headersSent) {
        res.status(500).end("Download failed.");
      } else {
        res.destroy(error);
      }
    });

    stream.pipe(res);
  } catch (error) {
    console.error("Wist download error:", error.message);

    if (dir) {
      await fsp.rm(dir, { recursive: true, force: true })
        .catch(() => {});
    }

    releaseDownload();

    if (!res.headersSent) {
      res.status(422).json({ error: friendlyError(error) });
    }
  }
});

app.use((error, _req, res, _next) => {
  console.error("Wist server error:", error.message);

  if (res.headersSent) return res.end();

  res.status(500).json({
    error: "Something went wrong. Please try again later."
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Wist running on port ${PORT}`);
});
