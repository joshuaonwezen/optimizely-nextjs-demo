import fs from "fs";
import path from "path";
import type { Metadata } from "next";
import Link from "next/link";
import { type FxDecision } from "@/lib/optimizely/experimentation";
import { getOptimizelyUser } from "@/lib/optimizely/user";
import { getVisitorContext } from "@/lib/optimizely/visitor";
import DemoHero from "@/components/demo/DemoHero";
import { StepBadge } from "@/components/ui/StepBadge";
import CodeBlock from "@/components/demo/CodeBlock";
import Step from "@/components/demo/Step";
import KeyPoints from "@/components/demo/KeyPoints";
import SourcePanel from "@/components/demo/SourcePanel";
import { Callout } from "@/components/blocks/CalloutBlock";
import DemoSectionHeading from "@/components/demo/DemoSectionHeading";

export const dynamic = "force-dynamic";

const userTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/optimizely/user.ts"),
  "utf8"
);
const visitorTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/optimizely/visitor.ts"),
  "utf8"
);
const profileTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/optimizely/profile.ts"),
  "utf8"
);
const variationContainerTsx = fs.readFileSync(
  path.join(process.cwd(), "src/components/blocks/VariationContainerBlock/index.tsx"),
  "utf8"
);
const variationContainerClientTsx = fs.readFileSync(
  path.join(process.cwd(), "src/components/blocks/VariationContainerBlock/VariationContainerClient.tsx"),
  "utf8"
);
const requestVariationsTs = fs.readFileSync(
  path.join(process.cwd(), "src/lib/optimizely/requestVariations.ts"),
  "utf8"
);

export const metadata: Metadata = {
  title: "Experimentation Demo",
};

// Small lucide-style icons for the Serve pipeline; inherit the chip's accent via currentColor.
const ICON_ZAP = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
  </svg>
);
const ICON_DATABASE = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
    <ellipse cx="12" cy="5" rx="9" ry="3" />
    <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
    <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
  </svg>
);
const ICON_ACTIVITY = (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className="w-3.5 h-3.5" aria-hidden="true">
    <path d="M22 12h-4l-3 9L9 3l-3 9H2" />
  </svg>
);

const CONNECTION_GRAPH_SNIPPET = `# The variation key becomes a Graph filter. For a visitor bucketed into "business":
query {
  _Content(
    where: { _metadata: { url: { default: { eq: "/en/" } } } }
    variation: { include: SOME, value: ["business"], includeOriginal: true }
  ) {
    items {
      _metadata { variation }   # "business", or null for the base page
    }
  }
}`;


const BUCKETING_SNIPPET = `// The component that fires the decision event, client-side
// flagKey is passed in from the page - it was encoded in the URL by middleware:
//   /pricing → /pricing/__v_checkout_layout--single_step
// The content route parses it back out.
// No decideAll() here - the flagKey is already known from the route.

"use client";
export function DecisionEvent({ flagKey }: { flagKey: string }) {
  useEffect(() => {
    const userId = getCookie("optimizelyEndUserId");
    if (!userId) return;
    void getOptimizelyBrowserClient().then((client) => {
      if (!client) return;
      const ua = navigator.userAgent;
      const device = /mobile|android|iphone|ipad/i.test(ua) ? "mobile" : "desktop";
      const persona = getCookie("persona");
      // Attributes MUST mirror what middleware used (it produced the served
      // variation) - including logged_in - or the decision event can land on a
      // different variation than the one that was rendered.
      const ctx = client.createUserContext(userId, {
        device,
        hostname: window.location.hostname,
        logged_in: !!getCookie("bucketing_id"),
        ...(persona ? { persona } : {}),
      });
      ctx?.decide(flagKey, []); // fire decision event for this flag only
    });
  }, [flagKey]);
  return null;
}

// The catch-all content route
// flagKey comes from the URL segment, not from a client-side SDK call.
// flagVariations = [{ flagKey: "homepage", variationKey: "business" }]
const { cleanSlug, activeVariations, flagVariations } = extractVariations(slug);
const servedVariation = page._metadata?.variation ?? null;
const servedFlagKey = flagVariations.find((fv) => fv.variationKey === servedVariation)?.flagKey ?? null;

return (
  <>
    <OptimizelyComponent content={page} />
    {servedFlagKey && <DecisionEvent flagKey={servedFlagKey} />}
  </>
);`;


const DECISION_SNIPPET = `// Server component - client and userId are resolved upstream
// (same pattern as middleware: createInstance with a 60s-cached datafile).

const userCtx = client.createUserContext(userId, attributes);

// Evaluate without firing a decision event:
const decision = userCtx.decide(
  "checkout_layout",
  [OptimizelyDecideOption.DISABLE_DECISION_EVENT],
);
if (!decision.enabled) return null;

// Variation will be rendered - fire the decision event:
void userCtx.decide("checkout_layout");

// Variables come back typed - cast to the type you expect:
const headline = decision.variables.headline as string;
const subheadline = decision.variables.subheadline as string;
return <Hero headline={headline} subheadline={subheadline} variation={decision.variationKey} />;`;

const VARIATIONS_SNIPPET = `// The catch-all content route
// Middleware rewrites: /pricing → /pricing/__v_checkout_layout--single_step
// Both flagKey and variationKey are encoded in the URL segment so the page
// knows which flag to fire the decision event for - no extra SDK call needed.
// Keep parsing in one module, shared with middleware:
// a malformed segment parses to null instead of an undefined variation key.
import { isVariationSegment, parseVariationSegment } from "@/lib/optimizely/variationPath";

function extractVariations(slug) {
  const cleanSlug = slug?.filter((s) => !isVariationSegment(s));
  const flagVariations = slug
    ?.map(parseVariationSegment)
    .filter((fv) => fv !== null) ?? [];
  return {
    cleanSlug,
    activeVariations: flagVariations.map((fv) => fv.variationKey), // for Graph filter
    flagVariations,                                                  // for decision event
  };
}

async function CmsPage({ params }) {
  const { slug } = await params;
  const { cleanSlug, activeVariations, flagVariations } = extractVariations(slug);

  // Pass variation keys to Graph - same filter as always, now sourced from URL not cookies.
  // stored: false opts out of Graph stored queries, which would otherwise freeze the
  // variation value from the first request and serve it to every visitor.
  const variationOption = activeVariations.length > 0
    ? {
        variation: { include: "SOME" as const, value: activeVariations, includeOriginal: true },
        stored: false,
      }
    : undefined;

  const client = getClient();
  const items = await client.getContentByPath(\`/\${cleanSlug.join("/")}/\`, variationOption);
  const page = items.find((i) => activeVariations.includes(i._metadata?.variation)) ?? items[0];

  // Look up flagKey by the variationKey Graph actually served
  const servedVariation = page._metadata?.variation ?? null;
  const servedFlagKey = flagVariations.find((fv) => fv.variationKey === servedVariation)?.flagKey ?? null;

  return (
    <>
      <OptimizelyComponent content={page} />
      {servedFlagKey && <DecisionEvent flagKey={servedFlagKey} />}
    </>
  );
}`;

const GRAPH_QUERY_SNIPPET = `# Theoretical GraphQL generated by getContentByPath("/en/", variationFilter)
# when the user is bucketed into the "personal" variation:

query {
  _Content(
    where: {
      _metadata: { url: { default: { eq: "/en/" } } }
    }
    variation: {
      include: SOME
      value: ["personal"]
      includeOriginal: true   # always include the base - safe fallback for non-experiment users
    }
    limit: 10
  ) {
    items {
      _metadata {
        key
        version
        variation       # "personal" | null (base version)
        url { default }
      }
      ... on HomePage {
        composition { ... }
      }
    }
  }
}

# Graph returns TWO items:
#   items[0] → base homepage          (variation: null)
#   items[1] → "personal" variation   (variation: "personal")
#
# The code picks items[1] because it matches activeVariations.
# If no matching CMS variation exists, includeOriginal: true ensures
# items[0] (the base) is returned - experiment is safe to deploy before
# editors create any CMS variations.`;

const MIDDLEWARE_SNIPPET = `// Edge middleware
import { createInstance, createStaticProjectConfigManager, OptimizelyDecideOption }
  from "@optimizely/optimizely-sdk/universal";

export const VARIATION_MARKER = "__v_";   // arbitrary - pick anything URL-safe
const MAX_CMS_VARIATIONS = 3; // safety backstop; cms_content is the real control

// An experiment names its page in the cms_content variation variable: comma-separated
// "key:locale@host" entries (content key; locale and site host optional). No URLs, so a
// renamed page keeps its experiment.
function targetsPage(cmsContent, page) {
  if (!page || typeof cmsContent !== "string") return false;
  return cmsContent.split(",").some((raw) => {
    const [rest = "", host = ""] = raw.trim().split("@");
    const [key = "", locale = ""] = rest.split(":");
    return key.toLowerCase().replace(/-/g, "") === page.key
      && (!locale || locale.toLowerCase() === page.locale.toLowerCase())
      && (!host || host.toLowerCase() === page.host);
  });
}

export async function middleware(request: NextRequest) {
  const response = NextResponse.next();

  // Set a stable visitor ID (not httpOnly - browser SDK reads it for decision events).
  const userId = request.cookies.get("optimizelyEndUserId")?.value ?? crypto.randomUUID();
  if (!request.cookies.get("optimizelyEndUserId")) {
    response.cookies.set("optimizelyEndUserId", userId, {
      maxAge: 60 * 60 * 24 * 365, sameSite: "lax", path: "/",
    });
  }

  // Skip API routes and already-rewritten paths.
  if (request.nextUrl.pathname.startsWith("/api/")) return response;
  if (request.nextUrl.pathname.includes(VARIATION_MARKER)) return response;

  // Fetch datafile with 60s edge cache (Vercel CDN caches this automatically).
  const datafile = await fetch(DATAFILE_URL, { next: { revalidate: 60 } }).then((r) => r.text());

  const client = createInstance({
    projectConfigManager: createStaticProjectConfigManager({ datafile }),
    requestHandler: noOpRequestHandler, // no HTTP needed - static config only
  });

  const ctx = client.createUserContext(userId, { device, hostname, logged_in, persona });
  const decisions = ctx.decideAll([OptimizelyDecideOption.DISABLE_DECISION_EVENT]);

  // The page this path resolves to ({ key, locale, host }). /api/cms-content-targets lists
  // the URLs of every page a flag targets (from Graph, cached); try them in the order the
  // page route does, first hit wins.
  const page = resolvePage(buildUrlCandidates(request.nextUrl.pathname), await loadContentTargetUrls());

  // Keep only CMS-content experiments (cms_flag) whose cms_content names THIS page.
  // A visitor may match many experiments across the site; only the one authored on
  // the current page should be applied here - this is what keeps the cache clean.
  // Sorted by variationKey for a stable ISR cache key, then capped as a backstop.
  const activeDecisions = Object.values(decisions)
    .filter((d) => d.enabled && d.variationKey && d.variationKey !== "off")
    .filter((d) => d.variables?.cms_flag === true)
    .filter((d) => targetsPage(d.variables?.cms_content, page))
    .sort((a, b) => (a.variationKey as string).localeCompare(b.variationKey as string))
    .slice(0, MAX_CMS_VARIATIONS);

  if (activeDecisions.length === 0) return response;

  // Rewrite URL: /pricing → /pricing/__v_checkout_layout--single_step
  // Each segment encodes flagKey--variationKey so the page knows which flag fired.
  // The user sees /savings in the browser - the rewrite is transparent.
  // Next.js catches each rewritten path as a separate ISR cache entry.
  const url = request.nextUrl.clone();
  const variationSuffix = activeDecisions
    .map((d) => \`__v_\${d.flagKey}--\${d.variationKey}\`)
    .join("/");
  url.pathname = url.pathname.replace(/\\/$/, "") + \`/\${variationSuffix}\`;
  return NextResponse.rewrite(url, { headers: response.headers });
}`;

