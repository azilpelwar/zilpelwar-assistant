"use client";
import { useState, useEffect, useRef, useCallback } from "react";
import { signOut } from "next-auth/react";
import { useTheme } from "next-themes";
import ReactMarkdown from "react-markdown";
import {
  Send,
  Plus,
  Trash2,
  LogOut,
  FileText,
  X,
  Menu,
  Sun,
  Moon,
  Monitor,
  Image as ImageIcon,
  ZoomIn,
  ZoomOut,
  Download,
  Share2,
  ChevronLeft,
  ChevronRight,
  MapPin,
  Users,
  Camera,
  Calendar,
  Play,
  Sparkles,
  Zap,
  BrainCircuit,
} from "lucide-react";
const INLINE_MEDIA_LIMIT = 8;
const INTELLIGENCE_STORAGE_KEY = "intelligence-level";
const INTELLIGENCE_OPTIONS = [
  { value: "fast", label: "Fast", icon: Zap },
  { value: "smart", label: "Smart", icon: BrainCircuit },
];
const PHOTO_TAG_RE = /\[photo:([a-f0-9-]+)\]/gi;
const DOC_OR_PHOTO_SPLIT_RE = /(\[doc:\d+\]|\[photo:[a-f0-9-]+\])/gi;
function formatDuration(duration) {
  if (!duration) return null;
  // Immich often returns milliseconds as string, or HH:MM:SS.mmm
  const asNum = Number(duration);
  if (!Number.isNaN(asNum) && asNum > 0) {
    const totalSec =
      asNum > 1000 ? Math.round(asNum / 1000) : Math.round(asNum);
    const m = Math.floor(totalSec / 60);
    const s = totalSec % 60;
    return `${m}:${s.toString().padStart(2, "0")}`;
  }
  const match = duration.match(/(?:(\d+):)?(\d{1,2}):(\d{2})/);
  if (match) {
    const h = Number(match[1] || 0);
    const m = Number(match[2]);
    const s = Number(match[3]);
    const totalM = h * 60 + m;
    return `${totalM}:${s.toString().padStart(2, "0")}`;
  }
  return null;
}
/** Brand mark: vault docs + photos */
function BrandMark({ size = "sm" }) {
  const box = size === "lg" ? "w-12 h-12 rounded-2xl" : "w-6 h-6 rounded-lg";
  const icon = size === "lg" ? 14 : 10;
  return (
    <div
      className={`${box} relative flex-shrink-0 bg-accent/10 border border-accent/20 text-accent`}
      aria-hidden
    >
      <FileText
        size={icon}
        className="absolute left-1 top-1 opacity-90"
        strokeWidth={1.75}
      />
      <ImageIcon
        size={icon}
        className="absolute right-1 bottom-1 opacity-90"
        strokeWidth={1.75}
      />
    </div>
  );
}
function AssistantAvatar() {
  return (
    <div
      className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-accent/20 to-accent/5 border border-accent/25 text-accent mt-0.5 shadow-[inset_0_1px_0_rgb(255_255_255/0.06)]"
      aria-hidden
    >
      <Sparkles size={14} strokeWidth={1.75} />
    </div>
  );
}
function extractPhotoIds(text) {
  const ids = [];
  const seen = new Set();
  const re = /\[photo:([a-f0-9-]+)\]/gi;
  let match;
  while ((match = re.exec(text)) !== null) {
    const id = match[1];
    if (!seen.has(id)) {
      seen.add(id);
      ids.push(id);
    }
  }
  return ids;
}
function stripPhotoTags(text) {
  return text
    .replace(PHOTO_TAG_RE, "")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
function DocLinkButton({ id, onDocClick }) {
  return (
    <button
      type="button"
      onClick={() => onDocClick(id)}
      className="inline-flex items-center gap-1 px-2 py-0.5 mx-0.5 align-baseline bg-surface-3 hover:bg-surface-4 border border-surface-4 hover:border-accent/30 rounded-md text-xs text-accent transition-colors duration-150"
    >
      <FileText size={11} />
      View doc
    </button>
  );
}
function renderInlineText(text, onDocClick, keyPrefix) {
  const parts = text.split(DOC_OR_PHOTO_SPLIT_RE);
  return parts.map((part, i) => {
    const docMatch = part.match(/\[doc:(\d+)\]/);
    if (docMatch) {
      return (
        <DocLinkButton
          key={`${keyPrefix}-${i}`}
          id={parseInt(docMatch[1])}
          onDocClick={onDocClick}
        />
      );
    }
    // Photo tags are rendered as a strip below the message, not inline in text
    if (part.match(/^\[photo:[a-f0-9-]+\]$/i)) {
      return null;
    }
    return part ? <span key={`${keyPrefix}-${i}`}>{part}</span> : null;
  });
}
function mapChildrenWithDocs(children, onDocClick) {
  return Array.isArray(children)
    ? children.map((child, i) => {
        if (typeof child === "string") {
          return renderInlineText(child, onDocClick, `c${i}`);
        }
        return child;
      })
    : typeof children === "string"
      ? renderInlineText(children, onDocClick, "c")
      : children;
}
function MediaTile({ id, meta, tall, onOpen }) {
  const isVideo = meta?.type === "VIDEO";
  const durationLabel = isVideo ? formatDuration(meta?.duration) : null;
  return (
    <button
      type="button"
      onClick={onOpen}
      className="group relative mb-2 w-full break-inside-avoid overflow-hidden rounded-xl border border-surface-3 bg-surface-2 text-left transition-colors hover:border-accent/40"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={`/api/photo/${id}/preview`}
        alt={isVideo ? "Video" : "Photo"}
        className={`w-full object-cover transition-transform duration-200 group-hover:scale-[1.02] ${tall ? "min-h-[9rem] aspect-[3/4]" : "min-h-[7rem] aspect-[4/3]"}`}
        loading="lazy"
      />
      {isVideo && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-90 transition-opacity group-hover:opacity-100">
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-black/60 text-white shadow-sm">
            <Play size={16} fill="currentColor" className="ml-0.5" />
          </span>
        </span>
      )}
      {durationLabel && (
        <span className="absolute bottom-1.5 right-1.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
          {durationLabel}
        </span>
      )}
    </button>
  );
}
function PhotoStrip({ photoIds, onOpen }) {
  const [metaById, setMetaById] = useState({});
  const photoIdsKey = photoIds.join(",");
  useEffect(() => {
    let cancelled = false;
    const ids = photoIdsKey ? photoIdsKey.split(",") : [];
    const load = async () => {
      const entries = await Promise.all(
        ids.map(async (id) => {
          try {
            const r = await fetch(`/api/photo/${id}/info`);
            if (!r.ok) return [id, { type: "UNKNOWN" }];
            const data = await r.json();
            const type =
              data.type === "VIDEO"
                ? "VIDEO"
                : data.type === "IMAGE"
                  ? "IMAGE"
                  : "UNKNOWN";
            return [id, { type, duration: data.duration }];
          } catch {
            return [id, { type: "UNKNOWN" }];
          }
        }),
      );
      if (cancelled) return;
      const next = {};
      for (const [id, meta] of entries) next[id] = meta;
      setMetaById(next);
    };
    if (ids.length) load();
    return () => {
      cancelled = true;
    };
  }, [photoIdsKey]);
  if (photoIds.length === 0) return null;
  const visible = photoIds.slice(0, INLINE_MEDIA_LIMIT);
  const remaining = photoIds.length - INLINE_MEDIA_LIMIT;
  const videoCount = photoIds.filter(
    (id) => metaById[id]?.type === "VIDEO",
  ).length;
  const photoCount = photoIds.length - videoCount;
  return (
    <div className="mt-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted">
          {photoCount > 0 &&
            `${photoCount} photo${photoCount === 1 ? "" : "s"}`}
          {photoCount > 0 && videoCount > 0 && " · "}
          {videoCount > 0 &&
            `${videoCount} video${videoCount === 1 ? "" : "s"}`}
        </p>
        {remaining > 0 && (
          <button
            type="button"
            onClick={() => onOpen(photoIds, INLINE_MEDIA_LIMIT)}
            className="text-[11px] text-accent hover:underline"
          >
            Show more ({remaining})
          </button>
        )}
      </div>
      <div className="columns-2 gap-2 sm:columns-3">
        {visible.map((id, i) => (
          <MediaTile
            key={id}
            id={id}
            meta={metaById[id]}
            tall={i % 3 === 1}
            onOpen={() => onOpen(photoIds, i)}
          />
        ))}
        {remaining > 0 && (
          <button
            type="button"
            onClick={() => onOpen(photoIds, INLINE_MEDIA_LIMIT)}
            className="mb-2 flex w-full break-inside-avoid flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-surface-3 bg-surface-2 px-3 py-8 text-xs text-accent transition-colors hover:border-accent/40 hover:bg-surface-3"
          >
            <ImageIcon size={16} />
            Show more
            <span className="text-muted">+{remaining}</span>
          </button>
        )}
      </div>
    </div>
  );
}
// Renders assistant message with markdown + clickable doc/photo references
function AssistantMessage({ content, onDocClick, onPhotoOpen }) {
  const photoIds = extractPhotoIds(content);
  const displayContent = stripPhotoTags(content);
  return (
    <div className="prose-chat text-[0.9375rem] leading-relaxed text-foreground">
      <ReactMarkdown
        components={{
          p: ({ children }) => (
            <p>{mapChildrenWithDocs(children, onDocClick)}</p>
          ),
          li: ({ children }) => (
            <li>{mapChildrenWithDocs(children, onDocClick)}</li>
          ),
          strong: ({ children }) => (
            <strong>{mapChildrenWithDocs(children, onDocClick)}</strong>
          ),
          em: ({ children }) => (
            <em>{mapChildrenWithDocs(children, onDocClick)}</em>
          ),
          h1: ({ children }) => (
            <h3>{mapChildrenWithDocs(children, onDocClick)}</h3>
          ),
          h2: ({ children }) => (
            <h3>{mapChildrenWithDocs(children, onDocClick)}</h3>
          ),
          h3: ({ children }) => (
            <h3>{mapChildrenWithDocs(children, onDocClick)}</h3>
          ),
          a: ({ href, children }) => {
            const docMatch = href?.match(/^doc:(\d+)$/);
            if (docMatch) {
              return (
                <DocLinkButton
                  id={parseInt(docMatch[1])}
                  onDocClick={onDocClick}
                />
              );
            }
            return (
              <a href={href} target="_blank" rel="noopener noreferrer">
                {children}
              </a>
            );
          },
        }}
      >
        {displayContent}
      </ReactMarkdown>
      <PhotoStrip photoIds={photoIds} onOpen={onPhotoOpen} />
    </div>
  );
}
// Typing indicator
function TypingIndicator() {
  return (
    <div className="flex gap-1 items-center py-1 px-1">
      {[0, 1, 2].map((i) => (
        <div
          key={i}
          className="typing-dot w-1.5 h-1.5 rounded-full bg-muted"
          style={{ animationDelay: `${i * 0.2}s` }}
        />
      ))}
    </div>
  );
}
function ThemeToggle() {
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    setMounted(true);
  }, []);
  if (!mounted) {
    return (
      <div
        className="h-8 w-24 rounded-lg border border-surface-3 bg-surface-2"
        aria-hidden
      />
    );
  }
  const options = [
    { value: "light", icon: Sun, label: "Light" },
    { value: "dark", icon: Moon, label: "Dark" },
    { value: "system", icon: Monitor, label: "System" },
  ];
  return (
    <div className="flex items-center gap-1 rounded-lg border border-surface-3 bg-surface-1 p-1">
      {options.map(({ value, icon: Icon, label }) => {
        const active = theme === value;
        return (
          <button
            key={value}
            onClick={() => setTheme(value)}
            className={`rounded-md p-1.5 transition-colors ${active ? "bg-surface-3 text-foreground" : "text-muted hover:bg-surface-2"}`}
            title={label}
            aria-label={label}
          >
            <Icon size={14} />
          </button>
        );
      })}
    </div>
  );
}
function IntelligenceToggle({ value, onChange }) {
  return (
    <div className="flex items-center gap-1 rounded-lg border border-surface-3 bg-surface-1 p-1">
      {INTELLIGENCE_OPTIONS.map(({ value: v, label, icon: Icon }) => {
        const active = value === v;
        return (
          <button
            key={v}
            type="button"
            onClick={() => onChange(v)}
            className={`flex items-center gap-1 rounded-md px-2 py-1.5 text-xs transition-colors ${active ? "bg-surface-3 text-foreground" : "text-muted hover:bg-surface-2"}`}
            title={
              v === "fast"
                ? "Fast — quick answers (Haiku)"
                : "Smart — deeper reasoning, slower (Sonnet)"
            }
            aria-label={label}
          >
            <Icon size={13} />
            <span className="hidden sm:inline">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
// Document preview modal
function DocPreview({ docId, onClose }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative w-full max-w-2xl max-h-[85vh] bg-surface-1 border border-surface-3 rounded-2xl overflow-hidden animate-slide-up">
        <div className="flex items-center justify-between px-4 py-3 border-b border-surface-3">
          <span className="text-sm font-medium text-foreground">
            Document Preview
          </span>
          <button
            onClick={onClose}
            className="p-1.5 hover:bg-surface-3 rounded-lg transition-colors"
          >
            <X size={16} className="text-muted" />
          </button>
        </div>
        <div
          className="overflow-auto"
          style={{ maxHeight: "calc(85vh - 53px)" }}
        >
          <iframe
            src={`/api/document/${docId}/preview`}
            className="w-full"
            style={{ height: "70vh", border: "none" }}
            title="Document preview"
          />
        </div>
      </div>
    </div>
  );
}
// Photo/video preview modal — images with zoom; videos with playback
function PhotoPreview({ photoIds, startIndex = 0, onClose }) {
  const [activeIndex, setActiveIndex] = useState(
    Math.min(Math.max(startIndex, 0), Math.max(photoIds.length - 1, 0)),
  );
  const [zoom, setZoom] = useState(1);
  const [imageStatus, setImageStatus] = useState("loading");
  const [thumbMeta, setThumbMeta] = useState({});
  const [info, setInfo] = useState(null);
  const [infoLoading, setInfoLoading] = useState(false);
  const [shareHint, setShareHint] = useState(null);
  const activeId = photoIds[activeIndex];
  const isVideo = info?.type === "VIDEO";
  // Browser-safe full preview (JPEG). Download uses ?download=1 for the true original.
  const displayUrl = `/api/photo/${activeId}/original?view=1`;
  const videoUrl = `/api/photo/${activeId}/video`;
  const downloadUrl = `/api/photo/${activeId}/original?download=1`;
  useEffect(() => {
    setZoom(1);
    setImageStatus("loading");
    setInfo(null);
    setShareHint(null);
    if (!activeId) return;
    let cancelled = false;
    setInfoLoading(true);
    fetch(`/api/photo/${activeId}/info`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) {
          setInfo(data);
          if (data?.type === "VIDEO") setImageStatus("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      })
      .finally(() => {
        if (!cancelled) setInfoLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeId]);
  useEffect(() => {
    let cancelled = false;
    const loadThumbs = async () => {
      const entries = await Promise.all(
        photoIds.map(async (id) => {
          try {
            const r = await fetch(`/api/photo/${id}/info`);
            if (!r.ok) return [id, { type: "UNKNOWN" }];
            const data = await r.json();
            const type =
              data.type === "VIDEO"
                ? "VIDEO"
                : data.type === "IMAGE"
                  ? "IMAGE"
                  : "UNKNOWN";
            return [id, { type, duration: data.duration }];
          } catch {
            return [id, { type: "UNKNOWN" }];
          }
        }),
      );
      if (cancelled) return;
      const next = {};
      for (const [id, meta] of entries) next[id] = meta;
      setThumbMeta(next);
    };
    if (photoIds.length) loadThumbs();
    return () => {
      cancelled = true;
    };
  }, [photoIds]);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft" && photoIds.length > 1) {
        setActiveIndex((i) => (i - 1 + photoIds.length) % photoIds.length);
      }
      if (e.key === "ArrowRight" && photoIds.length > 1) {
        setActiveIndex((i) => (i + 1) % photoIds.length);
      }
      if (!isVideo) {
        if (e.key === "+" || e.key === "=")
          setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)));
        if (e.key === "-") setZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, photoIds.length, isVideo]);
  const exif = info?.exifInfo;
  const takenAt = exif?.dateTimeOriginal || info?.localDateTime;
  const takenLabel = takenAt
    ? new Date(takenAt).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      })
    : null;
  const location = [exif?.city, exif?.state, exif?.country]
    .filter(Boolean)
    .join(", ");
  const camera = [exif?.make, exif?.model].filter(Boolean).join(" ");
  const peopleNames = (info?.people || []).map((p) => p.name).filter(Boolean);
  const dimensions =
    exif?.exifImageWidth && exif?.exifImageHeight
      ? `${exif.exifImageWidth} × ${exif.exifImageHeight}`
      : null;
  const fileSize = exif?.fileSizeInByte
    ? exif.fileSizeInByte >= 1_000_000
      ? `${(exif.fileSizeInByte / 1_000_000).toFixed(1)} MB`
      : `${Math.round(exif.fileSizeInByte / 1000)} KB`
    : null;
  const durationLabel = isVideo ? formatDuration(info?.duration) : null;
  const handleDownload = () => {
    const a = document.createElement("a");
    a.href = downloadUrl;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };
  const handleShare = async () => {
    const url = info?.shareUrl;
    if (!url) {
      setShareHint("Loading link…");
      setTimeout(() => setShareHint(null), 1500);
      return;
    }
    try {
      if (navigator.share) {
        await navigator.share({ title: isVideo ? "Video" : "Photo", url });
        return;
      }
      await navigator.clipboard.writeText(url);
      setShareHint("Link copied");
      setTimeout(() => setShareHint(null), 2000);
    } catch {
      try {
        await navigator.clipboard.writeText(url);
        setShareHint("Link copied");
        setTimeout(() => setShareHint(null), 2000);
      } catch {
        setShareHint("Share failed");
        setTimeout(() => setShareHint(null), 2000);
      }
    }
  };
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4">
      <div
        className="absolute inset-0 bg-black/70 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="relative flex w-full max-w-5xl max-h-[92vh] flex-col overflow-hidden rounded-2xl border border-surface-3 bg-surface-1 animate-slide-up">
        <div className="flex items-center justify-between gap-2 border-b border-surface-3 px-3 py-2.5 sm:px-4">
          <span className="truncate text-sm font-medium text-foreground">
            {photoIds.length > 1
              ? `${isVideo ? "Video" : "Photo"} ${activeIndex + 1} of ${photoIds.length}`
              : isVideo
                ? "Video"
                : "Photo"}
          </span>
          <div className="flex items-center gap-1">
            {!isVideo && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.max(1, +(z - 0.25).toFixed(2)))
                  }
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
                  title="Zoom out"
                  aria-label="Zoom out"
                >
                  <ZoomOut size={16} />
                </button>
                <span className="min-w-[3rem] text-center text-xs text-muted">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))
                  }
                  className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
                  title="Zoom in"
                  aria-label="Zoom in"
                >
                  <ZoomIn size={16} />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={handleDownload}
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
              title="Download"
              aria-label="Download"
            >
              <Download size={16} />
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="rounded-lg p-1.5 text-muted transition-colors hover:bg-surface-3 hover:text-foreground"
              title="Share"
              aria-label="Share"
            >
              <Share2 size={16} />
            </button>
            {shareHint && (
              <span className="hidden text-xs text-accent sm:inline">
                {shareHint}
              </span>
            )}
            <button
              onClick={onClose}
              className="rounded-lg p-1.5 transition-colors hover:bg-surface-3"
              aria-label="Close"
            >
              <X size={16} className="text-muted" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          <div className="relative flex min-h-[40vh] flex-1 items-center justify-center overflow-auto bg-surface-2/40 p-3">
            {photoIds.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex(
                      (i) => (i - 1 + photoIds.length) % photoIds.length,
                    )
                  }
                  className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-surface-3 bg-surface-1/90 p-2 text-foreground shadow-sm transition-colors hover:bg-surface-3"
                  aria-label="Previous"
                >
                  <ChevronLeft size={18} />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveIndex((i) => (i + 1) % photoIds.length)
                  }
                  className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full border border-surface-3 bg-surface-1/90 p-2 text-foreground shadow-sm transition-colors hover:bg-surface-3"
                  aria-label="Next"
                >
                  <ChevronRight size={18} />
                </button>
              </>
            )}
            {activeId && isVideo && (
              <video
                key={activeId}
                src={videoUrl}
                controls
                autoPlay
                playsInline
                className="max-h-[55vh] w-auto max-w-full rounded-lg lg:max-h-[70vh]"
                onLoadedData={() => setImageStatus("ready")}
                onError={() => setImageStatus("error")}
              />
            )}
            {activeId && !isVideo && (
              <>
                {imageStatus === "loading" && (
                  <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">
                    Loading…
                  </div>
                )}
                {imageStatus === "error" && (
                  <div className="text-sm text-muted">
                    Couldn’t load this media
                  </div>
                )}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={activeId}
                  src={displayUrl}
                  alt="Photo"
                  className={`max-h-[55vh] w-auto max-w-full origin-center rounded-lg object-contain transition-transform duration-150 lg:max-h-[70vh] ${imageStatus === "ready" ? "opacity-100" : "opacity-0"}`}
                  style={{ transform: `scale(${zoom})` }}
                  onLoad={() => setImageStatus("ready")}
                  onError={() => setImageStatus("error")}
                  onDoubleClick={() => setZoom((z) => (z > 1 ? 1 : 2))}
                  onWheel={(e) => {
                    if (!e.ctrlKey && !e.metaKey) return;
                    e.preventDefault();
                    setZoom((z) => {
                      const next = e.deltaY < 0 ? z + 0.1 : z - 0.1;
                      return Math.min(4, Math.max(1, +next.toFixed(2)));
                    });
                  }}
                />
              </>
            )}
            {activeId && infoLoading && !info && (
              <div className="absolute inset-0 flex items-center justify-center text-sm text-muted">
                Loading…
              </div>
            )}
          </div>

          <aside className="max-h-[32vh] w-full shrink-0 overflow-y-auto border-t border-surface-3 p-4 lg:max-h-none lg:w-72 lg:border-l lg:border-t-0">
            <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">
              Details
            </h3>
            {infoLoading && <p className="text-sm text-muted">Loading…</p>}
            {!infoLoading && (
              <dl className="space-y-3 text-sm">
                <div className="flex gap-2">
                  {isVideo ? (
                    <Play size={14} className="mt-0.5 shrink-0 text-muted" />
                  ) : (
                    <ImageIcon
                      size={14}
                      className="mt-0.5 shrink-0 text-muted"
                    />
                  )}
                  <div>
                    <dt className="text-xs text-muted">Type</dt>
                    <dd className="text-foreground">
                      {isVideo ? "Video" : "Photo"}
                      {durationLabel ? ` · ${durationLabel}` : ""}
                    </dd>
                  </div>
                </div>
                {takenLabel && (
                  <div className="flex gap-2">
                    <Calendar
                      size={14}
                      className="mt-0.5 shrink-0 text-muted"
                    />
                    <div>
                      <dt className="text-xs text-muted">Taken</dt>
                      <dd className="text-foreground">{takenLabel}</dd>
                    </div>
                  </div>
                )}
                {location && (
                  <div className="flex gap-2">
                    <MapPin size={14} className="mt-0.5 shrink-0 text-muted" />
                    <div>
                      <dt className="text-xs text-muted">Location</dt>
                      <dd className="text-foreground">{location}</dd>
                    </div>
                  </div>
                )}
                {peopleNames.length > 0 && (
                  <div className="flex gap-2">
                    <Users size={14} className="mt-0.5 shrink-0 text-muted" />
                    <div>
                      <dt className="text-xs text-muted">People</dt>
                      <dd className="text-foreground">
                        {peopleNames.join(", ")}
                      </dd>
                    </div>
                  </div>
                )}
                {(camera || exif?.lensModel) && (
                  <div className="flex gap-2">
                    <Camera size={14} className="mt-0.5 shrink-0 text-muted" />
                    <div>
                      <dt className="text-xs text-muted">Camera</dt>
                      <dd className="text-foreground">
                        {camera || "—"}
                        {exif?.lensModel && (
                          <span className="mt-0.5 block text-xs text-muted">
                            {exif.lensModel}
                          </span>
                        )}
                      </dd>
                    </div>
                  </div>
                )}
                {(exif?.fNumber ||
                  exif?.iso ||
                  exif?.exposureTime ||
                  exif?.focalLength) && (
                  <div className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
                    {[
                      exif?.fNumber != null ? `ƒ/${exif.fNumber}` : null,
                      exif?.exposureTime ? `${exif.exposureTime}s` : null,
                      exif?.iso != null ? `ISO ${exif.iso}` : null,
                      exif?.focalLength != null
                        ? `${exif.focalLength}mm`
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                )}
                {(dimensions || fileSize) && (
                  <div className="text-xs text-muted">
                    {[dimensions, fileSize].filter(Boolean).join(" · ")}
                  </div>
                )}
                {!takenLabel &&
                  !location &&
                  peopleNames.length === 0 &&
                  !camera && <p className="text-muted">No details available</p>}
              </dl>
            )}
          </aside>
        </div>

        {photoIds.length > 1 && (
          <div className="flex gap-2 overflow-x-auto border-t border-surface-3 px-3 py-2.5">
            {photoIds.map((id, i) => {
              const meta = thumbMeta[id];
              const thumbIsVideo = meta?.type === "VIDEO";
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveIndex(i)}
                  className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-md border transition-colors ${
                    i === activeIndex
                      ? "border-accent"
                      : "border-surface-3 hover:border-accent/40"
                  }`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={`/api/photo/${id}/preview`}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                  {thumbIsVideo && (
                    <span className="absolute inset-0 flex items-center justify-center bg-black/35">
                      <Play size={12} fill="white" className="text-white" />
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
export function ChatLayout({ user }) {
  const [conversations, setConversations] = useState([]);
  const [currentConvId, setCurrentConvId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [previewDocId, setPreviewDocId] = useState(null);
  const [previewPhotos, setPreviewPhotos] = useState(null);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [intelligence, setIntelligence] = useState("fast");
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);
  const username = user.name?.split(" ")[0] || "there";
  useEffect(() => {
    const stored = localStorage.getItem(INTELLIGENCE_STORAGE_KEY);
    if (stored && INTELLIGENCE_OPTIONS.some((o) => o.value === stored)) {
      setIntelligence(stored);
    }
  }, []);
  const handleIntelligenceChange = (value) => {
    setIntelligence(value);
    localStorage.setItem(INTELLIGENCE_STORAGE_KEY, value);
  };
  // Load conversations
  const loadConversations = useCallback(async () => {
    const res = await fetch("/api/conversations");
    if (res.ok) setConversations(await res.json());
  }, []);
  useEffect(() => {
    loadConversations();
  }, [loadConversations]);
  // Load messages for selected conversation
  const loadMessages = useCallback(async (convId) => {
    const res = await fetch(`/api/conversations/${convId}/messages`);
    if (res.ok) {
      const msgs = await res.json();
      setMessages(
        msgs.map((m) => ({
          ...m,
          sources: m.sources ? JSON.parse(m.sources) : undefined,
        })),
      );
    }
  }, []);
  useEffect(() => {
    // Avoid reloading mid-stream — that would wipe the in-progress assistant message
    // when a new conversation id is assigned from the SSE meta event.
    if (isStreaming) return;
    if (currentConvId) loadMessages(currentConvId);
    else setMessages([]);
  }, [currentConvId, loadMessages, isStreaming]);
  // Scroll to bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);
  // Keep textarea height in sync (collapse when cleared after send)
  useEffect(() => {
    const t = inputRef.current;
    if (!t) return;
    t.style.height = "auto";
    const next = Math.min(t.scrollHeight, 128);
    t.style.height = `${Math.max(next, 24)}px`;
    t.style.overflowY = t.scrollHeight > 128 ? "auto" : "hidden";
  }, [input]);
  // Send message
  const sendMessage = async () => {
    if (!input.trim() || isStreaming) return;
    const userMessage = input.trim();
    setInput("");
    setIsStreaming(true);
    setSidebarOpen(false);
    const tempUserMsg = {
      id: `temp-user-${Date.now()}`,
      role: "user",
      content: userMessage,
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    const tempAssistantMsg = {
      id: `temp-assistant-${Date.now()}`,
      role: "assistant",
      content: "",
    };
    setMessages((prev) => [...prev, tempAssistantMsg]);
    try {
      const history = messages.slice(-8).map((m) => ({
        role: m.role,
        content: m.content,
      }));
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: userMessage,
          conversationId: currentConvId,
          history,
          intelligence,
        }),
      });
      if (!res.ok) throw new Error("Request failed");
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let fullContent = "";
      let newConvId = currentConvId;
      let docIds = [];
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value);
        const lines = chunk.split("\n\n").filter((l) => l.startsWith("data: "));
        for (const line of lines) {
          const data = JSON.parse(line.slice(6));
          if (data.type === "meta") {
            newConvId = data.conversationId;
            docIds = data.docIds || [];
          } else if (data.type === "text") {
            fullContent += data.text;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantMsg.id
                  ? { ...m, content: fullContent }
                  : m,
              ),
            );
          } else if (data.type === "done") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAssistantMsg.id
                  ? { ...m, content: fullContent, sources: docIds }
                  : m,
              ),
            );
          }
        }
      }
      // Assign conversation id after the stream finishes so loadMessages
      // does not replace the live assistant bubble with a partial DB snapshot.
      if (!currentConvId && newConvId) {
        setCurrentConvId(newConvId);
      }
      await loadConversations();
    } catch (err) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAssistantMsg.id
            ? { ...m, content: "Something went wrong. Please try again." }
            : m,
        ),
      );
    } finally {
      setIsStreaming(false);
      inputRef.current?.focus();
    }
  };
  const handleKeyDown = (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };
  const startNewChat = () => {
    setCurrentConvId(null);
    setMessages([]);
    setSidebarOpen(false);
    inputRef.current?.focus();
  };
  const deleteConversation = async (id, e) => {
    e.stopPropagation();
    await fetch(`/api/conversations?id=${id}`, { method: "DELETE" });
    if (currentConvId === id) startNewChat();
    await loadConversations();
  };
  const formatDate = (ts) => {
    const d = new Date(ts * 1000);
    const now = new Date();
    const diff = now.getTime() - d.getTime();
    if (diff < 86400000)
      return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    if (diff < 604800000) return d.toLocaleDateString([], { weekday: "short" });
    return d.toLocaleDateString([], { month: "short", day: "numeric" });
  };
  const suggestions = [
    "What's my passport number?",
    "When does my driving licence expire?",
    "Show beach photos from Punta Cana",
    "How many Chicago photos do I have?",
  ];
  return (
    <div className="flex h-screen bg-surface overflow-hidden">
      {/* Sidebar overlay for mobile */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-20 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
        fixed lg:relative inset-y-0 left-0 z-30 w-64 bg-surface-1 border-r border-surface-2
        flex flex-col transform transition-transform duration-200 ease-out
        ${sidebarOpen ? "translate-x-0" : "-translate-x-full lg:translate-x-0"}
      `}
      >
        {/* Sidebar header */}
        <div className="flex items-center gap-2 px-3 py-3 border-b border-surface-2">
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <BrandMark size="sm" />
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground truncate leading-tight">
                Assistant
              </p>
              <p className="text-[10px] text-muted truncate leading-tight">
                Docs · albums · memories
              </p>
            </div>
          </div>
          <button
            onClick={startNewChat}
            className="p-1.5 hover:bg-surface-3 rounded-lg transition-colors flex-shrink-0"
            title="New chat"
          >
            <Plus size={15} className="text-muted" />
          </button>
        </div>

        {/* Conversations list */}
        <div className="flex-1 overflow-y-auto py-2">
          {conversations.length === 0 ? (
            <p className="text-center text-muted text-xs py-8 px-4">
              No conversations yet
            </p>
          ) : (
            conversations.map((conv) => (
              <button
                key={conv.id}
                onClick={() => {
                  setCurrentConvId(conv.id);
                  setSidebarOpen(false);
                }}
                className={`
                  w-full flex items-center gap-2 px-3 py-2.5 text-left group
                  hover:bg-surface-2 transition-colors duration-100
                  ${currentConvId === conv.id ? "bg-surface-2" : ""}
                `}
              >
                <div className="flex-1 min-w-0">
                  <p className="text-xs text-foreground truncate leading-snug">
                    {conv.title}
                  </p>
                  <p className="text-[10px] text-muted mt-0.5">
                    {formatDate(conv.updated_at)}
                  </p>
                </div>
                <button
                  onClick={(e) => deleteConversation(conv.id, e)}
                  className="opacity-0 group-hover:opacity-100 p-1 hover:text-red-400 text-muted transition-all"
                >
                  <Trash2 size={12} />
                </button>
              </button>
            ))
          )}
        </div>

        {/* User section */}
        <div className="border-t border-surface-2 p-3 space-y-2">
          <IntelligenceToggle
            value={intelligence}
            onChange={handleIntelligenceChange}
          />
          <div className="flex items-center gap-2.5">
            {user.image ? (
              <img src={user.image} alt="" className="w-7 h-7 rounded-full" />
            ) : (
              <div className="w-7 h-7 rounded-full bg-surface-3 flex items-center justify-center">
                <span className="text-xs text-muted font-medium">
                  {user.name?.[0] || "?"}
                </span>
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-foreground truncate">
                {user.name}
              </p>
              <p className="text-[10px] text-muted truncate">{user.email}</p>
            </div>
            <ThemeToggle />
            <button
              onClick={() => signOut({ callbackUrl: "/login" })}
              className="p-1.5 hover:bg-surface-3 rounded-lg transition-colors"
              title="Sign out"
            >
              <LogOut size={13} className="text-muted" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main chat area */}
      <main className="flex-1 flex flex-col min-w-0">
        {/* Top bar */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-surface-2 lg:hidden">
          <button
            onClick={() => setSidebarOpen(true)}
            className="p-1.5 hover:bg-surface-2 rounded-lg transition-colors"
          >
            <Menu size={18} className="text-muted" />
          </button>
          <span className="text-sm font-medium text-foreground">
            Assistant
          </span>
          <div className="ml-auto flex items-center gap-2">
            <IntelligenceToggle
              value={intelligence}
              onChange={handleIntelligenceChange}
            />
            <button
              onClick={startNewChat}
              className="p-1.5 hover:bg-surface-2 rounded-lg transition-colors"
            >
              <Plus size={18} className="text-muted" />
            </button>
            <ThemeToggle />
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {messages.length === 0 ? (
            /* Empty state */
            <div className="flex flex-col items-center justify-center h-full px-4 pb-20 animate-fade-in">
              <div className="mb-5">
                <BrandMark size="lg" />
              </div>
              <h2 className="text-lg font-semibold text-foreground mb-1.5">
                Hi {username} 👋
              </h2>
              <p className="text-muted text-sm text-center max-w-sm mb-2">
                Your family vault and photo library, in one place
              </p>
              <p className="text-muted/80 text-xs text-center max-w-sm mb-8">
                Documents from Paperless · Photos & videos from Immich
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full max-w-md">
                {suggestions.map((s) => (
                  <button
                    key={s}
                    onClick={() => {
                      setInput(s);
                      inputRef.current?.focus();
                    }}
                    className="text-left px-3.5 py-3 bg-surface-1 hover:bg-surface-2 border border-surface-3 hover:border-surface-4 rounded-xl text-xs text-muted hover:text-foreground transition-all duration-150"
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            /* Message list */
            <div className="max-w-2xl mx-auto px-4 py-6 space-y-6">
              {messages.map((msg, i) => (
                <div
                  key={msg.id}
                  className={`flex gap-3 animate-slide-up ${msg.role === "user" ? "justify-end" : "justify-start"}`}
                >
                  {msg.role === "assistant" && <AssistantAvatar />}

                  <div
                    className={`max-w-[85%] ${msg.role === "user" ? "order-first" : ""}`}
                  >
                    {msg.role === "user" ? (
                      <div className="bg-surface-3 rounded-2xl rounded-tr-sm px-4 py-2.5 text-[0.9375rem] text-foreground">
                        {msg.content}
                      </div>
                    ) : (
                      <div>
                        {msg.content === "" &&
                        isStreaming &&
                        i === messages.length - 1 ? (
                          <TypingIndicator />
                        ) : (
                          <AssistantMessage
                            content={msg.content}
                            sources={msg.sources}
                            onDocClick={setPreviewDocId}
                            onPhotoOpen={(ids, startIndex = 0) =>
                              setPreviewPhotos({ ids, startIndex })
                            }
                          />
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Input area */}
        <div className="border-t border-surface-2 px-4 py-4">
          <div className="max-w-2xl mx-auto">
            <div className="flex items-center gap-2 bg-surface-1 border border-surface-3 focus-within:border-surface-4 rounded-2xl px-4 py-3 transition-colors duration-150">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about documents or photos..."
                rows={1}
                className="flex-1 bg-transparent text-[0.9375rem] text-foreground placeholder-muted resize-none outline-none leading-relaxed max-h-32 overflow-y-hidden text-left"
                style={{ minHeight: "1.5rem", height: "1.5rem" }}
                disabled={isStreaming}
              />
              <button
                onClick={sendMessage}
                disabled={!input.trim() || isStreaming}
                className="flex-shrink-0 w-8 h-8 flex items-center justify-center rounded-xl bg-accent disabled:bg-surface-3 hover:bg-accent-bright disabled:cursor-not-allowed transition-colors duration-150"
              >
                {isStreaming ? (
                  <div className="w-3.5 h-3.5 border-2 border-surface/30 border-t-surface rounded-full animate-spin" />
                ) : (
                  <Send size={14} className="text-surface" />
                )}
              </button>
            </div>
            <p className="text-center text-muted text-[10px] mt-2">
              Press Enter to send · Shift+Enter for new line
            </p>
          </div>
        </div>
      </main>

      {/* Document preview modal */}
      {previewDocId && (
        <DocPreview
          docId={previewDocId}
          onClose={() => setPreviewDocId(null)}
        />
      )}
      {/* Photo preview modal */}
      {previewPhotos && (
        <PhotoPreview
          photoIds={previewPhotos.ids}
          startIndex={previewPhotos.startIndex}
          onClose={() => setPreviewPhotos(null)}
        />
      )}
    </div>
  );
}
