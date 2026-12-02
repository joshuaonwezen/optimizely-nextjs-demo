import fs from "fs";
import path from "path";
import type { Metadata } from "next";
import Link from "next/link";
import DemoHero from "@/components/demo/DemoHero";
import CodeBlock from "@/components/demo/CodeBlock";
import SectionAnchor from "@/components/demo/SectionAnchor";
import KeyPoints from "@/components/demo/KeyPoints";
import SourcePanel from "@/components/demo/SourcePanel";
import HighlightedText from "@/components/ui/HighlightedText";
import { buildHighlight } from "@/lib/searchHighlight";
import SearchDemo from "./SearchDemo";
import BranchFinder from "./BranchFinder";

export const dynamic = "force-dynamic";

const searchQueryTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/graphql/queries/SearchContent.ts"),
  "utf8"
);
const searchRouteTs = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/search/route.ts"),
  "utf8"
);
const autocompleteRouteTs = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/search/autocomplete/route.ts"),
  "utf8"
);
const searchHighlightTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/searchHighlight.ts"),
  "utf8"
);
const searchSuggestionsTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/searchSuggestions.ts"),
  "utf8"
);
const useSearchSuggestionsTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/useSearchSuggestions.ts"),
  "utf8"
);
const searchDemoTs = fs.readFileSync(
  path.join(process.cwd(), "src/app/demo/search/SearchDemo.tsx"),
  "utf8"
);
const searchOverlayTs = fs.readFileSync(
  path.join(process.cwd(), "src/components/layout/SearchOverlay/index.tsx"),
  "utf8"
);
const locationsQueryTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/graphql/queries/GetLocations.ts"),
  "utf8"
);
const nearbyRouteTs = fs.readFileSync(
  path.join(process.cwd(), "src/app/api/locations/nearby/route.ts"),
  "utf8"
);
const geocodeTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/geocode.ts"),
  "utf8"
);
const branchFinderTs = fs.readFileSync(
  path.join(process.cwd(), "src/app/demo/search/BranchFinder.tsx"),
  "utf8"
);

export const metadata: Metadata = {
  title: "Search & Filtering",
};

const FULLTEXT_SNIPPET = `# _fulltext searches across ALL text fields that were indexed for a type -
# displayName, string properties, richText body, and any field with
# indexingType: "fulltext" (the default for string-type properties).
# Fields with indexingType: "disabled" are NOT searched.
# fuzzy: true adds typo tolerance (see the Fuzzy matching section below).

query SearchRelevance($query: String!, $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, fuzzy: $fuzzy } }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    total
    items {
      _score                          # relevance float (0–1)
      _metadata {
        displayName
        url { default }
      }
    }
  }
}`;

const SEMANTIC_SNIPPET = `# SEMANTIC ranking uses vector embeddings - it understands meaning,
# not just keyword presence. "home loan" matches content about "mortgage"
# even if that exact phrase doesn't appear.
#
# _semanticWeight controls the blend between keyword and semantic signals:
#   0.0 → pure keyword (same as RELEVANCE)
#   1.0 → pure semantic (ignores term frequency entirely)
#   0.5 → balanced (default in this project)

query SearchSemantic($query: String!, $weight: Float!, $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, fuzzy: $fuzzy } }
    orderBy: { _ranking: SEMANTIC, _semanticWeight: $weight }
    limit: 10
  ) {
    total
    items {
      _score
      _metadata { displayName url { default } }
    }
  }
}`;

// Worked comparisons against this site's seeded content (Mosey Bank).
// "relevance" here means RELEVANCE + synonyms + fuzzy - the same filter the
// production search uses - so the delta shown is purely the ranking model.
const RANKING_EXAMPLES = [
  {
    query: "worried about fraud",
    relevance: "About Mosey and About Us rank 1-2: \"about\" is a strong term match. Security & Fraud sits at #3. 13 hits.",
    semantic: "Security & Fraud jumps to #1 - the model reads the intent, not the stop-word. 33 hits.",
    takeaway: "Semantic wins when common words in the query create noisy term matches.",
  },
  {
    query: "retirement",
    relevance: "2 hits: Pensions and Investments - only pages carrying the term or its synonym (pension).",
    semantic: "11 hits, adding 5 Savings Tips for 2025, Fixed Rate Savings, and the Family finance journey case study - none of which contain \"retirement\".",
    takeaway: "Semantic widens recall to conceptually-related content that shares no keywords.",
  },
  {
    query: "mortgage",
    relevance: "Mortgage page first, then Homepage, Personal Banking, and the mortgage-rates article. 15 hits.",
    semantic: "Same top hits, same order - 44 hits, but the extra 29 are all lower down.",
    takeaway: "For a specific known term, BM25 already nails the top - semantic only pads the tail. Don't reach for it by default.",
  },
];

const FUZZY_SNIPPET = `# fuzzy: true enables approximate (typo-tolerant) matching. It works on
# _fulltext { match } as well as the field operators contains, eq, and in.
# Edit distance scales with term length (Damerau-Levenshtein):
#   1-2 chars  ->  exact match required
#   3-5 chars  ->  edit distance 1   ("savngs"  matches "savings")
#   6+  chars  ->  edit distance 2   ("morgage" matches "mortgage")
#
# fuzzy is independent of synonyms and boost - combine them freely. It does
# NOT fuzzy-match synonym terms (those stay exact, case-insensitive).

query SearchRelevance($query: String!, $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, fuzzy: $fuzzy } }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    total
    items {
      _score
      _metadata { displayName url { default } }
    }
  }
}`;

const HIGHLIGHT_SNIPPET = `# highlight is an argument on the field you SELECT, next to the _fulltext
# filter in where. On _fulltext it returns an array: every searchable
# fragment of the item, with each matched term wrapped in startToken and
# endToken (the defaults are <em> and </em>).
#
# Synonym matches are marked, and so are fuzzy ones as long as the first two
# letters are right. A hit that only matches on meaning (SEMANTIC ranking)
# comes back with no marks at all.

query SearchRelevance($query: String!, $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, synonyms: [ONE], fuzzy: $fuzzy } }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    total
    items {
      _score
      _fulltext(highlight: { enabled: true, startToken: "<mark>", endToken: "</mark>" })
      _metadata {
        displayName
        url { default }
      }
    }
  }
}`;

const HIGHLIGHT_RESPONSE_SNIPPET = `// Graph, for "mortgage" - one item, shortened. The array holds fragments
// that did not match too, among them the name of a shared block on the page.
{
  "_score": 827.2,
  "_fulltext": [
    "<mark>Mortgage</mark>",
    "Shared - Open an account CTA",
    "biggest financial decision most people make. Mosey's <mark>mortgage</mark> team is here to make it as straightforward as ... before you start house hunting.\\nDedicated <mark>mortgage</mark> advisor\\nA real person calls you after ...",
    "Find your <mark>mortgage</mark> rate in minutes. Our advisors guide you from first click to key handover."
  ],
  "_metadata": { "displayName": "Mortgage", "url": { "default": "/mortgage/" } }
}

// /api/search, same item - buildHighlight() keeps the fragment that is the
// title and the passage that holds most of the query, as plain segments.
{
  "title": "Mortgage",
  "url": "/mortgage/",
  "highlight": {
    "title": [{ "text": "Mortgage", "match": true }],
    "snippet": [
      { "text": "… biggest financial decision most people make. Mosey's ", "match": false },
      { "text": "mortgage", "match": true },
      { "text": " team is here to make it as straightforward as …", "match": false }
    ]
  }
}`;

