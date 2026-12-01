/**
 * Creates published language versions (Dutch or Swedish) of the seeded banking content.
 *
 *   npx tsx scripts/seed-localization.ts --localize --locale=sv
 *   npx tsx scripts/seed-localization.ts --localize --locale=sv --collect=strings.txt
 *
 * For every page in this site's tree, and for the site chrome (navigation, footer, settings,
 * banner, FAQs), it:
 *   1. reads the latest published EN version (properties + composition);
 *   2. replaces every string that exactly matches a key in the locale's dictionary
 *      (translations-nl.ts / translations-sv.ts); misses are left untouched, so URLs, icons and
 *      type keys are safe;
 *   3. POSTs a version in the target locale with only the type's localized properties (a shared
 *      one in a non-primary locale is a 400), keeping the EN route segment, and publishes it.
 * Every shared block a translated page references gets a version in the locale too, translated
 * or not: Graph resolves references in the page's own language with no fallback, so a block
 * without one would vanish from the page.
 *
 * Pages come from walking the site's own container tree (not Graph), so another site on the same
 * CMS is never touched. A page with no dictionary hit (one someone made by hand) is left alone.
 * Idempotent: an item that already has a published version in the locale is skipped, except
 * the homepage, which is re-localized every run. `--refresh` also redoes a published version the
 * API wrote that still has English the dictionary now covers. `--collect=<file>` writes every
 * string the dictionary would need and changes nothing.
 */

import fs from "node:fs";
import {
  API_BASE,
  CONTENT_ENDPOINT,
  GRAPH_ENDPOINT,
  SINGLE_KEY,
  getManagementToken,
  apiFetch,
  discoverRootContainer,
  isApprovalRequired,
  SHARED_BLOCK_SUBFOLDERS,
} from "./_shared";
import { NL } from "./translations-nl";
import { SV } from "./translations-sv";

const DICTIONARIES: Record<string, Record<string, string>> = { nl: NL, sv: SV };

function argValue(name: string): string | undefined {
  const arg = process.argv.find((a) => a.startsWith(`--${name}=`));
  return arg?.slice(name.length + 3);
}

const TARGET_LOCALE = argValue("locale") ?? process.env.SEED_LOCALE ?? "nl";
const DICTIONARY = DICTIONARIES[TARGET_LOCALE];
const COLLECT_FILE = argValue("collect");
// --limit=N localizes only the first N discovered items (and what they reference): a trial run.
const LIMIT = Number(argValue("limit") ?? Infinity);
// --refresh also redoes a published version the dictionary has since learned more of.
const REFRESH = process.argv.includes("--refresh");

// Keys whose string values are never visitor-facing prose. They are skipped
// entirely so they neither translate nor pollute the untranslated-string log.
const SKIP_KEYS = new Set([
  "contentType", "nodeType", "layoutType", "id", "key", "locale", "status",
  "routeSegment", "container", "url", "href", "reference", "version",
  "variation", "icon", "linkUrl", "ctaUrl", "ctaLink", "link", "suffix",
  "displayName", "featuredPage", "lastSync", "authorName", "displayTemplate",
  "settings", "categories", "category", "industry", "tags", "publishDate",
  "publishedDate", "flagKey", "variationKey", "email", "phone",
]);

// Item types that never get a language version: media, folders and the content-source data.
const NOT_LOCALIZABLE_BASES = new Set(["_image", "_media", "_video", "_folder"]);

// Site chrome is read by type, not referenced from a page, so it is found through Graph.
const CHROME_TYPES = [
  "Navigation", "NavigationItem", "FaqItemBlock", "FaqContainerBlock", "BranchFinderBlock",
  "ContactFormBlock", "Footer", "SiteSettings", "SiteBanner",
];

let hitCount = 0;
const misses = new Set<string>();
const collected = new Set<string>();

function looksLikeProse(s: string): boolean {
  return (
    s.includes(" ") &&
    s.length > 3 &&
    !s.startsWith("/") &&
    !s.startsWith("http") &&
    !s.startsWith("cms://") &&
    !s.startsWith("<")
  );
}

