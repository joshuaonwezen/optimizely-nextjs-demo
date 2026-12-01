import { cacheTag } from "next/cache";
import { CACHE_TAGS, cachePublishedContent, cachedQueryFailed } from "@/lib/optimizely/cacheProfile";
import { graphClient } from "@/lib/optimizely/graphClient";

// Every published page URL. Feeds app/sitemap.ts and, capped, generateStaticParams() in the
// catch-all route. Graph returns at most 100 items per request (a higher limit is a 400), so
// the pages are read 100 at a time with the cursor.
export const GET_ALL_PAGE_PATHS_QUERY = /* GraphQL */ `
  query GetAllPagePaths($cursor: String) {
    _Page(
      limit: 100
      cursor: $cursor
      where: { _metadata: { url: { default: { exist: true } } } }
    ) {
      cursor
      items {
        _metadata {
          url {
            default
          }
          locale
        }
      }
    }
  }
`;

// A runaway cursor can't read more than this many pages.
const MAX_REQUESTS = 30;

type PagePathItem = { _metadata?: { url?: { default?: string | null } | null } | null } | null;
type AllPagePathsResult = {
  _Page?: { cursor?: string | null; items?: PagePathItem[] };
};

async function fetchAllPagePaths(): Promise<AllPagePathsResult> {
  "use cache";
  cacheTag(CACHE_TAGS.page);
  cachePublishedContent();

  try {
    const items: PagePathItem[] = [];
    let cursor: string | undefined;
    for (let i = 0; i < MAX_REQUESTS; i++) {
      const page: AllPagePathsResult = await graphClient().request(GET_ALL_PAGE_PATHS_QUERY, cursor ? { cursor } : {});
      const batch = page._Page?.items ?? [];
      items.push(...batch);
      if (batch.length < 100 || !page._Page?.cursor) break;
      cursor = page._Page.cursor;
    }
    return { _Page: { items } };
  } catch (error) {
    return cachedQueryFailed("fetchAllPagePaths", error);
  }
}

// A Graph page URL as the route segments this app serves it under. English pages
// drop their /en/ prefix (/savings, not /en/savings); other locales keep theirs.
// "/", "/en/" and "/en/homepage/" are all the homepage: [].
function toRouteSegments(url: string): string[] {
  if (url === "/en/homepage/") return [];
  const effective = url.startsWith("/en/") ? url.slice(3) : url;
  return effective.split("/").filter(Boolean);
}

/** Route segments of every published page, de-duplicated; the homepage is []. */
export async function getAllPageRoutes(): Promise<string[][]> {
  const result = await fetchAllPagePaths();
  const seen = new Set<string>();
  const routes: string[][] = [];
  for (const item of result._Page?.items ?? []) {
    const url = item?._metadata?.url?.default;
    if (!url) continue;
    const segments = toRouteSegments(url);
    const key = segments.join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    routes.push(segments);
  }
  return routes;
}
