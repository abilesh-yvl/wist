# Wist

**Save the reels worth replaying.**

Wist is a minimal Instagram Reel downloader built with Node.js, Express and yt-dlp. It lets users retrieve downloadable MP4 videos from supported public Instagram Reel URLs.

[Live Website](https://wist-save.up.railway.app)

## Features

- Minimal, responsive dark-themed interface.
- Instagram Reel URL processing.
- Video preview and thumbnail display.
- MP4 downloads.
- Backend powered by Node.js and Express.
- yt-dlp integration for video retrieval.

## Tech Stack

- **Frontend:** HTML, CSS, JavaScript
- **Backend:** Node.js, Express
- **Video Processing:** yt-dlp, FFmpeg
- **Deployment:** Railway
- **Containerization:** Docker

## Run Locally

### Requirements

- Node.js 18 or later
- yt-dlp
- FFmpeg

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/abilesh-yvl/wist.git
   cd wist
   ```

2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a `.env` file in the project root:

   ```env
   PORT=3000
   YTDLP_PATH=C:\tools\yt-dlp.exe
   ```

   Update the yt-dlp path to match your installation.

4. Start the application:

   ```bash
   npm start
   ```

5. Open [http://localhost:3000](http://localhost:3000).

## Deployment

Wist is deployed using **Railway**.

The repository includes a Dockerfile that installs the required dependencies, including yt-dlp and FFmpeg.

To deploy your own instance:

1. Create a Railway project.
2. Connect your GitHub repository.
3. Select the repository containing Wist.
4. Deploy using the included Dockerfile.
5. Configure any required environment variables.

Railway handles the application deployment and hosting.

## Project Structure

```text
wist/
├── public/
│   ├── index.html
│   ├── styles.css
│   ├── app.js
│   └── favicon.svg
├── server.js
├── package.json
├── Dockerfile
├── .dockerignore
├── .env
├── .env.example
├── .gitignore
└── README.md
```

## Disclaimer

Wist cannot guarantee that every Instagram Reel is downloadable. Availability depends on whether yt-dlp can access the requested content.

Use Wist only for content you own or have permission to download. Respect Instagram's terms of service, copyright rules and access restrictions.

Wist is an independent project and is not affiliated with, endorsed by, or sponsored by Instagram.
