"use client";
import { useState, useCallback, useRef } from "react";
import HighlightedText from "@/components/ui/HighlightedText";
import SuggestionList from "@/components/ui/SuggestionList";
import type { SearchHighlight } from "@/lib/searchHighlight";
import { useSearchSuggestions } from "@/lib/useSearchSuggestions";

type Mode = "relevance" | "semantic";
type SearchResult = {
  title: string;
  url: string;
  score: number;
  pinned: boolean;
  trackUrl: string | null;
  highlight: SearchHighlight;
};
type SearchResponse = { total: number; items: SearchResult[] };

// One query per behaviour the page documents.
const EXAMPLES: Array<{ query: string; mode: Mode; shows: string }> = [
  {
    query: "mor",
    mode: "relevance",
    shows: "Autocomplete: half a word matches nothing useful in full-text, so the suggestions complete it. Pick one with the arrow keys and Enter.",
  },
  {
    query: "mortgage",
    mode: "relevance",
    shows: "Highlights: the matched term is marked in the title and in one passage from the page.",
  },
  {
    query: "morgage",
    mode: "relevance",
    shows: "Fuzzy: the typo still matches, and the highlight shows the word it matched. Autocomplete has no typo tolerance, so there are no suggestions.",
  },
  {
    query: "home loan",
    mode: "relevance",
    shows: "Synonyms: besides \"home\" and \"loan\", the highlight lands on \"mortgage\" - the indexed word behind the synonym.",
  },
  {
    query: "first-time buyer",
    mode: "relevance",
    shows: "Phrases: Graph marks \"first\", \"time\" and \"buyers\" as three tokens and marks each of them wherever it occurs. The site joins neighbouring marks and shows the passage that holds the whole phrase.",
  },
  {
    query: "inflation",
    mode: "semantic",
    shows: "Semantic: the first hits match the word itself and are highlighted. The ones below them match on meaning only, so Graph has nothing to mark and they show no snippet.",
  },
];