const HIGHLIGHT_FIELDS_SNIPPET = `# highlight also works on a single searchable field - but only when the
# where clause matches on THAT field. With a _fulltext-only filter the same
# selection returns the plain title and the whole body, unmarked.
#
# Each field takes its own tokens, so a snippet can be pure text ("**").

query SearchArticleFields($query: String!) {
  ArticlePage(
    where: {
      _or: [
        { title:   { match: $query } }
        { summary: { match: $query } }
        { body: { html: { match: $query } } }
      ]
    }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    items {
      title(highlight: { enabled: true })
      summary(highlight: { enabled: true, startToken: "<mark>", endToken: "</mark>" })
      body { html(highlight: { enabled: true, startToken: "**", endToken: "**" }) }
    }
  }
}

# "mortgage rates" →
#   title    "<em>Mortgage rates</em> in 2026: what's actually moving them"
#   summary  "Headline <mark>rates</mark> make great news. They make terrible ..."
#   body     "England base **rate** gets most of the headlines, but it's only ..."`;

const HIGHLIGHT_RENDER_SNIPPET = `// A fragment is text from the index, not markup you control: rich text
// leaves its tags in it, sometimes cut in half ('<a hr'), and set as HTML
// a cut tag swallows the text and the marks after it. So the route splits
// the fragment on the two tokens and the UI renders the segments itself.

// src/app/api/search/route.ts
highlight: buildHighlight(item._fulltext, item._metadata.displayName),
// → { title: HighlightSegment[] | null, snippet: HighlightSegment[] | null }

// src/components/ui/HighlightedText.tsx
<span data-component="HighlightedText">
  {segments.map((segment, index) =>
    segment.match ? <mark key={index}>{segment.text}</mark> : segment.text
  )}
</span>

// A result row falls back to the plain title, and shows no snippet,
// when Graph marked nothing (a semantic-only hit).
{r.highlight.title ? <HighlightedText segments={r.highlight.title} /> : r.title}
{r.highlight.snippet && <p><HighlightedText segments={r.highlight.snippet} /></p>}`;

// Fragments as Graph returned them for this content, one per way the raw marks
// surprise. The "site shows" line of each card is not typed out: the page runs
// buildHighlight() on the fragments, so it cannot drift from the code.
const HIGHLIGHT_CASES: Array<{ problem: string; query: string; fragments: string[]; why: string }> = [
  {
    problem: "A phrase is marked in pieces",
    query: "first-time buyer",
    fragments: [
      "Guide <mark>first</mark>-<mark>time</mark> <mark>buyers</mark> and home movers through their mortgage from our Leeds branch. £38,000 plus bonus",
    ],
    why: "Graph marks one indexed token at a time and leaves the punctuation between tokens outside. Marks with only a hyphen, slash, dot or single space between them are joined into one.",
  },
  {
    problem: "The mark stops inside a word",
    query: "don't",
    fragments: [
      "needs change.\nStay invested\nWhat you <mark>don</mark>'t take has the chance to keep growing.\nFree",
    ],
    why: "The index splits \"don't\" at the apostrophe and matches \"don\". The rest of the word is pulled into the mark.",
  },
  {
    problem: "Small words are marked everywhere",
    query: "buy-to-let",
    fragments: [
      "Compare your options or chat <mark>to</mark> a real Mosey person in the app seven days a week - we will help you",
      "repossessed if you do not keep up repayments. <mark>Buy-to-let</mark> mortgages are assessed on expected rental income ... your first rental property <mark>to</mark> a portfolio of ten, we have <mark>buy-to-let</mark> products <mark>to</mark> suit your plans.",
    ],
    why: "Every word of the query is matched on its own, \"to\" included, and the first marked fragment of this page is the wrong one. The passage with the most distinct marked text wins, not the first.",
  },
  {
    problem: "A different word is marked",
    query: "don't",
    fragments: [
      "the trouble around joint accounts explained comes <mark>down</mark> to a handful of avoidable mistakes. Here's what",
    ],
    why: "Fuzzy matching: \"down\" is one edit away from \"don\". That match is why the page is in the results, so the mark stays. Turn fuzzy off for exact marks only.",
  },
  {
    problem: "The mark runs into the next word",
    query: "interest rate",
    fragments: [
      "Savings at ... glance5.1% AER fixed <mark>rate</mark>4.6% AER easy access£85",
    ],
    why: "A row of stat tiles: Graph drops the tags between blocks without leaving a space. A mark always starts and ends on a token, so a letter or digit touching it proves a dropped boundary and the space is put back. Elsewhere (\"glance5.1\") nothing tells it from a name like \"PayPal\", so the text is left alone and such a passage only loses to a clean one.",
  },
  {
    problem: "Text and marks disappear",
    query: "app",
    fragments: [
      "see every transaction in real time from the Mosey <mark>app</mark>.\nIn this section\n<a href=\"/pers ... up to 56 days interest-free on purchases. 22.9% <mark>APR</mark> representative (variable).\n<a href=\"/per ... into your Mosey Bank account every month.",
    ],
    why: "The fragment window cut two link tags in half. Set as HTML, a browser reads everything from <a href=\"/pers up to the next > as one tag: the sentence about interest-free days is gone and APR loses its mark. Split into text segments, nothing is lost.",
  },
  {
    problem: "Markup and entities show up as text",
    query: "rate",
    fragments: [
      "<p class=\"MsoNormal\" ... 5 November, the Bank of England raised its base <mark>rate</mark> from 3.75% to 4%. It&rsquo;s the first rise since",
    ],
    why: "Rich text pasted from Word keeps its tags, comments and entities in the index. Whole tags and their cut-off halves are removed and entities decoded before the text is split.",
  },
];

const AUTOCOMPLETE_SNIPPET = `# autocomplete sits next to items and facets on a type. Each queryable
# string field takes (value, limit) and returns matching VALUES from the
# index - not documents. This is the type-ahead query of the site search:
# three fields that hold topic-like values, plus URL paths.

query Autocomplete($value: String!, $locale: [Locales]) {
  ArticlePage(locale: $locale) {
    autocomplete { tags(limit: 5, value: $value) }
  }
  TraditionalPage(locale: $locale) {
    autocomplete { navLabel(limit: 8, value: $value) }
  }
  ConsultantPage(locale: $locale) {
    autocomplete { expertise(limit: 8, value: $value) }
  }
  SEO(locale: $locale) {
    autocomplete {
      _metadata { url { default(limit: 6, value: $value) } }
    }
  }
}`;

const AUTOCOMPLETE_RESPONSE_SNIPPET = `// Graph, for value: "mor"
{
  "ArticlePage":     { "autocomplete": { "tags": ["mortgage"] } },
  "TraditionalPage": { "autocomplete": { "navLabel": ["Mortgages"] } },
  "ConsultantPage":  { "autocomplete": { "expertise": [
    "Mortgage transfers", "Mortgages", "Overseas mortgages", "Remortgaging"
  ] } },
  "SEO": { "autocomplete": { "_metadata": { "url": { "default": [
    "/about/careers/open-roles/mortgage-adviser-leeds/",
    "/blogs/when-to-review-your-mortgage/",
    "/mortgage/"
  ] } } } }
}

// /api/search/autocomplete?q=mor - mergeSuggestions() folds the three topic
// fields into one list: written the way a visitor types, no duplicates,
// and only values where "mor" starts a word (so not "Remortgaging").
{
  "suggestions": ["mortgage", "mortgages", "mortgage transfers", "overseas mortgages"],
  "tags": ["mortgage"],
  "paths": ["/about/careers/open-roles/mortgage-adviser-leeds/", "..."]
}`;

