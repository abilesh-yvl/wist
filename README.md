# Wist — deploy-ready

Wist is a Node.js/Express app with yt-dlp for public Instagram Reel URLs that yt-dlp can access. It cannot guarantee every Reel is downloadable. Use only content you own or have permission to save, and respect Instagram's terms and access restrictions.

## Run locally (Windows)
- Install Node.js 18+ and yt-dlp.exe.
- Create `.env`:
  ```
  PORT=3000
  YTDLP_PATH=C:\tools\yt-dlp.exe
  ```
- Run `npm.cmd install`, then `npm.cmd start`.
- Visit http://localhost:3000.

## Deploy on Render
This repo includes a Dockerfile that installs yt-dlp and FFmpeg in the hosted container. Create a **Web Service** on Render, connect this repository, and select **Docker** as the runtime/environment. No local `.env` should be committed. The app uses Render's `PORT` and `YTDLP_PATH` is set in the Dockerfile.

For a public production service, add request rate limits, concurrency limits, abuse monitoring, and download size/time limits. Do not configure cookies or private-account bypasses.
