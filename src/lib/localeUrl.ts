/** A path segment that is a locale code (en, nl, en-gb). */
export const LOCALE_RE = /^[a-z]{2}(-[a-z]{2})?$/;

// Paths that must never take a locale prefix (English-only SDK docs, APIs).
const LOCALE_EXCLUDED_RE = /^\/(demo|api|preview)(\/|$)/;

export function getCurrentLocale(pathname: string): string {
  const first = pathname.split("/").filter(Boolean)[0] ?? "";
  return LOCALE_RE.test(first) ? first : "en";
}

export function buildLocaleUrl(pathname: string, targetLocale: string): string {
  const segments = pathname.split("/").filter(Boolean);
  const hasPrefix = segments.length > 0 && LOCALE_RE.test(segments[0]);
  const rest = hasPrefix ? segments.slice(1) : segments;
  if (targetLocale === "en") {
    return rest.length > 0 ? `/${rest.join("/")}` : "/";
  }
  return rest.length > 0 ? `/${targetLocale}/${rest.join("/")}` : `/${targetLocale}`;
}

// Re-prefix an internal href to the active locale, leaving excluded/external paths untouched.
export function localizeHref(href: string, locale: string): string {
  if (!href.startsWith("/") || LOCALE_EXCLUDED_RE.test(href)) return href;
  return buildLocaleUrl(href, locale);
}

// The Graph URLs a request path can resolve to, in the order the catch-all tries them; the
// first one this site has wins. Shared with middleware, which resolves the page a CMS
// experiment targets the same way.
export function buildUrlCandidates(slug?: string[]): string[] {
  // Root "/" — no slug — defaults to the English homepage
  if (!slug || slug.length === 0) {
    return ["/", "/en/", "/en/homepage/"];
  }
  const path = slug.join("/");
  // If the first segment is a locale code the URL is already fully qualified
  if (LOCALE_RE.test(slug[0])) {
    const locale = slug[0];
    // A bare locale slug (e.g. ["en"]) is the locale homepage.
    if (slug.length === 1) {
      // The English start page is stored at "/" in Graph (the CMS start page has no locale prefix).
      if (locale === "en") return [`/${path}/`, `/${path}/homepage/`, "/"];
      // Non-English locale homepage: try locale-specific first, fall back to English start page.
      return [`/${path}/`, `/${path}/homepage/`, "/en/", "/en/homepage/", "/"];
    }
    // For locale + path (e.g. ["en", "savings"]), try the locale-prefixed URL first.
    // Also try the bare path because the CMS sometimes omits the locale prefix for English pages.
    const rest = slug.slice(1).join("/");
    if (locale === "en") {
      return [`/${path}/`, `/${rest}/`];
    }
    // Non-English: try locale URL first, then fall back to English equivalents.
    return [`/${path}/`, `/en/${rest}/`, `/${rest}/`];
  }
  // Legacy English paths without locale prefix (e.g. /savings from generateStaticParams
  // stripping /en/ in earlier builds) — try both prefixed and bare.
  return [`/en/${path}/`, `/${path}/`];
}