const VARIATION_MODEL_SNIPPET = `// src/components/blocks/VariationItemBlock/index.tsx (simplified)
export const VariationItemBlockType = contentType({
  key: "VariationItemBlock",
  displayName: "Variation",
  baseType: "_component",
  properties: {
    variationKey: { type: "string", isRequired: true },   // = the FX variation key
    blocks: {
      type: "array",
      items: {
        type: "content",                 // inline-expanded by Graph in the page query
        allowedTypes: ["_component"],
        restrictedTypes: [...CONTENT_AREA_EXCLUDES, "VariationContainerBlock"],
      },
    },
  },
});

// src/components/blocks/VariationContainerBlock/index.tsx (simplified)
export const VariationContainerBlockType = contentType({
  key: "VariationContainerBlock",
  displayName: "Variation Container",
  baseType: "_component",
  compositionBehaviors: ["sectionEnabled"],   // a content area rules out elementEnabled
  properties: {
    flagKey: { type: "string", isRequired: true },
    // The first Variation is the fallback
    variations: { type: "array", items: { type: "content", allowedTypes: [VariationItemBlockType] } },
  },
});`;

const VARIATION_PICK_SNIPPET = `// src/lib/optimizely/requestVariations.ts - a per-request store
const store = cache(() => ({ flagVariations: [] as FlagVariation[] }));
export function setRequestFlagVariations(v: FlagVariation[]) { store().flagVariations = v; }
export function edgeVariationFor(flagKey: string) {
  return store().flagVariations.find((fv) => fv.flagKey === flagKey)?.variationKey ?? null;
}

// src/app/[[...slug]]/page.tsx - the catch-all records the middleware's __v_ segments
const { flagVariations } = extractVariations(slug);
setRequestFlagVariations(flagVariations);

// VariationContainerBlock - a server component
const edgeKey = edgeVariationFor(flagKey);
if (edgeKey !== null) {
  // Middleware decided this flag: render that variation only, no flicker
  const shown = variations.find((v) => v.variationKey === edgeKey) ?? variations[0];
  return <>{render(shown)}<FxBucketingEvent flagKey={flagKey} /></>;
}
// No segment: server-render every variation, let the browser pick one
return (
  <VariationContainerClient
    flagKey={flagKey}
    variants={variations.map((v) => ({ key: v.variationKey, node: render(v) }))}
  />
);

// VariationContainerClient - "use client"
const decision = useFxDecision(flagKey);   // null until the datafile loads
const shown = variants.find((v) => v.key === decision?.variationKey) ?? variants[0];`;



function FlagCard({ decision }: { decision: FxDecision }) {
  const hasVars = Object.keys(decision.variables).length > 0;
  return (
    <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <code className="font-mono text-sm font-semibold text-on-surface break-all">
          {decision.flagKey}
        </code>
        <span
          className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
            decision.enabled
              ? "bg-brand/10 text-brand"
              : "bg-surface-low text-on-surface-variant"
          }`}
        >
          {decision.enabled ? "enabled" : "off"}
        </span>
      </div>
      {decision.variationKey && (
        <span className="self-start inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-mono bg-brand/10 text-brand">
          variation: {decision.variationKey}
        </span>
      )}
      {hasVars && (
        <pre className="bg-surface-low rounded-xl p-3 text-xs font-mono text-on-surface-variant overflow-auto leading-relaxed">
          <code>{JSON.stringify(decision.variables, null, 2)}</code>
        </pre>
      )}
    </div>
  );
}

function HeroCopyDemo({ decision }: { decision: FxDecision | undefined }) {
  if (!decision?.enabled) {
    return (
      <div className="rounded-2xl border border-dashed border-ghost-border bg-surface-lowest p-8 text-center">
        <p className="text-sm font-mono text-on-surface-variant mb-1">checkout_layout</p>
        <p className="text-on-surface-variant text-sm">
          Flag is <strong>off</strong> - enable it in the FX dashboard to see the live hero copy variation.
        </p>
      </div>
    );
  }

  const headline = (decision.variables.headline as string) || "The default headline";
  const subheadline = (decision.variables.subheadline as string) || "";
  const isChallenger = decision.variationKey === "challenger";

  return (
    <div
      className={`rounded-2xl p-8 ${
        isChallenger ? "bg-gradient-brand" : "bg-surface-lowest border border-ghost-border"
      }`}
    >
      <p
        className={`text-xs font-semibold uppercase tracking-widest mb-3 ${
          isChallenger ? "text-on-brand opacity-70" : "text-on-surface-variant"
        }`}
      >
        variation: {decision.variationKey}
      </p>
      <h3
        className={`font-display text-2xl font-bold mb-3 ${
          isChallenger ? "text-on-brand" : "text-on-surface"
        }`}
      >
        {headline}
      </h3>
      {subheadline && (
        <p
          className={`text-sm leading-relaxed ${
            isChallenger ? "text-on-brand opacity-90" : "text-on-surface-variant"
          }`}
        >
          {subheadline}
        </p>
      )}
    </div>
  );
}

function MatchRow({
  condition,
  value,
  matches,
}: {
  condition: string;
  value: string;
  matches: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4 py-2.5 border-b border-ghost-border last:border-0">
      <code className="font-mono text-xs text-on-surface">{condition}</code>
      <div className="flex items-center gap-3">
        <code className="text-xs font-mono text-on-surface-variant shrink-0">{value}</code>
        <span
          className={`shrink-0 inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
            matches ? "bg-brand/10 text-brand" : "bg-surface-low text-on-surface-variant"
          }`}
        >
          {matches ? "matches" : "no match"}
        </span>
      </div>
    </div>
  );
}

function Pill({ children }: { children: React.ReactNode }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono bg-brand/10 text-brand border border-brand/20">
      {children}
    </span>
  );
}

// Phase eyebrow used to head each half of the lifecycle (Configure / Serve).
function PhaseHeader({ label, caption }: { label: string; caption: string }) {
  return (
    <div className="flex items-center gap-3 mb-6">
      <span className="text-xs font-mono font-semibold text-brand uppercase tracking-widest whitespace-nowrap">{label}</span>
      <span className="hidden sm:inline text-xs text-on-surface-variant whitespace-nowrap">{caption}</span>
      <span className="flex-1 h-px bg-ghost-border" />
    </div>
  );
}


const BUCKETING_ID_SNIPPET = `// Normal decision - bucketed by the visitor's anonymous userId
const userCtx = client.createUserContext(userId, attributes);
const decision = userCtx.decide("checkout_layout", [DISABLE_DECISION_EVENT]);

// Account-level decision - when logged in, bucket by account ID instead.
// All seats on the same account see the same variation.
// userId is still used for analytics; only bucketing is overridden.
const accountCtx = accountId
  ? client.createUserContext(userId, {
      ...attributes,
      $opt_bucketing_id: accountId,
    })
  : null;
