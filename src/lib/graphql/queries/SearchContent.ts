import { HIGHLIGHT_END, HIGHLIGHT_START } from "@/lib/searchHighlight";

// _fulltext(highlight) returns every searchable fragment of the hit as an array,
// with each matched term wrapped in the two tokens. Fragments that did not match
// come back whole and unmarked; /api/search keeps one marked passage per result
// (buildHighlight in src/lib/searchHighlight.ts). Synonym matches are marked, and
// fuzzy ones when the first two letters are right. A hit that is only a semantic
// match has no marks at all.
const HIGHLIGHTED_FRAGMENTS = `_fulltext(highlight: { enabled: true, startToken: "${HIGHLIGHT_START}", endToken: "${HIGHLIGHT_END}" })`;

export const SEARCH_RELEVANCE_QUERY = /* GraphQL */ `
  query SearchRelevance($query: String!, $locale: [Locales], $fuzzy: Boolean) {
    SEO(
      locale: $locale
      where: { _fulltext: { match: $query, synonyms: [ONE], fuzzy: $fuzzy } }
      orderBy: { _ranking: RELEVANCE }
      limit: 10
      pinned: { phrase: $query }
      tracking: { phrase: $query, source: "/search" }
    ) {
      total
      items {
        _track
        _score
        ${HIGHLIGHTED_FRAGMENTS}
        _metadata {
          displayName
          url { default }
        }
      }
    }
  }
`;

// Category filtering and faceting run on the CMS taxonomy (_itemMetadata.categories),
// not the legacy ArticlePage.category enum. Bucket names come back as term URIs
// (cms://taxonomy/categories/<key>); resolve labels with src/lib/taxonomy.ts.
// `tags` is a separate free-text axis and still uses the string array property.
export const SEARCH_FACETED_QUERY = /* GraphQL */ `
  query SearchFaceted($query: String!, $categories: [String], $tags: [String!], $locale: [Locales], $fuzzy: Boolean) {
    ArticlePage(
      locale: $locale
      where: {
        _fulltext: { match: $query, fuzzy: $fuzzy }
        _itemMetadata: { categories: { in: $categories } }
        tags: { in: $tags }
      }
      orderBy: { _ranking: RELEVANCE }
      limit: 10
      tracking: { phrase: $query, source: "/demo/listing" }
    ) {
      total
      items {
        _score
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
  }
`;

// autocomplete returns matching VALUES of queryable fields, not documents, and
// only for words of up to 10 characters. Keep it out of the search queries above:
// on a type that also selects items, the autocomplete value narrows the result
// set to the items carrying a matching value.
export const AUTOCOMPLETE_QUERY = /* GraphQL */ `
  query Autocomplete($value: String!, $locale: [Locales]) {
    ArticlePage(locale: $locale) {
      autocomplete {
        tags(limit: 5, value: $value)
      }
    }
    TraditionalPage(locale: $locale) {
      autocomplete {
        navLabel(limit: 8, value: $value)
      }
    }
    ConsultantPage(locale: $locale) {
      autocomplete {
        expertise(limit: 8, value: $value)
      }
    }
    SEO(locale: $locale) {
      autocomplete {
        _metadata {
          url { default(limit: 6, value: $value) }
        }
      }
    }
  }
`;

export const SEARCH_SEMANTIC_QUERY = /* GraphQL */ `
  query SearchSemantic($query: String!, $weight: Float!, $locale: [Locales], $fuzzy: Boolean) {
    SEO(
      locale: $locale
      where: { _fulltext: { match: $query, synonyms: [ONE], fuzzy: $fuzzy } }
      orderBy: { _ranking: SEMANTIC, _semanticWeight: $weight }
      limit: 10
      pinned: { phrase: $query }
      tracking: { phrase: $query, source: "/search" }
    ) {
      total
      items {
        _track
        _score
        ${HIGHLIGHTED_FRAGMENTS}
        _metadata {
          displayName
          url { default }
        }
      }
    }
  }
`;
