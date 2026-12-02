"use client";

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";

const DEBOUNCE_MS = 150;

export function suggestionOptionId(listId: string, index: number): string {
  return `${listId}-option-${index}`;
}

/**
 * Type-ahead for a search box, backed by /api/search/autocomplete. Returns the
 * props for the two halves of an ARIA combobox: the input, which keeps focus the
 * whole time, and the suggestion listbox it controls (SuggestionList).
 */
export function useSearchSuggestions(onSelect: (suggestion: string) => void) {
  const listId = useId();
  const [suggestions, setSuggestions] = useState<string[]>([]);
  // -1 means no suggestion is active and Enter is left alone.
  const [activeIndex, setActiveIndex] = useState(-1);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Only the newest request may answer; typing fast otherwise lets a slow
  // earlier response land after (and overwrite) a newer one.
  const requestRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    requestRef.current?.abort();
  }, []);

  useEffect(() => cancel, [cancel]);

  const show = useCallback((next: string[]) => {
    setSuggestions(next);
    setActiveIndex(-1);
  }, []);

  const clear = useCallback(() => {
    cancel();
    show([]);
  }, [cancel, show]);

  const suggest = useCallback((typed: string) => {
    cancel();
    const q = typed.trim();
    if (q.length < 2) {
      show([]);
      return;
    }

    timerRef.current = setTimeout(async () => {
      const controller = new AbortController();
      requestRef.current = controller;
      try {
        const res = await fetch(`/api/search/autocomplete?q=${encodeURIComponent(q)}`, { signal: controller.signal });
        const data = res.ok ? await res.json() : {};
        if (!controller.signal.aborted) show(data.suggestions ?? []);
      } catch {
        if (!controller.signal.aborted) show([]);
      }
    }, DEBOUNCE_MS);
  }, [cancel, show]);

  const select = useCallback((suggestion: string) => {
    clear();
    onSelect(suggestion);
  }, [clear, onSelect]);

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(suggestionOptionId(listId, activeIndex))?.scrollIntoView({ block: "nearest" });
  }, [listId, activeIndex]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (suggestions.length === 0 || e.nativeEvent.isComposing) return;

    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      // The arrows cycle through the suggestions and "none", so the visitor can
      // always get back to the text they typed.
      const slots = suggestions.length + 1;
      const step = e.key === "ArrowDown" ? 1 : -1;
      setActiveIndex((index) => ((index + 1 + step + slots) % slots) - 1);
    } else if (e.key === "Enter" && activeIndex >= 0) {
      e.preventDefault();
      select(suggestions[activeIndex]);
    }
  };

  return {
    suggestions,
    suggest,
    clear,
    inputProps: {
      role: "combobox" as const,
      "aria-autocomplete": "list" as const,
      "aria-expanded": suggestions.length > 0,
      "aria-controls": listId,
      "aria-activedescendant": activeIndex >= 0 ? suggestionOptionId(listId, activeIndex) : undefined,
      onKeyDown,
    },
    listProps: { id: listId, suggestions, activeIndex, onSelect: select },
  };
}
