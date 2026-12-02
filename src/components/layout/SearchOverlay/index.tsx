"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import Link from "next/link";
import HighlightedText from "@/components/ui/HighlightedText";
import SuggestionList from "@/components/ui/SuggestionList";
import type { SearchHighlight } from "@/lib/searchHighlight";
import { DEFAULT_SITE_SETTINGS, type SiteSettingsStrings } from "@/lib/siteSettings";
import { useSearchSuggestions } from "@/lib/useSearchSuggestions";

interface SearchResult {
  title:     string;
  url:       string;
  score:     number;
  pinned:    boolean;
  trackUrl:  string | null;
  highlight: SearchHighlight;
}

type SearchMode = "relevance" | "semantic";

interface Props {
  onClose: () => void;
  /** UI strings from the SiteSettings block; defaults keep the overlay working without CMS data. */
  labels?: SiteSettingsStrings;
}

export default function SearchOverlay({ onClose, labels = DEFAULT_SITE_SETTINGS }: Props) {
  const [query,   setQuery]   = useState("");
  const [mode,    setMode]    = useState<SearchMode>("relevance");
  const [weight,  setWeight]  = useState(0.5);
  const [fuzzy,   setFuzzy]   = useState(true);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [total,   setTotal]   = useState(0);
  const [loading, setLoading] = useState(false);
  const inputRef  = useRef<HTMLInputElement>(null);
  const timerRef  = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the newest request may write results; typing fast otherwise lets a slow
  // earlier response land after (and overwrite) a newer one.
  const requestRef = useRef<AbortController | null>(null);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    requestRef.current?.abort();
  }, []);

  useEffect(() => {
    // Focus returns to whatever opened the overlay when it closes.
    const opener = document.activeElement as HTMLElement | null;
    inputRef.current?.focus();

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("keydown", handleKey);
      opener?.focus();
    };
  }, [onClose]);

  const runSearch = useCallback(async (q: string, m: SearchMode, w: number, f: boolean) => {
    requestRef.current?.abort();
    if (q.length < 2) { setResults([]); setTotal(0); setLoading(false); return; }

    const controller = new AbortController();
    requestRef.current = controller;
    setLoading(true);
    try {
      const base = m === "semantic"
        ? `/api/search?q=${encodeURIComponent(q)}&mode=semantic&weight=${w}`
        : `/api/search?q=${encodeURIComponent(q)}&mode=relevance`;
      const res = await fetch(f ? base : `${base}&fuzzy=0`, { signal: controller.signal });
      const data = res.ok ? await res.json() : {};
      setResults(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (error) {
      if (controller.signal.aborted) return;
      console.error("[SearchOverlay] Search failed:", error);
      setResults([]);
      setTotal(0);
    } finally {
      if (requestRef.current === controller) setLoading(false);
    }
  }, []);

  // A picked suggestion is a finished phrase: search it at once, no debounce.
  const applySuggestion = useCallback((suggestion: string) => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setQuery(suggestion);
    runSearch(suggestion, mode, weight, fuzzy);
  }, [runSearch, mode, weight, fuzzy]);

  const typeahead = useSearchSuggestions(applySuggestion);

  const handleQueryChange = (value: string) => {
    setQuery(value);
    typeahead.suggest(value);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => runSearch(value, mode, weight, fuzzy), 300);
  };

  const handleModeChange = (m: SearchMode) => {
    setMode(m);
    if (query.length >= 2) runSearch(query, m, weight, fuzzy);
  };

  const handleWeightChange = (w: number) => {
    setWeight(w);
    if (query.length >= 2) runSearch(query, mode, w, fuzzy);
  };

  const handleFuzzyChange = (f: boolean) => {
    setFuzzy(f);
    if (query.length >= 2) runSearch(query, mode, weight, f);
  };

  return (
    <div
      data-component="SearchOverlay"
      className="fixed inset-0 z-[100] bg-black/50 flex items-start justify-center pt-24 px-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Search"
        className="bg-surface-lowest rounded-2xl shadow-2xl w-full max-w-2xl border border-ghost-border overflow-hidden"
      >
        {/* Input */}
        <div className="flex items-center gap-3 px-5 py-4 border-b border-ghost-border">
          <svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0 text-on-surface-variant">
            <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12.5 12.5L16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            ref={inputRef}
            type="search"
            aria-label={labels.searchPlaceholder}
            placeholder={labels.searchPlaceholder}
            value={query}
            onChange={(e) => handleQueryChange(e.target.value)}
            {...typeahead.inputProps}
            className="flex-1 bg-transparent text-sm text-on-surface placeholder:text-on-surface-variant outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close search"
            className="text-xs text-on-surface-variant hover:text-on-surface transition-colors"
          >
            ESC
          </button>
        </div>

        {/* Mode toggle */}
        <div className="flex gap-1 px-5 py-3 border-b border-ghost-border">
          {(["relevance", "semantic"] as SearchMode[]).map((m) => (
            <button
              key={m}
              onClick={() => handleModeChange(m)}
              className={`px-3 py-1 rounded-lg text-xs font-medium capitalize transition-colors ${
                mode === m
                  ? "bg-brand-fill text-on-brand"
                  : "text-on-surface-variant hover:text-brand"
              }`}
            >
              {m}
            </button>
          ))}
          <button
            type="button"
            onClick={() => handleFuzzyChange(!fuzzy)}
            aria-pressed={fuzzy}
            title="Typo-tolerant matching (Damerau-Levenshtein edit distance)"
            className={`ml-auto px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
              fuzzy
                ? "bg-brand-fill text-on-brand"
                : "text-on-surface-variant hover:text-brand"
            }`}
          >
            Fuzzy
          </button>
          <span className="text-xs text-on-surface-variant self-center">
            {mode === "semantic" ? "Vector similarity" : "Keyword (BM25)"}
          </span>
        </div>

        {/* Semantic weight slider */}
        {mode === "semantic" && (
          <div className="flex items-center gap-3 px-5 py-3 border-b border-ghost-border">
            <span className="text-xs text-on-surface-variant shrink-0">BM25</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={weight}
              onChange={(e) => handleWeightChange(parseFloat(e.target.value))}
              className="flex-1 accent-brand h-1.5 cursor-pointer"
            />
            <span className="text-xs text-on-surface-variant shrink-0">Semantic</span>
            <span className="text-xs font-mono text-brand w-8 text-right shrink-0">
              {weight.toFixed(2)}
            </span>
          </div>
        )}

        {/* Suggestions + results */}
        <div className="max-h-96 overflow-y-auto">
          {typeahead.suggestions.length > 0 && (
            <div className="border-b border-ghost-border py-2">
              <p className="px-5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-on-surface-variant">
                Suggestions
              </p>
              <SuggestionList {...typeahead.listProps} typed={query} />
            </div>
          )}

          {loading && (
            <div className="px-5 py-8 text-sm text-center text-on-surface-variant">
              {labels.searchLoadingText}
            </div>
          )}

          {!loading && query.length >= 2 && results.length === 0 && (
            <div className="px-5 py-8 text-sm text-center text-on-surface-variant">
              {labels.searchNoResultsText.replace("{query}", query)}
            </div>
          )}

          {!loading && results.length > 0 && (
            <ul>
              {results.map((r) => (
                <li key={r.url}>
                  <Link
                    href={r.url}
                    onClick={() => {
                      onClose();
                      if (r.trackUrl) fetch(r.trackUrl, { method: "GET", mode: "no-cors", keepalive: true }).catch(() => {});
                    }}
                    className={`flex items-center justify-between gap-4 px-5 py-3 transition-colors group ${
                      r.pinned
                        ? "bg-brand/10 hover:bg-brand/20"
                        : "hover:bg-surface-low"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium text-on-surface group-hover:text-brand transition-colors truncate">
                          {r.highlight.title ? <HighlightedText segments={r.highlight.title} /> : r.title}
                        </span>
                        {r.pinned && (
                          <span className="shrink-0 rounded-full bg-brand/15 text-brand text-[10px] font-medium uppercase tracking-wide px-2 py-0.5">
                            Pinned
                          </span>
                        )}
                      </div>
                      {r.highlight.snippet && (
                        <p className="text-xs leading-relaxed text-on-surface-variant mt-1 line-clamp-2">
                          <HighlightedText segments={r.highlight.snippet} />
                        </p>
                      )}
                      <div className="text-xs text-on-surface-variant mt-0.5 truncate max-w-md">
                        {r.url}
                      </div>
                    </div>
                    {!r.pinned && (
                      <span className="shrink-0 text-xs tabular-nums text-on-surface-variant opacity-60 text-right">
                        <span className="block">{r.score.toFixed(2)}</span>
                        <span className="block text-[10px] uppercase tracking-wide">
                          {mode === "semantic" ? "similarity" : "BM25"}
                        </span>
                      </span>
                    )}
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {!loading && query.length < 2 && (
            <div className="px-5 py-8 text-sm text-center text-on-surface-variant">
              {labels.searchMinCharsText}
            </div>
          )}
        </div>

        {/* Footer */}
        {!loading && results.length > 0 && (
          <div className="px-5 py-2 border-t border-ghost-border text-xs text-on-surface-variant text-right">
            {total} result{total !== 1 ? "s" : ""}
          </div>
        )}
      </div>
    </div>
  );
}