const AUTOCOMPLETE_UI_SNIPPET = `// The search box is an ARIA combobox. useSearchSuggestions() fetches with a
// 150ms debounce, lets only the newest request answer, and returns the
// props for both halves: the input and the listbox it controls.

const applySuggestion = useCallback((suggestion: string) => {
  setQuery(suggestion);
  runSearch(suggestion);          // a picked suggestion is a finished phrase
}, [runSearch]);

const typeahead = useSearchSuggestions(applySuggestion);

<input
  value={query}
  onChange={(e) => {
    setQuery(e.target.value);
    typeahead.suggest(e.target.value);    // → /api/search/autocomplete
    debouncedSearch(e.target.value);      // → /api/search
  }}
  {...typeahead.inputProps}               // role, aria-*, arrow keys + Enter
/>

{typeahead.suggestions.length > 0 && (
  <SuggestionList {...typeahead.listProps} typed={query} />
)}`;

const FILTERED_SNIPPET = `# Combine _fulltext with where clauses to narrow results by type,
# date range, or any indexed field.
#
# This query returns only _Page items (pages, not blocks or assets)
# published in the last 90 days, ranked by relevance.

query SearchPages($query: String!, $since: DateTime!, $fuzzy: Boolean) {
  _Page(
    where: {
      _fulltext: { match: $query, fuzzy: $fuzzy }
      _metadata: { published: { gte: $since } }
    }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    total
    cursor               # opaque string - pass back as $cursor for the next page
    items {
      _score
      _metadata {
        displayName
        published
        url { default }
        __typename         # lets the UI show the content type (ArticlePage, LandingPage…)
      }
    }
  }
}`;

const PAGINATION_SNIPPET = `# Cursor pagination: pass the cursor from the previous response
# to fetch the next page. Cursors are stable even if new content
# is published between requests - offset-based pagination isn't.

# Page 1 - no cursor
const page1 = await graphClient().request(SEARCH_PAGES_QUERY, {
  query: "savings account",
  since: new Date(Date.now() - 90 * 86400_000).toISOString(),
});

const { items, cursor, total } = page1._Page;
// cursor = "eyJhbGciOiJub25lIn0.eyJza2lwIjoxMH0."  (opaque, don't parse)

// Page 2 - pass cursor back
const page2 = await graphClient().request(SEARCH_PAGES_QUERY_WITH_CURSOR, {
  query: "savings account",
  since: ...,
  cursor: cursor,   // ← the cursor from page 1 response
});`;

const TRACKING_QUERY_SNIPPET = `# Add tracking: { phrase, source } to the _Content arguments.
# Graph records the search phrase automatically on each query execution.
# Each result item returns a _track URL containing the session ID,
# content ID, content type, and zero-based position.

query SearchRelevance($query: String!, $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, fuzzy: $fuzzy } }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
    tracking: { phrase: $query, source: "/search" }
  ) {
    total
    items {
      _track                        # tracking URL returned per result
      _score
      _metadata {
        displayName
        url { default }
      }
    }
  }
}`;

const TRACKING_CLICK_SNIPPET = `// Graph does not embed auth in _track URLs - append the single key server-side.
// In your API route:
const trackUrl = item._track
  ? \`\${item._track}&auth=\${process.env.OPTIMIZELY_GRAPH_SINGLE_KEY}\`
  : null;

// On result click, fire a fire-and-forget GET to the tracking URL.
// Never await it or block navigation on it.
if (result.trackUrl) {
  fetch(result.trackUrl, { method: "GET", mode: "no-cors" }).catch(() => {});
}`;

const PINNED_SETUP_SNIPPET = `// 1. Create a collection (once, via REST - store the returned ID)
const collRes = await fetch(
  \`\${process.env.OPTIMIZELY_GRAPH_GATEWAY}/api/pinned/collections\`,
  {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: "..." },
    body: JSON.stringify({ title: "Featured Results", isActive: true }),
  }
);
const { id: collectionId } = await collRes.json();

// 2. Add a pinned item - targetKey is the content GUID (from ContentLink.GuidValue)
await fetch(
  \`\${process.env.OPTIMIZELY_GRAPH_GATEWAY}/api/pinned/collections/\${collectionId}/items\`,
  {
    method: "PUT",
    headers: { "Content-Type": "application/json", Authorization: "..." },
    body: JSON.stringify({
      phrases: ["savings account", "save money"],
      targetKey: "abc123...",   // content GUID
      language: "en",
      priority: 1,              // 1 = highest; top 5 pins are shown per query
      isActive: true,
    }),
  }
);`;

const PINNED_QUERY_SNIPPET = `# Add pinned: { phrase, collections } alongside where/orderBy.
# Graph prepends matching pinned items before organic results (up to 5).
# Omit collections to evaluate ALL active collections automatically.

query SearchWithPinned($query: String!, $collectionId: [String], $fuzzy: Boolean) {
  _Content(
    where: { _fulltext: { match: $query, fuzzy: $fuzzy } }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
    pinned: { phrase: $query, collections: $collectionId }
  ) {
    total
    items {
      _score
      _metadata { displayName url { default } }
    }
  }
}`;

const SYNONYMS_UPLOAD_SNIPPET = `// Synonyms are uploaded via REST as a CSV string.
// PUT replaces the entire slot - always upload the full set.

const csv = [
  // Bi-directional: all terms are interchangeable in both directions
  "mortgage, home loan, house loan",
  "ISA, individual savings account",
  // Uni-directional: left-side terms expand to right-side terms only
  "H2O => water",
  "current account => checking account",
].join("\\n");

await fetch(\`\${process.env.OPTIMIZELY_GRAPH_GATEWAY}/resources/synonyms\`, {
  method: "PUT",
  headers: {
    "Content-Type": "application/x-www-form-urlencoded",
    // Graph admin Basic auth: app key AND secret (key-only is rejected).
    Authorization: \`Basic \${btoa(\`\${process.env.OPTIMIZELY_APP_KEY}:\${process.env.OPTIMIZELY_APP_SECRET}\`)}\`,
  },
  body: new URLSearchParams({
    synonym_slot: "ONE",
    language_routing: "en",
    synonyms: csv,
  }),
});`;

const SYNONYMS_QUERY_SNIPPET = `# Apply synonym expansion on field-level operators via the synonyms parameter.
# Supported operators: contains, in, notIn, eq, notEq.
# ONE and TWO are independent slots per language - use both if you manage
# separate synonym groups (e.g. product terms in ONE, acronyms in TWO).

{
  _Content(
    where: {
      Title: { contains: "home loan", synonyms: ONE }
    }
    orderBy: { _ranking: RELEVANCE }
    limit: 10
  ) {
    total
    items {
      _score
      _metadata { displayName url { default } }
    }
  }
}

# Multiple slots:
# where: { Name: { eq: "ISA", synonyms: [ONE, TWO] } }

# synonyms also works on _fulltext { match } - the production search in this
# project uses _fulltext: { match: $query, synonyms: [ONE], fuzzy: $fuzzy }.
# synonyms and fuzzy are independent options and combine freely. Fuzzy applies
# to the typed query terms only, never to synonym expansion (synonym terms are
# matched exactly, case-insensitively).`;