/** A string that could be visitor-facing text (what --collect lists). */
function looksLikeText(s: string): boolean {
  const t = s.trim();
  return (
    /[A-Za-z]{2}/.test(t) &&
    !/^(\/|https?:|cms:|graph:|mailto:|tel:|#)/.test(t) &&
    !/^[0-9a-f]{32}$/.test(t) &&
    !/^[a-z0-9]+(-[a-z0-9]+)+$/.test(t) &&
    !/^\d{4}-\d{2}-\d{2}T/.test(t)
  );
}

// The dictionary by trimmed key, for copy saved with a stray space on one instance and not another.
const TRIMMED = new Map(Object.entries(DICTIONARY ?? {}).map(([en, tr]) => [en.trim(), tr.trim()]));

function lookup(text: string): string | undefined {
  if (COLLECT_FILE) {
    if (looksLikeText(text)) collected.add(text);
    return undefined;
  }
  if (DICTIONARY[text] !== undefined) return DICTIONARY[text];
  const core = text.trim();
  const hit = core ? TRIMMED.get(core) : undefined;
  return hit === undefined ? undefined : text.replace(core, () => hit);
}

/** Deep-copy `node`, replacing every string that has a dictionary entry. */
function translate(node: unknown): unknown {
  if (typeof node === "string") {
    // Rich-text HTML (single or multi-tag): translate the inner text of each
    // element via the dictionary, leaving tags and structure intact. This localizes
    // TraditionalPage bodies (<p>/<h2>/<h3>/<ul>/<li>/<blockquote>) that are built
    // from dictionary-covered pieces, without needing the whole HTML blob as a key.
    if (node.trimStart().startsWith("<") && node.includes(">")) {
      return node.replace(/>([^<>]+)</g, (full, seg: string) => {
        const lead = seg.match(/^\s*/)![0];
        const tail = seg.match(/\s*$/)![0];
        const core = decodeEntities(seg.trim());
        const hit = core ? lookup(core) : undefined;
        if (hit) { hitCount++; return `>${lead}${encodeEntities(hit)}${tail}<`; }
        if (core && looksLikeProse(core)) misses.add(core);
        return full;
      });
    }
    const direct = lookup(node);
    if (direct) {
      hitCount++;
      return direct;
    }
    if (looksLikeProse(node)) misses.add(node);
    return node;
  }
  if (Array.isArray(node)) return node.map(translate);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      out[k] = SKIP_KEYS.has(k) ? v : translate(v);
    }
    return out;
  }
  return node;
}

const decodeEntities = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&#39;|&#x27;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ");
const encodeEntities = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// The Management API rate-limits bursts (429). Retry with backoff, honouring
// Retry-After when present.
// A request that hangs is abandoned after a minute and retried, as is a dropped connection: one
// stuck request otherwise stalls the whole run.
async function api(path: string, init: RequestInit = {}, base = CONTENT_ENDPOINT): Promise<Response> {
  for (let attempt = 0; ; attempt++) {
    const token = await getManagementToken();
    let res: Response;
    try {
      res = await apiFetch(`${base}${path}`, {
        ...init,
        signal: AbortSignal.timeout(60_000),
        headers: {
          Authorization: `Bearer ${token}`,
          ...(init.body ? { "Content-Type": "application/json" } : {}),
          ...(init.headers ?? {}),
        },
      });
    } catch (err) {
      if (attempt >= 3) throw err;
      await sleep(2000 * (attempt + 1));
      continue;
    }
    if (res.status !== 429 || attempt >= 4) return res;
    const retryAfter = Number(res.headers.get("retry-after"));
    await sleep(Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 2000 * (attempt + 1));
  }
}

async function json<T>(path: string): Promise<T | null> {
  const res = await api(path);
  return res.ok ? ((await res.json()) as T) : null;
}

// Content type → its localized property names and base type, read from the CMS: whether a
// property is localized differs per instance (TraditionalPage.mainContent is on joshCMS only).
const typeCache = new Map<string, { base: string; localized: Set<string> }>();
async function typeInfo(contentType: string) {
  if (!typeCache.has(contentType)) {
    const res = await api(`/v1/contenttypes/${contentType}`, {}, API_BASE);
    const typeRes = res.ok
      ? ((await res.json()) as { baseType?: string; properties?: Record<string, { isLocalized?: boolean }> })
      : null;
    typeCache.set(contentType, {
      base: typeRes?.baseType ?? "",
      localized: new Set(Object.entries(typeRes?.properties ?? {}).filter(([, p]) => p.isLocalized).map(([k]) => k)),
    });
  }
  return typeCache.get(contentType)!;
}

interface Item {
  key: string;
  label: string;
}

let rootKey = "";

