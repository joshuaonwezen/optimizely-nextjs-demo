import { cacheTag } from "next/cache";
import { CACHE_TAGS, cachePublishedContent, cachedQueryFailed } from "@/lib/optimizely/cacheProfile";
import { graphClient } from "@/lib/optimizely/graphClient";
import { normalizeContentKey, type PageIdentity } from "@/lib/optimizely/cmsContent";
import { getSiteUrl } from "@/lib/siteUrl";

interface GetContentTargetUrlsResult {
  _Content?: {
    items?: Array<{
      _metadata?: {
        key?: string | null;
        locale?: string | null;
        url?: { default?: string | null; base?: string | null } | null;
      } | null;
    } | null> | null;
  } | null;
}

// Every URL, in every language, of the pages FX flags target by content key. Middleware
// resolves a request path to one of these the way the catch-all does (its candidate
// URLs, first hit wins), then checks the flag's targets against that page. All
// languages, not just the targeted one: a Dutch request must resolve to the Dutch
// version, so an English-only test doesn't apply there.
//
// Variations are left out by default, which is what we want: a variation shares its
// page's URL. Keys come from the datafile, so this is a short, bounded list.
const GET_CONTENT_TARGET_URLS_QUERY = /* GraphQL */ `
  query GetContentTargetUrls($keys: [String]) {
    _Content(where: { _metadata: { key: { in: $keys } } }, locale: [ALL], limit: 100) {
      items {
        _metadata {
          key
          locale
          url {
            default
            base
          }
        }
      }
    }
  }
`;

const hostOf = (url?: string | null): string | null => {
  try {
    return url ? new URL(url).host.toLowerCase() : null;
  } catch {
    return null;
  }
};

async function fetchContentTargetUrls(keys: string[]): Promise<GetContentTargetUrlsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.page);
  cachePublishedContent();

  try {
    return await graphClient().request(GET_CONTENT_TARGET_URLS_QUERY, { keys });
  } catch (error) {
    return cachedQueryFailed("fetchContentTargetUrls", error);
  }
}

export async function getContentTargetUrls(keys: string[]): Promise<Record<string, PageIdentity>> {
  if (keys.length === 0) return {};
  try {
    const result = await fetchContentTargetUrls(keys);
    const items = (result?._Content?.items ?? []).flatMap((item) => (item?._metadata ? [item._metadata] : []));
    // One CMS can serve several sites (joshCMS also hosts Dylan's), and url.default is
    // only unique per site, so keep this site's items, as the catch-all's ownSiteItems does.
    const siteHost = hostOf(getSiteUrl());
    const own = items.filter((meta) => hostOf(meta.url?.base) === siteHost);
    const urls: Record<string, PageIdentity> = {};
    for (const meta of own.length > 0 ? own : items) {
      const url = meta.url?.default;
      if (!url || !meta.key || !meta.locale) continue;
      urls[url] = { key: normalizeContentKey(meta.key), locale: meta.locale, host: hostOf(meta.url?.base) };
    }
    return urls;
  } catch (error) {
    console.error("[getContentTargetUrls] No content-targeted flag will apply:", error);
    return {};
  }
}
