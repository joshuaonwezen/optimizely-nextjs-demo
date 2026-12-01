/**
 * Seeds the wider page tree from scripts/page-tree-data.ts: about eighty TraditionalPages and
 * Articles one to four levels below the sections, hung under the Mosey pages that already exist.
 *
 * Every key is a stableKey() derivation, so a re-run skips what exists (createContent treats the
 * 409 as done) and every instance gets the same keys. Run it after seed-content and seed-modeling,
 * and run seed-nav after it so the new hubs get their nav entries.
 *
 * A TraditionalPage parent lists its children ("In this section") at the end of its body, which
 * is localized on every instance, so the list is translated with the page.
 *
 * Run: npx tsx scripts/seed-page-tree.ts
 */

import {
  CONTENT_ENDPOINT,
  apiFetch,
  createContent,
  discoverRootContainer,
  getManagementToken,
  patchPublishedPageProperties,
  stableKey,
} from "./_shared";
import { PAGE_TREE, PAGE_TREE_LABELS, isCatalogId, treeKey, type TreePage } from "./page-tree-data";
import { termsForUrl } from "./taxonomy-tree";
import { listAllTerms, termUri } from "./_taxonomy";

// seed-content's shared call to action, which every product page ends with.
const SHARED_CTA_KEY = "fbca0000000000000000000000000002";
const AUTHOR_KEYS = {
  evieMarsh: stableKey("mb-model", "author:evieMarsh"),
  jordanReid: stableKey("mb-model", "author:jordanReid"),
  priyaShah: stableKey("mb-model", "author:priyaShah"),
};
// Where a parent's child list starts in its body; everything after it is the seed's.
const CHILD_LIST_MARKER = `<h2>${PAGE_TREE_LABELS.inThisSection}</h2>`;

interface ExistingPage {
  key: string;
  contentType: string;
  /** The path the instance really serves the page at, which the child lists link to. */
  url: string;
}

// Instances where the CMS made the section segments from their names (route-segment drift) serve
// /personal-banking/ for /personal/. The catalog and the lookups use the canonical paths.
const SECTION_ALIASES: Record<string, string> = {
  "personal-banking": "personal",
  "about-mosey": "about",
  "help--support": "help",
};

/** The canonical form of a walked path: no /en/ prefix (joshCMS) and canonical section names. */
function canonical(path: string): string {
  const bare = path.startsWith("/en/") ? path.slice(3) : path;
  const [, first, ...rest] = bare.split("/");
  return first ? `/${SECTION_ALIASES[first] ?? first}/${rest.join("/")}` : bare;
}

async function cms(path: string): Promise<{ ok: boolean; body: unknown }> {
  const token = await getManagementToken();
  const res = await apiFetch(`${CONTENT_ENDPOINT}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  return { ok: res.ok, body: res.ok ? await res.json() : null };
}

/** Path ("/personal/savings/") → key and type, walked through the Management API like seed-nav,
 * so pages are found the moment they are published and the URL shape of the instance's Graph
 * index (bare or /en/) doesn't matter. */
async function walkPages(container: string, path = "/", depth = 0, out = new Map<string, ExistingPage>()) {
  if (depth > 5) return out;
  const { ok, body } = await cms(`/${container}/items?pageSize=100`);
  if (!ok) return out;
  for (const item of (body as { items?: Array<{ key: string; contentType?: string }> }).items ?? []) {
    const contentType = item.contentType ?? "";
    if (!["TraditionalPage", "DynamicExperience", "ArticlePage"].includes(contentType)) continue;
    const { ok: lok, body: lbody } = await cms(`/${item.key}/locales/en?pageSize=1`);
    const segment = lok ? ((lbody as { items?: Array<{ routeSegment?: string }> }).items?.[0]?.routeSegment ?? "") : "";
    if (!segment) continue;
    const childPath = `${path}${segment}/`;
    const key = canonical(childPath);
    if (!out.has(key)) out.set(key, { key: item.key, contentType, url: childPath });
    if (contentType !== "ArticlePage") await walkPages(item.key, childPath, depth + 1, out);
  }
  return out;
}

const html = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

function bodyHtml(page: TreePage): string {
  if (page.kind === "product") {
    return `<h2>${PAGE_TREE_LABELS.keyFeatures}</h2>\n` +
      page.sections.map(([t, d]) => `<h3>${html(t)}</h3>\n<p>${html(d)}</p>`).join("\n");
  }
  return page.sections.map(([t, d]) => `<h2>${html(t)}</h2>\n<p>${html(d)}</p>`).join("\n");
}

// Author blocks seed-modeling made; an instance without one gets articles without an author (a
// reference to a missing item is a 400).
const authorsFound = new Set<string>();

function pageProperties(page: TreePage, withCta: boolean): Record<string, unknown> {
  const seo = { metaTitle: `${page.name} | Mosey Bank`, metaDescription: page.intro };
  if (page.kind === "article") {
    return {
      ...seo,
      title: page.name,
      summary: page.intro,
      body: { html: bodyHtml(page) },
      ...(page.author && authorsFound.has(AUTHOR_KEYS[page.author]) ? { author: `cms://content/${AUTHOR_KEYS[page.author]}` } : {}),
      publishDate: page.publishDate,
      category: page.category,
      tags: [page.category],
    };
  }
  return {
    ...seo,
    heading: page.name,
    subheading: page.intro,
    body: { html: bodyHtml(page) },
    ...(withCta ? { mainContent: [{ reference: `cms://content/${SHARED_CTA_KEY}` }] } : {}),
  };
}