/** The pages under the site's root container, walked through the Management API. */
async function walkPages(container: string, depth = 0, out: Item[] = []): Promise<Item[]> {
  if (depth > 8) return out;
  for (let pageIndex = 0; ; pageIndex++) {
    const data = await json<{ items?: Array<{ key: string; contentType?: string; displayName?: string }> }>(
      `/${container}/items?pageSize=100&pageIndex=${pageIndex}`,
    );
    const batch = data?.items ?? [];
    for (const child of batch) {
      const info = child.contentType ? await typeInfo(child.contentType) : null;
      if (!info || !["_page", "_experience"].includes(info.base)) continue;
      out.push({ key: child.key, label: child.displayName ?? child.key });
      await walkPages(child.key, depth + 1, out);
    }
    if (batch.length < 100) break;
  }
  return out;
}

async function discover(): Promise<Item[]> {
  rootKey = await discoverRootContainer();
  const items: Item[] = await walkPages(rootKey);
  // The root itself is the homepage when it is a page (a DynamicExperience start page). It goes
  // last: its composition references blocks every other page has localized by then.
  const rootInfo = await json<{ contentType?: string; displayName?: string }>(`/${rootKey}`);
  if (rootInfo?.contentType && ["_page", "_experience"].includes((await typeInfo(rootInfo.contentType)).base)) {
    items.push({ key: rootKey, label: rootInfo.displayName ?? rootKey });
  }

  const query = `{ ${CHROME_TYPES.map((t) => `${t}(limit: 100) { items { _metadata { key displayName variation } } }`).join(" ")} }`;
  const res = await apiFetch(GRAPH_ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `epi-single ${SINGLE_KEY}` },
    body: JSON.stringify({ query }),
  });
  if (!res.ok) throw new Error(`Graph discovery failed: ${res.status} ${await res.text()}`);
  type Meta = { key?: string; displayName?: string; variation?: string | null };
  const { data } = (await res.json()) as { data?: Record<string, { items?: Array<{ _metadata?: Meta }> }> };
  // Only the chrome the seeds made, which lives in their shared-block subfolders: a CMS can serve
  // other sites (Dylan's on joshCMS), whose navigation Graph returns too.
  const seedFolders = new Set<string>(Object.values(SHARED_BLOCK_SUBFOLDERS).map((f) => f.key));
  for (const group of Object.values(data ?? {})) {
    for (const item of group?.items ?? []) {
      const meta = item._metadata;
      if (!meta?.key || meta.variation) continue;
      const content = await json<{ container?: string }>(`/${meta.key}`);
      if (!seedFolders.has((content?.container ?? "").replace(/-/g, ""))) continue;
      items.unshift({ key: meta.key, label: meta.displayName ?? meta.key });
    }
  }
  const seen = new Set<string>();
  return items.filter((i) => !seen.has(i.key) && seen.add(i.key));
}

/** The keys of every item a version references (shared blocks, authors, linked pages). */
function referencedKeys(node: unknown, out = new Set<string>()): Set<string> {
  if (typeof node === "string") {
    for (const m of node.matchAll(/cms:\/\/content\/([0-9a-f]{32})/g)) out.add(m[1]);
  } else if (Array.isArray(node)) {
    node.forEach((n) => referencedKeys(n, out));
  } else if (node && typeof node === "object") {
    Object.values(node as Record<string, unknown>).forEach((v) => referencedKeys(v, out));
  }
  return out;
}

// Items a version references that no longer exist. The CMS rejects a new version that still
// points at one ("The 'Link' property references content that no longer exists"), and the site
// already renders such a link as no link, so the translated version leaves it out.
const missingKeys = new Set<string>();

function dropDanglingLinks(node: unknown): unknown {
  const dangling = (v: unknown) =>
    typeof v === "string" && missingKeys.has(v.match(/^cms:\/\/content\/([0-9a-f]{32})/)?.[1] ?? "");
  if (Array.isArray(node)) return node.map(dropDanglingLinks);
  if (node && typeof node === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const value = v && typeof v === "object" && "value" in (v as object) ? (v as { value: unknown }).value : v;
      if (dangling(value)) continue;
      out[k] = dropDanglingLinks(v);
    }
    return out;
  }
  return node;
}

type Result = "created" | "exists" | "untranslated" | "failed";

interface Version {
  version?: string;
  status?: string;
  variation?: string | null;
  contentType?: string;
  displayName?: string;
  routeSegment?: string;
  properties?: Record<string, unknown>;
  composition?: unknown;
}

/** The latest published EN base version, or null. */
async function englishVersion(key: string): Promise<Version | null> {
  const list = await json<{ items?: Version[] }>(`/${key}/locales/en?pageSize=20`);
  const versions = list?.items ?? [];
  const base =
    versions.find((v) => !v.variation && v.status === "published") ??
    versions.find((v) => !v.variation) ??
    versions[0];
  if (!base?.version) return null;
  return json<Version>(`/${key}/versions/${base.version}`);
}

