import HighlightedText from "@/components/ui/HighlightedText";
import { matchTyped } from "@/lib/searchSuggestions";
import { suggestionOptionId } from "@/lib/useSearchSuggestions";

interface Props {
  /** The listbox id the input's aria-controls points at. */
  id: string;
  suggestions: string[];
  /** What the visitor typed so far; emphasised inside each suggestion. */
  typed: string;
  activeIndex: number;
  onSelect: (suggestion: string) => void;
}

// The listbox half of a search combobox: spread useSearchSuggestions().listProps
// into it. Rows are picked by click, or with the arrow keys and Enter from the input.
export default function SuggestionList({ id, suggestions, typed, activeIndex, onSelect }: Props) {
  return (
    <ul data-component="SuggestionList" id={id} role="listbox" aria-label="Search suggestions">
      {suggestions.map((suggestion, index) => (
        <li
          key={suggestion}
          id={suggestionOptionId(id, index)}
          role="option"
          aria-selected={index === activeIndex}
          // A mousedown would take focus out of the input before the click lands.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onSelect(suggestion)}
          className={`flex cursor-pointer items-center gap-3 px-5 py-2 text-sm text-on-surface-variant transition-colors ${
            index === activeIndex ? "bg-surface-low" : "hover:bg-surface-low"
          }`}
        >
          <svg width="14" height="14" viewBox="0 0 18 18" fill="none" aria-hidden="true" className="shrink-0 opacity-60">
            <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M12.5 12.5L16 16" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <span className="truncate">
            <HighlightedText segments={matchTyped(suggestion, typed)} variant="typed" />
          </span>
        </li>
      ))}
    </ul>
  );
}