/** Every page here ends with the shared call to action, whose link seed-content set to the
 * Current Account page's key at the time. Where that page has since been replaced the link points
 * at nothing: the button disappears, and the CMS refuses any new version of the block (a language
 * version included) until the link is fixed. Point it at the Current Account page there is now. */
async function repairCtaLink(currentAccountKey: string | undefined): Promise<void> {
  const { ok, body } = await cms(`/${SHARED_CTA_KEY}/locales/en?pageSize=1`);
  const link = ok ? (body as { items?: Array<{ properties?: { link?: { value?: string } } }> }).items?.[0]?.properties?.link?.value : undefined;
  const target = link?.match(/^cms:\/\/content\/([0-9a-f]{32})/)?.[1];
  if (!target || (await cms(`/${target}`)).ok || !currentAccountKey) return;
  try {
    await patchPublishedPageProperties(SHARED_CTA_KEY, { link: `cms://content/${currentAccountKey}` });
    console.log(`  [repaired] the shared call to action now links to Current Account (was the deleted ${target})`);
  } catch (err) {
    console.warn(`  [warn] the shared call to action links to a deleted page: ${(err as Error).message.slice(0, 160)}`);
  }
}

// The category terms this instance has (seed-categories hasn't run everywhere). A term it lacks
// fails the whole patch.
let knownTerms = new Set<string>();

/** Whether the item has a pending (unpublished) version in this locale: a page waiting for
 * approval. Patching it again would stack another draft on the reviewer's pile. */
async function hasPendingVersion(key: string): Promise<boolean> {
  const { ok, body } = await cms(`/${key}/locales/en?pageSize=10`);
  const versions = ok ? ((body as { items?: Array<{ status?: string }> }).items ?? []) : [];
  const published = versions.findIndex((v) => v.status === "published");
  return published !== 0;
}

async function assignCategories(key: string, url: string, label: string): Promise<void> {
  const terms = termsForUrl(url).filter((t) => knownTerms.has(t));
  if (terms.length === 0 || (await hasPendingVersion(key))) return;
  try {
    await patchPublishedPageProperties(key, { categories: terms.map(termUri) });
  } catch (err) {
    console.warn(`  [warn] ${label}: categories not assigned - ${(err as Error).message.slice(0, 160)}`);
  }
}