/** Whether the dictionary now translates English the published version still has (--refresh). A
 * version a person saved is theirs and is left alone. */
async function translatesFurther(key: string, version: string): Promise<boolean> {
  const current = await json<Version & { lastModifiedBy?: string }>(`/${key}/versions/${version}`);
  if (!current || (current.lastModifiedBy ?? "").includes("@")) return false;
  const now = { properties: current.properties ?? {}, composition: current.composition ?? null };
  const logged = new Set(misses);
  const further = JSON.stringify(translate(now)) !== JSON.stringify(now);
  misses.clear(); // the Swedish copy's own words aren't untranslated English
  logged.forEach((m) => misses.add(m));
  return further;
}

async function localizeItem(item: Item, en: Version, isPage: boolean): Promise<Result> {
  const info = await typeInfo(en.contentType!);
  const isHomepage = item.key === rootKey;
  if (!isHomepage && !COLLECT_FILE) {
    const existing = await json<{ items?: Array<{ version?: string; status?: string }> }>(
      `/${item.key}/locales/${TARGET_LOCALE}?pageSize=10`,
    );
    const versions = existing?.items ?? [];
    if (versions.some((v) => v.status === "published")) {
      const latest = versions[0];
      if (!REFRESH || latest.status !== "published" || !(await translatesFurther(item.key, latest.version!))) return "exists";
    } else if (versions[0]?.version) {
      const draft = versions[0];
      // A draft from an earlier run: publish it, and never pile another draft on top.
      const pubRes = await api(`/${item.key}/versions/${draft.version}:publish`, { method: "POST" });
      if (pubRes.ok) {
        console.log(`  [published] ${item.label} (existing ${TARGET_LOCALE} draft)`);
        return "created";
      }
      console.warn(`  [warn] ${item.label}: its ${TARGET_LOCALE} draft can't be published (${pubRes.status})`);
      return "failed";
    }
  }

  hitCount = 0;
  const localizedProps = Object.fromEntries(
    Object.entries(en.properties ?? {}).filter(([name]) => info.localized.has(name)),
  );
  const properties = dropDanglingLinks(translate(localizedProps)) as Record<string, unknown>;
  const composition = en.composition ? dropDanglingLinks(translate(en.composition)) : undefined;
  if (COLLECT_FILE) return "untranslated";
  if (hitCount === 0 && isPage) return "untranslated";
  // The CMS tree shows the translated name where the dictionary has one ("Credit Cards").
  const displayName = (en.displayName && DICTIONARY[en.displayName]) ?? en.displayName ?? item.label;

  const body: Record<string, unknown> = {
    locale: TARGET_LOCALE,
    displayName,
    ...(en.routeSegment ? { routeSegment: en.routeSegment } : {}),
    ...(Object.keys(properties).length ? { properties } : {}),
    ...(composition ? { composition } : {}),
  };
  const createRes = await api(`/${item.key}/versions`, {
    method: "POST",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify(body),
  });
  const text = await createRes.text();
  if (!createRes.ok) {
    if (text.includes("must be enabled")) {
      console.error(`\n  [ERROR] The '${TARGET_LOCALE}' locale is not enabled on this CMS instance (Settings > Languages).`);
      process.exit(1);
    }
    console.warn(`  [warn] ${item.label}: POST ${TARGET_LOCALE} version ${createRes.status} ${text.slice(0, 200)}`);
    return "failed";
  }

  let version: string | undefined;
  try { version = (JSON.parse(text) as { version?: string }).version; } catch { /* empty body */ }
  // The new draft can lag in the locale listing, so retry the lookup before giving up.
  for (let attempt = 0; !version && attempt < 6; attempt++) {
    await sleep(700);
    const lookupRes = await json<{ items?: Array<{ version?: string }> }>(`/${item.key}/locales/${TARGET_LOCALE}?pageSize=1`);
    version = lookupRes?.items?.[0]?.version;
  }
  if (!version) {
    console.warn(`  [warn] ${item.label}: created a ${TARGET_LOCALE} version but could not find it to publish`);
    return "failed";
  }
  const pubRes = await api(`/${item.key}/versions/${version}:publish`, { method: "POST" });
  if (!pubRes.ok) {
    const pubText = await pubRes.text();
    if (isApprovalRequired(pubRes.status, pubText)) {
      console.warn(`  [skipped-publish] ${item.label} - approval workflow; left as draft`);
      return "created";
    }
    console.warn(`  [warn] ${item.label}: publish ${pubRes.status} ${pubText.slice(0, 200)}`);
    return "failed";
  }
  console.log(`  [localized] ${item.label} (${hitCount} strings)`);
  return "created";
}

