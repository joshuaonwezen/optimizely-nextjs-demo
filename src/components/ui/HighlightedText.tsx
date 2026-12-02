import type { HighlightSegment } from "@/lib/searchHighlight";

type Variant = "match" | "typed";

// Tailwind's preflight leaves <mark> on the browser default (black on yellow),
// so both variants set a background and a color.
const MARK_CLASSES: Record<Variant, string> = {
  // A term Graph matched in the content. The negative margin lets the tint
  // overhang the word without pushing the punctuation after it away.
  match: "-mx-0.5 rounded-[3px] bg-brand/15 px-0.5 text-inherit",
  // The part of a suggestion the visitor has typed so far.
  typed: "bg-transparent font-semibold text-on-surface",
};

interface Props {
  segments: HighlightSegment[];
  variant?: Variant;
}

// Renders highlight segments as text nodes and <mark> elements. The text comes
// from the search index, so it is never set as HTML.
export default function HighlightedText({ segments, variant = "match" }: Props) {
  return (
    <span data-component="HighlightedText">
      {segments.map((segment, index) =>
        segment.match ? (
          <mark key={index} className={MARK_CLASSES[variant]}>
            {segment.text}
          </mark>
        ) : (
          segment.text
        )
      )}
    </span>
  );
}
