import type { BackgroundSpec, CompanionIdentity, MusicSpec } from "../types/kith";
import { BACKGROUND_PRESETS, DEFAULT_BACKGROUND_SPEC, DEFAULT_MUSIC_SPEC, MUSIC_PRESETS } from "../types/kith";

export type MediaType = "portrait" | "music" | "scene" | "art";

export interface BackgroundMediaJob {
  id: string;
  type: MediaType;
  title: string;
  status: "pending" | "processing" | "completed" | "fallback" | "failed";
  progressPhase: string;
  progressPercent: number;
  result?: any;
  message?: string;
  isFallback?: boolean;
  startedAt: number;
  completedAt?: number;
}

// ----------------------------------------------------
// 1. FAST PERSISTENT HASHING & CACHE
// ----------------------------------------------------

function hashString(str: string): string {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash |= 0;
  }
  return Math.abs(hash).toString(36);
}

// Music Cache
export function getMusicCacheKey(prompt: string, archetype = "classic_scholar"): string {
  const norm = prompt.trim().toLowerCase().replace(/\s+/g, " ");
  return `aip_music_${archetype}_${hashString(norm)}`;
}

export function getCachedMusic(prompt: string, archetype?: string): MusicSpec | null {
  if (typeof window === "undefined") return null;
  try {
    const key = getMusicCacheKey(prompt, archetype);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as MusicSpec;
  } catch {
    return null;
  }
}

export function setCachedMusic(prompt: string, archetype: string, spec: MusicSpec): void {
  if (typeof window === "undefined") return;
  try {
    const key = getMusicCacheKey(prompt, archetype);
    window.localStorage.setItem(key, JSON.stringify(spec));
  } catch {
    // ignore quota errors
  }
}

// Scene / Background Cache
export function getSceneCacheKey(prompt: string, archetype = "classic_scholar"): string {
  const norm = prompt.trim().toLowerCase().replace(/\s+/g, " ");
  return `aip_scene_${archetype}_${hashString(norm)}`;
}

export function getCachedScene(prompt: string, archetype?: string): BackgroundSpec | null {
  if (typeof window === "undefined") return null;
  try {
    const key = getSceneCacheKey(prompt, archetype);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as BackgroundSpec;
  } catch {
    return null;
  }
}

export function setCachedScene(prompt: string, archetype: string, spec: BackgroundSpec): void {
  if (typeof window === "undefined") return;
  try {
    const key = getSceneCacheKey(prompt, archetype);
    window.localStorage.setItem(key, JSON.stringify(spec));
  } catch {
    // ignore
  }
}

// Art Illustration Cache
export function getArtCacheKey(prompt: string, mood = "reflective", archetype = "classic_scholar"): string {
  const norm = `${prompt.trim().toLowerCase()}_${mood}_${archetype}`;
  return `aip_art_${hashString(norm)}`;
}