export default function SearchDemo() {
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<Mode>("relevance");
  const [fuzzy, setFuzzy] = useState(true);
  const [response, setResponse] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [example, setExample] = useState<string | null>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = useCallback((q: string, m: Mode, f: boolean) => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    if (!q || q.length < 2) {
      setResponse(null);
      return;
    }
    debounceRef.current = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&mode=${m}${f ? "" : "&fuzzy=0"}`);
        const data = await res.json();
        setResponse({ total: data.total ?? 0, items: data.items ?? [] });
      } catch {
        setResponse({ total: 0, items: [] });
      } finally {
        setLoading(false);
      }
    }, 300);
  }, []);

  const applySuggestion = useCallback((suggestion: string) => {
    setExample(null);
    setQuery(suggestion);
    search(suggestion, mode, fuzzy);
  }, [search, mode, fuzzy]);

  const typeahead = useSearchSuggestions(applySuggestion);

  const results = response?.items ?? [];

  return (
    <div data-component="SearchDemo" className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 space-y-4">
      <div className="flex gap-3">
        <input
          type="text"
          value={query}
          onChange={(e) => {
            setExample(null);
            setQuery(e.target.value);
            typeahead.suggest(e.target.value);
            search(e.target.value, mode, fuzzy);
          }}
          {...typeahead.inputProps}
          aria-label="Search published content"
          placeholder="Type to search published content…"
          className="flex-1 px-4 py-2 text-sm bg-surface border border-ghost-border rounded-xl text-on-surface placeholder:text-on-surface-variant/50 focus:outline-none focus:ring-2 focus:ring-brand/30"
        />
        <select
          value={mode}
          onChange={(e) => {
            const m = e.target.value as Mode;
            setMode(m);
            search(query, m, fuzzy);
          }}
          aria-label="Ranking mode"
          className="px-3 py-2 text-sm bg-surface border border-ghost-border rounded-xl text-on-surface focus:outline-none"
        >
          <option value="relevance">Relevance</option>
          <option value="semantic">Semantic</option>
        </select>
      </div>

      {typeahead.suggestions.length > 0 && (
        <div className="border border-ghost-border rounded-xl overflow-hidden py-2">
          <p className="px-5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">
            Suggestions
          </p>
          <SuggestionList {...typeahead.listProps} typed={query} />
        </div>
      )}

      <label className="flex items-center gap-2 text-xs text-on-surface-variant cursor-pointer">
        <input
          type="checkbox"
          checked={fuzzy}
          onChange={(e) => {
            setFuzzy(e.target.checked);
            search(query, mode, e.target.checked);
          }}
          className="accent-brand"
        />
        Fuzzy matching (typo tolerance) - sends{" "}
        <code className="bg-surface px-1 rounded font-mono">fuzzy: true</code>
      </label>

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-on-surface-variant">Try:</span>
          {EXAMPLES.map((ex) => (
            <button
              key={ex.query}
              type="button"
              aria-pressed={example === ex.query}
              onClick={() => {
                setExample(ex.query);
                setQuery(ex.query);
                setMode(ex.mode);
                typeahead.suggest(ex.query);
                search(ex.query, ex.mode, fuzzy);
              }}
              className={`px-3 py-1 rounded-lg text-xs font-mono transition-colors ${
                example === ex.query
                  ? "bg-brand-fill text-on-brand"
                  : "bg-surface text-on-surface-variant hover:text-brand"
              }`}
            >
              {ex.query}
              {ex.mode === "semantic" && " (semantic)"}
            </button>
          ))}
        </div>
        {example && (
          <p className="text-xs text-on-surface-variant leading-relaxed">
            {EXAMPLES.find((ex) => ex.query === example)?.shows}
          </p>
        )}
      </div>

      {loading && (
        <p className="text-xs text-on-surface-variant">Searching…</p>
      )}

      {!loading && response && (
        <p className="text-xs text-on-surface-variant">
          {response.total} result{response.total !== 1 ? "s" : ""} for{" "}
          <strong className="text-on-surface">&ldquo;{query}&rdquo;</strong>
          {" "}· <span className="font-mono">{mode}</span> ranking
        </p>
      )}

      {results.length > 0 && (
        <ul className="space-y-2 divide-y divide-ghost-border">
          {results.map((r) => (
            <li
              key={r.url}
              className={`pt-2 first:pt-0 text-sm${
                r.pinned
                  ? " -mx-3 px-3 py-2 rounded-lg bg-brand/10 dark:bg-brand-fill/10 ring-1 ring-emerald-300/40"
                  : ""
              }`}
            >
              <div className="flex items-center justify-between gap-4">
                <div className="flex items-center gap-2 min-w-0">
                  <a
                    href={r.url}
                    className="text-brand hover:underline truncate"
                    onClick={(e) => {
                      e.preventDefault();
                      if (r.trackUrl) fetch(r.trackUrl, { method: "GET", mode: "no-cors", keepalive: true }).catch(() => {});
                      window.location.href = r.url;
                    }}
                  >
                    {r.highlight.title ? <HighlightedText segments={r.highlight.title} /> : r.title}
                  </a>
                  {r.pinned && (
                    <span className="shrink-0 rounded-full bg-brand/10 dark:bg-brand-fill/20 text-brand dark:text-brand text-[10px] font-medium uppercase tracking-wide px-2 py-0.5">
                      Pinned
                    </span>
                  )}
                </div>
                {!r.pinned && (
                  <span className="text-xs font-mono text-on-surface-variant shrink-0">
                    {r.score.toFixed(3)}
                  </span>
                )}
              </div>
              {r.highlight.snippet && (
                <p className="text-xs leading-relaxed text-on-surface-variant mt-1">
                  <HighlightedText segments={r.highlight.snippet} />
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {!loading && query.length >= 2 && results.length === 0 && response && (
        <p className="text-xs text-on-surface-variant italic">No results found.</p>
      )}

      {response && (
        <details className="group border border-ghost-border rounded-2xl overflow-hidden">
          <summary className="flex items-center justify-between px-5 py-3 cursor-pointer bg-surface-low hover:bg-surface-low/80 transition-colors list-none select-none">
            <span className="text-xs font-semibold text-on-surface">Underlying response - GET /api/search</span>
            <span className="text-xs text-on-surface-variant">JSON</span>
          </summary>
          <pre className="bg-surface-lowest p-4 text-xs font-mono text-on-surface-variant overflow-auto leading-relaxed max-h-96">
            <code>{JSON.stringify(response, null, 2)}</code>
          </pre>
        </details>
      )}

      <p className="text-xs text-on-surface-variant border-t border-ghost-border pt-3">
        Calls <code className="bg-surface px-1 rounded font-mono">/api/search</code> and{" "}
        <code className="bg-surface px-1 rounded font-mono">/api/search/autocomplete</code> with{" "}
        <code className="bg-surface px-1 rounded font-mono">cache: &ldquo;no-store&rdquo;</code>
        {" "}- kept out of the Next.js Data Cache; Graph&apos;s own response cache still applies.
      </p>
    </div>
  );
}
