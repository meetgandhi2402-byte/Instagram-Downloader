"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  getPlatformFromUrl,
  type Platform,
} from "@/lib/media-url";

const reviews = [
  {
    name: "Aarav M.",
    rating: 4.5,
    text: "Really easy to use! I pasted my own video link and had the file in seconds.",
  },
  {
    name: "Priya S.",
    rating: 5,
    text: "The process is quick and straightforward. No app installation needed.",
  },
  {
    name: "Kabir R.",
    rating: 4,
    text: "A clean interface that makes the steps easy to understand.",
  },
  {
    name: "Ananya K.",
    rating: 5,
    text: "Tried it on my phone with a video I own. Simple and hassle-free.",
  },
  {
    name: "Ishaan P.",
    rating: 4.5,
    text: "I like that it works in the browser. Paste a link and you are ready to go.",
  },
  {
    name: "Meera D.",
    rating: 5,
    text: "One of the simplest tools I have tried. The whole experience feels smooth.",
  },
];

function PlatformIcon({ platform }: { platform: Platform }) {
  if (platform === "youtube") {
    return (
      <span className="youtube-mark" aria-hidden="true">
        <svg viewBox="0 0 32 24" role="presentation">
          <rect x="1" y="1" width="30" height="22" rx="7" />
          <path d="m13 7 8 5-8 5z" />
        </svg>
      </span>
    );
  }

  return (
    <span className="instagram-mark" aria-hidden="true">
      <svg viewBox="0 0 32 32" role="presentation">
        <rect x="3" y="3" width="26" height="26" rx="8" />
        <circle cx="16" cy="16" r="6" />
        <circle cx="24" cy="8.5" r="1.5" className="instagram-dot" />
      </svg>
    </span>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <span className="stars" aria-label={`${rating} out of 5 stars`}>
      {Array.from({ length: 5 }, (_, index) => {
        const fill = Math.max(0, Math.min(1, rating - index));
        return (
          <span className="star" key={index} aria-hidden="true">
            <span style={{ width: `${fill * 100}%` }}>★</span>
          </span>
        );
      })}
    </span>
  );
}

type DownloadCompletion = "started" | "failed" | "timeout";