async function main() {
  console.log("=== Page tree ===\n");
  const root = await discoverRootContainer();
  console.log("--- Walking the existing pages ---");
  const existing = await walkPages(root);
  existing.set("/", { key: root, contentType: "Root", url: "/" });
  console.log(`  ${existing.size - 1} pages found`);

  for (const key of Object.values(AUTHOR_KEYS)) if ((await cms(`/${key}`)).ok) authorsFound.add(key);
  knownTerms = new Set((await listAllTerms().catch(() => [])).map((t) => t.key));
  const ctaExists = (await cms(`/${SHARED_CTA_KEY}`)).ok;
  if (!ctaExists) console.warn("  [warn] the shared call to action is missing; pages are created without it");
  else await repairCtaLink(existing.get("/personal/current-account/")?.key);

  // Pass 1: the pages, parents first. A page under a parent this instance lacks is skipped,
  // and so is everything below it.
  console.log("\n--- Creating pages ---");
  const paths = new Map<string, string>(); // catalog id → canonical path
  let created = 0;
  for (const page of PAGE_TREE) {
    const parentPath = isCatalogId(page.parent) ? paths.get(page.parent) : page.parent;
    const parent = parentPath ? existing.get(parentPath) : undefined;
    if (!parentPath || !parent) {
      console.warn(`  [skip] ${page.name}: its parent ${page.parent} isn't on this instance`);
      continue;
    }
    const segment = page.segment ?? page.id;
    const path = `${parentPath}${segment}/`;
    paths.set(page.id, path);
    const key = treeKey(page.id);
    const contentType = page.kind === "article" ? "ArticlePage" : "TraditionalPage";
    const already = existing.get(path);
    if (already && already.key !== key) {
      console.warn(`  [skip] ${page.name}: ${path} is already another page (${already.key})`);
      continue;
    }
    let result: Record<string, unknown> | null;
    try {
      result = await createContent(
        {
          key,
          contentType,
          container: parent.key,
          locale: "en",
          displayName: page.name,
          routeSegment: segment,
          properties: pageProperties(page, ctaExists),
        },
        page.name,
      );
    } catch (err) {
      // One page the CMS refuses doesn't stop the rest; its children are skipped with it.
      paths.delete(page.id);
      console.warn(`  [warn] ${page.name}: ${(err as Error).message.slice(0, 200)}`);
      continue;
    }
    existing.set(path, { key, contentType, url: `${parent.url}${segment}/` });
    if (result) {
      created++;
      console.log(`  [created] ${path}`);
      await assignCategories(key, path, page.name);
    }
  }
  console.log(`  ${created} created, ${PAGE_TREE.length - created} already there or skipped`);

  // Pass 2: every TraditionalPage parent lists its children at the end of its body. Alloy-style
  // child lists can't be Product Cards here (a page's content areas exclude them), and the body is
  // localized everywhere, so the list is translated with the page. A re-run replaces the list.
  console.log("\n--- Listing children on their parents ---");
  const parents = new Map<string, TreePage[]>(); // parent path → children
  for (const page of PAGE_TREE) {
    const parentPath = isCatalogId(page.parent) ? paths.get(page.parent) : page.parent;
    if (!paths.has(page.id) || !parentPath || existing.get(parentPath)?.contentType !== "TraditionalPage") continue;
    if (!parents.has(parentPath)) parents.set(parentPath, []);
    parents.get(parentPath)!.push(page);
  }
  for (const [parentPath, children] of parents) {
    const parent = existing.get(parentPath)!;
    // The published body: a newer draft can be a failed patch with no properties at all.
    const { ok, body } = await cms(`/${parent.key}/locales/en?pageSize=10`);
    const versions = ok
      ? ((body as { items?: Array<{ status?: string; properties?: { body?: { value?: { html?: string } } } }> }).items ?? [])
      : null;
    const current = versions
      ? ((versions.find((v) => v.status === "published") ?? versions[0])?.properties?.body?.value?.html ?? "")
      : null;
    if (current === null) {
      console.warn(`  [warn] ${parentPath}: could not read its body`);
      continue;
    }
    const at = current.indexOf(CHILD_LIST_MARKER);
    const before = (at >= 0 ? current.slice(0, at) : current).replace(/\s+$/, "");
    const listed = at >= 0 ? current.slice(at) : "";
    const url = (c: TreePage) => existing.get(paths.get(c.id)!)!.url;
    const hrefs = children.map((c) => `href="${url(c)}"`);
    if (hrefs.every((h) => listed.includes(h)) && (listed.match(/href="/g) ?? []).length === hrefs.length) continue;
    if (await hasPendingVersion(parent.key)) {
      console.log(`  [pending] ${parentPath}: a version is waiting for approval; not patched again`);
      continue;
    }
    const list = CHILD_LIST_MARKER + "\n" + children
      .map((c) => `<h3><a href="${url(c)}">${html(c.name)}</a></h3>\n<p>${html(c.intro)}</p>`)
      .join("\n");
    try {
      await patchPublishedPageProperties(parent.key, { body: { html: before ? `${before}\n${list}\n` : `${list}\n` } });
      console.log(`  [listed] ${parentPath}: ${children.length} page(s)`);
    } catch (err) {
      console.warn(`  [warn] ${parentPath}: ${(err as Error).message.slice(0, 200)}`);
    }
  }

  // Hubs under a Visual Builder section (/personal/, /business/, /investments/) and /legal/ are
  // reached from the navigation: seed-nav.ts lists them.
  console.log("\n=== Done ===");
}

main().catch((err) => {
  console.error("\nFatal error:", err);
  process.exit(1);
});