const accountDecision = accountCtx?.decide("checkout_layout", [DISABLE_DECISION_EVENT]);`;

export default async function FeatureFlagsDemoPage() {
  const user = await getOptimizelyUser();
  const { userId, attributes, bucketingId } = await getVisitorContext();
  const device = attributes.device as string;
  // Read by the audience-attributes and your-session sections, moved here from the
  // personalization page along with the rest of the FX audience material.
  const demoLoggedIn = attributes.logged_in as boolean;
  const demoPersona = attributes.persona as string | undefined;
  const pageViews = attributes.page_views as number | undefined;

  const decisions = user.decideAll();
  const heroCopyDecision = decisions["checkout_layout"];
  const savingsOfferDecision = decisions["savings_offer"];
  const bucketedDecision = bucketingId
    ? user.decide("checkout_layout", { bucketingId })
    : null;

  const activeVariations = Object.values(decisions)
    .filter((d) => d.enabled && d.variationKey && d.variationKey !== "off")
    .map((d) => d.variationKey as string);

  return (
    <>
      <DemoHero
        title="Experimentation"
        description="Optimizely Feature Experimentation runs alongside SaaS CMS on the same platform. Flag decisions are evaluated in edge middleware, before the page renders. Carry the variation key in the request path and each variation caches independently. Decision events fire client-side after the user sees the variation, connecting A/B experiments directly to editor-created content variations."
      >
        <div className="flex flex-wrap gap-3 mt-8">
          {["✓ Server-side decisions", "Feature flags · Experiments", "Audience targeting", "Variable delivery", "CMS Variations integration", "Variation Container block"].map((t) => (
            <span key={t} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-badge-bg text-on-brand">
              {t}
            </span>
          ))}
        </div>
      </DemoHero>

      <div className="max-w-7xl mx-auto px-8 py-16 space-y-20">

        {/* Two experimentation paths - server-side FX (this demo) vs client-side Web Experimentation */}
        <section id="experimentation-paths">
          <DemoSectionHeading id="experimentation-paths">Two Ways to Experiment</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            Optimizely Experimentation offers two mechanisms for testing content. They differ in
            where the decision runs: <strong>Feature Experimentation</strong> decides on the server
            and integrates with CMS content variations through Graph;{" "}
            <strong>Web Experimentation &amp; Personalization</strong> is a standalone product with
            its own visual editor that decides in the browser, separate from the CMS and Graph. This
            page covers the server-side path end to end.
          </p>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="bg-surface-lowest border-2 border-brand/40 rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">Feature Experimentation - server-side</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">this demo</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Edge middleware evaluates the flag, carries the variation key forward on the request,
                and Graph returns the matching CMS content variant. Put that key in the request path
                and every variation gets its own ISR cache entry; put it in a header instead and the
                wiring is simpler, but all variations share one entry unless the CDN is told to vary
                on it. A small client component fires the decision event after the visitor sees it.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Server-rendered - no flicker, full ISR caching per variation</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Drives real CMS content variations via the Graph variation filter</span></div>
              </div>
            </div>

            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">Web Experimentation &amp; Personalization - client-side</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-surface-low text-on-surface-variant font-medium">not covered here</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                <strong className="text-on-surface">Best for fast in-browser changes; the wrong tool when you
                need CMS-authored, server-rendered content.</strong> A separate, standalone Optimizely product
                (standalone Personalization is the same engine sold on its own) with its <strong>own visual
                editor and its own client-side delivery</strong> - it buckets visitors and mutates the page in
                the browser, independent of the CMS and Graph. Its upside: it can change <em>anything</em> on the
                rendered page, even edits never modeled in the CMS, without a developer exposing a field or
                component first.
              </p>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Routing a WX bucket to a real CMS variation needs a bridge - the page reads the decision
                before first paint and routes to the CMS variation on the same pageview. See the{" "}
                <Link href="/demo/web-experimentation" className="text-brand hover:underline">Web Experimentation bridge</Link>.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Own visual editor - marketers ship tests without a code change</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Change anything on the page - no developer needed to pre-model it in the CMS</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Content lives in WX, not your CMS - wrong tool for CMS-authored content</span></div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Architecture overview ── */}
        <section id="how-it-works">
          <DemoSectionHeading id="how-it-works">How It All Fits Together: Configure, Then Serve</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            The full lifecycle has two phases. <strong>Configure</strong> is one-time setup done
            entirely in the FX and CMS UIs - no code. <strong>Serve</strong> is what runs
            automatically on every page request. Once the integration code is in place, editors and
            experimenters add variations to any page without a developer ever touching the codebase.
          </p>

          {/* Configure */}
          <PhaseHeader label="Configure" caption="one-time setup in the UIs · no code" />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-14">
            {[
              { n: 1, t: "Create the CMS variation", d: "In Visual Builder, add a variation and name it to match the FX variation key." },
              { n: 2, t: "Create the flag + rule", d: "In FX, create the flag and a delivery rule. Set variation variables cms_flag: true and cms_content (the page's content key)." },
              { n: 3, t: "Create + attach audience", d: "Define an audience from SDK attributes or ODP segments and attach it to the delivery rule." },
              { n: 4, t: "Set traffic + enable", d: "Allocate traffic and turn the rule on. FX now buckets visitors." },
            ].map(({ n, t, d }) => (
              <div key={n} className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
                <div className="w-8 h-8 rounded-lg bg-brand/10 flex items-center justify-center mb-4">
                  <span className="text-brand font-bold font-mono text-sm">{n}</span>
                </div>
                <h3 className="font-display font-semibold text-on-surface text-sm mb-1.5">{t}</h3>
                <p className="text-xs text-on-surface-variant leading-relaxed">{d}</p>
              </div>
            ))}
          </div>

          {/* Serve - three execution contexts a dev implements: edge, server+graph, client */}
          <PhaseHeader label="Serve" caption="automatic on every request" />
          <div className="flex flex-col lg:flex-row lg:items-stretch gap-2">
            {[
              { n: 5, env: "Edge", icon: ICON_ZAP, accent: "bg-brand/10 text-brand", file: "at the edge, before render", essence: "Pick the variation, put it in the URL", explain: "FX chooses which variation this visitor should see (that choice is the “decision”), and the middleware writes it into the request path so the page can be cached per variation.", code: "decideAll([DISABLE_DECISION_EVENT])\n// → { checkout_layout: { variationKey: 'single_step' } }\n// rewrite: /pricing → /pricing/__v_checkout_layout--single_step", href: "#code-middleware" },
              { n: 6, env: "Server · Graph (cached)", icon: ICON_DATABASE, accent: "bg-tertiary/10 text-tertiary", file: "in the content route", essence: "Fetch the matching content from Graph", explain: "The page asks Optimizely Graph for the content variant whose name matches the chosen variation. The response is cached, so repeat visits stay fast.", code: "variation: {\n  include: 'SOME',\n  value: ['single_step'],\n  includeOriginal: true,\n}", href: "#code-page-route" },
              { n: 7, env: "Client", icon: ICON_ACTIVITY, accent: "bg-brand/10 text-brand", file: "in the browser, after render", essence: "Record that the visitor saw it", explain: "In the browser, FX logs a “decision event” - the event that tells the experiment this visitor was shown this variation, so results can be measured.", code: "decide('checkout_layout')", href: "#code-decision-event" },
            ].flatMap((s, i, arr) => [
              <div key={s.n} className="flex-1 min-w-0 bg-surface-lowest border border-ghost-border rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold ${s.accent}`}>
                    {s.icon}{s.env}
                  </span>
                  <span className="w-6 h-6 rounded-lg bg-surface-low flex items-center justify-center text-on-surface-variant font-bold font-mono text-xs shrink-0">{s.n}</span>
                </div>
                <p className="text-sm font-semibold text-on-surface leading-snug">{s.essence}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{s.explain}</p>
                <pre className="text-[11px] font-mono bg-surface-low text-on-surface rounded-md px-2.5 py-2 overflow-x-auto"><code>{s.code}</code></pre>
                <code className="text-[11px] font-mono text-on-surface-variant break-all">{s.file}</code>
                <a href={s.href} className="mt-auto pt-1 text-xs text-brand hover:underline font-mono">→ code</a>
              </div>,
              i < arr.length - 1 ? (
                <div key={`${s.n}-arrow`} className="flex items-center justify-center text-on-surface-variant text-lg select-none rotate-90 lg:rotate-0 py-1 lg:py-0" aria-hidden="true">→</div>
              ) : null,
            ])}
          </div>
        </section>

        {/* ── CMS Variations - the connection ── */}
        <section id="cms-variations">
          <DemoSectionHeading id="cms-variations">CMS Variations - Connecting FX to Content</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            FX variation keys and CMS content variations share a single string contract.
            When Graph receives an active variation key, it looks for a CMS content variant
            with the same name and returns it. Editors create the variant in Visual Builder;
            the SDK wires it at runtime - no code change required after initial setup.
          </p>

          {/* Flow diagram - the variation key is one string living in three places */}
          <div className="bg-surface-lowest border border-brand/20 rounded-2xl p-6 mb-6">
            <div className="flex items-baseline justify-between gap-3 flex-wrap mb-5">
              <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                The contract: one string, three places
              </p>
              <p className="text-xs text-on-surface-variant">this demo&apos;s homepage personalization</p>
            </div>

            <div className="flex flex-col lg:flex-row lg:items-stretch gap-2">
              {/* 1 - FX variation key */}
              <div className="flex-1 min-w-0 bg-surface-low rounded-xl p-4 flex flex-col gap-2">
                <p className="text-[11px] font-mono text-on-surface-variant uppercase tracking-wider">FX variation key</p>
                <p className="text-xs text-on-surface-variant">flag <code className="font-mono">homepage</code> - the SDK buckets the user into</p>
                <span className="self-start inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-brand text-on-brand">business</span>
              </div>

              <div className="flex items-center justify-center text-on-surface-variant text-lg select-none rotate-90 lg:rotate-0 py-1 lg:py-0" aria-hidden="true">→</div>

              {/* 2 - Graph filter value */}
              <div className="flex-1 min-w-0 bg-surface-low rounded-xl p-4 flex flex-col gap-2">
                <p className="text-[11px] font-mono text-on-surface-variant uppercase tracking-wider">Graph filter value</p>
                <p className="text-xs text-on-surface-variant font-mono">variation: {"{"} include: SOME, value: [ … ] {"}"}</p>
                <span className="self-start inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-brand text-on-brand">business</span>
              </div>

              <div className="flex items-center justify-center text-on-surface-variant text-lg select-none rotate-90 lg:rotate-0 py-1 lg:py-0" aria-hidden="true">→</div>

              {/* 3 - CMS variation name */}
              <div className="flex-1 min-w-0 bg-brand/5 border border-brand/20 rounded-xl p-4 flex flex-col gap-2">
                <p className="text-[11px] font-mono text-on-surface-variant uppercase tracking-wider">CMS variation name</p>
                <p className="text-xs text-on-surface-variant">Visual Builder serves the variant named</p>
                <span className="self-start inline-flex items-center px-2 py-0.5 rounded-md text-xs font-mono font-semibold bg-brand text-on-brand">business</span>
                <p className="text-[11px] text-on-surface-variant mt-auto">or the original if no match</p>
              </div>
            </div>

            <p className="text-xs text-on-surface-variant mt-5">
              The same <span className="font-mono text-brand font-semibold">business</span> string is the{" "}
              <strong>only</strong> link between FX and the CMS - match it exactly (case-sensitive) and Graph serves the right variant.
            </p>
          </div>

          {/* Concrete Graph query the variation key produces */}
          <CodeBlock code={CONNECTION_GRAPH_SNIPPET} label="Graph query (business variation active)" />

          {/* Current session's variation keys → Graph */}
          <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 mt-6 mb-6">
            <h3 className="font-display font-semibold text-on-surface mb-1">
              Your Variation Keys → Graph Filter
            </h3>
            <p className="text-xs text-on-surface-variant mb-4">
              This is what the live page route is passing to{" "}
              <code className="bg-surface-low px-1 rounded font-mono">getContentByPath</code> for your session right now.
            </p>
            <CodeBlock
              code={activeVariations.length === 0
                ? `// No active variation keys - flags disabled, or user not bucketed into\n// any active variation. The "off" delivery rule is excluded: it returns\n// variationKey: "off" but no CMS variation named "off" exists.\nvariationOption = undefined`
                : `variationOption = {\n  variation: {\n    include: "SOME",\n    value: ${JSON.stringify(activeVariations)},\n    includeOriginal: true,\n  },\n  stored: false,\n}`}
            />
            {activeVariations.length === 0 && (
              <p className="text-xs text-on-surface-variant mt-3">
                Enable a flag and run an experiment in the FX dashboard, then reload - your variation key will appear above and start influencing CMS content delivery.
              </p>
            )}
          </div>

          {/* Your live session - the tiles behind the filter above */}
          <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider mb-4">
            Your live session right now
          </p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-surface-lowest border border-ghost-border rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">User ID</span>
              <span className="text-sm font-mono text-on-surface">{userId.slice(0, 8)}…{userId.slice(-4)}</span>
              <span className="text-xs text-on-surface-variant">stable per browser</span>
            </div>
            <div className="bg-surface-lowest border border-ghost-border rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Device</span>
              <span className="text-sm font-mono text-on-surface">{device}</span>
              <span className="text-xs text-on-surface-variant">derived from User-Agent header (no cookie)</span>
            </div>
            <div className={`rounded-xl px-5 py-4 flex flex-col gap-1 border ${bucketingId ? "bg-brand/10 border-brand/30" : "bg-surface-lowest border-ghost-border"}`}>
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Bucketing ID</span>
              <span className={`text-sm font-mono ${bucketingId ? "text-brand" : "text-on-surface-variant"}`}>
                {bucketingId ? `${bucketingId.slice(0, 8)}…${bucketingId.slice(-4)}` : "-"}
              </span>
              <span className="text-xs text-on-surface-variant">
                {bucketingId ? "SHA-256 hash - overrides bucketing (not analytics)" : "sign in via Audience Switcher to set"}
              </span>
            </div>
            <div className="bg-surface-lowest border border-brand/30 rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Active Variations</span>
              <span className="text-sm font-mono text-on-surface">
                {activeVariations.length === 0 ? "none" : activeVariations.join(", ")}
              </span>
              <span className="text-xs text-on-surface-variant">keys passed to Graph (the filter above)</span>
            </div>
          </div>
        </section>

        {/* ── Variation Container - block-level experiments ── */}
        <section id="variation-container">
          <DemoSectionHeading id="variation-container">Variation Container: Experiment on Part of a Page</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl">
            A CMS variation swaps the whole page. When an experiment only touches one region - an
            offer, a call to action, a pricing teaser - the <strong>Variation Container</strong> block keeps
            it there. Editors add one <strong>Variation</strong> per FX variation key, each built from
            ordinary blocks, inside the page itself.
          </p>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            Both content areas are <code className="bg-surface-low px-1 rounded font-mono text-xs">type: &quot;content&quot;</code>,
            so Graph returns the container and <em>every</em> variation inline in the page&apos;s own query.
            There is no Visual Builder variation to create and no Graph variation filter: the app picks
            which variation to render from data it already has.
          </p>

          {/* Content model */}
          <div className="grid lg:grid-cols-5 gap-4 mb-10">
            <div className="lg:col-span-2 bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">The content model</p>
              <pre className="text-[11px] font-mono bg-surface-low text-on-surface rounded-md px-3 py-3 overflow-x-auto leading-relaxed"><code>{`Variation Container
├── flagKey     savings_offer
└── variations
    ├── Variation  control    ← fallback
    │   └── blocks  Heading, CTA
    ├── Variation  rate_led
    │   └── blocks  Heading, CTA
    └── Variation  bonus_led
        └── blocks  Heading, CTA`}</code></pre>
              <p className="text-xs text-on-surface-variant leading-relaxed">
                The <strong>variation key</strong> is the same one-string contract as a CMS variation name:
                it must match the FX variation key exactly, and it is case-sensitive. The{" "}
                <strong>first</strong> Variation is the fallback - it shows when the flag is off, the visitor
                is not bucketed, or no key matches.
              </p>
            </div>
            <div className="lg:col-span-3 min-w-0">
              <CodeBlock code={VARIATION_MODEL_SNIPPET} label="Two content types" />
            </div>
          </div>

          {/* Which variation renders */}
          <PhaseHeader label="Render" caption="which variation a visitor gets" />
          <div className="flex flex-col lg:flex-row lg:items-stretch gap-2 mb-6">
            {[
              { n: 1, env: "Edit mode", icon: null, accent: "bg-surface-low text-on-surface-variant", essence: "Every variation, stacked and labelled", explain: "In Visual Builder there is no decision. Each variation shows under a label with its key, the first marked as the fallback, so editors can build and preview all of them.", code: "__context.edit\n// → all variations" },
              { n: 2, env: "Edge · server", icon: ICON_ZAP, accent: "bg-brand/10 text-brand", essence: "Middleware decided: render one variation", explain: "When the flag sets cms_flag: true and a cms_content target naming this page, middleware appends the same __v_ segment it uses for page variations. The block renders only that variation: no flicker, one ISR entry per variation.", code: "/savings-offer\n// → /savings-offer/__v_savings_offer--rate_led" },
              { n: 3, env: "Browser", icon: ICON_DATABASE, accent: "bg-tertiary/10 text-tertiary", essence: "No segment: the browser decides", explain: "Any other flag works too. Every variation is server-rendered into the payload, the fallback paints first, and useFxDecision swaps in the visitor's variation once the datafile loads.", code: "useFxDecision('savings_offer')\n// → { variationKey: 'bonus_led' }" },
            ].flatMap((s, i, arr) => [
              <div key={s.n} className="flex-1 min-w-0 bg-surface-lowest border border-ghost-border rounded-2xl p-5 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-xs font-semibold ${s.accent}`}>
                    {s.icon}{s.env}
                  </span>
                  <span className="w-6 h-6 rounded-lg bg-surface-low flex items-center justify-center text-on-surface-variant font-bold font-mono text-xs shrink-0">{s.n}</span>
                </div>
                <p className="text-sm font-semibold text-on-surface leading-snug">{s.essence}</p>
                <p className="text-xs text-on-surface-variant leading-relaxed">{s.explain}</p>
                <pre className="mt-auto text-[11px] font-mono bg-surface-low text-on-surface rounded-md px-2.5 py-2 overflow-x-auto"><code>{s.code}</code></pre>
              </div>,
              i < arr.length - 1 ? (
                <div key={`${s.n}-arrow`} className="flex items-center justify-center text-on-surface-variant text-lg select-none rotate-90 lg:rotate-0 py-1 lg:py-0" aria-hidden="true">→</div>
              ) : null,
            ])}
          </div>
          <CodeBlock code={VARIATION_PICK_SNIPPET} label="Choosing the variation" />

          {/* Live - this visitor's decision, and the seeded page in both modes */}
          <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider mt-10 mb-4">
            Try it: the seeded Savings Offer page
          </p>
          <div className="grid sm:grid-cols-3 gap-4 mb-10">
            <div className="bg-surface-lowest border border-brand/30 rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Your variation</span>
              <span className="text-sm font-mono text-on-surface">
                {savingsOfferDecision?.variationKey ?? "-"}
              </span>
              <span className="text-xs text-on-surface-variant">
                {savingsOfferDecision?.variationKey
                  ? <>flag <code className="font-mono">savings_offer</code>, decided for your visitor id</>
                  : <>flag <code className="font-mono">savings_offer</code> is not in the datafile</>}
              </span>
            </div>
            <Link href="/savings-offer" className="bg-surface-lowest border border-ghost-border hover:border-brand/40 transition-colors rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Edge-decided</span>
              <span className="text-sm font-mono text-brand">/savings-offer →</span>
              <span className="text-xs text-on-surface-variant">the flag&apos;s cms_content names this page: the server renders your variation</span>
            </Link>
            <Link href="/" className="bg-surface-lowest border border-ghost-border hover:border-brand/40 transition-colors rounded-xl px-5 py-4 flex flex-col gap-1">
              <span className="text-xs text-on-surface-variant font-mono uppercase tracking-wider">Browser-decided</span>
              <span className="text-sm font-mono text-brand">/ (homepage) →</span>
              <span className="text-xs text-on-surface-variant">same container, on a page the flag doesn&apos;t target: the fallback paints, then swaps</span>
            </Link>
          </div>

          {/* Comparison with page-level CMS variations */}
          <div className="overflow-auto rounded-2xl border border-ghost-border mb-10">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-surface-low border-b border-ghost-border">
                  <th className="text-left px-4 py-3 text-on-surface-variant font-semibold"></th>
                  <th className="text-left px-4 py-3 text-on-surface-variant font-semibold">CMS variation (page)</th>
                  <th className="text-left px-4 py-3 text-on-surface-variant font-semibold">Variation Container (block)</th>
                </tr>
              </thead>
              <tbody>
                {[
                  { dim: "Scope", page: "The whole page - one composition per variation", block: "One region; the rest of the page is shared" },
                  { dim: "Authored in", page: "Visual Builder → Add variation, a full copy of the page each", block: "Inside the page, one Variation block per key" },
                  { dim: "Created through the API", page: "No - Visual Builder only", block: "Yes - ordinary content, so it can be seeded" },
                  { dim: "Graph query", page: "Variation filter: include SOME, includeOriginal, stored: false", block: "The plain page query - every variation inline" },
                  { dim: "Picks the variation", page: "Graph", block: "The app - on the server or in the browser" },
                  { dim: "Caching", page: "One ISR entry per variation", block: "Edge: one per variation · Browser: one for all" },
                  { dim: "Flicker", page: "None", block: "Edge: none · Browser: the fallback paints first" },
                  { dim: "Payload", page: "The served variation only", block: "Edge: the served variation · Browser: every variation" },
                  { dim: "Decision event", page: "Fired by the catch-all route", block: "Fired by the block itself" },
                ].map((row, i) => (
                  <tr key={row.dim} className={`border-b border-ghost-border ${i % 2 === 0 ? "bg-surface" : "bg-surface-lowest"}`}>
                    <td className="px-4 py-3 font-semibold text-on-surface">{row.dim}</td>
                    <td className="px-4 py-3 text-on-surface-variant">{row.page}</td>
                    <td className="px-4 py-3 text-on-surface-variant">{row.block}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Configure */}
          <div className="space-y-8 max-w-2xl mb-8">
            <Step number={1} title="Create the flag and its variations in Feature Experimentation">
              One variation per arm - the demo flag{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">savings_offer</code> has{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">control</code>,{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">rate_led</code> and{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">bonus_led</code> - and an A/B
              rule. For the edge path, give each variation the variables{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag: true</code> and a{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> target naming the page by its content key.
              Without them the block still works; the browser decides instead.
            </Step>
            <Step number={2} title="Add a Variation Container to the page">
              In Visual Builder, add it as a section (or drop it into a Traditional Page&apos;s Main Content)
              and type the flag key exactly.
            </Step>
            <Step number={3} title="Add one Variation per variation key">
              Create a Variation for each FX variation key and build its content from any blocks. Put the
              control first: the first Variation is the fallback for visitors the flag does not bucket.
            </Step>
            <Step number={4} title="Publish and start the rule">
              No code change and no Visual Builder variation. FX allocates traffic and reports results;
              the block renders whichever variation each visitor is bucketed into.
            </Step>
          </div>

          <Callout variant="note">
            <strong>The block fires the decision event itself.</strong> It mounts{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">FxBucketingEvent</code> for its flag
            whenever it renders a decided variation - including the <code className="bg-surface-low px-1 rounded font-mono text-xs">off</code>{" "}
            arm of an A/B rule, so the control group is counted. If the catch-all route also reports the same flag on
            that page, <code className="bg-surface-low px-1 rounded font-mono text-xs">FxBucketingEvent</code> still sends
            one impression per page and flag.
          </Callout>

          <SourcePanel
            heading="The Variation Container implementation"
            files={[
              { label: "VariationContainerBlock", path: "src/components/blocks/VariationContainerBlock/index.tsx", content: variationContainerTsx },
              { label: "VariationContainerClient", path: "src/components/blocks/VariationContainerBlock/VariationContainerClient.tsx", content: variationContainerClientTsx },
              { label: "requestVariations.ts", path: "src/lib/optimizely/requestVariations.ts", content: requestVariationsTs },
            ]}
          />
        </section>

        {/* ── Live flag demo ── */}
        <section id="live-demo">
          <h2 className="font-display text-2xl font-bold text-on-surface mb-2">
            Live Demo: <code className="font-mono text-2xl">checkout_layout</code> <a href="#live-demo" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-lg">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-2">
            This card is driven entirely by the{" "}
            <code className="bg-surface-low px-1 rounded text-xs font-mono">checkout_layout</code> flag
            and its <code className="bg-surface-low px-1 rounded text-xs font-mono">headline</code> +{" "}
            <code className="bg-surface-low px-1 rounded text-xs font-mono">subheadline</code> variables.
          </p>
          <div className="flex flex-wrap gap-2 mb-6 text-xs text-on-surface-variant">
            <span>Variations:</span>
            <Pill>off</Pill>
            <span>·</span>
            <Pill>control</Pill>
            <span>(product-led copy)</span>
            <span>·</span>
            <Pill>challenger</Pill>
            <span>(benefit-led copy + brand gradient)</span>
          </div>
          <HeroCopyDemo decision={heroCopyDecision} />
        </section>

        {/* ── Setup guide ── */}
        <section id="setup-guide">
          <DemoSectionHeading id="setup-guide">Configure - Step by Step</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            Once the integration code is in place (see below), editors can set up any number of
            content experiments without touching code. The variation key string is the only contract
            between Feature Experimentation and the CMS.
          </p>

          <Callout variant="note">
            <strong>Or do steps 1 and 4 from the editor.</strong>{" "}
            Once the page&apos;s variations exist (step 2), the{" "}
            <Link href="/demo/cms-ui-extensions#fx-experiments" className="text-brand hover:underline">
              Feature Experimentation CMS UI extension
            </Link>{" "}
            builds the rest from a sidebar beside the page: a flag with {"cms_flag"} and {"cms_content"} (the
            page&apos;s content key) as variable defaults, one FX variation per CMS variation plus {"control"}
            for the original page, and an A/B rule with traffic, audience and metrics. It starts the rule
            too, and warns when another experiment already runs on the same page.
          </Callout>

          <div className="space-y-8 max-w-2xl">
            <Step number={1} title="Create a flag and targeting rules in Feature Experimentation">
              Create manually in the FX dashboard or via the REST API. This demo uses flag{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">homepage</code> with four
              targeted-delivery rules, each serving 100% of its audience:{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">personal</code> (audience: <code className="bg-surface-low px-1 rounded font-mono text-xs">persona == &quot;personal&quot;</code>),{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">business</code> (audience: <code className="bg-surface-low px-1 rounded font-mono text-xs">persona == &quot;business&quot;</code>),{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">mortgages</code> (audience: <code className="bg-surface-low px-1 rounded font-mono text-xs">persona == &quot;mortgages&quot;</code>), and{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">investments</code> (audience: <code className="bg-surface-low px-1 rounded font-mono text-xs">persona == &quot;investments&quot;</code>).
              Visitors matching none fall through to the default <code className="bg-surface-low px-1 rounded font-mono text-xs">off</code> variation and see the base homepage. The{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code> attribute is set from the{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code> cookie. In production that attribute would come from a real signal - CRM data, a session, a segment - rather than a switcher; only the source changes, the audience conditions stay the same.
              Set two variables as flag defaults, so every variation - including ones added later - inherits them:{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag: true</code> (marks this as a CMS-content experiment the edge should route) and{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> (the page the variation targets, by content key:{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">&quot;key:locale@host&quot;</code>, locale and host optional - the demo&apos;s{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">homepage</code> flag lists the two start pages that carry persona variations). The
              middleware resolves the request to a page and only applies a variation whose{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> names it, so you can run many CMS experiments across the site without
              them colliding or fragmenting each other&apos;s cache, and renaming a page&apos;s URL never moves its
              experiment. A flag with no <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> applies nowhere.
            </Step>

            <Step number={2} title="Create variations in Visual Builder, then set their compositions">
              Open the homepage in the CMS Visual Builder. In the right-hand panel, click{" "}
              <strong>Add variation</strong>. Create two variations named exactly{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">personal</code> and{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">business</code>{" "}
              (case-sensitive - must match the FX variation keys exactly). Each becomes a new draft version in the CMS.
              Edit each variation&apos;s composition in Visual Builder and publish it - or discover the version numbers via{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">GET /content/{"{key}"}/versions</code>{" "}
              and PATCH them programmatically (see the note below).
            </Step>

            <Callout variant="warning">
              <strong>CMS variations must be created in Visual Builder - the Management API cannot create them.</strong>{" "}
              The <code className="bg-surface-low px-1 rounded font-mono text-xs">variation</code> field
              exists in Graph&apos;s schema but is silently ignored by the Management API on write.
              However, once created in Visual Builder each variation becomes a new draft{" "}
              <strong>version</strong> - you can discover the version number via{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">GET /content/{"{key}"}/versions</code>{" "}
              and PATCH it with the correct composition + <code className="bg-surface-low px-1 rounded font-mono text-xs">status: &quot;published&quot;</code>.
            </Callout>

            <Step number={3} title="Validate with the Audience Switcher">
              Use the floating pill in the bottom-right corner to preview each variation instantly -
              no waiting for FX bucketing. Select <strong>Business Customer</strong>; the homepage should
              show &ldquo;the business variant headline&rdquo; once the CMS variation exists.
            </Step>

            <Step number={4} title="Enable the flag and start the experiment">
              Turn on the flag and launch the experiment in the FX dashboard, or press Start in the
              extension&apos;s sidebar. FX handles traffic
              allocation and bucketing; Graph handles content delivery. Analytics, winner declaration,
              and rollout happen entirely in the FX dashboard - no code changes needed.
            </Step>

            <Step number={5} title="Validate the experiment in your own app">
              With a variation created and the flag live, any visitor bucketed into it is served the matching
              CMS variant automatically - no per-page code. In your own app, confirm it end to end: check the{" "}
              variation segment on the rewritten request,
              the served content, and the participant count in your FX results. FX owns analytics, winner declaration,
              and rollout from here.
            </Step>
          </div>
        </section>

        {/* ── Audience targeting ── */}
        <section id="audience-targeting">
          <DemoSectionHeading id="audience-targeting">Audience Targeting</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl">
            An audience attached to a delivery rule (step 3) can be backed two ways:{" "}
            <strong>SDK attributes</strong> passed at decision time, or <strong>ODP segments</strong> the
            visitor already qualifies for. Both are matched on the server - the browser never knows which
            audience it was matched to. Either way the rule resolves to a variation key, and everything
            downstream (Graph filter, CMS variant, decision event) is identical. For the full breakdown of
            these two sources - native attributes vs the ODP behavioral layer - see{" "}
            <Link href="#targeting-sources" className="text-brand hover:underline">Personalization</Link>.
          </p>

          <div className="grid md:grid-cols-2 gap-6 mb-6">
            <div className="bg-surface-lowest border border-brand/30 rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-3">
                <h3 className="font-display font-semibold text-on-surface">Attribute-based audiences</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">this demo</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                Attributes like <code className="bg-surface-low px-1 rounded font-mono text-xs">device</code>,{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code>, and{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">logged_in</code> are collected by{" "}
                the request-scoped visitor context (cookies + headers) and
                passed into the decision. FX audience conditions match against them at bucketing time.
              </p>
            </div>
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
              <h3 className="font-display font-semibold text-on-surface mb-3">ODP segment audiences</h3>
              <p className="text-sm text-on-surface-variant leading-relaxed">
                An FX audience can also be defined as membership in an{" "}
                <strong>ODP segment</strong> (built from behavioural + profile data in the Optimizely Data
                Platform). A server-side segment query resolves the visitor&apos;s qualified
                segments, and those feed the decision the same way attributes do. See{" "}
                <Link href="/demo/odp#odp" className="text-brand hover:underline">Personalization → ODP</Link> for the full walkthrough.
              </p>
              <p className="text-sm text-on-surface-variant leading-relaxed mt-3">
                Mapping segments to variations by hand is one option. The SDK can also do it
                natively: build the client with an ODP manager and an audience carries an{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">ODP_SEGMENT</code>{" "}
                condition directly, with the SDK fetching the segments itself. Keep that fetch off
                the edge either way - unlike a datafile decision it is a real blocking round trip,
                and middleware runs on every request.
              </p>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
              <h3 className="font-display font-semibold text-on-surface mb-3">Built-in Attributes</h3>
              <div className="space-y-3">
                {[
                  { key: "device", value: device, note: "read from User-Agent header server-side (no cookie - GDPR safe)" },
                  { key: "logged_in", value: String(attributes.logged_in), note: "from logged_in cookie (Audience Switcher)" },
                ].map(({ key, value, note }) => (
                  <div key={key} className="flex items-start justify-between gap-4 pb-3 border-b border-ghost-border last:border-0">
                    <div>
                      <code className="text-sm font-mono text-on-surface">{key}</code>
                      <p className="text-xs text-on-surface-variant mt-0.5">{note}</p>
                    </div>
                    <code className="text-sm font-mono text-brand shrink-0">{value}</code>
                  </div>
                ))}
              </div>
            </div>

            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
              <h3 className="font-display font-semibold text-on-surface mb-3">Adding Custom Attributes</h3>
              <p className="text-sm text-on-surface-variant mb-3 leading-relaxed">
                All attributes are passed when creating the user context. Merge your extras alongside the
                base visitor attributes - the SDK evaluates all of them against your FX audience conditions.
              </p>
              <CodeBlock code={`// All attributes go into createUserContext - no per-decide overrides.
const userCtx = client.createUserContext(userId, {
  ...attributes,           // base: device, logged_in, persona
  plan: "premium",         // from your database
  country: "GB",           // from geo header
});
const decision = userCtx.decide("my_flag", [DISABLE_DECISION_EVENT]);`} />
            </div>
          </div>
        </section>

        {/* Section B - the two sources for FX audiences */}
        <section id="targeting-sources">
          <DemoSectionHeading id="targeting-sources">FX Audience Sources: Native Attributes vs ODP Segments{" "}</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            ODP is an audience layer, not a delivery engine - it plugs into FX&apos;s audience
            configuration to provide behavioral depth. Within the FX path, an audience condition
            can be fed from two sources: native request-time attributes already in your app, or
            ODP segments computed from cross-session behavior. Both resolve to the same variation
            key and run through the same FX delivery engine - they differ in what they can express
            and what they cost.
          </p>

          <div className="grid md:grid-cols-2 gap-6 mb-8">
            {/* Native */}
            <div className="bg-surface-lowest border-2 border-brand/40 rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">Native FX attributes</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">default · app-native</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Attributes you already know at request time -{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">device</code>,{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code>,{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">logged_in</code>, geo, plan, UTM - are
                collected once per request and passed
                straight into <code className="bg-surface-low px-1 rounded font-mono text-xs">userCtx.decide()</code>. The SDK matches
                them against your audience rules <strong>locally, in-process</strong> - no extra service, no network round-trip.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Zero network calls - evaluated in the same request</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">One-file setup: add to visitor.ts, define the FX condition</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Only sees this request - no memory of past behavior</span></div>
              </div>
            </div>

            {/* ODP */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">ODP segments</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-surface-low text-on-surface-variant font-medium">behavioral layer</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                ODP is a customer data platform that <strong>sits between the visitor and FX</strong>. It ingests
                behavioral events over time, builds a persistent per-visitor profile, and computes{" "}
                <strong>segments</strong>. An FX audience can reference an ODP segment; qualifying the visitor
                requires a <strong>network call</strong> to ODP. Use it when targeting depends on history a single
                request can&apos;t see - &ldquo;viewed pricing 3x this week&rdquo;, high-value customer, churn risk.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Remembers behavior across sessions and devices</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Rich segments from events, not just request facts</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Network call + latency; needs event instrumentation and an ODP account</span></div>
              </div>
            </div>
          </div>

          <Callout variant="note">
            <strong>Both FX audience sources resolve to the same variation key</strong> and run the identical{" "}
            <Link href="#how-it-works" className="text-brand hover:underline">FX → Graph → CMS pipeline</Link>.
            ODP simply adds a behavioral data layer <em>before</em> the FX decision. For a path that bypasses
            FX entirely, see the ODP direct section below.
          </Callout>
        </section>

        {/* Audience attributes */}
        <section id="audience-attributes">
          <DemoSectionHeading id="audience-attributes">FX Native Attributes in Depth{" "}</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            The native path in detail. FX audiences are matched against the attributes you return from{" "}
            the request-scoped visitor context,
            all evaluated in-process - headers, cookies, auth sessions, geo data, and any database
            value are available before HTML is streamed, with no network call to a separate service.
            Below are practical patterns for the most common attribute sources.
          </p>

          <div className="space-y-8">

            {/* 1 - Device / UA */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>1</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">Device &amp; User-Agent</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium shrink-0">already live</span>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                    The User-Agent header is parsed server-side on every request - no cookie
                    stored (GDPR safe). Use the{" "}
                    <code className="bg-surface-low px-1 rounded font-mono text-xs">device</code>{" "}
                    attribute to target mobile vs desktop audiences in the FX dashboard.
                  </p>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Your current device attribute:{" "}
                    <strong className="text-on-surface font-mono">{device}</strong>
                  </p>
                </div>
                <CodeBlock code={`// src/lib/optimizely/visitor.ts
// No cookie - derived from headers() on every request
const ua = headerStore.get("user-agent") ?? "";
const device = /mobile|android|iphone|ipad/i.test(ua)
  ? "mobile"
  : "desktop";

// Pass as part of attributes to createUserContext(userId, { device, ... })
// FX audience condition: device = "mobile"`} />
              </div>
            </div>

            {/* 2 - Persona / audience switcher */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>2</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">Persona</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium shrink-0">already live</span>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                    The Audience Switcher sets a{" "}
                    <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code>{" "}
                    cookie. The request-scoped visitor context{" "}
                    reads it and includes it in the attribute map as{" "}
                    <code className="bg-surface-low px-1 rounded font-mono text-xs">persona</code>.
                    In production, replace the cookie with a real signal - segment from your CRM,
                    onboarding answers, or account type from a database.
                  </p>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Current value:{" "}
                    <strong className="text-on-surface font-mono">
                      {demoPersona ? `"${demoPersona}"` : "not set"}
                    </strong>
                  </p>
                </div>
                <CodeBlock code={`// src/lib/optimizely/visitor.ts
const persona = cookieStore.get("persona")?.value;

// In production: replace cookie with real enrichment
// e.g. from your CRM or database:
// const persona = await getUserSegment(userId);

// FX audience conditions:
//   persona = "personal"
//   persona = "business"
//   persona = "mortgages"
//   persona = "investments"`} />
              </div>
            </div>

            {/* 3 - Auth / logged-in state */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>3</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">Auth session</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium shrink-0">already live</span>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                    Toggle <strong>Logged In</strong> in the Audience Switcher to simulate auth state.
                    In a real app, read your auth session directly and use the user&apos;s stable
                    account ID as <code className="bg-surface-low px-1 rounded font-mono text-xs">userId</code>{" "}
                    so bucketing is consistent across devices.
                  </p>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Current value:{" "}
                    <strong className={`font-mono ${demoLoggedIn ? "text-brand" : "text-on-surface"}`}>
                      {String(demoLoggedIn)}
                    </strong>
                  </p>
                </div>
                <CodeBlock code={`import { getServerSession } from "next-auth";

const session = await getServerSession();
// Use the account ID as userId for stable cross-device bucketing
const userId = session?.user?.id ?? cookieId;

const userCtx = client.createUserContext(userId, {
  ...attributes,
  logged_in: Boolean(session),
  plan:      session?.user?.plan ?? "free",
  role:      session?.user?.role ?? "guest",
});
const decision = userCtx.decide("premium_feature", [DISABLE_DECISION_EVENT]);
// FX audiences:
//   logged_in = true
//   plan = "premium"
//   role = "admin"`} />
              </div>
            </div>

            {/* 4 - Geo */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>4</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">Geo / Country (request headers)</h3>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                    Vercel, Cloudflare, and most edge runtimes inject geo headers on every request.
                    Add them to{" "}
                    the request-scoped visitor context{" "}
                    and they become available as FX audience conditions instantly.
                  </p>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    Common use cases: region-specific promotions, GDPR consent audiences, local pricing.
                  </p>
                </div>
                <CodeBlock code={`// src/lib/optimizely/visitor.ts - extend with geo
import { headers } from "next/headers";

const hdrs = await headers();
const country =
  hdrs.get("x-vercel-ip-country") ??   // Vercel
  hdrs.get("cf-ipcountry") ??           // Cloudflare
  "unknown";

// Add to the attributes return value:
return {
  userId,
  attributes: { device, persona, logged_in, country },
};
// FX audience: country = "GB"`} />
              </div>
            </div>

            {/* 5 - URL / query params */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>5</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">URL &amp; query parameters (UTM, campaign, force-bucket)</h3>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                    Query params are available in Server Components via{" "}
                    <code className="bg-surface-low px-1 rounded font-mono text-xs">searchParams</code>.
                    Use them to target campaign traffic, enable QA force-bucketing, or segment by
                    referral source - no cookie write required.
                  </p>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    UTM parameters identify paid traffic - e.g. show a different hero to users
                    arriving from a Google Ads campaign.
                  </p>
                </div>
                <CodeBlock code={`// src/app/[[...slug]]/page.tsx
export default async function CmsPage({
  params,
  searchParams,
}) {
  const sp = await searchParams;
  const userCtx = client.createUserContext(userId, {
    ...attributes,
    utm_source:   sp.utm_source ?? "direct",
    utm_medium:   sp.utm_medium ?? "none",
    utm_campaign: sp.utm_campaign ?? "none",
  });

  const decision = userCtx.decide("campaign_hero", [DISABLE_DECISION_EVENT]);
  // FX audience: utm_source = "google"
}`} />
              </div>
            </div>

            {/* 6 - Combining attributes */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl overflow-hidden">
              <div className="px-6 py-4 border-b border-ghost-border flex items-center gap-3">
                <StepBadge>6</StepBadge>
                <h3 className="font-display font-semibold text-on-surface">Combining attributes - audience conditions in FX</h3>
              </div>
              <div className="p-6 grid md:grid-cols-2 gap-6">
                <div>
                  <p className="text-sm text-on-surface-variant leading-relaxed">
                    All attributes are available as AND/OR/NOT conditions in the FX dashboard.
                    The SDK evaluates them locally against the attribute map - no network call per decision.
                  </p>
                </div>
                <CodeBlock code={`// All attributes are set once when creating the user context
const userCtx = client.createUserContext(userId, {
  // Base attributes (device, persona, logged_in) from the visitor context
  ...attributes,

  // From auth session
  logged_in:        Boolean(session),
  plan:             session?.user?.plan ?? "free",
  account_age_days: session?.user?.ageDays ?? 0,

  // From geo headers
  country,

  // From query params
  utm_source: sp.utm_source ?? "direct",
});
const decision = userCtx.decide("homepage", [DISABLE_DECISION_EVENT]);
// FX evaluates ALL of these server-side.
// Zero client-side data exposure.`} />
              </div>
            </div>

          </div>
        </section>

        {/* Extending the visitor context */}
        <section id="extending-visitor-context">
          <DemoSectionHeading id="extending-visitor-context">Extending the Visitor Context{" "}</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            Adding a new audience signal is a one-file change. Once an attribute flows into{" "}
            the request-scoped visitor context,
            it becomes available as an FX audience condition with no further SDK configuration.
          </p>

          <div className="space-y-6 max-w-2xl">
            <Step number={1} title="Add the signal where visitor context is resolved">
              Open{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">
                src/lib/optimizely/visitor.ts
              </code>{" "}
              and add your attribute to the return value. Read from{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cookies()</code> for
              persisted values, <code className="bg-surface-low px-1 rounded font-mono text-xs">headers()</code>{" "}
              for request signals like geo or referrer, or await a database or auth session call
              for user-specific data. The function is called once per request via React{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">cache()</code>.
            </Step>

            <Step number={2} title="Register the attribute in the FX dashboard">
              In the Optimizely FX dashboard, go to <strong>Audiences &gt; Attributes</strong> and
              add the new attribute by name. The type (string, boolean, number) must match what
              you return. No SDK version bump required - the datafile update propagates within
              60 seconds.
            </Step>

            <Step number={3} title="Build an audience using the new attribute">
              Create a new audience in the FX dashboard with a condition on your attribute
              (e.g.{" "}
              <code className="bg-surface-low px-1 rounded font-mono text-xs">country = &quot;GB&quot;</code>).
              Assign the audience to a delivery rule on any flag. The string between the FX
              condition and your attribute key is the only coupling - it must match exactly
              (case-sensitive).
            </Step>

            <Step number={4} title="Test locally with the attribute set">
              For cookie-based attributes, set the cookie value directly in browser DevTools
              and reload - the audience condition evaluates immediately on the next request.
              For header-based attributes like geo, mock the header in middleware during local
              development, or use a VPN/proxy.
            </Step>

            <Step number={5} title="Validate on the Experimentation page">
              Once your audience matches, the variation key will appear in your live flag
              decisions on the FX demo page - confirming the attribute is flowing correctly
              through to FX and the Graph variation filter.{" "}
              <Link
                href="#your-session"
                className="text-brand hover:underline font-semibold"
              >
                View your session →
              </Link>
            </Step>
          </div>
        </section>

        {/* Personalization with FX - same mechanism, no experiment */}
        <section id="fx-personalization">
          <DemoSectionHeading id="fx-personalization">Personalization With FX, No Experiment{" "}</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl">
            Everything on this page describes an experiment, but none of the machinery requires one.
            A <strong className="text-on-surface">rollout</strong> with an audience condition and a
            single variation is personalization: middleware still decides at the edge, still appends{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">__v_flag--variation</code>,
            and Graph still filters. What changes is that there is no traffic split, so there is no
            lift to report - and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">includeOriginal: true</code>{" "}
            is what keeps everyone outside the audience on base content.
          </p>
          <p className="text-sm text-on-surface-variant mb-4 max-w-3xl">
            This is the path to reach for when the audience is knowable from the request - device,
            locale, a persona cookie, auth state, a query parameter. When it depends on behaviour
            across sessions, the audience has to come from somewhere with history, which is what{" "}
            <Link href="#targeting-sources" className="text-brand hover:underline">ODP segments as FX audiences</Link>{" "}
            are for, or skip the decision engine entirely and let{" "}
            <Link href="/demo/odp" className="text-brand hover:underline">ODP drive Graph directly</Link>.
          </p>
          <Callout variant="note">
            The one thing personalization still owes you is a cache key. A rollout that varies content
            must set <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag</code>{" "}
            and a <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> target exactly
            like an experiment does, or middleware either skips it or fragments every page on the
            site. See the next section.
          </Callout>
        </section>

        <section id="project-vs-cms-flag">
          <DemoSectionHeading id="project-vs-cms-flag">Organizing CMS Flags: cms_flag vs a Separate Project</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl">
            The middleware has to know which flags drive CMS content (and should rewrite the URL) versus
            component or client-side experiments that should not. There are two ways to draw that line - this
            demo uses the first, but the second is the cleaner setup at scale.
          </p>

          <div className="grid md:grid-cols-2 gap-4 mb-6">
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">A marker variable in one project</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">this demo</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Every flag lives in a single FX project. Each CMS experiment sets a{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag: true</code> variation variable, and the
                middleware filters <code className="bg-surface-low px-1 rounded font-mono text-xs">decideAll()</code> down to those.
                Quickest to start.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">One project, one datafile, one SDK key</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">The edge downloads and evaluates every flag, CMS or not</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Easy to forget cms_flag, or set it on the wrong experiment</span></div>
              </div>
            </div>
            <div className="bg-surface-lowest border-2 border-brand/40 rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center gap-2">
                <h3 className="font-display font-semibold text-on-surface">A dedicated FX project</h3>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">recommended</span>
              </div>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                CMS-routing experiments live in their own FX project with their own datafile. Project membership
                <em> is</em> the marker - <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag</code> disappears and
                the middleware evaluates only CMS flags. <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code>{" "}
                still scopes each experiment to a page.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Smaller, faster edge datafile - only CMS flags</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">A component experiment can never leak into CMS routing</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Independent TTL, ownership, and blast radius</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Two SDK keys; the client decision event must target this project too</span></div>
              </div>
            </div>
          </div>

          <Callout variant="warning">
            <strong>If you split projects, the decision event must fire against the same project.</strong>{" "}
            Bucketing happens at the edge in the CMS project, but the decision event (step 7) fires in the browser via{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">DecisionEvent</code>. Point that client at the CMS
            project&apos;s public SDK key, or the decision event lands in the wrong project and the experiment shows no participants.
            Everything else - the <code className="bg-surface-low px-1 rounded font-mono text-xs">optimizelyEndUserId</code> cookie,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> targeting,{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">includeOriginal</code>, and ISR-per-variation - is unchanged.
          </Callout>
        </section>

        <section id="code-middleware">
          <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
            Code: Middleware - decide + page-scoped URL rewrite <a href="#code-middleware" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-base">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-3">
            Runs at the edge on every request. Sets the stable visitor ID, fetches the FX datafile
            (60s edge cache), evaluates all flags, keeps only the ones whose{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_flag</code> and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> target this page, and rewrites the URL
            with variation path segments. The user&apos;s browser always sees the original URL - the rewrite is transparent.
          </p>
          <CodeBlock code={MIDDLEWARE_SNIPPET} label="Deciding at the edge" />
        </section>

        <section id="code-page-route">
          <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
            Code: CMS page route - variation filter <a href="#code-page-route" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-base">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-3">
            The catch-all route reads the variation keys out of the URL, collects them, and passes
            them to Graph. Every CMS page automatically serves the right content variant.
          </p>
          <CodeBlock code={VARIATIONS_SNIPPET} label="Reading the variation back in the content route" />
        </section>

        <section id="code-graph-query">
          <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
            Code: Generated Graph query <a href="#code-graph-query" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-base">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-3">
            What <code className="bg-surface-low px-1 rounded font-mono">getContentByPath</code> sends to Graph under the hood when a
            variation is active - the base and the named variation come back together, and{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">includeOriginal: true</code> guarantees a safe fallback.
          </p>
          <CodeBlock code={GRAPH_QUERY_SNIPPET} label="Theoretical GraphQL (personal variation active)" />
        </section>

        <section id="code-decision-event">
          <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
            Code: Decision event (client) <a href="#code-decision-event" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-base">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-3">
            Middleware encoded{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">flagKey--variationKey</code>{" "}
            into the URL, so{" "}
            a shared parser{" "}
            already knows the <code className="bg-surface-low px-1 rounded font-mono text-xs">flagKey</code> - no extra SDK call. When Graph
            confirms a variation was served, the page mounts{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">{"<DecisionEvent />"}</code>, which calls{" "}
            <code className="bg-surface-low px-1 rounded font-mono text-xs">decide(flagKey, [])</code>{" "}
            client-side for that flag only. Its attributes must mirror the middleware context that produced the variation.
          </p>
          <CodeBlock code={BUCKETING_SNIPPET} label="Firing the decision event from the client" />
        </section>

        {/* ── Approach comparison ── */}
        <section id="approaches">
          <DemoSectionHeading id="approaches">Choosing an Approach</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-8 max-w-3xl">
            There are three ways to integrate Feature Experimentation with a Next.js CMS page route.
            The right choice depends on whether CDN caching matters for your traffic profile.
          </p>

          <div className="grid md:grid-cols-3 gap-4 mb-10">
            {/* Approach A */}
            <div className="bg-surface-lowest border-2 border-brand/40 rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold text-brand uppercase tracking-wider">A - This demo</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-brand/10 text-brand font-medium">ISR</span>
              </div>
              <h3 className="font-display font-semibold text-on-surface">Edge Middleware + URL rewrite</h3>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Middleware evaluates FX and rewrites the URL with{" "}
                a <code className="bg-surface-low px-1 rounded font-mono text-xs">flagKey--variationKey</code> pair.
                The page reads variation from{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">params</code> (no{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">cookies()</code>) so
                ISR works. Each variation URL is a separate CDN cache entry.
                A small client component fires the decision event after render.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">~10-50ms TTFB on cached requests</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">CDN serves warm requests - server load scales down</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Decision event fires after page load (CSR)</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">More moving parts (middleware + browser SDK)</span></div>
              </div>
            </div>

            {/* Approach B */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold text-on-surface-variant uppercase tracking-wider">B</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-surface-low text-on-surface-variant font-medium">SSR</span>
              </div>
              <h3 className="font-display font-semibold text-on-surface">force-dynamic SSR</h3>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                The SDK user context is created in the page render, reading cookies
                for userId and attributes.{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">decideAll()</code> runs server-side,
                variation filter goes to Graph, and the decision event fires server-side too.
                Simpler code - no middleware changes or client component needed.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Simplest - everything in one server component</span></div>
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">Decision event fires synchronously before HTML</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">~300-1000ms TTFB on every request (no caching)</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">cookies() blocks ISR - force-dynamic is required</span></div>
              </div>
            </div>

            {/* Approach C */}
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6 flex flex-col gap-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-mono font-semibold text-on-surface-variant uppercase tracking-wider">C - Not recommended</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-error/10 text-error font-medium">CSR</span>
              </div>
              <h3 className="font-display font-semibold text-on-surface">Client-side only</h3>
              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                Page renders base content from the server. After hydration, the browser SDK
                evaluates flags and fetches the variation. Content swaps in after the
                initial render - the user sees a flash of the base content before the
                variation appears.
              </p>
              <div className="space-y-1.5 text-xs pt-2 border-t border-ghost-border">
                <div className="flex gap-2"><span className="text-brand font-bold shrink-0">+</span><span className="text-on-surface-variant">No server changes required</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Visible flicker - base content shows for ~100-500ms</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">Variation data in the waterfall - slower effective LCP</span></div>
                <div className="flex gap-2"><span className="text-error font-bold shrink-0">-</span><span className="text-on-surface-variant">CMS content fetched twice (base SSR + variation CSR)</span></div>
              </div>
            </div>
          </div>

        </section>

        <section id="code-single-decision">
          <h2 className="font-display text-lg font-semibold text-on-surface mb-1">
            Code: Single flag decision in a component <a href="#code-single-decision" className="ml-1 text-brand/30 hover:text-brand transition-colors font-normal text-base">#</a>
          </h2>
          <p className="text-sm text-on-surface-variant mb-3">
            For feature-gating or variable-driven UI outside the CMS page route. The same
            decision-event rule applies - call <code className="bg-surface-low px-1 rounded font-mono text-xs">userCtx.decide(flagKey)</code>{" "}
            (no options, or empty array) when the variation is actually rendered to fire the decision event.
          </p>
          <CodeBlock code={DECISION_SNIPPET} label="Deciding a flag in a server component" />
        </section>

        {/* ── Bucketing ID ── */}
        <section id="bucketing-id">
          <DemoSectionHeading id="bucketing-id">Bucketing ID Override</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl">
            By default the FX SDK buckets users by their <code className="bg-surface-low px-1 rounded font-mono text-xs">userId</code>.
            Setting the reserved <code className="bg-surface-low px-1 rounded font-mono text-xs">$opt_bucketing_id</code> attribute
            overrides <em>which</em> ID drives bucketing - while keeping the original <code className="bg-surface-low px-1 rounded font-mono text-xs">userId</code> for
            analytics. This means all users sharing the same bucketing ID land in the same variation,
            regardless of their individual user IDs.
          </p>

          <div className="grid md:grid-cols-3 gap-4 mb-8">
            {[
              {
                title: "B2B / account-level experiments",
                body: "Every seat on the same company account sees the same variation. Avoids the awkward situation where user A sees Variation 1 and user B on the same account sees Variation 2 in the same meeting.",
              },
              {
                title: "Cross-device consistency",
                body: "A logged-in user ID works as the bucketing ID - the same variation follows the user across their phone, tablet, and desktop, regardless of which device generated their anonymous visitor ID.",
              },
              {
                title: "Gradual rollouts to accounts",
                body: "Roll out a new feature to 10% of accounts (not 10% of users). Avoids fragmenting the experience inside the same company during a staged rollout.",
              },
            ].map(({ title, body }) => (
              <div key={title} className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
                <h3 className="font-display font-semibold text-on-surface mb-2">{title}</h3>
                <p className="text-sm text-on-surface-variant leading-relaxed">{body}</p>
              </div>
            ))}
          </div>

          <CodeBlock code={BUCKETING_ID_SNIPPET} label="Overriding the bucketing id" />

          {/* Live comparison */}
          <div className="mt-8">
            <h3 className="font-display font-semibold text-on-surface mb-1">Live comparison - <code className="font-mono font-semibold">checkout_layout</code></h3>
            <p className="text-sm text-on-surface-variant mb-5">
              {bucketingId
                ? `Bucketing ID active (SHA-256 of login email). The two decisions below may land in different variations - the normal decision is bucketed by your browser's stable userId, the account decision by the hashed login ID.`
                : "Sign in via the Audience Switcher (bottom-right) to see the account-level decision alongside your normal decision."}
            </p>
            <div className="grid md:grid-cols-2 gap-6">
              <div>
                <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider mb-3">
                  Normal - bucketed by userId
                </p>
                <HeroCopyDemo decision={heroCopyDecision} />
                {heroCopyDecision && (
                  <p className="mt-2 text-xs font-mono text-on-surface-variant">
                    variation: <span className="text-brand">{heroCopyDecision.variationKey ?? "off"}</span>
                  </p>
                )}
              </div>
              <div>
                <p className="text-xs font-mono text-on-surface-variant uppercase tracking-wider mb-3">
                  Account - bucketed by{" "}
                  <span className={bucketingId ? "text-brand" : "text-on-surface-variant"}>
                    {bucketingId ? `$opt_bucketing_id: "${bucketingId.slice(0, 8)}…"` : "not set"}
                  </span>
                </p>
                {bucketedDecision ? (
                  <>
                    <HeroCopyDemo decision={bucketedDecision} />
                    <p className="mt-2 text-xs font-mono text-on-surface-variant">
                      variation: <span className="text-brand">{bucketedDecision.variationKey ?? "off"}</span>
                    </p>
                  </>
                ) : (
                  <div className="rounded-2xl border border-dashed border-ghost-border bg-surface-lowest p-8 text-center h-full flex items-center justify-center">
                    <p className="text-sm text-on-surface-variant">
                      Sign in via the Audience Switcher to activate
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Your session */}
        <section id="your-session">
          <DemoSectionHeading id="your-session">Your Session{" "}</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-6 max-w-3xl">
            Live output from this reference implementation, not guidance - the attributes below were
            resolved for your actual request, and are what gets passed to Feature Experimentation as
            your audience attribute map on every page load. No round trip; it is evaluated entirely
            in-process. The useful thing to take from it is the <em>shape</em>: a small, stable set
            of attributes resolved once per request and reused by every decision.
          </p>

          <div className="grid md:grid-cols-2 gap-6">
            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
              <h3 className="font-display font-semibold text-on-surface mb-4">Current Attributes</h3>
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                    User ID
                  </span>
                  <code className="text-sm font-mono text-on-surface">
                    {userId.slice(0, 8)}…{userId.slice(-4)}
                  </code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                    device
                  </span>
                  <code className="text-sm font-mono text-on-surface">{device}</code>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                    logged_in
                  </span>
                  <code className={`text-sm font-mono ${demoLoggedIn ? "text-brand" : "text-on-surface"}`}>
                    {String(demoLoggedIn)}
                  </code>
                </div>
                {demoPersona ? (
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                      persona
                    </span>
                    <code className="text-sm font-mono text-brand">{demoPersona}</code>
                  </div>
                ) : (
                  <p className="text-xs text-on-surface-variant italic pt-1">
                    No persona set - use the audience switcher to add one.
                  </p>
                )}
                {pageViews !== undefined && (
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-mono text-on-surface-variant uppercase tracking-wider">
                      page_views
                    </span>
                    <code className="text-sm font-mono text-on-surface">{pageViews}</code>
                  </div>
                )}
              </div>
            </div>

            <div className="bg-surface-lowest border border-ghost-border rounded-2xl p-6">
              <h3 className="font-display font-semibold text-on-surface mb-1">
                Audience Condition Preview
              </h3>
              <p className="text-xs text-on-surface-variant mb-4">
                How FX evaluates common audience conditions against your current attributes.
                Use the switcher to see these update in real time.
              </p>
              <div>
                <MatchRow
                  condition='persona = "personal"'
                  value={demoPersona ?? "not set"}
                  matches={demoPersona === "personal"}
                />
                <MatchRow
                  condition='persona = "business"'
                  value={demoPersona ?? "not set"}
                  matches={demoPersona === "business"}
                />
                <MatchRow
                  condition='persona = "mortgages"'
                  value={demoPersona ?? "not set"}
                  matches={demoPersona === "mortgages"}
                />
                <MatchRow
                  condition='persona = "investments"'
                  value={demoPersona ?? "not set"}
                  matches={demoPersona === "investments"}
                />
                <MatchRow
                  condition="logged_in = true"
                  value={String(demoLoggedIn)}
                  matches={demoLoggedIn}
                />
                <MatchRow
                  condition='device = "mobile"'
                  value={device}
                  matches={device === "mobile"}
                />
                <MatchRow
                  condition='device = "desktop"'
                  value={device}
                  matches={device === "desktop"}
                />
              </div>
            </div>
          </div>

          <div className="mt-6 bg-surface-lowest border border-ghost-border rounded-2xl p-5 flex items-start gap-4">
            <div className="shrink-0 w-9 h-9 rounded-lg bg-brand/10 flex items-center justify-center">
              <span className="text-brand font-bold font-mono text-[10px] leading-none">FX</span>
            </div>
            <div>
              <p className="font-display font-semibold text-on-surface mb-1">
                See your live flag decisions on the Experimentation page
              </p>
              <p className="text-sm text-on-surface-variant leading-relaxed mb-3">
                The Experimentation demo shows which flags are enabled for your session,
                the variation keys being passed to Graph, and the exact CMS content filter
                applied on every page request.
              </p>
              <Link
                href="#your-session"
                className="inline-flex items-center gap-1.5 text-sm font-semibold text-brand hover:underline"
              >
                View your session on the FX demo →
              </Link>
            </div>
          </div>
        </section>

        {/* ── Your session ── */}
        <section id="all-decisions">
          <DemoSectionHeading id="all-decisions">All Flag Decisions (diagnostics)</DemoSectionHeading>
          <p className="text-sm text-on-surface-variant mb-5 max-w-3xl">
            A stable <code className="bg-surface-low px-1 rounded text-xs font-mono">optimizelyEndUserId</code> cookie
            is set by Next.js middleware on first visit, and every flag is evaluated for it via{" "}
            <code className="bg-surface-low px-1 rounded text-xs font-mono">userContext.decideAll()</code> - reload and you always
            land in the same variation. Changes in the FX dashboard take effect within 60 seconds (datafile cache TTL). Each
            decision carries a <code className="bg-surface-low px-1 rounded text-xs font-mono">variables</code> map of typed values
            (strings, booleans, numbers, JSON) that drive copy or configuration per variation without code changes.
          </p>
          {Object.keys(decisions).length === 0 ? (
            <div className="rounded-2xl border border-dashed border-ghost-border bg-surface-lowest p-8 text-center">
              <p className="text-on-surface-variant text-sm">
                No flags found - check that{" "}
                <code className="bg-surface-low px-1 rounded font-mono text-xs">OPTIMIZELY_FX_SDK_KEY</code>{" "}
                is set in <code className="bg-surface-low px-1 rounded font-mono text-xs">.env.local</code>.
              </p>
            </div>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {Object.values(decisions).map((d) => (
                <FlagCard key={d.flagKey} decision={d} />
              ))}
            </div>
          )}
        </section>

        <KeyPoints points={[
          <><strong className="text-on-surface">The variation key is the only contract</strong> between FX and the CMS. The string must match exactly (case-sensitive) between the FX variation key and the CMS variation name.</>,
          <><strong className="text-on-surface">includeOriginal: true</strong> means users outside the experiment always get the original content. Safe to add the filter before any CMS variations exist.</>,
          <><strong className="text-on-surface">Datafile is cached for 60 seconds</strong> via Next.js fetch revalidation. Changes in the FX dashboard propagate within one minute with no server restart.</>,
          <><strong className="text-on-surface">React cache() is scoped to a single HTTP request.</strong> Wrapping the user context factory in React <code className="bg-surface-low px-1 rounded font-mono text-xs">cache()</code> means any number of server components can call it and share one context per request. Concurrent visitors each get their own completely isolated context; nothing is shared across users.</>,
          <><strong className="text-on-surface">DISABLE_DECISION_EVENT</strong> suppresses decision events during the middleware routing pass. Once the variation is rendered, <code className="bg-surface-low px-1 rounded font-mono text-xs">{"<DecisionEvent flagKey={...} />"}</code> mounts client-side and fires the decision event for that flag only - its attributes must mirror the middleware context, or the decision event can bucket differently than what was served.</>,
          <><strong className="text-on-surface">cms_content scopes an experiment to a page.</strong> The middleware only applies a variation whose <code className="bg-surface-low px-1 rounded font-mono text-xs">cms_content</code> names the page the request resolves to, so many CMS experiments can run across the site without colliding or fragmenting each other&apos;s ISR cache. There is no server-side re-decide - <code className="bg-surface-low px-1 rounded font-mono text-xs">page._metadata.variation</code> confirms what Graph served.</>,
          <><strong className="text-on-surface">Variations work on any content type</strong> - pages, shared blocks, navigation. Wherever Graph accepts a variation filter, the SDK wires in seamlessly.</>,
          <><strong className="text-on-surface">CMS variations must be created in Visual Builder, but can then be updated via the Management API.</strong> The REST API silently ignores the <code className="bg-surface-low px-1 rounded font-mono text-xs">variation</code> field on <code className="bg-surface-low px-1 rounded font-mono text-xs">POST</code> - you cannot create a named variation programmatically. But creating one in the UI generates a new draft <strong>version</strong> that you can PATCH and publish.</>,
        ]} />

        <SourcePanel
          heading="How this reference implementation does it"
          files={[
            {
              label: "user.ts",
              path: "src/lib/optimizely/user.ts",
              content: userTs,
            },
            {
              label: "visitor.ts",
              path: "src/lib/optimizely/visitor.ts",
              content: visitorTs,
            },
            {
              label: "profile.ts",
              path: "src/lib/optimizely/profile.ts",
              content: profileTs,
            },
          ]}
        />

      </div>
    </>
  );
}