const CACHE_SNIPPET = `// Search should skip the Next.js Data Cache but still ride Graph's own cache.

// ✅ No cache boundary around the call, so search stays OUT of the Next.js
// Data Cache. Otherwise every unique query string becomes a persistent entry
// that is never read again, evicting entries you do reuse (pages, navigation).
const results = await graphClient().request(SEARCH_QUERY, { query: q });
// (the /api/search route in this project calls it exactly like this)

// Staying out of the Next cache does NOT disable the Optimizely Graph response
// cache. Repeated queries still return from Graph's edge, purged within seconds
// of a publish by the webhook. Synonyms help here: "home loan" and "mortgage"
// resolve to the same match set, so the hot query set stays small and warm.
// Pass cache: false as the 4th arg to bypass Graph's cache too.

// ❌ Wrong - caching search: one Data Cache entry per unique phrase, forever.
async function searchCached(q) {
  "use cache";                     // do not do this for user-typed input
  cacheTag("search");
  return graphClient().request(SEARCH_QUERY, { query: q });
}

// Navigation is the opposite - one query for every visitor, no per-user
// variables, so it belongs inside a cache boundary:
async function fetchNavigationCached(locale) {
  "use cache";
  cacheTag("navigation");
  cacheLife({ stale: 300, revalidate: 3600, expire: 86400 });
  return graphClient().request(GET_NAV_QUERY, { locale: [locale] });
}`;

const EVERYTHING_QUERY_SNIPPET = `# The "kitchen sink" - every search capability on this page that shares a
# query field, in one request (autocomplete runs separately, see #autocomplete).
# Real production queries rarely turn all of these on at once (each adds a
# little latency and complexity) - this is here to show they compose freely
# on the same field, not as a recommended default.

query SearchEverything(
  $query: String!
  $categories: [String]     # optional - only set when a facet is picked
  $tags: [String!]          # optional - only set when a facet is picked
  $weight: Float!           # semantic blend, see #ranking
  $fuzzy: Boolean           # typo tolerance, see #fuzzy
  $cursor: String           # pagination, see #filtering
  $collectionId: [String]   # optional - omit to evaluate all active collections, see #pinned
) {
  ArticlePage(
    where: {
      _fulltext: { match: $query, synonyms: [ONE, TWO], fuzzy: $fuzzy }   # see #fuzzy, #synonyms
      _itemMetadata: { categories: { in: $categories } }                   # see facets on /demo/listing
      tags: { in: $tags }
    }
    orderBy: { _ranking: SEMANTIC, _semanticWeight: $weight }               # see #ranking
    limit: 10
    cursor: $cursor
    pinned: { phrase: $query, collections: $collectionId }                 # see #pinned
    tracking: { phrase: $query, source: "/demo/search" }                   # see #tracking
  ) {
    total
    cursor
    items {
      _score
      _track                          # click tracking URL, see #tracking
      _fulltext(highlight: { enabled: true })                               # see #highlight
      category
      tags
      _itemMetadata { categories }
      _metadata {
        displayName
        url { default }
      }
    }
    facets {
      _itemMetadata {
        categories(orderType: COUNT, orderBy: DESC, limit: 20) { name count }
      }
      tags(orderType: COUNT, orderBy: DESC, limit: 12) { name count }
    }
  }
}`;

const GEO_SCHEMA_SNIPPET = `# Content Source schema - a single GeoPoint field, NOT two floats.
# Geo operators only attach to a field of type "GeoPoint".

PUT https://cg.optimizely.com/api/content/v3/types?id=locs
{
  "label": "Bank Locations",
  "languages": ["en"],
  "contentTypes": {
    "BankLocation": {
      "contentType": ["_Item"],
      "properties": {
        "branchName": { "type": "String" },
        "address":    { "type": "String" },
        "city":       { "type": "String" },
        "country":    { "type": "String" },
        "phone":      { "type": "String" },
        "services":   { "type": "String" },
        "location":   { "type": "GeoPoint" }
      }
    }
  },
  "preset": "next",
  "useTypedFieldNames": true
}`;

const GEO_DATA_SNIPPET = `# Data push (NdJSON) - two lines per record: an action line, then the data line.
# POST https://cg.optimizely.com/api/content/v2/data?id=locs
# Content-Type: text/plain   (NdJSON, not application/json)

{"index":{"_id":1,"language_routing":"en"}}
{
  "_rbac": "r:Everyone:Read",
  "_itemMetadata": {
    "key": "loc-1",
    "displayName___searchable": "Mosey Bank Amsterdam Central - Amsterdam",
    "lastModified": "2026-07-03T00:00:00.000Z",
    "type": "BankLocation"
  },
  "_metadata": { "types": ["BankLocation", "_Item"], "locale": "en", "key": "loc-1", "status": "Published" },
  "branchName$$String": "Mosey Bank Amsterdam Central",
  "address$$String": "Damrak 101",
  "city$$String": "Amsterdam",
  "country$$String": "Netherlands",
  "phone$$String": "+31 20 555 0100",
  "services$$String": "Current accounts, mortgages, investments",
  "location$$GeoPoint": { "lat": 52.3676, "lon": 4.9041 },
  "ContentType": ["BankLocation"],
  "Status": "Published",
  "Language": { "DisplayName": "English", "Name": "en" }
}`;

const GEO_QUERY_SNIPPET = `# distance filters by radius from an origin; orderBy sorts nearest-first.
# NOTE: the radius argument is typed Int, not Float - a $radius: Float
# variable is rejected with "used in position expecting type Int".

query GetNearbyBankLocations($lat: Float!, $lon: Float!, $radius: Int) {
  BankLocation(
    where: {
      location: {
        distance: { origin: { lat: $lat, lon: $lon }, radius: $radius, unit: KM }
      }
    }
    orderBy: { location: { origin: { lat: $lat, lon: $lon } } }
  ) {
    items {
      branchName
      city
      location { lat lon }   # Graph returns coords only - no computed distance
    }
  }
}`;

