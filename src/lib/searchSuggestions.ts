import type { HighlightSegment } from "@/lib/searchHighlight";

// To a visitor a hyphen and a space are the same ("first-time" finds "first time
// buyer"). The fold keeps every character in place, so an index into the folded
// string is an index into the original.
function fold(value: string): string {
  return value.toLowerCase().replace(/-/g, " ");
}

function foldKey(value: string): string {
  return fold(value).replace(/\s+/g, " ").trim();
}

// Tags are slugs ("first-time-buyer"), nav labels and expertise are title case.
// Written the way a visitor types, they read as one list. "ISAs" keeps its capitals.
function toSuggestion(value: string): string {
  const spaced = /^[a-z0-9]+(-[a-z0-9]+)+$/.test(value) ? value.replace(/-/g, " ") : value;
  return spaced.replace(/\b[A-Z][a-z]+\b/g, (word) => word.toLowerCase()).trim();
}

// Where the typed text starts a word of the suggestion, or -1. Graph's
// autocomplete also matches inside a word ("in" finds "choosing").
function wordStart(haystack: string, needle: string): number {
  return haystack.startsWith(needle) ? 0 : haystack.indexOf(` ${needle}`) + 1 || -1;
}

/**
 * Merges the autocomplete values of several fields into one list of search
 * suggestions: no duplicates, not the phrase already typed, best match first.
 * Sources are in priority order - the first spelling of a duplicate wins.
 */
export function mergeSuggestions(
  typed: string,
  sources: ReadonlyArray<ReadonlyArray<string | null> | null | undefined>,
  limit: number
): string[] {
  const typedKey = foldKey(typed);
  const ranked = new Map<string, { suggestion: string; at: number }>();

  for (const value of sources.flatMap((source) => source ?? [])) {
    if (!value) continue;
    const suggestion = toSuggestion(value);
    const key = foldKey(suggestion);
    const at = wordStart(key, typedKey);
    if (at === -1 || key === typedKey || ranked.has(key)) continue;
    ranked.set(key, { suggestion, at });
  }

  return [...ranked.entries()]
    // A suggestion that starts with the typed text beats one that has it in a later word.
    .sort(([a, x], [b, y]) => Math.min(x.at, 1) - Math.min(y.at, 1) || a.length - b.length || a.localeCompare(b))
    .slice(0, limit)
    .map(([, { suggestion }]) => suggestion);
}

/** Splits a suggestion around the part the visitor typed, so the UI can emphasise it. */
export function matchTyped(suggestion: string, typed: string): HighlightSegment[] {
  const haystack = fold(suggestion);
  const needle = fold(typed).replace(/\s+/g, " ").trim();
  // A lowercase form of another length would shift the slice below.
  const at = needle && haystack.length === suggestion.length ? wordStart(haystack, needle) : -1;
  if (at === -1) return [{ text: suggestion, match: false }];

  return [
    { text: suggestion.slice(0, at), match: false },
    { text: suggestion.slice(at, at + needle.length), match: true },
    { text: suggestion.slice(at + needle.length), match: false },
  ].filter((segment) => segment.text);
}