export function getCachedArt(prompt: string, mood?: string, archetype?: string): { title: string; caption: string; svgMarkup: string } | null {
  if (typeof window === "undefined") return null;
  try {
    const key = getArtCacheKey(prompt, mood, archetype);
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function setCachedArt(prompt: string, mood: string, archetype: string, data: { title: string; caption: string; svgMarkup: string }): void {
  if (typeof window === "undefined") return;
  try {
    const key = getArtCacheKey(prompt, mood, archetype);
    window.localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore
  }
}

// ----------------------------------------------------
// 2. RESTAURANT-STYLE PROGRESSIVE PHASE HOOKS
// ----------------------------------------------------

export interface ProgressPhase {
  title: string;
  detail: string;
  percent: number;
}

export function getPortraitPhase(elapsedSeconds: number): ProgressPhase {
  if (elapsedSeconds < 3) {
    return {
      title: "Warming up the studio...",
      detail: "Preparing digital canvas, posture, and lighting geometry.",
      percent: Math.min(28, Math.round((elapsedSeconds / 3) * 28)),
    };
  }
  if (elapsedSeconds < 7) {
    return {
      title: "Sculpting facial geometry & style...",
      detail: "Blending archetype brushwork, eyes, and hair styling.",
      percent: Math.min(65, Math.round(28 + ((elapsedSeconds - 3) / 4) * 37)),
    };
  }
  if (elapsedSeconds < 12) {
    return {
      title: "Applying final studio lighting...",
      detail: "Balancing rim light, specular catchlights, and depth.",
      percent: Math.min(92, Math.round(65 + ((elapsedSeconds - 7) / 5) * 27)),
    };
  }
  return {
    title: "Applying museum varnish...",
    detail: "Waking server GPU for high-resolution render.",
    percent: 96,
  };
}

export function getMusicPhase(elapsedSeconds: number): ProgressPhase {
  if (elapsedSeconds < 2.5) {
    return {
      title: "Arranging harmonic chord progressions...",
      detail: "Setting musical scale, root frequency, and tempo.",
      percent: Math.min(32, Math.round((elapsedSeconds / 2.5) * 32)),
    };
  }
  if (elapsedSeconds < 5.5) {
    return {
      title: "Composing melodic tracks & bassline...",
      detail: "Layering lead acoustic instruments and rhythm pulse.",
      percent: Math.min(74, Math.round(32 + ((elapsedSeconds - 2.5) / 3) * 42)),
    };
  }
  return {
    title: "Mixing audio dynamics & stereo balance...",
    detail: "Fine-tuning acoustic timbre and seamless loop points.",
    percent: 94,
  };
}

export function getScenePhase(elapsedSeconds: number): ProgressPhase {
  if (elapsedSeconds < 2.5) {
    return {
      title: "Surveying architectural horizon...",
      detail: "Establishing perspective, 3D prop coordinates, and skybox.",
      percent: Math.min(35, Math.round((elapsedSeconds / 2.5) * 35)),
    };
  }
  if (elapsedSeconds < 5.5) {
    return {
      title: "Calculating key & rim light vectors...",
      detail: "Simulating atmospheric fog, color temperature, and shadows.",
      percent: Math.min(75, Math.round(35 + ((elapsedSeconds - 2.5) / 3) * 40)),
    };
  }
  return {
    title: "Rendering atmospheric particles & depth...",
    detail: "Adding motes, ambient motion, and cinematic contrast.",
    percent: 92,
  };
}

// ----------------------------------------------------
// 3. GRACEFUL FALLBACKS (WHEN SERVERS ARE SWAMPED / 503)
// ----------------------------------------------------

export function getFallbackMusic(archetype: string, prompt?: string): { spec: MusicSpec; message: string } {
  const map: Record<string, keyof typeof MUSIC_PRESETS> = {
    classic_scholar: "classic",
    goth_academia: "electronic",
    sporty_vanguard: "pop",
    arcane_fantasy: "instrumental",
    retro_analog: "country",
  };
  const presetKey = map[archetype] || "instrumental";
  const preset = MUSIC_PRESETS[presetKey] || DEFAULT_MUSIC_SPEC;
  return {
    spec: {
      ...preset,
      title: `${preset.title} (Studio Arrangement)`,
      description: `Studio composed arrangement for ${prompt || archetype}.`,
    },
    message: "The composer is taking a brief break. Loaded a studio arrangement while you work.",
  };
}

export function getFallbackScene(archetype: string, prompt?: string): { spec: BackgroundSpec; message: string } {
  const map: Record<string, keyof typeof BACKGROUND_PRESETS> = {
    classic_scholar: "library_study",
    goth_academia: "rainy_bookshop",
    sporty_vanguard: "city_skyline",
    arcane_fantasy: "observatory",
    retro_analog: "vinyl_lounge",
  };
  const presetKey = map[archetype] || "studio_plinth";
  const preset = BACKGROUND_PRESETS[presetKey] || DEFAULT_BACKGROUND_SPEC;
  return {
    spec: {
      ...preset,
      title: `${preset.title} (Studio Set)`,
      description: prompt ? `Studio setting for: "${prompt}"` : preset.description,
    },
    message: "The atmosphere generator is catching its breath. Applied the matching studio set for now.",
  };
}

// ----------------------------------------------------
// 4. GLOBAL BACKGROUND MEDIA NOTIFICATION BUS
// ----------------------------------------------------

type MediaNotificationListener = (job: BackgroundMediaJob) => void;
const listeners = new Set<MediaNotificationListener>();
let activeJob: BackgroundMediaJob | null = null;

export function notifyMediaJob(job: BackgroundMediaJob): void {
  activeJob = job;
  listeners.forEach((fn) => fn(job));
}

export function subscribeMediaJobs(fn: MediaNotificationListener): () => void {
  listeners.add(fn);
  if (activeJob) fn(activeJob);
  return () => {
    listeners.delete(fn);
  };
}

export function clearActiveMediaJob(): void {
  activeJob = null;
}
