// Which CMS page a Feature Experimentation flag changes. A flag names its page by
// content key in the `cms_key` variable, so a renamed URL, a language prefix or a
// trailing slash cannot move it, and two flags can only meet on a page by naming it.
// Dependency-free: middleware, the catch-all page, the API route and the Mark tools
// all import it.
//
// The value is a comma-separated list of `key[:locale]` entries:
//   - key    the item's content key (dashes and case are ignored)
//   - locale only that language version; absent means every language. A CMS variation
//            exists on one language version, so a test names its language.
// A content key is taken to name one page. Where the same key exists on several CMS
// instances (our seed scripts reuse keys, so the Savings Offer page is 67149c0f... on
// five), the flag runs on that page on every site, which is what we want.
// The FX Experiments CMS extension writes one entry: `<key>:<locale>`.

export const CMS_FLAG_VARIABLE = "cms_flag";
export const CMS_KEY_VARIABLE = "cms_key";

export interface ContentTarget {
  key: string;
  locale: string | null;
}

/** The page a request resolves to: what a content target is matched against. */
export interface PageIdentity {
  key: string;
  locale: string;
}

const CONTENT_KEY_RE = /^[0-9a-f]{32}$/;

export function normalizeContentKey(key: string): string {
  return key.trim().toLowerCase().replace(/-/g, "");
}

/** Parses a cms_key value. Entries that aren't a content key are dropped. */
export function parseContentTargets(value: unknown): ContentTarget[] {
  if (typeof value !== "string") return [];
  return value.split(",").flatMap((raw) => {
    const [key = "", locale = ""] = raw.trim().split(":");
    const normalized = normalizeContentKey(key);
    if (!CONTENT_KEY_RE.test(normalized)) return [];
    return [{ key: normalized, locale: locale.trim() || null }];
  });
}

export function targetsPage(targets: ContentTarget[], page: PageIdentity): boolean {
  return targets.some(
    (target) =>
      target.key === page.key && (!target.locale || target.locale.toLowerCase() === page.locale.toLowerCase())
  );
}

/**
 * Whether a CMS flag's decision applies to this request. `page` is what the request
 * resolves to, or null when that isn't known. A flag applies only on a page its
 * cms_key names; a flag with no target applies nowhere.
 */
export function decisionApplies(variables: Record<string, unknown> | undefined, page: PageIdentity | null): boolean {
  const targets = parseContentTargets(variables?.[CMS_KEY_VARIABLE]);
  return page !== null && targetsPage(targets, page);
}

/** The first of a request's candidate Graph URLs that one of the known pages has. */
export function resolvePage(candidates: string[], urls: Record<string, PageIdentity>): PageIdentity | null {
  for (const url of candidates) {
    const page = urls[url];
    if (page) return page;
  }
  return null;
}

interface DatafileVariables {
  featureFlags?: Array<{ variables?: Array<{ id: string; key: string; defaultValue?: string }> }>;
  experiments?: DatafileRule[];
  groups?: Array<{ experiments?: DatafileRule[] }>;
  rollouts?: Array<{ experiments?: DatafileRule[] }>;
}

interface DatafileRule {
  variations?: Array<{ variables?: Array<{ id: string; value: string }> }>;
}

/** Every content key any flag targets, as a default or per variation. Sorted, so it can key a cache. */
export function contentKeysInDatafile(datafile: string): string[] {
  try {
    const df = JSON.parse(datafile) as DatafileVariables;
    const values: string[] = [];
    const ids = new Set<string>();
    for (const flag of df.featureFlags ?? []) {
      for (const variable of flag.variables ?? []) {
        if (variable.key !== CMS_KEY_VARIABLE) continue;
        ids.add(variable.id);
        if (variable.defaultValue) values.push(variable.defaultValue);
      }
    }
    const rules = [
      ...(df.experiments ?? []),
      ...(df.groups ?? []).flatMap((group) => group.experiments ?? []),
      ...(df.rollouts ?? []).flatMap((rollout) => rollout.experiments ?? []),
    ];
    for (const rule of rules) {
      for (const variation of rule.variations ?? []) {
        for (const variable of variation.variables ?? []) {
          if (ids.has(variable.id)) values.push(variable.value);
        }
      }
    }
    return [...new Set(values.flatMap((value) => parseContentTargets(value).map((target) => target.key)))].sort();
  } catch {
    return [];
  }
}
