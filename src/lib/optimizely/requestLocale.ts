import { cache } from "react";
import { localizeHref } from "@/lib/localeUrl";

// The locale of the page this request renders (`/sv/...` → "sv"), so links inside its content
// stay in that language. Cards, calls to action and rich text resolve their links in blocks that
// <OptimizelyComponent> renders without any page context, so the catch-all records the locale
// here, the same per-request cache() store as requestVariations.ts. Outside a page render (site
// chrome, /demo) nothing is recorded and links stay as they are.
const store = cache((): { locale: string } => ({ locale: "en" }));

/** Called by the catch-all route before it renders the page tree. */
export function setRequestLocale(locale: string): void {
  store().locale = locale;
}

/** An internal content link prefixed with the page's locale; English and external links pass through. */
export function localizeContentHref(href: string): string {
  const { locale } = store();
  return locale === "en" ? href : localizeHref(href, locale);
}
