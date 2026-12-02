// Graph wraps every matched term in these two tokens (the highlight argument in
// SearchContent.ts). They never reach the browser as markup: buildHighlight()
// turns Graph's fragments into plain segments and the UI renders its own <mark>.
const HIGHLIGHT_TAG = "mark";
export const HIGHLIGHT_START = `<${HIGHLIGHT_TAG}>`;
export const HIGHLIGHT_END = `</${HIGHLIGHT_TAG}>`;

export interface HighlightSegment {
  text: string;
  /** True for a term Graph matched. */
  match: boolean;
}

export interface SearchHighlight {
  /** The display name with its matched terms flagged; null when the match is elsewhere on the page. */
  title: HighlightSegment[] | null;
  /** One keyword-in-context passage; null when Graph marked nothing usable, as on a semantic-only hit. */
  snippet: HighlightSegment[] | null;
}

// Rich text keeps its link tags in a fragment, and the fragment window can cut
// one in half at either end ('<a hr' or 'adviser-leeds/">').
const OTHER_TAG = new RegExp(`<(?!/?${HIGHLIGHT_TAG}>)/?[a-z][^<>]*>`, "gi");
const TAG_CUT_AT_END = new RegExp(`<(?!/?${HIGHLIGHT_TAG}>)/?[a-z][^<>]*$`, "i");
const TAG_CUT_AT_START = /^[^<>]*>/;

// Graph joins the passages of one field with " ... " and keeps the line breaks
// between blocks, so a fragment can run a heading straight into a paragraph.
const PASSAGE_BREAK = / \.\.\. |\n/;

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] !== "#") return ENTITIES[name.toLowerCase()] ?? entity;
    const code = name[1].toLowerCase() === "x" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : entity;
  });
}

function cleanPassage(passage: string): string {
  return passage
    .replace(TAG_CUT_AT_START, "")
    .replace(TAG_CUT_AT_END, "")
    .replace(OTHER_TAG, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function toSegments(text: string): HighlightSegment[] {
  const segments: HighlightSegment[] = [];
  text.split(HIGHLIGHT_START).forEach((part, index) => {
    // Everything before the first start token is plain text.
    const [matched, rest] = index === 0 ? ["", part] : splitOnce(part, HIGHLIGHT_END);
    if (matched) segments.push({ text: decodeEntities(matched), match: true });
    if (rest) segments.push({ text: decodeEntities(rest), match: false });
  });
  return segments;
}

function splitOnce(text: string, separator: string): [string, string] {
  const at = text.indexOf(separator);
  return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + separator.length)];
}

function plainText(segments: HighlightSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

// _fulltext also carries the names editors gave the blocks on a page ("Mortgage
// Card", "Shared - Open an account CTA"). A snippet has to read like a sentence:
// long enough, or shorter but punctuated.
function readsLikeProse(text: string): boolean {
  const words = text.split(" ").length;
  return words >= 8 || (words >= 5 && /[.,!?]/.test(text));
}

// A passage is a window of about 100 characters around the match, so it usually
// starts and stops mid-sentence.
function toSnippet(passage: HighlightSegment[]): HighlightSegment[] {
  const text = plainText(passage);
  const startsMidSentence = /^\p{Ll}/u.test(text);
  const endsMidSentence = !/[.!?]["')\]]?$/.test(text);

  return [
    ...(startsMidSentence ? [{ text: "… ", match: false }] : []),
    ...passage,
    ...(endsMidSentence ? [{ text: " …", match: false }] : []),
  ];
}

/**
 * Turns the `_fulltext(highlight: ...)` array of one search hit into what a result
 * row shows. Graph returns every searchable fragment of the item, matched or not,
 * so this keeps the marked ones and picks the first passage that reads like a sentence.
 */
export function buildHighlight(fragments: ReadonlyArray<string | null> | null | undefined, title: string): SearchHighlight {
  const marked = (fragments ?? []).filter((fragment): fragment is string => Boolean(fragment?.includes(HIGHLIGHT_START)));

  // displayName is searchable too, so one fragment is the title itself.
  const titleSegments = marked.map(toSegments).find((segments) => plainText(segments) === title) ?? null;

  const lowerTitle = title.toLowerCase();
  const passage = marked
    .flatMap((fragment) => fragment.split(PASSAGE_BREAK))
    .map((part) => toSegments(cleanPassage(part)))
    .find((segments) => {
      if (!segments.some((segment) => segment.match)) return false;
      const text = plainText(segments);
      // An article's own heading repeats the display name; that is not a snippet.
      return readsLikeProse(text) && !lowerTitle.includes(text.toLowerCase());
    });

  return { title: titleSegments, snippet: passage ? toSnippet(passage) : null };
}