export default function DownloadApp() {
  const [url, setUrl] = useState("");
  const [platform, setPlatform] = useState<Platform | null>(null);
  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<"error" | "success" | "">("");
  const downloadPending = useRef(false);
  const downloadFrame = useRef<HTMLIFrameElement>(null);
  const downloadCompletion = useRef<
    ((result: DownloadCompletion) => void) | null
  >(null);

  useEffect(() => {
    const sections = document.querySelectorAll<HTMLElement>(".reveal");
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      sections.forEach((section) => section.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 },
    );

    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);

  function updateUrl(value: string) {
    setUrl(value);
    setPlatform(getPlatformFromUrl(value.trim()));
    setMessage("");
    setMessageType("");
  }

  async function pasteLink() {
    try {
      const clipboardText = await navigator.clipboard.readText();
      updateUrl(clipboardText);
    } catch {
      setMessage("Clipboard access is unavailable. Paste your link in the box.");
      setMessageType("error");
    }
  }

  function waitForDownloadStart(requestId: string): Promise<DownloadCompletion> {
    const cookieName = `download_started_${requestId}`;

    return new Promise((resolve) => {
      const timerIds = { interval: 0, timeout: 0 };
      const complete = (result: DownloadCompletion) => {
        window.clearInterval(timerIds.interval);
        window.clearTimeout(timerIds.timeout);
        if (downloadCompletion.current === complete) {
          downloadCompletion.current = null;
        }
        resolve(result);
      };

      downloadCompletion.current = complete;
      timerIds.interval = window.setInterval(() => {
        const statusCookie = document.cookie
          .split("; ")
          .find((cookie) => cookie.startsWith(`${cookieName}=`));
        if (!statusCookie) return;

        const secure = window.location.protocol === "https:" ? "; Secure" : "";
        document.cookie = `${cookieName}=; Max-Age=0; Path=/; SameSite=Strict${secure}`;
        complete("started");
      }, 100);
      timerIds.timeout = window.setTimeout(
        () => complete("timeout"),
        180_000,
      );
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage("");
    setMessageType("");

    const detectedPlatform = getPlatformFromUrl(url.trim());
    if (!detectedPlatform) {
      setMessage("Enter a valid HTTPS YouTube or Instagram video link.");
      setMessageType("error");
      return;
    }
    if (!rightsConfirmed) {
      setMessage("Please confirm that you own this video or have permission to download it.");
      setMessageType("error");
      return;
    }

    setLoading(true);
    downloadPending.current = false;
    try {
      const response = await fetch("/api/download-token", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), rightsConfirmed: true }),
      });

      const result = (await response.json()) as {
        error?: string;
        token?: string;
        downloadUrl?: string;
      };
      if (!response.ok) {
        throw new Error(result.error || "The download could not be completed.");
      }

      if (!result.token || !result.downloadUrl) {
        throw new Error("The download service returned an invalid response.");
      }

      const form = document.createElement("form");
      form.method = "POST";
      form.action = "/api/download";
      form.target = "download-frame";
      const tokenInput = document.createElement("input");
      tokenInput.type = "hidden";
      tokenInput.name = "token";
      tokenInput.value = result.token;
      form.append(tokenInput);
      const requestId = crypto.randomUUID();
      const requestIdInput = document.createElement("input");
      requestIdInput.type = "hidden";
      requestIdInput.name = "requestId";
      requestIdInput.value = requestId;
      form.append(requestIdInput);
      document.body.append(form);
      downloadPending.current = true;
      form.submit();
      form.remove();
      setMessage("");
      setMessageType("");
      const completion = await waitForDownloadStart(requestId);
      if (completion === "timeout") {
        throw new Error("The download is taking longer than expected. Please try again.");
      }
      if (completion === "started") {
        downloadPending.current = false;
        setMessage("Download started. Check your browser downloads.");
        setMessageType("success");
      }
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "The download could not be completed.",
      );
      setMessageType("error");
    } finally {
      downloadPending.current = false;
      downloadCompletion.current?.("failed");
      setLoading(false);
    }
  }

  function handleDownloadFrameLoad() {
    if (!downloadPending.current) return;

    const frameDocument = downloadFrame.current?.contentDocument;
    if (!frameDocument) return;

    const contentType = frameDocument.contentType.toLowerCase();
    if (contentType.startsWith("video/") || contentType === "application/octet-stream") {
      downloadPending.current = false;
      downloadCompletion.current?.("started");
      return;
    }

    try {
      const payload = JSON.parse(frameDocument.body.textContent ?? "") as {
        error?: string;
      };
      setMessage(payload.error || "The download could not be completed.");
    } catch {
      setMessage("The download service returned an unreadable response.");
    }
    setMessageType("error");
    downloadPending.current = false;
    downloadCompletion.current?.("failed");
  }

  return (
    <>
      <header className="site-header">
        <a className="brand" href="#home" aria-label="Download Anything home">
          <span className="brand-mark" aria-hidden="true">
            ↓
          </span>
          <span>Download Anything</span>
        </a>
        <a className="header-link" href="#how-it-works">
          How it works <span aria-hidden="true">↗</span>
        </a>
      </header>

      <main id="home">
        <section className="hero">
          <div className="hero-copy reveal">
            <p className="eyebrow"><span className="eyebrow-dot" /> SIMPLE VIDEO SAVING</p>
            <h1>
              Your video.
              <br />
              <span>One simple download.</span>
            </h1>
            <p className="hero-description">
              Save videos you own or have permission to download. Paste a
              public YouTube or Instagram link to get started.
            </p>
          </div>

          <div className="download-card reveal" id="download">
            <div className="card-title-row">
              <div>
                <p className="card-kicker">START HERE</p>
                <h2>Paste your video link</h2>
              </div>
              <span className="secure-badge">
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3 7h10v7H3z" />
                </svg>
                Protected access
              </span>
            </div>

            <form onSubmit={handleSubmit}>
              <label className="visually-hidden" htmlFor="video-url">
                YouTube or Instagram video URL
              </label>
              <div className={`url-field ${platform ? "has-platform" : ""}`}>
                <span className="link-symbol" aria-hidden="true">↗</span>
                <input
                  id="video-url"
                  type="url"
                  inputMode="url"
                  autoComplete="url"
                  placeholder="Paste a YouTube or Instagram link"
                  value={url}
                  onChange={(event) => updateUrl(event.target.value)}
                  disabled={loading}
                />
                <button
                  className="paste-button"
                  type="button"
                  onClick={pasteLink}
                  disabled={loading}
                >
                  Paste
                </button>
              </div>

              <div className="platform-row" aria-label="Supported platforms">
                <span className={platform === "youtube" ? "platform-chip active" : "platform-chip"}>
                  <PlatformIcon platform="youtube" />
                  <span>YouTube</span>
                </span>
                <span className={platform === "instagram" ? "platform-chip active" : "platform-chip"}>
                  <PlatformIcon platform="instagram" />
                  <span>Instagram</span>
                </span>
              </div>

              <label className="rights-check">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(event) => setRightsConfirmed(event.target.checked)}
                  disabled={loading}
                />
                <span>
                  I own this video or have permission from its rights holder to
                  download it.
                </span>
              </label>

              <button className="download-button" type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    Downloading…
                  </>
                ) : (
                  <>
                    Download video <span aria-hidden="true">↓</span>
                  </>
                )}
              </button>

              <p
                className={`form-message ${messageType}`}
                role={messageType === "error" ? "alert" : "status"}
                aria-live="polite"
              >
                {message}
              </p>
              <p className="limits-note">
                No app-level size or duration cap · Render limits and bandwidth charges apply
              </p>
            </form>
          </div>

          <div className="hero-foot reveal">
            <span><span className="mini-check">✓</span> Works in your browser</span>
            <span><span className="mini-check">✓</span> No files stored on our servers</span>
          </div>
        </section>

        <section className="reviews-section reveal" aria-labelledby="reviews-title">
          <div className="section-heading">
            <p className="eyebrow">KIND WORDS</p>
            <h2 id="reviews-title">A smoother way to save</h2>
            <p>Simple by design, from link to file.</p>
          </div>
          <div className="reviews-grid">
            {reviews.map((review) => (
              <article className="review-card" key={review.name}>
                <div className="review-stars">
                  <Stars rating={review.rating} />
                  <span className="review-rating">{review.rating.toFixed(1)}</span>
                </div>
                <p className="review-text">“{review.text}”</p>
                <p className="review-name">{review.name}</p>
              </article>
            ))}
          </div>
          <p className="review-disclaimer">
            These are fictional sample reviews for preview only, not real customer testimonials.
          </p>
        </section>

        <section className="how-section reveal" id="how-it-works">
          <div className="section-heading">
            <p className="eyebrow">THREE QUICK STEPS</p>
            <h2>How it works</h2>
            <p>Keep it simple. Keep it yours.</p>
          </div>
          <div className="steps-grid">
            <article className="step-card">
              <span className="step-number">01</span>
              <h3>Copy a link</h3>
              <p>Choose a public video from YouTube or Instagram.</p>
            </article>
            <article className="step-card">
              <span className="step-number">02</span>
              <h3>Paste it here</h3>
              <p>We check that the link is from a supported platform.</p>
            </article>
            <article className="step-card">
              <span className="step-number">03</span>
              <h3>Save your video</h3>
              <p>Confirm you have permission, then save the video to your device.</p>
            </article>
          </div>
        </section>
      </main>

      <iframe
        ref={downloadFrame}
        className="download-frame"
        name="download-frame"
        title="Download response"
        aria-hidden="true"
        tabIndex={-1}
        onLoad={handleDownloadFrameLoad}
      />

      <footer className="site-footer">
        <a className="brand footer-brand" href="#home">
          <span className="brand-mark" aria-hidden="true">↓</span>
          <span>Download Anything</span>
        </a>
        <p>Only download videos you own or have permission to use.</p>
      </footer>
    </>
  );
}
