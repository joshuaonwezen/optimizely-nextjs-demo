import { type NextRequest, NextResponse } from "next/server";
import { graphClient } from "@/lib/optimizely/graphClient";
import { AUTOCOMPLETE_QUERY } from "@/lib/graphql/queries/SearchContent";
import { mergeSuggestions } from "@/lib/searchSuggestions";

const SUGGESTION_LIMIT = 5;

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const q = searchParams.get("q")?.trim() ?? "";
  const locale = [searchParams.get("locale") ?? "en"];

  if (!q || q.length < 2) {
    return NextResponse.json({ suggestions: [], tags: [], paths: [] });
  }

  try {
    // No "use cache" boundary: user-typed input must never be cached, or every
    // unique keystroke becomes a permanent cache entry.
    const result = await graphClient().request(AUTOCOMPLETE_QUERY, { value: q, locale });

    const tags: string[]      = result?.ArticlePage?.autocomplete?.tags ?? [];
    const navLabels: string[] = result?.TraditionalPage?.autocomplete?.navLabel ?? [];
    const expertise: string[] = result?.ConsultantPage?.autocomplete?.expertise ?? [];

    return NextResponse.json({
      // Phrases to search for, merged from every field that holds topic-like values.
      suggestions: mergeSuggestions(q, [navLabels, expertise, tags], SUGGESTION_LIMIT),
      tags,
      paths: result?.SEO?.autocomplete?._metadata?.url?.default ?? [],
    });
  } catch (error) {
    console.error("[Autocomplete] Query failed:", error);
    return NextResponse.json({ error: "Autocomplete failed" }, { status: 500 });
  }
}
