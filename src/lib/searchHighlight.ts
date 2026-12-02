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

// A fragment is the stored text, markup included: link tags, the <td> and
// <p class="MsoNormal"> of pasted rich text, comments. The fragment window also
// cuts tags in half ('<a hr' at the end, 'adviser-leeds/">' or 'strong>' at the
// start). Set as HTML, a cut tag swallows the text and the tokens that follow it.
const OTHER_TAG = new RegExp(`<(?!/?${HIGHLIGHT_TAG}>)[a-z/!][^<>]*>`, "gi");
const TAG_CUT_AT_END = new RegExp(`<(?!/?${HIGHLIGHT_TAG}>)[a-z/!][^<>]*$`, "i");
// The tail of a tag: a bare name, attributes, or the end of a comment. Not "Settings > Pages".
const TAG_CUT_AT_START = /^(?:\/?[a-z][a-z0-9]*|[^<>]*[="][^<>]*|[^<>]*(?:--|\/))?>/i;

// Graph joins the passages of one field with " ... " and keeps the line breaks
// between blocks, so a fragment can run a heading straight into a paragraph.
const PASSAGE_BREAK = / \.\.\. |\n/;

// Rich text stores typographic characters as entities ("It&rsquo;s"). The ones
// an editor produces; anything else stays as written.
const ENTITIES = new Map(Object.entries({
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "\u2014", hellip: "…",
  bull: "•", middot: "·", pound: "£", euro: "€", copy: "©", reg: "®", trade: "™", deg: "°",
  aring: "å", auml: "ä", ouml: "ö", Aring: "Å", Auml: "Ä", Ouml: "Ö", uuml: "ü", Uuml: "Ü", szlig: "ß",
  eacute: "é", egrave: "è", ecirc: "ê", euml: "ë", aacute: "á", agrave: "à", ccedil: "ç", ntilde: "ñ",
}));

function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (entity, name: string) => {
    if (name[0] !== "#") return ENTITIES.get(name) ?? ENTITIES.get(name.toLowerCase()) ?? entity;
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
    // "<strong>Fees</strong>:" would otherwise read "Fees :"
    .replace(/ (?=[,.;:!?)])/g, "")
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
  return tidyMarks(segments);
}

function splitOnce(text: string, separator: string): [string, string] {
  const at = text.indexOf(separator);
  return at === -1 ? [text, ""] : [text.slice(0, at), text.slice(at + separator.length)];
}

// A letter or digit of a script that puts spaces between words.
const WORD_CHAR = "[\\p{Script=Latin}\\p{Script=Greek}\\p{Script=Cyrillic}\\p{Nd}]";
const STARTS_WITH_WORD_CHAR = new RegExp(`^${WORD_CHAR}`, "u");
const ENDS_WITH_WORD_CHAR = new RegExp(`${WORD_CHAR}$`, "u");
// "don't" and "Mosey's" are indexed as "don" and "Mosey", so the mark stops short of the word's end.
const WORD_ENDING = /^['’]\p{L}+/u;
// What may sit between two marks that read as one phrase: "first-time buyers", "24/7", "5.1".
const JOINER = /^(?: |[-–/.'’&+])$/;

/**
 * Graph marks one indexed token at a time, and a token is not always what a
 * reader calls a word. This puts the marks where a reader expects them without
 * guessing: every change follows from where Graph's own marks start and stop.
 */
function tidyMarks(segments: HighlightSegment[]): HighlightSegment[] {
  const tidy: HighlightSegment[] = [];
  const push = (text: string, match: boolean) => {
    const last = tidy[tidy.length - 1];
    if (!text) return;
    if (last?.match === match) last.text += text;
    else tidy.push({ text, match });
  };

  segments.forEach((segment, index) => {
    const last = tidy[tidy.length - 1];

    if (segment.match) {
      // A mark starts where a token starts. A letter right before it means Graph
      // dropped the tag between two blocks ("the tool in Mark<mark>Test</mark> the endpoints").
      if (last && ENDS_WITH_WORD_CHAR.test(last.text) && STARTS_WITH_WORD_CHAR.test(segment.text)) push(" ", last.match);
      push(segment.text, true);
      return;
    }

    const ending = last?.match ? (segment.text.match(WORD_ENDING)?.[0] ?? "") : "";
    const rest = segment.text.slice(ending.length);
    push(ending, true);

    // Two marks with only a joiner between them are one phrase.
    if (last?.match && segments[index + 1]?.match && JOINER.test(rest)) push(rest, true);
    // The same dropped tag on the other side ("per <mark>person</mark>10 minutes").
    else push(last?.match && STARTS_WITH_WORD_CHAR.test(rest) ? ` ${rest}` : rest, false);
  });

  return tidy;
}

function plainText(segments: HighlightSegment[]): string {
  return segments.map((segment) => segment.text).join("");
}

// How much of the query a passage holds. A term counts once, so a passage that
// repeats "account" does not beat one with both "open" and "account".
function matchStrength(segments: HighlightSegment[]): number {
  const terms = new Set(segments.filter((segment) => segment.match).map((segment) => segment.text.toLowerCase()));
  return [...terms].reduce((length, term) => length + term.length, 0);
}

// _fulltext also carries the names editors gave the blocks on a page ("Mortgage
// Card", "Shared - Open an account CTA"). A snippet has to read like a sentence:
// long enough, or shorter but punctuated.
function readsLikeProse(text: string): boolean {
  const words = text.split(" ").length;
  return words >= 8 || (words >= 5 && /[.,!?]/.test(text));
}

// Away from a mark there is no telling a dropped block boundary ("customers
// sayApplied for") from a name like "PayPal". The text is left alone there, and
// a passage that looks joined only loses to one that does not.
const LOOKS_JOINED = /[\p{Ll}\p{Nd}.!?,;:]\p{Lu}\p{Ll}{2}|\p{Ll}[£$€]?\p{Nd}/u;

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
 * so this keeps the marked ones and picks the passage that holds most of the query.
 */
export function buildHighlight(fragments: ReadonlyArray<string | null> | null | undefined, title: string): SearchHighlight {
  const marked = (fragments ?? []).filter((fragment): fragment is string => Boolean(fragment?.includes(HIGHLIGHT_START)));

  // displayName is searchable too, so one fragment is the title itself.
  const titleSegments = marked.map(toSegments).find((segments) => plainText(segments) === title) ?? null;

  const lowerTitle = title.toLowerCase();
  const passages = marked
    .flatMap((fragment) => fragment.split(PASSAGE_BREAK))
    .map((part) => toSegments(cleanPassage(part)))
    .map((segments) => ({ segments, text: plainText(segments), strength: matchStrength(segments) }))
    // An article's own heading repeats the display name; that is not a snippet.
    .filter(({ text, strength }) => strength > 0 && readsLikeProse(text) && !lowerTitle.includes(text.toLowerCase()));

  // Graph marks every query word wherever it occurs, "to" and near-misses
  // included ("buy-to-let" marks "to" on most pages), so the first marked
  // passage is often not the one that holds the phrase. The sort is stable:
  // ties keep page order.
  const [best] = passages.sort(
    (a, b) => Number(LOOKS_JOINED.test(a.text)) - Number(LOOKS_JOINED.test(b.text)) || b.strength - a.strength
  );

  return { title: titleSegments, snippet: best ? toSnippet(best.segments) : null };
}
