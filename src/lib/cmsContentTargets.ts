import type { PageIdentity } from "@/lib/optimizely/cmsContent";

// Edge-safe. Mirrors cmsVariations.ts: middleware cannot reach Graph or the Data Cache,
// so it reads the pages FX flags target over HTTP via /api/cms-content-targets.

const TTL_MS = 30_000;

let cache: { at: number; urls: Record<string, PageIdentity> } | null = null;

export async function loadContentTargetUrls(origin: string): Promise<Record<string, PageIdentity>> {
  if (cache && Date.now() - cache.at < TTL_MS) return cache.urls;
  try {
    const res = await fetch(`${origin}/api/cms-content-targets`, {
      headers: { "x-mw-cms-content-targets": "1" },
      signal: AbortSignal.timeout(2000),
    });
    if (!res.ok) return cache?.urls ?? {};
    const body = (await res.json()) as { urls?: Record<string, PageIdentity> };
    cache = { at: Date.now(), urls: body.urls ?? {} };
    return cache.urls;
  } catch {
    // Never fail a request over this. An unknown page applies no content-targeted flag,
    // which degrades to the original page rather than to an error.
    return cache?.urls ?? {};
  }
}