export default function SearchDemoPage() {
  return (
    <>
      <DemoHero
        title="Search & Filtering"
        description={<>Full-text and semantic search using Optimizely Graph&apos;s{" "}
            <code className="bg-on-brand/10 px-1 rounded font-mono text-sm">_fulltext</code> operator -
            with live results, ranking modes, highlighted snippets, autocomplete, and cursor pagination.</>}
      />

      <div className="max-w-7xl mx-auto px-8 py-16 space-y-20">

        <section id="live">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Live demo
            <SectionAnchor id="live" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl leading-relaxed">
            The input below calls <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/search</code> with
            a 300ms debounce. Try searching for content from the Mosey Bank site -
            &ldquo;savings&rdquo;, &ldquo;mortgage&rdquo;, &ldquo;team&rdquo;, or &ldquo;FAQ&rdquo;. Switch to
            Semantic mode to see how it finds related content that doesn&apos;t contain the exact phrase.
            Leave <strong>Fuzzy</strong> on and try a typo like &ldquo;morgage&rdquo; or &ldquo;savngs&rdquo;,
            then toggle it off to see the misspelling return nothing. As you type, the box suggests
            phrases to search for (<a href="#autocomplete" className="text-brand hover:underline">autocomplete</a>),
            and each result marks the terms Graph matched in its title and in a passage from the page
            (<a href="#highlight" className="text-brand hover:underline">highlights</a>). The{" "}
            <strong>Try</strong> buttons run one query for each behaviour.
          </p>
          <SearchDemo />
        </section>

        <section id="fulltext">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            The <code className="font-mono text-xl">_fulltext</code> operator
            <SectionAnchor id="fulltext" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> searches
            across all text fields that were indexed for a content type - including{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">displayName</code>,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">string</code> properties, and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">richText</code> body. Fields
            declared with{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">indexingType: &quot;disabled&quot;</code>{" "}
            are excluded from the index and are never searched. You can search on{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_Content</code> (all types) or
            any specific type such as{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_Page</code>,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">ArticlePage</code>, etc.{" "}
            <a href="https://github.com/episerver/content-js-sdk/blob/main/docs/5-fetching.md" target="_blank" rel="noopener" className="text-brand hover:underline">SDK docs ↗</a>
          </p>
          <CodeBlock code={FULLTEXT_SNIPPET} label="Basic relevance search across all content" />
        </section>

        <section id="ranking">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Relevance vs. Semantic ranking
            <SectionAnchor id="ranking" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Graph supports two ranking modes. <strong>RELEVANCE</strong> is classic BM25 - term
            frequency, inverse document frequency, and field weighting. It works well for exact-phrase
            search but misses synonyms and typos unless you add{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">synonyms</code> and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">fuzzy: true</code> (below).{" "}
            <strong>SEMANTIC</strong> uses vector embeddings and finds
            conceptually related content even when the words don&apos;t match.{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_semanticWeight</code> blends
            the two signals.
          </p>

          <div className="grid md:grid-cols-3 gap-4 mb-6">
            {[
              {
                label: "RELEVANCE",
                note: "Fast, no GPU required. Best for: exact product names, error codes, known terms. Add fuzzy: true for typo tolerance.",
                good: true,
              },
              {
                label: "SEMANTIC (weight: 0.5)",
                note: "Blended. \"home loan\" matches \"mortgage\" content. Best for: general search bars.",
                good: true,
              },
              {
                label: "SEMANTIC (weight: 1.0)",
                note: "Pure semantic. Best for: discovery / recommendation use cases. Can surprise users.",
                good: null,
              },
            ].map(({ label, note, good }) => (
              <div
                key={label}
                className={`bg-surface-lowest rounded-2xl p-5 border ${good === true ? "border-brand/30" : good === false ? "border-error/30" : "border-ghost-border"}`}
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </div>
            ))}
          </div>

          <CodeBlock code={SEMANTIC_SNIPPET} label="Semantic search with configurable weight" />

          <p className="text-sm text-on-surface-variant mt-8 mb-4 max-w-3xl leading-relaxed">
            <strong>Try these in the demo above.</strong> Toggle between Relevance and Semantic (and
            push the weight toward 1.0) to see the ranking model change the result set. The starkest
            differences show up when the query is a phrase or a concept rather than a single known term.
          </p>

          <div className="space-y-3">
            {RANKING_EXAMPLES.map(({ query, relevance, semantic, takeaway }) => (
              <div key={query} className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border">
                <p className="font-mono text-sm font-semibold text-on-surface mb-3">
                  &ldquo;{query}&rdquo;
                </p>
                <div className="grid md:grid-cols-2 gap-x-6 gap-y-2 text-xs leading-relaxed">
                  <div>
                    <span className="font-mono font-semibold text-on-surface-variant">RELEVANCE</span>
                    <p className="text-on-surface-variant mt-1">{relevance}</p>
                  </div>
                  <div>
                    <span className="font-mono font-semibold text-brand">SEMANTIC</span>
                    <p className="text-on-surface-variant mt-1">{semantic}</p>
                  </div>
                </div>
                <p className="text-xs text-on-surface-variant mt-3 pt-3 border-t border-ghost-border">
                  {takeaway}
                </p>
              </div>
            ))}
          </div>

          <p className="text-xs text-on-surface-variant mt-4 max-w-3xl leading-relaxed">
            Note: on this content set the BM25 scores dwarf the semantic scores in magnitude, so raising{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_semanticWeight</code> mostly
            broadens recall and reorders the tail rather than upending the top hits. A larger corpus with
            more near-duplicate phrasing shows a stronger reshuffle.
          </p>
        </section>

        <section id="fuzzy">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Fuzzy matching
            <SectionAnchor id="fuzzy" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            <code className="bg-surface-low px-1 rounded font-mono text-xs">fuzzy: true</code> turns on
            approximate, typo-tolerant matching. It is a Boolean option on{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> (and on the{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">contains</code>,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">eq</code>, and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">in</code> field operators),
            independent of <code className="bg-surface-low px-1 rounded font-mono text-xs">synonyms</code>{" "}
            and <code className="bg-surface-low px-1 rounded font-mono text-xs">boost</code>. Graph applies
            Damerau-Levenshtein edit distance to each term, scaled by its length. The search on this site
            sends <code className="bg-surface-low px-1 rounded font-mono text-xs">fuzzy: true</code> by
            default; the <strong>Fuzzy</strong> toggle in the search overlay flips it.{" "}
            <a href="https://docs.developers.optimizely.com/platform-optimizely/docs/fuzzy-search-support" target="_blank" rel="noopener" className="text-brand hover:underline">Fuzzy search docs ↗</a>
          </p>

          <div className="grid md:grid-cols-3 gap-4 mb-6">
            {[
              {
                label: "1-2 characters",
                note: "Exact match required. Short terms are never fuzzed - too many false positives.",
              },
              {
                label: "3-5 characters",
                note: "Edit distance 1. \"savngs\" matches \"savings\", \"lian\" matches \"loan\".",
              },
              {
                label: "6+ characters",
                note: "Edit distance 2. \"morgage\" matches \"mortgage\", \"finanical\" matches \"financial\".",
              },
            ].map(({ label, note }) => (
              <div
                key={label}
                className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border"
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </div>
            ))}
          </div>

          <CodeBlock code={FUZZY_SNIPPET} label="Typo-tolerant relevance search" />
        </section>

        <section id="highlight">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Highlighted snippets
            <SectionAnchor id="highlight" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            A result that shows <em>why</em> it matched is easier to judge than a bare title. The{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">highlight</code> argument on a searchable field returns the
            matching text in context, with each matched term wrapped in a start and an end token. On{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> it covers every searchable field of the
            item at once, which is what a site-wide search needs. The search on this site asks for it on
            every query;{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/search</code> reduces the answer to a highlighted
            title and one snippet per result, and the search overlay and the demo above render them.{" "}
            <a href="https://docs.optimizely.com/graph/docs/highlight" target="_blank" rel="noopener" className="text-brand hover:underline">Highlight docs ↗</a>
          </p>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[
              {
                label: "Fuzzy and synonyms are marked",
                note: "\"morgage\" marks \"Mortgage\", and \"home loan\" marks \"mortgage\": the indexed word behind the synonym. A typo in the first two letters (\"mrtgage\") still matches, but unmarked.",
              },
              {
                label: "Semantic-only hits are not",
                note: "A hit that matches on meaning alone comes back with no tokens: \"university\" finds Student Account, unmarked. Show the title without a snippet rather than an empty one.",
              },
              {
                label: "A field needs its own match",
                note: "title(highlight) under a _fulltext-only filter returns the plain title, and body.html the whole document. Match on the field itself, or read _fulltext.",
              },
              {
                label: "Fragments are raw material",
                note: "_fulltext also returns fragments that did not match, the names of the blocks on the page, and link tags from rich text. Filter, then render as text - never as HTML.",
              },
            ].map(({ label, note }) => (
              <div
                key={label}
                className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border"
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Ask for highlights on _fulltext</p>
              <CodeBlock code={HIGHLIGHT_SNIPPET} label="highlight argument on the selected field" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">What comes back, and what the browser gets</p>
              <CodeBlock code={HIGHLIGHT_RESPONSE_SNIPPET} label="Graph response vs. /api/search response" language="ts" />
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Highlight single fields instead</p>
              <CodeBlock code={HIGHLIGHT_FIELDS_SNIPPET} label="Field-level highlight needs a field-level match" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Render segments, not markup</p>
              <CodeBlock code={HIGHLIGHT_RENDER_SNIPPET} label="From fragment to <mark>" />
            </div>
          </div>

          <p className="text-sm text-on-surface-variant mt-8 mb-4 max-w-3xl leading-relaxed">
            <strong>When the marks look wrong.</strong> Graph marks what its index matched, one token at
            a time, inside text it stored for searching rather than for display. That is not always what a
            reader expects to see highlighted. Each card below is a fragment as Graph returned it, and
            under it the same fragment after{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">buildHighlight()</code>, the
            function <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/search</code>{" "}
            runs on every result.
          </p>

          <div className="grid md:grid-cols-2 gap-4">
            {HIGHLIGHT_CASES.map(({ problem, query, fragments, why }) => {
              const { snippet } = buildHighlight(fragments, "");
              return (
                <div key={problem} className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border space-y-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="text-xs font-mono font-semibold text-on-surface">{problem}</p>
                    <p className="text-xs font-mono text-on-surface-variant shrink-0">&ldquo;{query}&rdquo;</p>
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-widest font-semibold text-on-surface-variant mb-1">Graph returns</p>
                    {fragments.map((fragment) => (
                      <p key={fragment} className="text-xs font-mono text-on-surface-variant leading-relaxed break-words mb-1">
                        {JSON.stringify(fragment).slice(1, -1).replace(/\\"/g, '"')}
                      </p>
                    ))}
                  </div>
                  <div>
                    <p className="text-[10px] uppercase tracking-widest font-semibold text-on-surface-variant mb-1">The site shows</p>
                    <p className="text-sm text-on-surface leading-relaxed">
                      {snippet && <HighlightedText segments={snippet} />}
                    </p>
                  </div>
                  <p className="text-xs text-on-surface-variant leading-relaxed border-t border-ghost-border pt-3">{why}</p>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-on-surface-variant mt-4 max-w-3xl leading-relaxed">
            Highlighting adds a small flat amount to the query cost, not an amount per result: this
            site&apos;s ten-result query goes from 59 to 62 in{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">extensions.costSummary</code>. The response is what
            grows - about 1 KB to 11 KB for &ldquo;mortgage&rdquo; - because{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> returns every fragment of every hit, and
            the homepage alone has more than 60. Reduce it on the server before it reaches the browser.
          </p>
        </section>

        <section id="autocomplete">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Autocomplete
            <SectionAnchor id="autocomplete" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Full-text search matches whole words, so half a word is the worst query a visitor can send:
            &ldquo;mor&rdquo; finds nothing with fuzzy off, and with fuzzy on it matches
            &ldquo;more&rdquo;, not &ldquo;mortgage&rdquo;. The <code className="bg-surface-low px-1 rounded font-mono text-xs">autocomplete</code> field
            fills that gap. It returns the indexed <em>values</em> of a field that contain what was typed,
            which makes it cheap enough to call as the visitor types. The search box on this site sends
            what has been typed so far to <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/search/autocomplete</code>, which
            asks three fields for values and merges them into one list of suggested searches. Picking one
            fills the box and runs the search.{" "}
            <a href="https://docs.optimizely.com/graph/docs/autocomplete" target="_blank" rel="noopener" className="text-brand hover:underline">Autocomplete docs ↗</a>
          </p>

          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            {[
              {
                label: "Queryable fields only",
                note: "Works on indexingType: \"queryable\" strings and on metadata such as url.default. A searchable field (title, displayName) has no autocomplete, so there are no page-title suggestions.",
              },
              {
                label: "Words up to 10 characters",
                note: "\"investment\" suggests \"investments\"; \"investments\" (11 letters) returns nothing. Several words must come in the value's order. There is no typo tolerance.",
              },
              {
                label: "It matches inside words",
                note: "\"in\" returns \"choosing\" and \"planning\" next to \"investments\". The route keeps only the values where the typed text starts a word.",
              },
              {
                label: "It narrows the items",
                note: "On a type that also selects items, the autocomplete value filters them: 85 articles for \"savings\" became 1 once tags(value: \"mor\") was added. Keep it in its own query.",
              },
            ].map(({ label, note }) => (
              <div
                key={label}
                className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border"
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Ask several fields in one request</p>
              <CodeBlock code={AUTOCOMPLETE_SNIPPET} label="autocomplete on four types" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">What comes back, and what the browser gets</p>
              <CodeBlock code={AUTOCOMPLETE_RESPONSE_SNIPPET} label="Graph response vs. /api/search/autocomplete response" language="ts" />
            </div>
          </div>

          <CodeBlock code={AUTOCOMPLETE_UI_SNIPPET} label="Wiring the search box" />

          <p className="text-xs text-on-surface-variant mt-4 max-w-3xl leading-relaxed">
            The same endpoint feeds the faceted search on{" "}
            <Link href="/demo/listing#autocomplete" className="text-brand hover:underline">/demo/listing</Link>,
            which shows the tag values and the URL paths as two separate groups instead of one merged list.
          </p>
        </section>

        <section id="filtering">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Filtering and cursor pagination
            <SectionAnchor id="filtering" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> can be
            combined with any{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">where</code> clause. Common
            combinations: filter by base type ({" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_Page</code> vs.{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_Content</code>), published
            date range, or a specific content type. Results are paginated using an opaque{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">cursor</code> string - more
            stable than offset pagination because new publishes don&apos;t shift pages.
          </p>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Filtered query with cursor</p>
              <CodeBlock code={FILTERED_SNIPPET} label="Search pages only, published within 90 days" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Consuming the cursor in code</p>
              <CodeBlock code={PAGINATION_SNIPPET} label="Cursor-based pagination" />
            </div>
          </div>
        </section>

        <section id="cache">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Cache strategy - skip the app cache, keep the edge cache
            <SectionAnchor id="cache" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl leading-relaxed">
            Two cache layers sit under a search request, and you want opposite things from them.
          </p>
          <ul className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed space-y-2 list-disc pl-5">
            <li>
              <strong>Next.js Data Cache - skip it.</strong> Each visitor types a slightly different
              phrase. Under ISR every unique{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">&#123; query, variables &#125;</code>{" "}
              pair becomes its own persistent entry that is almost never read again, and on a bounded
              cache that junk evicts entries you do reuse (pages, navigation). The{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/search</code> route
              passes <code className="bg-surface-low px-1 rounded font-mono text-xs">cache: &quot;no-store&quot;</code>{" "}
              to keep search out of it.
            </li>
            <li>
              <strong>Optimizely Graph&apos;s response cache - keep it.</strong>{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">no-store</code> is a
              Next.js directive; it does not reach Graph, which keeps its own TTL-based response cache,
              purged within seconds of a publish by the webhook. Repeated queries still return from
              Graph&apos;s edge - and that is the layer you want for search. A handful of popular terms
              carry most of the volume, and the{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">synonyms</code> expansion
              funnels &ldquo;home loan&rdquo;, &ldquo;house loan&rdquo;, and &ldquo;mortgage&rdquo; onto
              the same match set, so the hot query set stays small and stays warm.
            </li>
          </ul>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Net: no per-visitor entries in your app, a shared cache at Graph, freshness from the publish
            webhook. (A <code className="bg-surface-low px-1 rounded font-mono text-xs">GET</code>{" "}
            transport and stored queries push Graph&apos;s hit rate higher still; the SDK client uses{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">POST</code> here for
            simplicity.)
          </p>
          <CodeBlock code={CACHE_SNIPPET} label="App cache vs. Graph cache for search" />
        </section>

        <section id="tracking">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Search hit tracking
            <SectionAnchor id="tracking" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Graph can record two kinds of search data. <strong>Phrase tracking</strong> - which queries
            users run - is automatic: add a{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">tracking</code> argument to
            the <code className="bg-surface-low px-1 rounded font-mono text-xs">_Content</code> call and
            every query execution is logged. <strong>Click tracking</strong> - which result the user
            selected - requires a client-side step: each result item returns a{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">_track</code> URL, and you
            fire a GET request to that URL when the user clicks. Together they give you the full picture -
            what was searched and what was chosen.
          </p>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Query with tracking enabled</p>
              <CodeBlock code={TRACKING_QUERY_SNIPPET} label="Add tracking param and _track field" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Client-side click handler</p>
              <CodeBlock code={TRACKING_CLICK_SNIPPET} label="Fire _track URL on result click" />
            </div>
          </div>
        </section>

        <section id="pinned">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Pinned results
            <SectionAnchor id="pinned" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Pinned results let editors guarantee that specific content always appears at the top of
            search results when a user&apos;s query matches a configured phrase - regardless of
            ranking score. Common uses: promoted products, campaign pages, curated editorial picks.
            Pins are managed via REST and applied in GraphQL with a single{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">pinned</code> argument.
          </p>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Create a collection and add pinned items</p>
              <CodeBlock code={PINNED_SETUP_SNIPPET} label="REST API - collection setup" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Apply pinned results in a GraphQL query</p>
              <CodeBlock code={PINNED_QUERY_SNIPPET} label="pinned argument in _Content query" />
            </div>
          </div>

          <div className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border">
            <p className="text-xs font-mono font-semibold text-on-surface mb-2">Pinned items are prepended, not ranked</p>
            <p className="text-xs text-on-surface-variant leading-relaxed">
              Graph prepends matching pinned items before the organic result set - they don&apos;t
              compete for ranking position. Up to 5 pinned items appear per query; organic results fill
              the remainder of the{" "}
              <code className="bg-surface px-1 rounded font-mono">limit</code>. Omit{" "}
              <code className="bg-surface px-1 rounded font-mono">collections</code> to evaluate all
              active collections automatically.
            </p>
          </div>
        </section>

        <section id="synonyms">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Synonyms
            <SectionAnchor id="synonyms" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Synonyms expand what Graph considers a match, reducing zero-result searches and search
            abandonment. Graph supports two synonym slots per language (
            <code className="bg-surface-low px-1 rounded font-mono text-xs">ONE</code> and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">TWO</code>) so you can
            manage independent synonym groups - for example product terminology in{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">ONE</code> and financial
            acronyms in{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">TWO</code>. Synonyms are
            uploaded as CSV via REST and applied at query time via the{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">synonyms</code> parameter
            on field operators.
          </p>

          <div className="grid md:grid-cols-3 gap-4 mb-6">
            {[
              {
                label: "Bi-directional",
                note: "Comma-separated terms. All are interchangeable in both directions. mortgage, home loan, house loan",
              },
              {
                label: "Uni-directional",
                note: "Arrow notation. Left-side terms expand to right-side only. H2O => water",
              },
              {
                label: "Slot ONE / TWO",
                note: "Two independent synonym sets per language. Apply one or both per field: synonyms: [ONE, TWO]",
              },
            ].map(({ label, note }) => (
              <div
                key={label}
                className="bg-surface-lowest rounded-2xl p-5 border border-ghost-border"
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </div>
            ))}
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Upload synonyms via REST (CSV format)</p>
              <CodeBlock code={SYNONYMS_UPLOAD_SNIPPET} label="PUT /resources/synonyms" />
            </div>
            <div>
              <p className="text-xs font-medium text-on-surface-variant mb-2">Apply synonym expansion in a query</p>
              <CodeBlock code={SYNONYMS_QUERY_SNIPPET} label="synonyms parameter on field operators" />
            </div>
          </div>
        </section>

        <section id="everything">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Everything at once
            <SectionAnchor id="everything" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl leading-relaxed">
            Every argument on this page attaches to the same query field, so they combine freely.
            Here they all are at once - semantic ranking, fuzzy matching, both synonym slots,
            highlighted snippets, facet filtering and counts, pinned results, and phrase/click
            tracking, in a single request against <code className="bg-surface-low px-1 rounded font-mono text-xs">ArticlePage</code>.
            A real production query usually turns on only what it needs - this is a showcase of
            what&apos;s available, not a recommended default. Autocomplete is the one feature left
            out on purpose: it would narrow the result set, so it runs as its own query.
          </p>
          <CodeBlock code={EVERYTHING_QUERY_SNIPPET} label="Semantic + fuzzy + synonyms + highlights + facets + pinned + tracking, combined" />
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
            {[
              { label: "Ranking", note: "orderBy _ranking: SEMANTIC + _semanticWeight", href: "#ranking" },
              { label: "Fuzzy", note: "_fulltext { fuzzy: true }", href: "#fuzzy" },
              { label: "Synonyms", note: "_fulltext { synonyms: [ONE, TWO] }", href: "#synonyms" },
              { label: "Highlights", note: "_fulltext(highlight: { enabled: true })", href: "#highlight" },
              { label: "Facets", note: "_itemMetadata.categories + tags, see /demo/listing", href: "/demo/listing" },
              { label: "Pinned results", note: "pinned: { phrase }", href: "#pinned" },
              { label: "Tracking", note: "tracking: { phrase, source } + _track", href: "#tracking" },
              { label: "Autocomplete", note: "Separate query - it narrows items", href: "#autocomplete" },
            ].map(({ label, note, href }) => (
              <a
                key={label}
                href={href}
                className="block bg-surface-lowest rounded-2xl p-5 border border-ghost-border hover:border-brand/30 transition-colors"
              >
                <p className="text-xs font-mono font-semibold text-on-surface mb-2">{label}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{note}</p>
              </a>
            ))}
          </div>
        </section>

        <section id="geo">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Geo search with <code className="font-mono text-xl">GeoPoint</code>
            <SectionAnchor id="geo" label="#" />
          </h2>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl leading-relaxed">
            Graph supports geospatial search. The key is the data model: geo operators
            (<code className="bg-surface-low px-1 rounded font-mono text-xs">distance</code>,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">withIn</code>,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">orderBy</code> by distance) only
            attach to a single field of type{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">GeoPoint</code> - never to two
            separate <code className="bg-surface-low px-1 rounded font-mono text-xs">lat</code>/
            <code className="bg-surface-low px-1 rounded font-mono text-xs">lon</code> floats. The Mosey Bank
            branches are pushed as an external content source with a{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">GeoPoint</code> field.{" "}
            <a href="https://docs.developers.optimizely.com/platform-optimizely/docs/geo-search" target="_blank" rel="noopener" className="text-brand hover:underline">Geo search docs ↗</a>
          </p>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl leading-relaxed">
            The input below calls <code className="bg-surface-low px-1 rounded font-mono text-xs">/api/locations/nearby</code>,
            which geocodes your text to coordinates (OpenStreetMap Nominatim), runs the{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">distance</code> query, and attaches a
            Haversine <code className="bg-surface-low px-1 rounded font-mono text-xs">distanceKm</code> to each
            result (Graph ranks by distance but does not return the value). Try{" "}
            &ldquo;Berlin&rdquo;, &ldquo;London&rdquo;, or &ldquo;Stockholm&rdquo; and expand the response
            panel to see the raw JSON.
          </p>
          <BranchFinder />
          <div className="grid md:grid-cols-2 gap-6 mt-6">
            <CodeBlock code={GEO_SCHEMA_SNIPPET} label="Content Source schema (GeoPoint field)" />
            <CodeBlock code={GEO_DATA_SNIPPET} label="Full NdJSON data push payload" />
            <CodeBlock code={GEO_QUERY_SNIPPET} label="distance filter + nearest-first orderBy" />
          </div>
        </section>

        <KeyPoints points={[
          <><strong className="text-on-surface">_fulltext searches indexed text fields automatically.</strong> String properties are indexed by default. Opt out per-field with <code className="bg-surface-low px-1 rounded font-mono text-xs">indexingType: &quot;disabled&quot;</code>.</>,
          <><strong className="text-on-surface">RELEVANCE = BM25 keyword matching.</strong> Fast, deterministic. SEMANTIC = vector similarity - slower but understands meaning and synonyms.</>,
          <><strong className="text-on-surface"><code className="bg-surface-low px-1 rounded font-mono text-xs">fuzzy: true</code> tolerates typos.</strong> Approximate matching on <code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext</code> / <code className="bg-surface-low px-1 rounded font-mono text-xs">contains</code> / <code className="bg-surface-low px-1 rounded font-mono text-xs">eq</code> / <code className="bg-surface-low px-1 rounded font-mono text-xs">in</code>; edit distance scales with term length (exact under 3 chars, 1 for 3-5, 2 for 6+). Independent of synonyms and boost. This site&apos;s search sends it by default.</>,
          <><strong className="text-on-surface"><code className="bg-surface-low px-1 rounded font-mono text-xs">_fulltext(highlight: &#123; enabled: true &#125;)</code> returns the matched text in context.</strong> It marks synonym matches and most fuzzy ones, and nothing on a semantic-only hit. The array also holds unmatched fragments, block names and stray link tags, so pick a passage on the server and render it as text segments, never as HTML.</>,
          <><strong className="text-on-surface">A mark covers one indexed token, not one word a reader sees.</strong> Hyphenated phrases come back in pieces, &ldquo;don&apos;t&rdquo; is marked up to the apostrophe, small query words such as &ldquo;to&rdquo; are marked everywhere, and blocks are joined without a space. Join neighbouring marks, restore the space at a mark&apos;s edge, and choose the passage with the strongest match rather than the first.</>,
          <><strong className="text-on-surface">Autocomplete returns field values, not documents.</strong> It works on queryable string fields, on words of up to 10 characters, and has no typo tolerance. Run it as its own query: next to <code className="bg-surface-low px-1 rounded font-mono text-xs">items</code> it filters the result set by the typed value.</>,
          <><strong className="text-on-surface">Combine _fulltext with any where clause</strong> to restrict by type, date, or tag. Filtering narrows the candidate set before ranking is applied.</>,
          <><strong className="text-on-surface">Cursor pagination is stable;</strong> offset pagination shifts when new content is published. Always use the cursor returned by Graph, not a computed skip value.</>,
          <><strong className="text-on-surface">Search uses cache: &quot;no-store&quot; to skip the Next.js Data Cache, not to bypass Graph.</strong> Per-visitor phrases would fill a bounded persistent cache with one-time entries; Graph&apos;s own response cache (purged on publish) still serves repeated and synonym-funneled queries from the edge. Navigation is the opposite - one query for every visitor, a perfect ISR candidate.</>,
          <><strong className="text-on-surface">_score is a float between 0 and 1.</strong> Use it to show relevance indicators in the UI or to filter out low-confidence results below a threshold.</>,
          <><strong className="text-on-surface">Add <code className="bg-surface-low px-1 rounded font-mono text-xs">tracking</code> to record search phrases.</strong> Each result item returns a <code className="bg-surface-low px-1 rounded font-mono text-xs">_track</code> URL - call it with a GET request when the user clicks a result. Tracking should never block or interrupt navigation.</>,
          <><strong className="text-on-surface">Use <code className="bg-surface-low px-1 rounded font-mono text-xs">pinned</code> to guarantee editorial picks appear first.</strong> Create a collection, add items with trigger phrases, then pass <code className="bg-surface-low px-1 rounded font-mono text-xs">pinned: &#123; phrase, collections &#125;</code> in the GraphQL query. Up to 5 pinned items are prepended before organic results.</>,
          <><strong className="text-on-surface">Synonyms reduce zero-result searches by expanding query terms.</strong> Upload a CSV to slot ONE or TWO via REST, then enable synonym expansion per field using <code className="bg-surface-low px-1 rounded font-mono text-xs">synonyms: ONE</code> on <code className="bg-surface-low px-1 rounded font-mono text-xs">contains</code>, <code className="bg-surface-low px-1 rounded font-mono text-xs">in</code>, or <code className="bg-surface-low px-1 rounded font-mono text-xs">eq</code> operators.</>,
          <><strong className="text-on-surface">Ranking, fuzzy, synonyms, highlights, facets, pinned, and tracking all compose on the same query field.</strong> There&apos;s no conflict between turning them on together - see the &quot;Everything at once&quot; section for the combined example.</>,
          <><strong className="text-on-surface">Geo search needs a single <code className="bg-surface-low px-1 rounded font-mono text-xs">GeoPoint</code> field, not two floats.</strong> Filter with <code className="bg-surface-low px-1 rounded font-mono text-xs">distance</code> and sort with <code className="bg-surface-low px-1 rounded font-mono text-xs">orderBy</code> by origin. The <code className="bg-surface-low px-1 rounded font-mono text-xs">radius</code> argument is typed <code className="bg-surface-low px-1 rounded font-mono text-xs">Int</code>, not Float. Graph returns coordinates only - compute distance labels yourself with Haversine.</>,
        ]} />

        <SourcePanel
          heading="Source files"
          files={[
            { label: "SearchContent.ts", path: "src/lib/graphql/queries/SearchContent.ts", content: searchQueryTs },
            { label: "search/route.ts", path: "src/app/api/search/route.ts", content: searchRouteTs },
            { label: "autocomplete/route.ts", path: "src/app/api/search/autocomplete/route.ts", content: autocompleteRouteTs },
            { label: "searchHighlight.ts", path: "src/lib/searchHighlight.ts", content: searchHighlightTs },
            { label: "searchSuggestions.ts", path: "src/lib/searchSuggestions.ts", content: searchSuggestionsTs },
            { label: "useSearchSuggestions.ts", path: "src/lib/useSearchSuggestions.ts", content: useSearchSuggestionsTs },
            { label: "SearchDemo.tsx", path: "src/app/demo/search/SearchDemo.tsx", content: searchDemoTs },
            { label: "SearchOverlay/index.tsx", path: "src/components/layout/SearchOverlay/index.tsx", content: searchOverlayTs },
            { label: "GetLocations.ts", path: "src/lib/graphql/queries/GetLocations.ts", content: locationsQueryTs },
            { label: "locations/nearby/route.ts", path: "src/app/api/locations/nearby/route.ts", content: nearbyRouteTs },
            { label: "geocode.ts", path: "src/lib/geocode.ts", content: geocodeTs },
            { label: "BranchFinder.tsx", path: "src/app/demo/search/BranchFinder.tsx", content: branchFinderTs },
          ]}
        />

      </div>
    </>
  );
}
