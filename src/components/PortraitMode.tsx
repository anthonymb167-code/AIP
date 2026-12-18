import { useState, useEffect } from "react";
import { Sparkles, Download, Share2, RefreshCw, AlertCircle, ShieldCheck } from "lucide-react";
import type { CompanionIdentity } from "../types/kith";
import {
  PORTRAIT_STYLES,
  type PortraitStyle,
  getCachedPortrait,
  cachePortrait,
  checkPortraitRateLimit,
  incrementPortraitRateLimit,
  FREE_PORTRAIT_DAILY_LIMIT,
} from "../lib/portraitStore";
import { getPortraitPhase, notifyMediaJob } from "../lib/mediaCache";
import { buildShareUrl } from "../lib/shareAvatar";
import { LiveRigSvg } from "./CompanionStageAvatar";

interface PortraitModeProps {
  identity: CompanionIdentity;
  onOpenShareModal?: () => void;
  onLogActivity?: (summary: string) => void;
}

export function PortraitMode({ identity, onOpenShareModal, onLogActivity }: PortraitModeProps) {
  const [style, setStyle] = useState<PortraitStyle>("painterly");
  const [state, setState] = useState<"idle" | "generating" | "done" | "fallback" | "error">("idle");
  const [portraitUrl, setPortraitUrl] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [rateLimitStatus, setRateLimitStatus] = useState(() => checkPortraitRateLimit());

  // Restaurant-style phased loading timer
  useEffect(() => {
    let interval: number;
    if (state === "generating") {
      setElapsedSeconds(0);
      interval = window.setInterval(() => {
        setElapsedSeconds((sec) => sec + 0.5);
      }, 500);
    }
    return () => window.clearInterval(interval);
  }, [state]);

  // Instant Cache Check
  useEffect(() => {
    const cached = getCachedPortrait(identity, style);
    if (cached) {
      setPortraitUrl(cached);
      setState("done");
    } else {
      setPortraitUrl(null);
      setState("idle");
    }
  }, [identity, style]);

  const currentPhase = getPortraitPhase(elapsedSeconds);

  async function handleGenerate() {
    // 1. Check instant cache first
    const cached = getCachedPortrait(identity, style);
    if (cached) {
      setPortraitUrl(cached);
      setState("done");
      return;
    }

    const limit = checkPortraitRateLimit();
    setRateLimitStatus(limit);
    if (!limit.allowed) {
      setErrorMessage("Daily free portrait limit reached (5 / 5). Try again tomorrow!");
      setState("error");
      return;
    }

    setState("generating");
    setErrorMessage(null);
    notifyMediaJob({
      id: `pt_${Date.now()}`,
      type: "portrait",
      title: `${identity.primaryName} (${style} portrait)`,
      status: "processing",
      progressPhase: "Warming up the studio...",
      progressPercent: 15,
      startedAt: Date.now(),
    });

    const payload = {
      archetype: identity.archetype,
      decade: identity.decadeStage,
      persona: identity.activeNickname || identity.primaryName,
      hairColor: identity.hairLength > 50 ? "long dark" : "short neat",
      eyeColor: "vibrant",
      style,
      identity,
    };

    try {
      let res = await fetch("/api/portrait", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!res.ok && res.status === 404) {
        res = await fetch("/api/kith/portrait", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
      }

      // Handle 503 high demand or server timeout gracefully
      if (res.status === 503 || res.status === 429) {
        const errorData = await res.json().catch(() => ({}));
        setErrorMessage(
          errorData.error ||
            "The AI artist is currently experiencing high demand. Enjoyed your dimensional studio rig for now!"
        );
        setState("fallback");
        notifyMediaJob({
          id: `pt_${Date.now()}`,
          type: "portrait",
          title: `${identity.primaryName} (${style} portrait)`,
          status: "fallback",
          progressPhase: "Switched to Studio Dimensional Rig",
          progressPercent: 100,
          isFallback: true,
          startedAt: Date.now(),
          completedAt: Date.now(),
        });
        return;
      }

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to generate portrait.");
      }
      const url = data.imageUrl;
      if (!url) throw new Error("No image URL returned.");

      // 4. Save to cache for next time (0s next click)
      cachePortrait(identity, style, url);
      incrementPortraitRateLimit();
      setRateLimitStatus(checkPortraitRateLimit());
      setPortraitUrl(url);
      setState("done");
      onLogActivity?.(`Generated AI portrait (${style}) for ${identity.primaryName}`);

      notifyMediaJob({
        id: `pt_${Date.now()}`,
        type: "portrait",
        title: `${identity.primaryName} (${style} portrait)`,
        status: "completed",
        progressPhase: "Portrait Ready",
        progressPercent: 100,
        result: url,
        startedAt: Date.now(),
        completedAt: Date.now(),
      });
    } catch (err) {
      // 5. Graceful Fallback to Dimensional SVG Avatar
      const msg = err instanceof Error ? err.message : "Failed to generate AI portrait.";
      setErrorMessage(
        msg.includes("demand") || msg.includes("503") || msg.includes("UNAVAILABLE")
          ? "The AI artist is taking a brief rest. Showing your studio dimensional rig version for now."
          : `${msg} Showing studio dimensional rig.`
      );
      setState("fallback");
      notifyMediaJob({
        id: `pt_${Date.now()}`,
        type: "portrait",
        title: `${identity.primaryName} (${style} portrait)`,
        status: "fallback",
        progressPhase: "Studio Rig Active",
        progressPercent: 100,
        isFallback: true,
        startedAt: Date.now(),
        completedAt: Date.now(),
      });
    }
  }

  function handleDownload() {
    if (!portraitUrl) return;
    const a = document.createElement("a");
    a.href = portraitUrl;
    a.download = `${identity.primaryName || "companion"}_portrait_${style}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  }

  function handleShare() {
    if (onOpenShareModal) {
      onOpenShareModal();
    } else {
      const shareUrl = buildShareUrl(identity);
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(shareUrl).catch(() => {});
      }
    }
  }

  return (
    <div className="bg-surface border border-edge rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-ink flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-accent-ink" />
            AI Portrait Mode
          </h2>
          <p className="text-xs text-ink-muted">
            Render {identity.primaryName}&apos;s current configuration into a high-end AI portrait on demand with instant caching.
          </p>
        </div>
        <div className="text-[11px] font-mono-tabular text-ink-muted">
          Free daily: {rateLimitStatus.remaining}/{FREE_PORTRAIT_DAILY_LIMIT} left
        </div>
      </div>

      {/* Style Selector Tabs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {PORTRAIT_STYLES.map((s) => {
          const active = style === s.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={state === "generating"}
              onClick={() => setStyle(s.id)}
              className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                active
                  ? "bg-accent text-accent-fg border-accent"
                  : "bg-surface-alt text-ink border-edge hover:border-edge-strong disabled:opacity-50"
              }`}
            >
              <div className="text-xs font-semibold">{s.label}</div>
              <div className="text-[10px] opacity-80 truncate mt-0.5">{s.tagline}</div>
            </button>
          );
        })}
      </div>

      {/* 1. IDLE STATE */}
      {state === "idle" && (
        <div className="p-4 rounded-xl bg-surface-alt border border-edge space-y-3 text-center">
          <p className="text-xs text-ink-secondary">
            Ready to paint {identity.primaryName} in <span className="font-semibold text-ink">{style}</span> style. Instant cache enabled.
          </p>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={!rateLimitStatus.allowed}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 text-xs font-semibold text-accent-fg bg-accent rounded-xl hover:bg-accent-hover transition-colors disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            Generate AI Portrait
          </button>
        </div>
      )}

      {/* 2. OPTIMISTIC RESTAURANT LOADING STATE */}
      {state === "generating" && (
        <div className="p-5 rounded-2xl bg-surface-alt border border-edge space-y-4">
          {/* Optimistic Avatar Silhouette Preview */}
          <div className="relative rounded-xl overflow-hidden border border-edge bg-black/40 aspect-[3/4] max-w-xs mx-auto shadow-inner flex items-center justify-center">
            <div className="w-full h-full scale-105 filter blur-xs opacity-60">
              <LiveRigSvg
                identity={identity}
                gesture="warm_nod"
                speechEnergy={0}
                speechViseme="closed"
                isSpeaking={false}
                rigConfig={{ autoBlink: true, breathing: true, lipSync: false, gazeTracking: false }}
                framing="headshot"
                compact
              />
            </div>
            <div className="absolute inset-0 bg-radial from-transparent to-black/60 pointer-events-none" />
            <div className="absolute inset-x-4 bottom-4 p-3 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 text-white space-y-2">
              <div className="flex items-center justify-between text-xs font-semibold">
                <span>{currentPhase.title}</span>
                <span className="font-mono-tabular text-accent-ink">{currentPhase.percent}%</span>
              </div>
              <p className="text-[11px] text-white/80 leading-snug">{currentPhase.detail}</p>
              <div className="w-full bg-white/20 h-1.5 rounded-full overflow-hidden">
                <div
                  className="bg-accent h-full transition-all duration-500 ease-out"
                  style={{ width: `${currentPhase.percent}%` }}
                />
              </div>
            </div>
          </div>
          <p className="text-center text-[11px] text-ink-muted">
            Generating in the background. You can continue chatting or exploring while the studio renders.
          </p>
        </div>
      )}

      {/* 3. GRACEFUL FALLBACK STATE (WHEN GOOGLE IS BUSY OR 503) */}
      {state === "fallback" && (
        <div className="p-4 rounded-2xl bg-surface-alt border border-edge space-y-4">
          <div className="flex items-center gap-2 p-2.5 rounded-xl bg-accent-soft border border-edge text-xs text-ink">
            <ShieldCheck className="w-4 h-4 text-accent-ink shrink-0" />
            <span className="leading-snug">{errorMessage}</span>
          </div>

          <div className="relative rounded-2xl overflow-hidden border border-edge bg-surface aspect-[3/4] max-w-sm mx-auto shadow-md">
            <LiveRigSvg
              identity={identity}
              gesture="warm_nod"
              speechEnergy={0}
              speechViseme="closed"
              isSpeaking={false}
              rigConfig={{ autoBlink: true, breathing: true, lipSync: false, gazeTracking: true }}
              framing="half_body"
              compact={false}
            />
            <div className="absolute bottom-3 left-3 right-3 py-1.5 px-3 rounded-lg bg-black/70 backdrop-blur-md text-white text-[11px] font-medium flex items-center justify-between">
              <span>{identity.primaryName} · Dimensional Studio Rig</span>
              <span className="text-accent-ink">Studio Master</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-accent-fg bg-accent rounded-xl hover:bg-accent-hover transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Try AI Render Again
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-ink bg-surface border border-edge rounded-xl hover:border-edge-strong transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Studio Rig
            </button>
          </div>
        </div>
      )}

      {/* 4. ERROR STATE */}
      {state === "error" && (
        <div className="p-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 space-y-3 text-center">
          <div className="flex items-center justify-center gap-2 text-xs text-red-800 dark:text-red-200 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMessage || "Generation failed."}</span>
          </div>
          <button
            type="button"
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-red-600 text-white rounded-lg hover:bg-red-700 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Try Again
          </button>
        </div>
      )}

      {/* 5. SUCCESS / DONE STATE */}
      {state === "done" && portraitUrl && (
        <div className="space-y-3">
          <div className="relative rounded-2xl overflow-hidden border border-edge bg-black/40 aspect-[3/4] max-w-sm mx-auto shadow-lg">
            <img
              src={portraitUrl}
              alt={`${identity.primaryName} AI portrait`}
              className="w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute top-3 right-3 px-2 py-0.5 rounded-md bg-black/60 backdrop-blur-md text-[10px] text-emerald-300 font-mono-tabular border border-emerald-500/30">
              Cached (0s)
            </div>
            <div className="absolute bottom-3 left-3 right-3 py-1.5 px-3 rounded-lg bg-black/70 backdrop-blur-md text-white text-[11px] font-medium flex items-center justify-between">
              <span>{identity.primaryName} · {style}</span>
              <span className="opacity-75">AI Masterpiece</span>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-accent-fg bg-accent rounded-xl hover:bg-accent-hover transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={handleShare}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-ink bg-surface-alt border border-edge rounded-xl hover:border-edge-strong transition-colors cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5" />
              Share Link
            </button>
            <button
              type="button"
              onClick={handleGenerate}
              className="inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium text-ink bg-surface-alt border border-edge rounded-xl hover:border-edge-strong transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Regenerate
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
