# Download Anything

An original Next.js app with a separate Render streaming service for public YouTube and Instagram videos you own or have permission to download.

## Download behavior and platform limits

- The application does not impose a video duration or file-size cap.
- The Render service streams media directly to the browser and does not intentionally save video files.
- Instagram `/share/...` links are resolved to their canonical Reel or post URL before the download token is issued.
- Render documents a maximum 100-minute HTTP response duration. A long video may fail if the transfer does not finish within that window.
- The selected Render Free instance spins down after 15 minutes without inbound traffic and can take about a minute to wake. Free instance hours and outbound bandwidth are also limited, so long downloads are not guaranteed.
- Each running worker instance accepts at most two downloads at once as a capacity safeguard.
- Bandwidth, source-platform availability, network speed, and Render account usage/pricing still apply. “No app-level cap” does not mean unlimited platform capacity.
- The current Vercel deployment is protected by Vercel Authentication. Keep that protection enabled unless abuse controls are added before making the site public.
- You must have the rights to each video and comply with the source platform's terms. The checkbox is an attestation; it does not verify ownership or permission.

The extractor is best-effort. YouTube and Instagram may change their services, and public links may still be unavailable.

## Run locally

Install dependencies in the project and worker, then start the two services in separate terminals:

```sh
npm install
cd worker && npm install && npm run build && npm start
```

In another terminal:

```sh
npm run dev
```

Set `DOWNLOAD_TOKEN_PRIVATE_KEY_BASE64` (the base64-encoded PEM private key) for the frontend and `RENDER_API_URL` to the worker URL. Set the worker's `WEB_ORIGIN` to the frontend origin. The matching public verification key is in `worker/download-token-public.pem`.

## Deploy

The frontend is a Next.js project for Vercel. The `render.yaml` Blueprint describes a free Node web service. This service is configured from the public Git repository URL, which does not enable automatic deploys; manually sync the Blueprint in Render after pushing changes. Set `WEB_ORIGIN` to the production Vercel URL.

Set `DOWNLOAD_TOKEN_PRIVATE_KEY_BASE64` as a Vercel production environment variable and `RENDER_API_URL` to the Render service's HTTPS URL. The matching public key is deployed with the worker code; the private key must never be committed or exposed to the browser.

The frontend submits a short-lived signed token and the browser receives the media response directly, avoiding whole-file buffering in a Vercel function.

## Attribution and licensing

This project was created independently and does not include code from `habibthadev/veeyds`. Third-party dependencies and yt-dlp remain subject to their own licenses; see their upstream project pages before redistributing binaries.
