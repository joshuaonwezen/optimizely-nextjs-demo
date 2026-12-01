// The `__v_<flagKey>--<variationKey>` URL segments middleware appends so every FX
// bucket gets its own ISR cache key. Dependency-free: imported by middleware and
// by the catch-all page, so the page doesn't pull the middleware module (and the
// FX SDK it imports) into its bundle.

export const VARIATION_MARKER = "__v_";
export const FLAG_VAR_SEP = "--";

// The FX variation that serves a CMS experiment's ORIGINAL page. No CMS variation carries
// the name, so Graph answers with the base item, and the catch-all fires the FX impression
// for it anyway - otherwise the baseline arm records no visitors and the experiment has
// nothing to compare against. Flags created by the FX Experiments CMS extension
// (fx-experiments-cms-extension) always include it; savings_offer uses it too.
export const CONTROL_VARIATION_KEY = "control";

export interface FlagVariation {
  flagKey: string;
  variationKey: string;
}

export function isVariationSegment(segment: string): boolean {
  return segment.startsWith(VARIATION_MARKER);
}

/** Parses one path segment; null when it isn't a well-formed variation segment. */
export function parseVariationSegment(segment: string): FlagVariation | null {
  if (!isVariationSegment(segment)) return null;
  const [flagKey, variationKey, ...rest] = segment.slice(VARIATION_MARKER.length).split(FLAG_VAR_SEP);
  return flagKey && variationKey && rest.length === 0 ? { flagKey, variationKey } : null;
}

export function formatVariationSegment({ flagKey, variationKey }: FlagVariation): string {
  return `${VARIATION_MARKER}${flagKey}${FLAG_VAR_SEP}${variationKey}`;
}

/**
 * The same path with any variation segments removed - the page's stable identity.
 *
 * A variation route is the SAME page as its clean path, so anything that treats a
 * pathname change as a new pageview has to compare these instead. Without it the WX
 * soft-nav swap looks like a navigation: measured, it made AutoTracker reset its
 * dedupe set and re-fire feature_viewed, and made FxBucketingEvent remount and fire
 * a second FX impression for every flag the page had already reported.
 */
export function cleanPathname(pathname: string | null | undefined): string {
  if (!pathname) return "/";
  const kept = pathname.split("/").filter((segment) => !isVariationSegment(segment));
  return kept.join("/") || "/";
}

// Legacy: before cms_content (see cmsContent.ts), a CMS experiment declared which
// route(s) its variation targets via the `cms_route` variation variable in FX. Flags
// without a content target still use it. `pathname` is the clean request path
// (middleware runs before any __v_ rewrite). Matching rules per comma-entry:
//   - "/*"            → matches every route
//   - "/products/*"   → prefix match (also matches "/products" exactly)
//   - "/product-x"    → exact match
//   - "/"             → root only
// An absent/empty cms_route matches all routes here; decisionApplies() no longer
// calls it with one, so a flag with no target applies nowhere.
// Here rather than in middleware so the Mark tools can ask the same question
// without importing the middleware module.
export function routeMatches(pathname: string, cmsRoute?: string): boolean {
  if (!cmsRoute || !cmsRoute.trim()) return true;
  const path = pathname.replace(/\/$/, "") || "/";
  return cmsRoute.split(",").some((raw) => {
    const entry = raw.trim();
    if (!entry) return false;
    if (entry === "/*") return true;
    if (entry.endsWith("/*")) {
      const prefix = entry.slice(0, -2).replace(/\/$/, "") || "/";
      return path === prefix || path.startsWith(prefix + "/");
    }
    return path === (entry.replace(/\/$/, "") || "/");
  });
}

interface DatafileVariations {
  featureFlags?: Array<{ key: string; experimentIds?: string[]; rolloutId?: string }>;
  experiments?: Array<{ id: string; variations?: Array<{ key: string }> }>;
  groups?: Array<{ experiments?: Array<{ id: string; variations?: Array<{ key: string }> }> }>;
  rollouts?: Array<{ id: string; experiments?: Array<{ variations?: Array<{ key: string }> }> }>;
}

let indexedDatafile: string | null = null;
let variationIndex = new Map<string, Set<string>>();

// flagKey -> every variation key the flag can serve (experiments, mutex groups and
// the rollout). Memoized on the datafile text, which only changes on a new revision.
function flagVariationIndex(datafile: string): Map<string, Set<string>> {
  if (datafile === indexedDatafile) return variationIndex;

  const index = new Map<string, Set<string>>();
  try {
    const df = JSON.parse(datafile) as DatafileVariations;
    const experiments = new Map(
      [...(df.experiments ?? []), ...(df.groups ?? []).flatMap((g) => g.experiments ?? [])].map((e) => [e.id, e])
    );
    const rollouts = new Map((df.rollouts ?? []).map((r) => [r.id, r]));

    for (const flag of df.featureFlags ?? []) {
      const keys = new Set<string>();
      for (const id of flag.experimentIds ?? []) {
        experiments.get(id)?.variations?.forEach((v) => keys.add(v.key));
      }
      const rollout = flag.rolloutId ? rollouts.get(flag.rolloutId) : undefined;
      rollout?.experiments?.forEach((e) => e.variations?.forEach((v) => keys.add(v.key)));
      index.set(flag.key, keys);
    }
  } catch {
    // Unparseable datafile: an empty index rejects every segment.
  }

  indexedDatafile = datafile;
  variationIndex = index;
  return index;
}

/**
 * True when the datafile defines this flag and the flag can serve this variation.
 *
 * Validates against the FX DATAFILE ONLY, so it is not usable for a Web
 * Experimentation variation - WX experiments do not appear in the FX datafile. Using
 * it for one is how the old cookie bridge came to require a phantom FX flag mirrored
 * for every WX experiment, with no warning when someone forgot: the segment was just
 * silently dropped. WX names are validated against the CMS's own variation names
 * instead; see lib/optimizely/wxVariation.ts and lib/cmsVariations.ts.
 */
export function isKnownVariation(datafile: string, { flagKey, variationKey }: FlagVariation): boolean {
  return flagVariationIndex(datafile).get(flagKey)?.has(variationKey) ?? false;
}