/** Localization is opt-in: only runs with --localize (or SEED_LOCALIZE truthy). */
function localizationEnabled(): boolean {
  return Boolean(COLLECT_FILE) || process.argv.includes("--localize") || /^(1|true|yes)$/i.test(process.env.SEED_LOCALIZE ?? "");
}

async function main() {
  if (!localizationEnabled()) {
    console.log(
      "seed-localization skipped - localization is opt-in.\n" +
      "  Enable it with:  SEED_LOCALIZE=1 npx tsx scripts/seed-localization.ts\n" +
      "  or pass --localize, or tick 'Localize content' in the /demo/management-api seed tool."
    );
    return;
  }
  if (!DICTIONARY) throw new Error(`No dictionary for locale '${TARGET_LOCALE}' (known: ${Object.keys(DICTIONARIES).join(", ")})`);

  console.log(`=== ${TARGET_LOCALE} localization${COLLECT_FILE ? " (collecting strings only)" : ""} ===\n`);
  console.log("--- Discovering the site's pages and chrome ---");
  const items = await discover();
  console.log(`  found ${items.length} items\n`);

  // Each item's references go first, so a page is published in the locale only after the blocks
  // it shows are. The homepage is the walk's last item.
  const tally: Record<Result, number> = { created: 0, exists: 0, untranslated: 0, failed: 0 };
  const done = new Set<string>();
  async function localizeTree(item: Item): Promise<void> {
    if (done.has(item.key)) return;
    done.add(item.key);
    try {
      const meta = await json<{ contentType?: string; displayName?: string }>(`/${item.key}`);
      if (!meta?.contentType) {
        missingKeys.add(item.key); // deleted, or not content (a taxonomy term, an external item)
        return;
      }
      const info = await typeInfo(meta.contentType);
      if (NOT_LOCALIZABLE_BASES.has(info.base) || !info.base) return;
      const en = await englishVersion(item.key);
      if (!en) {
        tally.failed++;
        console.warn(`  [warn] ${item.label}: no EN version found`);
        return;
      }
      en.contentType ??= meta.contentType;
      // Not live in English (only drafts): the CMS won't publish another language before it is.
      if (en.status !== "published") {
        tally.untranslated++;
        return;
      }
      // A page the dictionary knows nothing of is someone's own: leave it and what it references.
      const isPage = ["_page", "_experience"].includes(info.base);
      if (isPage && !COLLECT_FILE) {
        hitCount = 0;
        translate([Object.fromEntries(Object.entries(en.properties ?? {}).filter(([n]) => info.localized.has(n))), en.composition]);
        if (hitCount === 0) {
          tally.untranslated++;
          return;
        }
      }
      for (const ref of referencedKeys([en.properties, en.composition])) await localizeTree({ key: ref, label: ref });
      const label = item.label === item.key ? (en.displayName ?? meta.displayName ?? item.key) : item.label;
      tally[await localizeItem({ ...item, label }, en, isPage)]++;
    } catch (err) {
      tally.failed++;
      console.warn(`  [warn] ${item.label}: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.log(`--- Creating ${TARGET_LOCALE} versions ---`);
  for (const item of items.slice(0, LIMIT)) await localizeTree(item);

  if (COLLECT_FILE) {
    fs.writeFileSync(COLLECT_FILE, [...collected].sort().join("\n") + "\n");
    console.log(`\n=== Collected ${collected.size} strings into ${COLLECT_FILE} ===`);
    return;
  }

  console.log(
    `\n=== Done: ${tally.created} localized, ${tally.exists} already had ${TARGET_LOCALE} or can't have one, ` +
    `${tally.untranslated} pages skipped (no dictionary hits), ${tally.failed} failed ===`
  );
  if (misses.size > 0) {
    console.log(`\nUntranslated prose strings (add to scripts/translations-${TARGET_LOCALE}.ts):`);
    for (const s of [...misses].slice(0, 40)) console.log(`  - ${s.slice(0, 120)}`);
    if (misses.size > 40) console.log(`  ...and ${misses.size - 40} more`);
  }
  console.log(`\nWait ~60s for Graph to index, then visit /${TARGET_LOCALE}/ to verify.`);
}

main().catch((err) => {
  console.error("\nFatal error:", err);
  process.exit(1);
});
