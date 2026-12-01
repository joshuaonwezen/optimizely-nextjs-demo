# Optimizely Next.js Demo — Project Context

This is a Next.js 16 + Optimizely SaaS CMS + Feature Experimentation demo project for a retail banking brand (Mosey Bank). The `/demo/*` pages are SDK documentation — do not change their content or purpose unless explicitly asked.

**Experimentation and personalization are documented across four pages** (split 2026-09-24, previously two): `/demo/personalization` is a thin hub that only compares the four paths and links out - keep it thin. `/demo/feature-experimentation` owns the middleware `__v_` mechanism, FX native attributes and ODP-as-an-FX-audience. `/demo/web-experimentation` owns both WX delivery modes. `/demo/odp` owns profiles, segments, the direct-to-Graph path and the live Settings panel. Each page carries its own personalization framing, since personalization is a configuration of each product rather than a fourth product. Adding a demo route needs one entry in `src/lib/getDemoLinks.ts` (do not invent a new category - `src/app/demo/page.tsx` keys three `Record`s off the label); the sidebar table of contents is derived from `section[id]` + the first `<h2>` inside it, so that pairing is the only convention to keep. **A demo `page.tsx` must never await `searchParams`**: that renders every request, the bare URL included, and the CDN caches none of it. A page with query-param filters is split into a static `page.tsx` (passes `Promise.resolve({})`) and a dynamic `filtered/page.tsx` twin, with a `beforeFiles` `has: query` rewrite in `next.config.ts` (see `/demo/categories`). That `has` must carry a `value` with no named group: a key-only `has` makes Vercel (not `next dev`/`next start`) keep only the last of a repeated param, so `?category=a&category=b` reaches the page as `b`.

---

## Seeding Content

Full runbook (prerequisites, instances, runner steps, expected warnings, gotchas): [docs/seeding.md](docs/seeding.md). Rules to keep in mind on every change:

- **Always seed through the runner** (`npm run seed:all`, the `/demo/management-api` seed tool, or `npm run seed:instances`), never individual scripts. It is a **non-destructive upsert** with stable keys; `--fresh` / `SEED_FRESH=1` is the destructive rebuild.
- **Compositions must be PATCHed after creation** - POST silently drops `composition`.
- **`POST /content/{key}/versions` copies the composition but NOT the properties bag.** Patching a subset and publishing wipes every other property. Use `patchPublishedPageProperties()` or `publishComposition({ properties })` from `scripts/_shared.ts`; `scripts/maintenance/repair-page-properties.ts` repairs damage.
- **Find drafts in the locale-scoped list** (`/content/{key}/locales/{locale}`), never the global `/versions` list, which mixes languages.
- **Route Management API and Graph calls in scripts through `apiFetch`** (429 backoff).
- **A permanently deleted content key stays reserved** (POST 409 / GET 404) - never delete-and-recreate at the same key.
- **Shared blocks live under "For All Applications"** (`SysContentFolder` `e56f85d0e8334e02976a2d11fe4d598c`), in the subfolders `ensureSubfolder()` creates.
- **Graph indexing lags ~30-60s** behind writes; scripts that look keys up in Graph skip/warn on a fresh seed.

## Management API

Authentication, payload format rules, error troubleshooting and a step-by-step guide to writing a new seed script: [docs/management-api.md](docs/management-api.md). The essentials: content writes need a dedicated API key with content access (CLI credentials only push config); every property value is `{ value: ... }` (`wrapProps()`); `richText` is `{ html }`; content areas are `[{ reference: "cms://content/{key}" }]`; experience roots need `layoutType: "outline"`.

## Optimizely Graph — Critical Gotchas

### `type: "content"` refs ARE inline-expanded - only `type: "contentReference"` is not
The axis is the property type, not single vs array. `type: "content"` reference properties are inline-expanded by Graph whether they are a single value or a `type: "array"` content area. The SDK's generated page query includes an inline fragment for every allowed component type (`handleContentProperty` in [queryUtils.js](node_modules/@optimizely/cms-sdk/dist/esm/util/queryUtils.js) expands `_component` into each concrete type via `resolveAllowedTypes`), so the block arrives fully typed in one `getContentByPath()` request - no self-fetch needed.

The type that returns only `{ key, url }` is `type: "contentReference"`. Graph types that field as `ContentReference`; inline fragments are rejected by the schema (`"objects of type ContentReference can never be of type AuthorBlock"`). Resolve the full item in the **parent** component with `getClient().getContent({ key })` - do not add self-fetching logic inside the child component:

```tsx
// src/components/pages/ArticlePage.tsx
export default async function ArticlePage({ content }) {
  // content.author is a type:"contentReference" - Graph returned only { key, url }
  const author = content.author?._metadata?.key
    ? await getClient()
        .getContent({ key: content.author._metadata.key })
        .catch(() => null)
    : null;

  return (
    // author is now the full AuthorBlock - OptimizelyComponent can dispatch it
    <article>{author && <OptimizelyComponent content={author} />}</article>
  );
}
```

Verified against Graph: querying a single `type:"content"` `featuredBlock` with an inline fragment returns the concrete type and its fields in one query; the same inline-fragment attempt on a `contentReference` is rejected by the schema. `getContent()` also accepts a `graph://` string from `_metadata.url.graph`, and an optional `{ previewToken }` option for preview mode.

### Caching a raw Graph query with `"use cache"`

**Wrap `graphClient().request()` in a `"use cache"` function and put `cacheTag`/`cacheLife` there.** That is the only mechanism for giving a Graph query its own tag or TTL.

Why the cache boundary has to be the function: `getClient().request(query, variables, previewToken?, cache?)` passes no `next` and no `cache` to its `fetch()` ([graph/index.js](node_modules/@optimizely/cms-sdk/dist/esm/graph/index.js), the `request` method) — its `cache` boolean only appends `?cache=` to the Graph URL, which controls **Graph's own CDN**. Next then applies `autoNoCache` to any fetch with no explicit cache config, so the call is never registered in the **fetch data cache** and `revalidateTag` cannot reach it. The same is true of `getContent()` and `getContentByPath()`, which route through `request()`.

That is a statement about the *fetch data cache only*. An earlier version of this file and `/demo/caching` claimed `request()` "cannot participate in Next.js ISR" — that is wrong. Its results are still captured by page-output ISR (`export const revalidate`), and during build-time prerendering the fetch **is** cached and shared between export workers.

`"use cache"` makes the distinction moot, because it caches the **function's return value** rather than the fetch, so `cacheTag`/`cacheLife` apply over any client:

```ts
async function fetchFooter(locale: string): Promise<GetFooterResult> {
  "use cache";
  cacheTag("footer");
  cachePublishedContent();              // src/lib/optimizely/cacheProfile.ts
  try {
    return await graphClient().request(GET_FOOTER_QUERY, { locale: [locale] });
  } catch (error) {
    return cachedQueryFailed("fetchFooter", error);   // logs, shortens the entry, returns {}
  }
}
```

Rules this imposes:

- **The `try`/`catch` goes INSIDE the cached function, not outside.** This is the opposite of the instinct and of what an earlier version of this file said. A rejected promise inside `"use cache"` fails static generation outright (*"Error occurred prerendering page"*) and **no `try`/`catch` at the call site can rescue it** — the boundary swallows the rejection first. The empty result of an outage is still **written into the cache entry**, so `cachedQueryFailed()` lowers that entry's lifetime to `revalidate: 30` / `expire: 300` (cacheLife keeps the smallest value per field; `expire` must not go below 300s or a prerender treats the entry as dynamic). Use it in every catch; the one deliberate exception is `GetSupportedLocales.ts`, whose failure (introspection unavailable) is a permanent property of the deployment rather than a transient outage. Call-site `try`/`catch` blocks are still worth keeping — after this change they only catch *mapping* errors.
- **Nothing keyed on unbounded user input goes inside a boundary.** Arguments are the cache key, so a `"use cache"` function taking a search phrase or a geocoded lat/lon mints a permanent entry per distinct input that is never read again. `/api/search`, `/api/search/autocomplete` and `getNearbyLocations()` all call `request()` directly for this reason; `getLocations()` (no arguments) is cached.

- **`experimental.useCache: true` must stay in `next.config.ts`.** `cacheTag()` throws `E886` without it. This is deliberately *not* `cacheComponents: true`, which would also force `ppr: true` and require Suspense boundaries around every dynamic read.
- **It forbids `export const runtime` anywhere in `app/`.** The build fails with *"Route segment config `runtime` is not compatible with `nextConfig.experimental.useCache`"*. Node is the default, so just omit it.
- **No `cookies()`, `headers()` or `draftMode()` inside a cached function** — it throws. Read dynamic data outside and pass it in as an argument.
- **Args and the return value must be serializable**, and args form the cache key: `fetchNavigationCached(undefined, "en")` keys as `["$undefined","en"]`.
- **Preview fetches stay outside the boundary.** A draft must never be cached, and a preview token is dynamic data. `getNavigation()` in `GetNavigation.ts` is the reference: the `previewToken` branch calls `request()` directly (with `cache: false` so Graph's CDN is bypassed too), and only the published branch goes through the cached function.
- **`config()` options are grouped, not flat (cms-sdk 3.0.0).** `apiKey`, `graphUrl` and `userAgent` stay top-level; everything else moved into two groups. `host`, `cache`, `slot` and the new `stored` are per-request options that live under `query` (and can be overridden on any single call); `richTextFormat`, `compositionDepth`, `expandContracts`, `maxThreshold` (was `maxFragmentThreshold`), `dam` and `typeFilter` live under `fragment` and are **fixed for the client's lifetime** — which is why the preview clients are async factories. Both call sites here pass only `apiKey`/`graphUrl`, so neither needed changing.
  ```ts
  config({ apiKey, graphUrl, fragment: { richTextFormat: "json", dam: "off" }, query: { cache: true, host } });
  ```
- **Use `graphClient()` from `src/lib/optimizely/graphClient.ts`, not `getClient()` directly**, in anything reachable from `layout.tsx`. `getClient()` throws when `config()` has not run, and `config()` lives in `componentRegistry.ts`, which only **page routes** import — so site chrome calling `getClient()` directly throws on every route that skips the registry (all of `/demo/*`) and silently degrades to static fallback data.
- `revalidateTag` **does** expire `"use cache"` entries, verified against the publish webhook with `NEXT_PRIVATE_DEBUG_CACHE=1` — the single-argument `revalidateTag` cast in `src/app/api/webhooks/route.ts` needed no change.

| Use case | Recommended method |
|---|---|
| Fetch a content item by key | `getClient().getContent({ key })` |
| Fetch a page by URL path | `getClient().getContentByPath(url)` |
| Custom query needing tag revalidation | `"use cache"` + `cacheTag` over `graphClient().request()` |
| Custom query, no caching wanted | `graphClient().request()` directly |
| Preview/draft content | `request()` with a `previewToken`, never inside `"use cache"` |

### What Graph inline-expands vs. what needs a self-fetch
`type: "content"` (single or `type: "array"`, e.g. `featuredBlock`, `faqItems`, `navItems`, `mainContent`) returns full typed fields from Graph in the page query. `type: "contentReference"` (single or array, e.g. `author`, `members`, `milestones`, and image fields) returns only `{ key, url }` and must be resolved by key in the parent. So: reach for `type: "content"` when you want Graph to inline the referenced block; expect a self-fetch only for `contentReference`.

### Navigation query strategies — one production, three demo-only
`src/lib/graphql/queries/` contains four navigation queries. Only one is used by the site chrome:

- `GetNavigation.ts` — **production**. Fetches the shared `Navigation` block (named `"Navigation Menu"`) by type via `Navigation(limit: 1)`; used by `NavigationHeader`. Use this pattern for new work.
- `GetNavigationFromHierarchy.ts`, `GetNavigationFromContentType.ts`, `GetNavigationFromFlags.ts` — reference implementations consumed only by the `/demo/navigation` comparison page. Do not wire these into site chrome.

### A variation filter needs `includeOriginal: true` AND `stored: false` — and cms-sdk ≥ 3.0.2

A visitor whose variation key matches nothing on the page must still get the base version, and `includeOriginal: true` is what guarantees it. The catch-all is the reference:

```ts
// src/app/[[...slug]]/page.tsx
const variationFilter =
  filterValues.length > 0
    ? {
        variation: { include: "SOME" as const, value: filterValues, includeOriginal: true },
        stored: false,
      }
    : undefined;
```

**`stored: false` is not optional, and leaving it out is near-undetectable.** The SDK sends every query as a Graph **stored query template** (`stored: true` is the default since 3.0.0: `?stored=true` plus a `cg-stored-query: template` header). A stored template binds the variation value from whichever request registered it, so `value: [$v1]` keeps answering with that first variation for every later value — one persona's content served to everyone, with a 200 and no error anywhere. The path variables in the same query substitute correctly; it is the `variation` argument specifically.

Verified against Graph with the SDK's own generated query, same body, only the header/param differing:

| request shape | `v1: personal` | `v1: mortgages` | `v1: investments` |
|---|---|---|---|
| `stored=true` (SDK default) | `business` | `business` | `business` |
| `stored=false` | `personal` | `mortgages` | `investments` |

`cache=false` does **not** help — this is the stored template, not the result cache. `include: "ALL"` never showed it either, because that shape sends no variables at all, which is part of why the 3.0.x workaround looked clean.

`pickMatch` then selects the FX/ODP match out of the returned items, falling back to the item whose `variation` is null — `items[0]` is not safe, since Graph does not guarantee the base comes first. It selects on `variationValues`, the same authority the step-2 `KEY_QUERY` fallback uses.

**Do not downgrade below cms-sdk 3.0.2.** `getContentByPath` had two bugs in **3.0.0 and 3.0.1** that made this shape unusable, which is why the code briefly used `include: "ALL"` with client-side selection (reverted 2026-09-29 on 3.0.2):

1. With `include: "SOME"` the SDK emitted `$v1..$vN` into its **metadata probe** query and used them in the variation clause, but `getContentMetaData()` built that query's variables from the path filter alone. Graph received `variation: { include: SOME, value: [null, null] }` and answered **HTTP 500**; `tryUrl` swallowed it as a miss, so the page rendered `notFound()`.
2. `includeOriginal` never reached the generated query — `GraphVariationInput` accepted it and `getVariationMode()` discarded it.

3.0.2 fixes both (`getContentMetaData` takes the variation input and merges `getVariationVariables()`; `getVariationMode`/`getVariationClause` carry `includeOriginal` through).

**Test variation changes with `-H "Cookie: demo_persona=business"`, never a bare curl — and check more than one persona.** A bare `curl /` sends no `demo_persona`/FX cookies, so `filterValues` is empty, no filter is sent at all and the page renders fine no matter what the filter code does: that is what hid the 500 for days. One persona is not enough either — `business` alone looked perfect while the stored template served business content to all four. Check each persona serves its own content (BASE "Our products"; `personal` "Your money, your milestones"; `business` "Every financial tool your business needs"; `mortgages` "Mortgages for every move"; `investments` "Grow your money with confidence"), and that a page **without** the decided variation still renders its base (`curl localhost:3000/about/__v_homepage--investments`). Only `/` carries variations in practice — it is the only page this app requests with a filter.

### CMS Variations cannot be CREATED via the API, but CAN be UPDATED once created in the UI
The `variation` field exists on `ContentMetadata` in the Graph schema, and `_Page` accepts a `VariationInput` filter. But the Management API (`POST /v1/content` and `POST /content/{key}/versions`) silently ignores the `variation` field on write — stored items always have `variation: null`.

The error `"Variations can only be created from existing versions"` appears for some request shapes but no REST API path can create a named variation. **Creating** a CMS Variation for a DynamicExperience page must be done in the Visual Builder UI (open page → Add variation → name it to match the FX variation key exactly).

**However, once a variation is created in the UI, you CAN update its composition programmatically.** Creating a variation in Visual Builder adds a new draft **version** of the content. Discover the version numbers with `GET /content/{key}/versions`, then PATCH the target version with your composition and publish it:

```ts
await fetch(`${CONTENT_ENDPOINT}/${key}/versions/${version}`, {
  method: "PATCH",
  headers: {
    "Content-Type": "application/merge-patch+json",
    Authorization: `Bearer ${token}`,
  },
  body: JSON.stringify({ locale: "en", status: "published", composition }),
});
```

Workflow:
1. Create each variation in Visual Builder (each becomes a new draft version)
2. Find version numbers: `GET ${CONTENT_ENDPOINT}/${key}/versions`
3. PATCH the version with the correct composition + `status: "published"` to set the content and publish

**Only a draft can be PATCHed** (`Only versions in status 'draft' can be patched`). To rewrite a variation that is already published, `POST /content/{key}/versions` with `{ locale, variation }` creates its draft - but that draft starts as the BASE composition with no properties, and creating it **replaces the variation's live content at once**, before any publish. So never read-modify-write a variation: reading one returns the base structure without properties too. Write a complete composition into the draft and publish straight away. `seed-homepage-variations.ts --only=personal` does exactly that. On 2026-10-15 a read-modify-write (the old `seed-homepage-variation-container.ts`) published an empty copy of the base over joshCMS's `personal` variation, and it stayed broken until 2026-11-11.

The `demo_persona` cookie bypass (injecting the variation key directly into Graph's filter) works today even without CMS variations — Graph returns the original page via `includeOriginal: true` as the fallback until real variations exist in the CMS.

### One CMS can serve several sites - `url.default` is only unique per site

joshCMS hosts other applications besides this one: "Dylan's Homepage" (`url.base` `https://dylan-cms.vercel.app`) is indexed at `/`, while this site's homepage, with the persona variations, is at `/en/`. The catch-all tries `/` first, so until 2026-11-11 the live site served the other site's start page and no persona ever applied. `ownSiteItems()` in the catch-all keeps only items whose `url.base` host is `getSiteUrl()`'s (falling back to every item when none match). Any query that resolves a page by URL alone (seed scripts included) must account for this.

### Geo search IS supported — use a single `GeoPoint` field, not two floats

Geo search works in Optimizely Graph (a common misconception says it doesn't). The catch: geo operators (`distance`, `withIn`, `orderBy` by distance) only attach to a single field of `type: "GeoPoint"` — they do **not** work on two separate `lat`/`lon` `Float` fields. Trying them on plain floats returns nothing, which is why people conclude geo search is unavailable.

- Content Source schema: `location: { type: "GeoPoint" }`
- Data (with `useTypedFieldNames: true`): `"location$$GeoPoint": { lat, lon }`
- Query: `where: { location: { distance: { origin: { lat, lon }, radius, unit: KM } } }` and `orderBy: { location: { origin: { lat, lon } } }` (nearest-first, ASC default).

**The `radius` argument is typed `Int`, not `Float`.** A `$radius: Float` variable is rejected with `Variable "$radius" of type "Float" used in position expecting type "Int"`. Declare `$radius: Int` and round the value before passing it.

Graph returns only `location { lat lon }` — **no computed distance** — so compute the "X km away" label yourself with Haversine (see `src/lib/geo.ts`). Reference implementation: `BankLocation` source, `getNearbyLocations()` in `src/lib/graphql/queries/GetLocations.ts`, `/api/locations/nearby` (takes `?q=<place>&radius=<km>`, geocodes the place, then runs the geo query), and the `BranchFinderBlock` rendered on `/locations` and `/en/help/branches`. Both pages are bound to the **same** shared block by `scripts/seed-branch-finder.ts` (one block per instance - each CMS has its own key).

**The indexed URL of a root-level page depends on the instance's container setup.** On a BlankExperience/folder root (personal, harryNewCMS, mostinNewCMS, toddCMS, apjCMS) Graph indexes `/locations/` - bare, like `/about/` and `/mortgage/`, so several `// /en/...` comments in `PAGE_KEYS` are stale there. On a DynamicExperience-as-start-page root (joshCMS) the same page indexes as `/en/locations/`. **The root's content type is not on its own a reliable predictor**: v&aCMS was auto-provisioned a DynamicExperience start page by `ensureExperienceStartPage()` and still indexes all 81 pages **bare** (verified 2026-09-28), so joshCMS's `/en/` shape comes from how its container was set up by hand, not from the type alone - always check Graph. Both answer at `/locations` because `buildUrlCandidates` in the catch-all tries `/en/{path}/` before `/{path}/` - so resolve pages by querying Graph for `url.default`, never by assuming either form.

---

## Content Type Definitions

### `allowedTypes` must be ContentType objects, not strings
```ts
// WRONG
allowedTypes: ["FaqItemBlock"]

// CORRECT
import { FaqItemBlockType } from "@/components/blocks/FaqItemBlock";
allowedTypes: [FaqItemBlockType]
```

TypeScript will surface this as: `Type '"FaqItemBlock"' is not assignable to type 'PermittedTypes'`.

### `type: "composition"` — extra Visual Builder compositions on an experience

An `_experience` type can declare extra properties of `type: "composition"`, each rendering as its own composition in the Visual Builder outline with its own `allowedTypes`/`restrictedTypes`. Undocumented as of 2026-09; everything below was established against the live API. `ProductLandingExperience` (personal instance only, see below) uses it for a locked top area, an open middle, and a locked bottom.

- **`format` is the layout type.** Without `format: "outline"` the editor fails with *"The composition property does not have a layout type configured."* `layoutType`/`layout` are rejected as unknown fields, `editorSettings.*` as "not a valid setting".
- **The layout type is immutable once the property holds content** — including content deleted with `?permanent=true`, and `cms-ignore-data-loss-warnings` does not override it. Merge-patch the property to `null`, then re-add it with `format` set.
- **Only on `_experience`.** `_page` returns *"only supported on Experience content types"*.
- **The built-in `composition` cannot be removed, hidden or renamed** (the name is reserved), and the outline always lists it **last**, whatever `sortOrder` the other properties use. Restrict it with the type-level `composition` config (`CompositionConfiguration`: `allowedTypes`/`restrictedTypes` only):
  ```js
  contentType({ key: "...", baseType: "_experience",
    properties: { topComposition: { type: "composition", format: "outline", allowedTypes: ["HeroBlock"] } },
    composition: { allowedTypes: ["ArticleListBlock", "FaqContainerBlock"] },  // the built-in one
  })
  ```
  So a three-area page is: two custom properties plus the built-in composition as the bottom.
- **Content is written through v1** as `properties.<name> = { value: <node tree> }`, the same outline node shape as the built-in composition. preview3 reads the value back as `null` and v1 omits it on a draft read — check the published version or Graph. **Never PATCH a content type through preview3**: it silently resets `allowedTypes` to `[]`.
- **Graph** types the field as `CompositionStructureNode`, but cms-sdk (through 3.0.0) has no handler for the property type and emits a bare scalar field, which Graph rejects ("must have a selection of subfields"). [compositionProperties.ts](src/lib/optimizely/compositionProperties.ts) patches `GraphClient.prototype.request` to append `{ ...ICompositionNode }`; `adminPreviewClient` overrides `request` on its instance, so it calls `rewriteCompositionQuery` itself. That patch also used to deepen the SDK's `ICompositionNode` fragment from 4 levels to 5, because a native form container nests section > step > row > column > element and every form element otherwise arrived as an empty column. **Removed in cms-sdk 3.0.0**, which handles it natively and better: depth 8 for forms, applied only to pages that actually contain one. Do not reintroduce it — it string-matched the SDK's generated fragment, and 3.0.0 changed that text, so it would silently no-op instead of failing.
- A permanently deleted content key stays reserved (POST 409 / GET 404), so reshuffling these properties means the seed needs a new key.

### Product Landing types - rolled out per instance

`ProductLandingExperience` and `ArticleListBlock` are **not** in `optimizely.config.mjs` or the
`src/components/**/*.tsx` glob: they live in [productLandingTypes.mjs](src/lib/optimizely/productLandingTypes.mjs)
(`.mjs` because the SDK typings do not know `type: "composition"`), so a normal `opti:push` never
carries them anywhere. Each instance gets them explicitly:

- `npx tsx scripts/push-product-landing-types.ts` pushes them to the instance the env vars point at and
  re-adds `ProductLandingExperience` to `DynamicExperience.mayContainTypes`. **A normal `opti:push` resets
  that list, so re-run this after one.** It skips any CMS without the `Composition` property format.
- `npx tsx scripts/product-landing-instances.ts [--only=id,id] [--dry-run]` does push + seed across every
  instance in `seedInstances.ts`.
- `npx tsx scripts/seed-product-landing.ts` seeds just the page; it skips instances that lack the type.
- `PRODUCT_LANDING_CMS_HOSTS` in [productLandingInstances.ts](src/lib/optimizely/productLandingInstances.ts)
  decides where the **app** registers the types (registry, `generateMetadata` SEO fragment). Add a host only
  after its push is done AND Graph's schema sync has caught up - registering types Graph does not know adds
  fragments for unknown types and breaks **every** page on that instance.
- Live on **every** instance as of 2026-09-28: personal, joshCMS, harryNewCMS, mostinNewCMS, kastleNewCMS,
  toddCMS, apjCMS and v&aCMS. apjCMS only gained the `Composition` property format on 2026-09-16; before that its push
  skipped itself, which is what the capability check is for. On kastleNewCMS the seeded page stays a **draft**
  (approval workflow) until someone approves it.

**`POST /v1/manifest` answers 200 even when it imports nothing.** The body carries `outcomes` and `errors`
per section; a push that "succeeded" can create zero types. Always fail on `errors[]`.

**Import the types in phases.** Inside a single manifest, an experience's allowed composition types are
validated against what the CMS *already* has, not against types created in the same payload. Pushing
`ArticleListBlock` together with `ProductLandingExperience` fails on a fresh instance with *"The type
'ArticleListBlock' cannot be used in a 'outline, grid, form' layout composition"* plus *"Unable to find a
content type"* for the display template, and nothing is created. Push components first, then experiences,
then display templates, waiting for each to become visible (the import is eventually consistent).

### Image fields take CMS and DAM images - DAM added per instance

Every image field (all `allowedTypes: ["_image"]` properties: the `SEO`/`EditorialContent` contract fields, `BlogExperience`/`TraditionalPage` `heroImage`, `ConsultantPage.photo`, and Hero/Image/RenditionImage/Spotlight/Testimonial/TeamMember/Author/LogoGrid) accepts CMP DAM images (`graph:cmp_PublicImageAsset`) as well as CMS media on instances with the DAM integration. Only `"_image"` is in the code config: a CMS without DAM rejects the DAM type ("The allowedTypes field contains one or more invalid content types"), and in a full `opti:push` that one error fails the whole content-type import. `scripts/push-dam-allowed-types.ts` adds the DAM type where the CMS accepts it and skips the rest - the CMS's own answer is the capability check. As of 2026-10-15 joshCMS, harryNewCMS, mostinNewCMS and toddCMS have DAM; personal, kastleNewCMS, apjCMS and v&aCMS do not.

- **A normal `opti:push` resets every one of these fields to `"_image"`** (not flagged as breaking), so re-run the script after one. The seed runner does, as the first of its optional steps.
- **Contract properties are copied, not inherited.** Each type that `extends` a contract keeps its own copy of the contract's properties in the CMS, so patching `SEO.ogImage` leaves `ArticlePage.ogImage` unchanged. The script patches the contract and every type whose `contracts` lists it.
- **Content type keys differ in case per instance** (joshCMS has `spotlightBlock`). `GET /v1/contenttypes/{key}` matches case-insensitively; a listing does not.
- Rendering needs nothing extra: `allowedTypes` does not change the Graph type (`ContentReference`) or the SDK's query (always `key`/`url`, plus the DAM item when `damMode` is on), and a DAM reference's `url.default` is the public `*.cmp.optimizely.com` URL (verified on toddCMS), so even the renderers that skip `src()` and the `ogImage { url { default } }` metadata read work.
- **An image list that needs DAM must be a `contentReference` array, not a content area.** Only a reference field gets the CMS's DAM image picker; a DAM asset is not `_IContent`, so a content area cannot hold one. `LogoGridBlock.logos` was a content area until 2026-10-15 and is now `items: { type: "contentReference" }` on all eight instances.
- **Switching a field between `content` and `contentReference` breaks the deployed code until the new build is live, whichever goes first.** The SDK selects a content area of images as `logos { __typename ..._image }` (its built-in `_image` fragment spreads `_IContent`), which Graph rejects once the field is a `ContentReference` (*"Fragment "_image" cannot be spread here"*, or from an already-registered stored template *"Runtime Object type "ContentReference" is not a possible type for "_IContent""*); the new `logos { key url ... }` is equally invalid against the old schema. Push the schema to every instance and deploy straight after, then check that every Vercel project's build of that commit succeeded - a failed one keeps serving the old code.
- **Never change a property's type in the CMS UI.** The SDK builds the query from the code definition, so the CMS and the code must agree. Changing `logos` in the UI to an ImageBlock component made Graph return one object where the query expects a list, and every joshCMS page with a LogoGridBlock failed with *"Expected Iterable, but did not find one for field LogoGridBlock.logos"*. Change the code, then push with `--force`.
- To add another image field, add it to `DAM_IMAGE_FIELDS` in that script - not to the content type.

### Native Optimizely Forms — `initForms()` (cms-sdk 3.0.0)

The SDK ships the OptiForms content types and registers their components in one call. `componentRegistry.ts` used to declare five of these type schemas by hand (so `opti:push` would not discover them); that block is gone.

```ts
// react/server, NOT the package root: 3.0.0 exported it from both, 3.0.1 only from here.
import { initForms } from "@optimizely/cms-sdk/react/server";

initForms({ container, textbox, textarea, selection, submit, number, range, url, choice, reset });
```

- **These types are never pushed.** They exist in the CMS once Forms is activated (Settings > Forms Settings > Activate). `initForms` only tells the SDK their property shapes so they appear in generated composition fragments.
- **Order does not matter.** `initForms` writes to lists the SDK keeps separate from `initContentTypeRegistry`/`initReactComponentRegistry`, specifically so either can run first.
- **It registers all ten element types.** An element with no component renders a visible `No component found for content type X` box, not nothing — so all ten are mapped. `range` shares the `number` component (the CMS models both as a numeric field, and a slider with no configured bounds is worse than an input).
- **Composition depth is automatic.** The SDK probes `formsOnPage` and uses nesting depth 8 only for pages that actually hold a form (ordinary compositions stay at 4). The old hand-rolled depth-5 rewrite is deleted — see the `type: "composition"` note above.
- **`Validators` and `Options` are `type: "json"`**, not `string`, and `AutoComplete` is a string (an HTML autocomplete token), not a boolean.

#### The form runtime — `@optimizely/cms-sdk/forms/react`

The app renders native forms with the SDK's own runtime, not by hand. Adopted 2026-09-29; before that it hand-rolled everything and `EmailValidator`, multi-step and dependency rules all silently did nothing.

- **`FormWrapper` does NOT render `FormSubmissionProvider`.** It calls `useFormSubmission()` but only wraps its children in the validation and rules providers, so leaving the provider out throws at render. `OptiFormsContainer/FormShell.tsx` supplies it. This is the single easiest thing to get wrong.
- **The container stays a server component.** It keeps its `"use cache"` Graph self-fetch (a referenced shared Form Container arrives without its scalar properties, so they are resolved by `displayName`) and renders `FormShell` — a client component — around server-rendered children. Field components are `"use client"`.
- **`Validators` arrives as a JSON STRING from the SDK's composition fragment**, even though a direct Graph field selection returns it parsed. The SDK's own `toValidators()` returns `[]` for a non-array, so using it alone silently disables validation on every CMS-authored form while mock props keep working. Always read validators through `readValidators()` in `_shared/formFields.ts`. `getSelectionOptions()` already handles both forms.
- **Field names go through `slugify(getFieldName(field))`** (`fieldName()` in `_shared/formFields.ts`). `getFieldName()` alone returns `SubmissionFieldName || Label` — the **raw** label, so "Full Name" would post under `"Full Name"`. The wrapper honours an editor's Submission Field Name while keeping the snake_case keys `/api/form-submit` and the ODP `email` identifier are built on. Dropping it is a data-shape change.
- **`OptimizelyGridSection` has no handler for `nodeType: "step"`** — it renders one as a bare fragment, so without an explicit `FormStep` wrapper every step of a multi-step form shows at once. The container wraps them, and uses `partitionFormNodes()` to pull Next/Previous/Submit out into one footer.
- **Button roles come from the label**, since Optimizely Forms has one button element for all four: only the exact words `next`, `previous` and `back` navigate (case-insensitive); everything else submits. `reset` has to be passed explicitly as `useFormButton(content, { role: "reset" })`.
- **`fieldProps.id` is the field name**, not a generated id, which is what makes `aria-describedby` work — but two fields sharing a label on one page will collide. Give one a Submission Field Name.
- **`/api/form-submit` accepts two body shapes**: the SDK envelope `{ targetUrl, payload, formKey }` and a flat object (the hand-built `ContactFormBlock` still posts flat). It unwraps to the same shape either way.
- **The hand-built `ContactFormBlock` is kept on purpose** as the demo contrast, rendered beside the native form on `/demo/forms` and on the seeded `/contact-form` experience. It is not dead code.

### `compositionBehaviors` — elementEnabled vs sectionEnabled
- `"elementEnabled"` — leaf block, can be placed inside a grid column; cannot have content area (`type: "array"`) properties
- `"sectionEnabled"` — container block, can have content area properties; can NOT be placed inside a grid column

These constraints trap block designs on both sides:
- A content area on an `elementEnabled` block fails at push time: `"The property 'items' is not allowed when content type has ElementEnabled."` Declaring both behaviors does not help — the push still fails.
- A `sectionEnabled`-only block placed as an element (seed `elementComponent()`, or gridSection columns) fails at content creation: `400 "Only element enabled components are allowed within an section."`

So a block that must sit inside a grid column (anything used with `elementComponent()`) can never have a content area — use plain properties, or restructure so the container block is a section.

### Contracts (shared property sets) — `contract()` requires SDK 2.1.0+
`@optimizely/cms-sdk` 2.1.0 exports `contract()` for reusable property groups; content types implement a contract via `extends:` (single contract or array). On 2.0.0 the import fails at runtime — there, fall back to spreading a plain shared-properties object into each type.

```ts
import { contract, contentType } from "@optimizely/cms-sdk";

export const EditorialContentContract = contract({
  key: "EditorialContent",
  displayName: "Editorial Content",
  properties: {
    title:   { type: "string", displayName: "Title",   indexingType: "searchable", isLocalized: true },
    summary: { type: "string", displayName: "Summary", indexingType: "searchable", isLocalized: true },
  },
});

export const ArticlePageType = contentType({
  key: "ArticlePage",
  baseType: "_page",
  extends: [SEOContract, EditorialContentContract],   // contract fields inherited
  properties: {
    body: { type: "richText", displayName: "Body", indexingType: "searchable", isLocalized: true },
  },
});
```

Notes:
- `contract()` accepts only `key`, `displayName`, and `properties` (no `description`).
- Contracts are NOT registered in `initContentTypeRegistry` — `contentType()` merges contract properties into the type object at definition time, so the registry and generated Graph fragments already see the full property set.
- Export contracts from `optimizely.config.mjs` so `opti:push` creates them in the CMS.

See `optimizely.config.mjs` (SEOContract, EditorialContentContract) and `src/app/demo/contracts/page.tsx` for the full working pattern.

### `component` property type — inline embedded component
```ts
import { ButtonComponentType } from "@/components/blocks/ButtonBlock";

cta: {
  type: "component",
  contentType: ButtonComponentType,
  displayName: "CTA Button",
}
```
Unlike `type: "content"` (a reference), `type: "component"` embeds the component inline. Access its fields directly (`content.cta.label`) with `pa("cta.label")` for nested preview attributes.

### `mayContainTypes` — page/folder child constraints
For `_page`, `_experience`, and `_folder` base types, restrict what content can be created as children:
```ts
export const BlogPageType = contentType({
  key: "BlogPage",
  baseType: "_page",
  mayContainTypes: [ArticlePageType, "_self"],  // "_self" = same type
  properties: { ... },
});
```

### `RichText` component for richText properties
```tsx
import { RichText } from "@optimizely/cms-sdk/react/richText";

// Prefer json for full control:
<div {...pa("body")}>
  <RichText content={content.body?.json} />
</div>

// Or raw HTML:
<div {...pa("body")} dangerouslySetInnerHTML={{ __html: content.body?.html ?? "" }} />
```

Apply `pa("body")` to the wrapper `<div>`, NOT to the `<RichText>` component itself.

**`body.html` is no longer fetched by default.** cms-sdk 2.2.0 always selected `{ html, json }`; 3.0.0 added `fragment.richTextFormat` and defaults it to `'json'`. Every richText consumer here goes through `CmsRichText`, which prefers `.json`, so this is a payload win and nothing had to change — but a component that reads `.html` needs the client configured with `fragment: { richTextFormat: 'both' }` (or `'html'`), or the field arrives undefined.

### `opti:push` requires explicit env var injection
`.env.local` is not auto-loaded by `opti:push`:
```bash
OPTIMIZELY_CMS_CLIENT_ID=xxx OPTIMIZELY_CMS_CLIENT_SECRET=yyy npm run opti:push
```

### Push content types to every instance — validate on `personal` first
Any `opti:push` of content-type definitions must land on **every** CMS instance, not just personal. The workflow:

1. **Validate on `personal`** — push with the base `.env.local` vars and confirm the types apply cleanly (and, for breaking changes, that `--force` was accepted). Verify the affected pages/queries still work.
2. **Push to all other instances** — re-run `opti:push` for each remaining instance (joshCMS, harryNewCMS, mostinNewCMS, …), injecting that instance's suffixed credentials as base names:
   ```bash
   OPTIMIZELY_CMS_CLIENT_ID=$OPTIMIZELY_CMS_CLIENT_ID_JOSHCMS \
   OPTIMIZELY_CMS_CLIENT_SECRET=$OPTIMIZELY_CMS_CLIENT_SECRET_JOSHCMS \
     npm run opti:push        # add `-- --force` for breaking changes
   ```

The canonical instance list lives in `src/lib/optimizely/seedInstances.ts`. A schema that exists on some instances but not others breaks Graph queries on the un-pushed ones (see the `indexingType` deploy-ordering note below) — allow for the ~10 min Graph schema-sync lag before deploying code that relies on the new schema.

**Do NOT pass `--host <app-url>` to `opti:push` on SaaS.** The credentials alone select the tenant: the CLI sends the token request and all API calls through the default SaaS gateway `https://api.cms.optimizely.com`, and the tenant is derived from the client credentials in the token. Passing `--host https://app-<slug>.cms.optimizely.com` makes the CLI classify it as a **PaaS** host (`isSaasApiGateway()` fails the `api*.cms.optimizely.com` regex) and POST `/oauth/token` to the app host, which fails with a misleading `Error: Something went wrong when trying to fetch token. Please try again` even though the same client_id/secret authenticates fine against `api.cms.optimizely.com/oauth/token` directly. So inject only `OPTIMIZELY_CMS_CLIENT_ID` / `OPTIMIZELY_CMS_CLIENT_SECRET` (as the examples above do) and omit `--host`. Reordering choices within an existing setting (e.g. `BACKGROUND` vs `BACKGROUND_NONE_DEFAULT`) is **not** a breaking change — it pushes without `--force`.

### New blocks are auto-discovered
`optimizely.config.mjs` globs `./src/components/**/*.tsx` — no manual config edit needed when adding a new block.

### CLI commands
The CLI is pinned in `package.json` (3.0.2) and every script runs it with `npx --no-install`, i.e. from `node_modules`. **Keep it that way.** In cms-sdk **3.0.0** the package root re-exported `initForms` from `react/server`, which made the root entry import `react` — a *peer* dependency — so a standalone `npx @optimizely/cms-cli` had no react on disk and every command failed to load with `Cannot find package 'react'`. That surfaced as "unknown command `config push`" and aborted every instance's seed on step 1. **3.0.1 reverted that re-export**, so the root is react-free again and `initForms` must be imported from `@optimizely/cms-sdk/react/server`. The `--no-install` pin is still right: it keeps the CLI and the SDK on the same version instead of silently fetching a new major.

- `npm run opti:login` — verify credentials (`optimizely-cms-cli login`)
- `npx optimizely-cms-cli config pull` — download existing CMS content types and generate TypeScript files (use `--output ./src/content-types --group` to organize by base type)
- `npx optimizely-cms-cli config delete [file]` — **3.0.0**; deletes the types the config file *declares*. Note this is the opposite of `scripts/cleanup-types.ts`, which deletes types **not** in the config, so it does not replace it.
- `npx optimizely-cms-cli content delete <Key>` — delete a single content type
- `npx optimizely-cms-cli danger delete-all-content-types` — ⚠️ destructive, clears all user-defined types

**3.0.0 validates type constraints at push time.** Every `content`/`contentReference` property (and every `array` whose `items` is one) must declare exactly one of `contentType`, a non-empty `allowedTypes`, or a non-empty `restrictedTypes`. An empty list and no list at all are both rejected, with nothing pushed — the stated reason is that an unbounded property "causes excessive GraphQL fragment generation at runtime". This is a `--dryRun`-visible error, so dry-run a push after touching any reference property.

### `indexingType` — Graph indexing rules

Three values: `"searchable"` (full-text), `"queryable"` (filter/sort/aggregate), `"disabled"` (excluded from Graph index).

**Critical constraint**: `"searchable"` and `"queryable"` are only valid on **primitive** fields (`string`, `richText`, `integer`, `dateTime`, `boolean`, array of primitives). `contentReference` and `content` fields **only accept `"disabled"`** — the CMS rejects any other value at push time with:
> `Setting 'IndexingType.Queryable' is not allowed on property of type 'contentReference'. 'IndexingType' should be applied to primitive properties.`

| Value | Use on | Examples |
|---|---|---|
| `"searchable"` | Prose text users search (`string`, `richText`) | `heading`, `body`, `bio`, `description` |
| `"queryable"` | Filter/sort metadata (enum `string`, `dateTime`, `integer`) | `category`, `publishDate`, `navOrder` |
| _(omit)_ | `contentReference`/`content` image/asset fields | `image` on ImageBlock, `backgroundImage` on HeroBlock |

**Critical: do NOT set `indexingType: "disabled"` on any `contentReference`/`content` field whose target you need to render — on `_page` AND `_component` types. Omit `indexingType` entirely instead.**

The SDK's `createQuery` **removes** any property with `indexingType === "disabled"` before building its GraphQL fragment ([createQuery.js](node_modules/@optimizely/cms-sdk/dist/esm/graph/createQuery.js), the `props.filter(t.indexingType !== 'disabled')` line). This applies to page fragments **and** to the component fragments used inside composition/experience queries — so a disabled image reference on a `_component` is dropped from the query too and arrives `undefined` at render time. (This corrects an earlier claim that disabling was "harmless on components because properties are returned inline" — it is not; composition components are queried via these same filtered fragments.)

When the field is included (indexingType omitted) and DAM is enabled, the SDK attaches `image { key url { ...ContentUrl } ...ContentReferenceItem }`, so `data.image` returns `{ key, url: { default }, item: { Url, Renditions, AltText, ... } }`. Render it with `getPreviewUtils().src(ref)` (adds the preview token in edit mode) + `damAssets().getSrcset/getAlt`, falling back to `url.default` for CMS globalassets. On a non-DAM instance the same field returns just `{ key, url: { default } }` (no `item`) and renders via the `url.default` fallback. See ImageBlock / RenditionImageBlock / HeroBlock and the `/demo/media` page.

**Deploy ordering (learned the hard way):** removing `indexingType` from an existing reference is a **breaking change** that must be pushed with `opti:push --force` to **every CMS instance the code is deployed against** (personal, joshCMS, harryNewCMS, mostinNewCMS, …). A `disabled` field is absent from Graph's schema, so code that queries `image { … }` fails on any un-pushed instance with `Cannot query field "image" on type "ImageBlock"` — and because every page's query embeds all component fragments, that error takes down **every page**, not just image pages. Graph exposes the field only after a **~10 min schema-sync lag** following the push. So: push the schema to all instances and wait for the sync **before** deploying code that queries the newly-enabled field.

### Supported locales come from the `Locales` enum, never a hardcoded list

`getSupportedLocales()` introspects Graph's `Locales` enum (filtering the `ALL` / `NEUTRAL` sentinels). It used to query `_SiteDefinition`, **which does not exist in any of our Graph deployments** — it 400s on every instance — so the function always fell through to a hardcoded `[en, nl]`. `NavigationHeader` and `Footer` loop over every non-`en` locale to prefetch localized nav/footer/settings, and **a locale absent from the enum is a GraphQL validation error, not a missing-content case that degrades gracefully**:

| instance | `Locales` enum | old behavior |
|---|---|---|
| personal | `en, nl` | worked by luck |
| v&aCMS, apjCMS | `en` | the three `nl` prefetches 400 on every render |
| toddCMS | `en, de, es, sv` | `nl` 400s, and de/es/sv were never offered |

**Scope it correctly:** the English nav/footer/settings were *never* affected — those fetch with `locale: ["en"]` and always worked. What broke was only the non-`en` prefetch of each, so the cost was three failed Graph queries per uncached render (plus `cachedQueryFailed()` shortening those cache entries, so they retried often), a locale menu offering NL where no Dutch content existed, and toddCMS's real locales never being offered.

Fixed 2026-09-28. Never reintroduce a hardcoded locale pair: the only safe fallback is `[en]`, since `en` is the primary locale everywhere. Seeding Dutch and Swedish is opt-in (`--localize`), so any instance can legitimately have just `en`.

### `isLocalized: true` — per-language field values

Add `isLocalized: true` to any field whose value should differ by language (user-visible text shown to site visitors).

**Localize**: `string` and `richText` prose fields — headings, body copy, labels, alt text, placeholders, button text, option lists.

**Do NOT localize**: URLs (`href`, `src`), booleans, integers, dates, enum discriminators (`variant`, `inputType`, `rendition`, `icon`), technical identifiers (`fieldName`, `key`).

**Breaking change**: Adding `isLocalized: true` to an **existing** field requires `--force`:
```bash
OPTIMIZELY_CMS_CLIENT_ID=xxx OPTIMIZELY_CMS_CLIENT_SECRET=yyy npm run opti:push -- --force
```
The CMS will warn: `"The changes to 'TypeName' are considered breaking and could potentially result in data loss."` This is expected — proceed with `--force`.

---

## CMS Categories (Taxonomy)

See [docs/categories.md](docs/categories.md). Key traps: term keys cannot contain hyphens; a term's parent is immutable; `categories` is a built-in version property; Graph reads it from `_itemMetadata.categories`, NOT `_metadata`; `GET /terms` returns only roots unless you pass `parent`.

## Feature Experimentation (FX)

### The project is built from code
Since 2026-11-11 the site uses the FX project **SaaS CMS ProServ** (`5152837204705280`, account `4871554132082688`), one project for every CMS instance. The old project `23385830076` is retired. `npx tsx scripts/seed-fx-project.ts` creates it from `scripts/fx-project-data.ts` (attributes, events, audiences, flags, variations, production rules with metrics); it only creates what is missing. Runbook: [docs/seeding.md](docs/seeding.md).

- **Event keys have no prefix** (`cta_click`, not `mb_cta_click`). FX ignores a `trackEvent` key that isn't defined in the project, so a new event a test should measure needs an `FX_EVENTS` entry and a re-run. The four `mb_*` names left in `src/` are cookie/storage keys, not events - leave them.
- **An FX event exists only if a test could use it as a metric.** The analytics-only events (`feature_viewed`, `segment_qualified`, `customer_identified`, `demo_page_view`, `audience_switch`, `wx_mode_switch`) were archived on 2026-11-20 because they crowded the metric picker in both projects. The site still fires them, and ODP and GA4 still receive them. The seeder generates them for ODP only.
- **A new flag the components decide goes in `FX_FLAGS`**, with its metrics on the rule. Change rules that already exist in the FX console; the script never updates them.
- **Names are written for the dashboard, in line with the WX project.** A flag is "<where>: <what>" ("Hero: headline copy"). An experiment rule is "EXP-<n>: <what> (<arm> vs <arm>)", with no test type. The numbers are one sequence shared with the WX project and deliberately mixed: WX holds EXP-2, 5, 7, 11, 13, 16 and 19, and FX holds the rest up to EXP-18. A new experiment in either project takes the next number (EXP-20). A delivery or rollout is "<audience>: <what they get>" ("Business visitors: business homepage"), like the PERS-1 experiences. A control variation's name starts with "Control:". Rule keys keep their type (`hero_copy_abc_test`, `product_hero_button_mab`, `homepage_business_delivery`) because keys can't be renamed. Rules made by the FX Experiments CMS extension are "CMS: <page>" with no number ("CMS: Personal Banking"), so they stand apart from the numbered ones; its controls are "Control: base page". The project deliberately shows every rule type: A/B, A/B/C (`hero_copy`, `sticky_offer_bar`, `savings_offer`), one MAB (`add_to_cart`), a feature rollout and targeted deliveries (`banner`, `homepage`).
- **A metric must be something the variation can cause.** A click on an element only some variations render (rates bar, offer bar, banner) needs its own `data-track-event`, and the seeder's `SHOWN_BY` keeps control visitors from firing it.
- **The browser client and `exp:seed` need an explicit event processor** (`createBatchEventProcessor()`). SDK 6.4.0 creates none by default and silently drops every impression and conversion; the only trace is `No event processor is provided`, and you see it only with a logger.
- **`exp:seed` also passes its own `fetch` event dispatcher.** SDK 6.4.0's Node dispatcher sets `content-length` to the body's character count, not its byte count, so a batch holding any non-ASCII tag ("Switch and get £150") is cut short and logx answers 400. That dropped ~17 batches a day until 2026-11-20. The server client (`experimentation.ts`) still uses the default dispatcher; it only sends impressions, which are ASCII today, but a non-ASCII attribute value would hit the same bug.
- **The daily `exp:seed` job needs no code change for new experiments or metrics.** It reads the running experiments and their metrics from the datafile (each event lists the experiments it's attached to). Its visitor attributes mirror `buildFxAttributes()`; keep them in step, or the persona/device audiences stop matching. An experiment's outcome is fixed from its flag key (about half get a designed winner), except a content test made by the CMS extension, whose outcome follows the live version of its variation (see "Mark workflows").

### Primary API: `getOptimizelyUser()`
Use `getOptimizelyUser()` from `src/lib/optimizely/user.ts` in server components. It reads cookies (`optimizelyEndUserId`, `demo_persona`, `demo_bucketing_id`) plus the `User-Agent` header for `device`, and creates the SDK user context once per request via React `cache()`. Call `user.decide(flagKey)` or `user.decideAll()` — no userId or attributes to thread through manually.

```ts
const user = await getOptimizelyUser();
const decision = user.decide("my_flag");        // single flag, impression suppressed
const decisions = user.decideAll();              // all flags, impressions suppressed
user.decide("my_flag", []);                      // fire impression (empty options = no DISABLE_DECISION_EVENT)
```

For component-specific extra attributes, spread after `getVisitorContext()`:
```ts
const { userId, attributes } = await getVisitorContext();
await getDecision("my_flag", userId, { ...attributes, plan: "premium" });
```

### User ID must be stable across requests
Use the `optimizelyEndUserId` cookie set by middleware — never generate a new UUID per request. Unstable IDs mean users get randomly re-bucketed on every page load.

### Impressions are suppressed by default
`user.decide()` and `user.decideAll()` use `DISABLE_DECISION_EVENT` by default. Call `user.decide(flagKey, [])` (empty options array) in the component that actually renders the variant to fire the impression.

### CMS Variation names must exactly match FX variation key strings
Case-sensitive. If the FX flag has variation key `variation_1`, the CMS variation must be named exactly `variation_1`. A mismatch means the variation is never served.

**`control` is reserved for the original page** (`CONTROL_VARIATION_KEY` in `variationPath.ts`). No CMS variation carries that name, so Graph serves the base item, but the catch-all still renders `FxBucketingEvent` for it. Without that, a CMS experiment's baseline arm would record zero visitors: the page-level impression otherwise only fires when a CMS variation was actually served. Never name a CMS variation `control`.

### A CMS flag names its page by content key (`cms_key`)

Since 2026-12-01 a flag that drives CMS content (`cms_flag: true`) says which page it changes in the string variable `cms_key`: comma-separated `key[:locale]` entries (`src/lib/optimizely/cmsContent.ts`). Middleware resolves the request path to a page the way the catch-all does (`buildUrlCandidates`, first hit wins) against the URLs `/api/cms-content-targets` lists for every targeted key, then applies a decision only when a target names that page. A renamed URL, a language prefix or a trailing slash no longer moves a test, and a test made on joshCMS no longer applies on the same path of the seven other sites that share the FX project (their pages have other keys).

- **A key names one page, on every site that has it.** Content keys are taken as unique (the user's call, 2026-12-01: customers won't copy keys across instances, and if they do they want the flag on all copies). Our seeds do reuse keys (the Savings Offer page is `67149c0f...` on five instances), so `savings_offer` runs on all five. There is no site qualifier; a `key:locale@host` form existed for an afternoon and was removed.
- **Keep the locale.** A CMS variation exists on one language version, so the extension writes `key:locale`; without it a Dutch visitor would enter an English test, see the Dutch original and still be counted.
- **No routes.** Matching is by content only; nothing reads a URL path or a route variable, and a flag with no `cms_key` applies nowhere. Both FX projects (5152837204705280, and the retired 23385830076 that mostin's site still uses) had their CMS flags moved to `cms_key` on 2026-12-01.
- The Mark experiment tools match rules the same way (`ruleCovers` in `src/lib/mark/experiments.ts`).

**CMS experiments are created from the editor by the Feature Experimentation CMS UI extension**, an OCP app in the sibling repo `../fx-experiments-cms-extension`. From its sidebar it:
- creates the flag with `cms_flag`/`cms_key` as variable **defaults** (`<key>:<locale>@<host>` of the open page);
- adds one FX variation per CMS variation, plus `control`;
- adds an A/B rule with audience, traffic and metrics, and links to `fetch_results_ui_url`;
- refuses to start while the page or any arm is unpublished, and counts targeted deliveries (the `homepage` personas) as clashes;
- ends a test by adding a targeted delivery of the winner, or by publishing the winner's composition as a new base version; then, if an admin enabled it, deletes the test's variations (never one another live rule serves).

It reads the site's datafile from its SDK key setting. Its settings are credentials only: this site's names are fixed in its `DEFAULT_PROFILE` (`src/shared/profile.ts`) and `docs/site-contract.md` is the contract, so change both when `cms_flag`/`cms_key`, `control`, `wx_` or the `__v_` format change here. Prefer it over hand-building flags in the FX UI.

Every sidebar extension carries byte-identical copies of `common/OpenLink.tsx` (opens without `noopener`, which made `window.open` always return null) and, except FX, `common/Frame.tsx` (no extension-name heading - the CMS shows it above the panel) and `common/useContent.ts`. Fix them in one repo and copy to the others; the FX repo's `OpenLink` is the source.

Each CMS UI extension is its own OCP app and sibling repo (never bundle several into one app):
- `../fx-experiments-cms-extension` - Feature Experimentation (above);
- `../preview-link-cms-extension` - Share preview: signs `/preview/share` links for the version open in the editor (see "External preview links");
- `../page-performance-cms-extension` - Page performance: GA4 traffic + the FX experiments whose `cms_key` names the page, read from the site's FX datafile via its SDK key setting (no site API). It carries byte-identical copies of the FX extension's `datafile.ts`, `profile.ts`, `results.ts`, `ResultsTable.tsx` and `StatusBadge.tsx` - change them in both;
- `../color-picker-cms-extension` - Color picker: a **property editor** color field (swatch, hex input, brand palette from its app settings, WCAG contrast readout) storing `#rrggbb`. Made for `CampaignBanner.backgroundColor`, bound per instance like the Product picker. The site renders that color with white or ink text chosen by the same contrast rule (`src/lib/color.ts` mirrors the extension's `readableText`; keep them in step).
- `../product-picker-cms-extension` - Product picker: a **property editor** that turns `ProductSpotlight.productId` into a dropdown from `GET /api/catalog/products` (`src/lib/catalog/productCatalog.json`). A property editor mounts only on properties an admin **binds** it to: Settings > Content Types > the property > User Interface > **Editor**, which lists it only on properties of the manifest's kind (here long strings: string, no format). **The binding is CMS-only** (not in the content-type REST API), so `opti:push` doesn't set it - bind `ProductSpotlight.productId` by hand on each instance. The editor is never told its field (`settings` is `{}`; for an inline Visual Builder element `context.content` is the page), so don't try to target fields in code. **Keep `productId` the only long string on `ProductSpotlight`** (other text fields use `format: "shortString"`), and keep the catalog's `{updatedAt, products: [{id, name, category, rate}]}` shape - the extension reads it.
- `../link-checker-cms-extension` - Link checker: a sidebar that reads the open version (CMS REST, base versions only - a variation's blocks come back without values), collects every link and reference generically (url fields, `<a href>`/`<img src>` in rich text and HTML, content areas, shared blocks one level deep), resolves `cms://content/{key}` through Graph and opens each path on the site. External URLs go through its `outbound.ts` guard (public addresses on 80/443 only, redirects re-screened per hop) - never fetch an editor-entered URL any other way. Its headline case is the link `resolveLinkHref()` silently hides when the target is deleted or unpublished.
- `../redirect-manager-cms-extension` - Redirects: a view + sidebar over `RedirectConfig`/`RedirectRule`, and **the first extension that writes content** (adds a rule, enables/disables one) via the full-properties pattern of `patchPublishedPageProperties()`. Its `src/shared/redirects.ts` mirrors `matchRedirect()` (`src/lib/redirects.ts`) and `normalizeRedirectPath()` + the filter/sort in `getRedirectRules()` - change both together. **A redirect must never leave the site by accident:** `normalizeRedirectPath()` drops paths with a backslash, whitespace or control character and absolute destinations that aren't `https://`, and middleware only follows a relative destination whose resolved origin is the site's own (`new URL("/\\evil.example", origin)` is another host). Rules can be typed in the CMS without the extension, so this check lives in the site. Re-running `seed-redirects.ts` rebuilds Redirect Config from the seed's list, dropping rules added in the editor.
- `../translation-status-cms-extension` - Translation status: a sidebar comparing each language version with the source's published version field by field (`isLocalized` string/richText, inline blocks included) and a view of published pages per language from Graph. Languages come from the Graph `Locales` enum like `getSupportedLocales()`; the enum says `ja_JP` where REST and `_metadata.locale` say `ja-JP`.
- `../publish-children-cms-extension` - Publish children: a sidebar listing the open item's direct children (`GET /v1/content/{key}/items`) with their state in one language, publishing the drafts an editor ticks. It only ever calls `:publish` on existing base drafts (never `POST /versions`, never a variation), re-checks every pick against the CMS just before publishing, and reads the status back several times because the CMS's reads lag a moment behind a publish.

### FX datafile has 60s cache
Changes in the FX console take up to 60 seconds to propagate. Wait before concluding a flag isn't working.

### Middleware rewrite — non-CMS routes must be excluded
The middleware appends variation segments to the URL path (e.g. `/savings/__v_homepage--business`) so each ISR cache key is stable per bucket. Any route that is NOT a CMS page must be excluded from this rewrite or it will 404: the rewritten path won't match its Next.js route and will fall through to the `[[...slug]]` catch-all, which calls `notFound()`.

Current exclusions in `src/middleware.ts`:
```ts
if (pathname.startsWith("/api/")) return response;
if (pathname.startsWith("/preview")) return response;
if (/^\/demo(\/|$)/.test(pathname)) return response;
if (pathname.includes(".segments/")) return response;
```
`/.well-known/` (security.txt) is excluded in the `matcher` itself. `/demo/security/strict-csp` returns early too, before the `/demo` check, with its own nonce CSP (see the security section below).

A path that already contains `__v_` was requested directly (middleware never sees its own rewrites). Segments are 307-redirected away unless they validate, so visitors cannot mint arbitrary ISR entries - but the two sources validate against different authorities: an FX segment against the FX datafile, and a `__v_wx--*` segment against the CMS's own variation names (`/api/cms-variations`, read over HTTP because middleware has no Data Cache, same as `/api/redirects`). Segment parsing/formatting lives in `src/lib/optimizely/variationPath.ts`, shared by middleware and the catch-all page.

### Variation Container block — block-level experiments without a CMS variation

`VariationContainerBlock` (`flagKey` + a content area of `VariationItemBlock`s, each a `variationKey` + a content area of any blocks) puts an experiment on one region of a page. Every variation arrives inline in the page's own query, so there is no Visual Builder variation (which the API cannot create) and no Graph variation filter; the block picks which variation to render. Documented on `/demo/feature-experimentation#variation-container`; demo content from `scripts/seed-variation-container.ts` + the `savings_offer` flag in `scripts/maintenance/seed-fx-flags.ts`.

- **Edge vs browser.** If middleware decided the flag for this request (the flag sets `cms_flag: true` and a `cms_key` target naming the page), the catch-all records the `__v_` segments with `setRequestFlagVariations()` and the block reads them through `edgeVariationFor()` (`src/lib/optimizely/requestVariations.ts`, a React `cache()` per-request store - blocks render through `OptimizelyComponent`, which passes them nothing from the page). The server renders that variation only. Otherwise `VariationContainerClient` decides with `useFxDecision`, rendering the fallback until the datafile loads. The wrapper's `data-variation-source` (`edit`/`edge`/`browser`/`fallback`) says which ran.
- **The first Variation is the fallback** - flag off, visitor not bucketed, or no key matches.
- **The block fires its own `FxBucketingEvent`**, including for the `off` arm. The page-level event fires when Graph served a CMS variation, and also for a `control` decision (see below) - which `savings_offer` has. Both can then mount for the same flag in one commit, so `FxBucketingEvent` claims its `page|flag` slot synchronously; the second instance decides with the event suppressed and nothing double-counts.
- **The inner content area excludes `VariationContainerBlock`** (a fragment cannot spread itself; the SDK would return only `__typename`), and `VariationItemBlock` is in `CONTENT_AREA_EXCLUDES` (`src/lib/optimizely/contentAreaExcludes.mjs`, shared with `optimizely.config.mjs` - `.mjs` because the CLI loads the config with a plain `import()`).
- The registry adds both types to every content-area fragment (`TraditionalPage.mainContent` included), so **both types must be pushed to every instance before this code deploys** - an instance whose Graph lacks them rejects every page query.

### The Web Experimentation project is built from code

Since 2026-11-20 the site uses the WX project **SaaS CMS ProServ - Web** (`5018738125176832`), in the same account as the FX project (`4871554132082688`); `layout.tsx` falls back to it. The old project `23338860169` belongs to the old account and is retired. `npx tsx scripts/seed-wx-project.ts` builds it from `scripts/wx-project-data.ts`: snippet settings, attributes, audiences, pages, seven experiments (EXP-2, 5, 7, 11, 13, 16 and 19) and one personalization campaign (PERS-1). It only creates what is missing, matching experiments by the id in `scripts/wx-project-ids.json`, so a rename in the console makes no duplicate. `--sync-code` pushes the spec's variation code to experiments that already exist. Runbook: [docs/seeding.md](docs/seeding.md).

- **Every metric is an FX event (cross-project).** It works because the projects share an account and the visitor id: `optimizelyEndUserId` is both WX's visitor id and the FX user id, so a `trackEvent()` conversion in FX counts in WX. The REST API takes the other project's `event_id` as is. Experiment metrics must have `scope: "visitor"` and campaign metrics `scope: "session"`.
- **`scripts/wx-project-ids.json` is committed**: the daily `exp:seed` job reads its experiment and variation ids, so CI needs no API token. Re-run the seed script after changing experiments in the console.
- **Keep `exclude_names: false`.** New projects default to true, which strips variation names from the snippet, and the `wx_` bridge below matches on names. `exclude_disabled_experiments: true` is how `exp:seed` tells which experiments are running: the snippet then holds only those.
- **A variation is one `custom_code` change built by `variationCode()`, never `custom_css`.** WX leaves a page's changes in place when a soft navigation deactivates it, and the REST API cannot turn on undo-on-deactivation, so a plain style leaks onto every later page. The code adds its `<style>` only while the URL matches and removes it otherwise. DOM edits wait until React has hydrated the node (it carries a `__reactFiber$` key): editing server-rendered markup before that is a hydration mismatch.
- **Never key a `window` property on an element id.** Elements with an id are named properties of `window`, so the code's observer guard was "already set" by its own `<style>` and the cleanup never ran.
- **Pages use `url_changed` activation**, which fires on the first load and on Next.js soft navigations (WX does not notice those otherwise). The Investments page stays `immediate`, because the bridge's pre-paint script reads the decision synchronously.
- **Audience conditions:** a custom attribute is named by its display name (`"Logged in"`), not its key, or the API answers "Custom attribute 'logged_in' does not exist"; visitors still send the key. The `device` condition compares the model when the snippet knows it (an iPhone is `"iphone"`, never `"mobile"`), so phones are `device_type: "phone"`.
- **Names are numbered:** "EXP-<n>: <what> (<arm> vs <arm>)", with no test type; a control's name starts with "Control:". The personalization campaign is PERS-1, and its experiences are "<audience>: <what they get>". The EXP numbers are one sequence shared with the FX project and mixed on purpose: WX holds EXP-2, 5, 7, 11, 13, 16 and 19. A new experiment in either project takes the next number (EXP-20).
- **EXP-19 needs a CMS variation named exactly `wx_goal_led`** on the Investments page, created in Visual Builder (the API cannot create one). Until then that arm serves the base page.

### Web Experimentation drives CMS variations client-side, not through middleware

WX decides in the browser, so it never reaches middleware. A CMS variation named `wx_*` (`WX_VARIATION_PREFIX`) opts a page in; the catch-all then emits a pre-paint inline script that reads the already-made WX decision synchronously and `WxVariationSwap` soft-navigates to `/__v_wx--<name>`. See `src/lib/optimizely/wxVariation.ts`.

- **Name the WX variation exactly the CMS variation name, including the `wx_` prefix.** That match is the entire configuration - no Custom JS action, no env var, and no FX flag.
- **The prefix is what keeps WX out of the FX namespace.** Unprefixed names are reserved for matching FX variation keys (see above), so an unprefixed WX variation would hijack the persona variations.
- **Read `getExperimentStates({isActive:true})`, never `getVariationMap()`.** Only the former exposes `isInExperimentHoldback`; a holdback visitor must get base content or the experiment is corrupted. (The field is `isInExperimentHoldback` - `isInHoldback` does not exist in the snippet.)
- **WX variations do not fragment the ISR cache key** on the base render: the page ships one cached response to every bucket, and only the post-swap `__v_wx--*` route is a separate entry.
- **Two delivery modes, chosen in the demo Settings panel** (`WX_MODE_KEY` in localStorage, default soft-nav). Soft-nav holds the region and navigates to `__v_wx--*`; pre-paint renders base **and** the variant in one response and flips `data-cms-variation` on `<html>` before first paint so CSS reveals the right one - no request, no hold, no URL change. The mode lives in localStorage rather than a cookie because a cookie cannot change a statically prerendered page; the consequence is that the server sends both subtrees in both modes.
- **Never emit a per-page `<style>` next to the rendered content.** Doing it for the reveal CSS added a sibling the client tree did not have in the same place, shifting alignment by one and producing a hydration mismatch (server `<a data-component="ProductCardBlock">` vs a client `Column` `<div>`). The reveal rules are therefore a static constant (`WX_REVEAL_STYLE`) in the layout `<head>`, which is why the variant wrapper is tagged with the fixed token `__variant__` plus `data-cms-variant-name` rather than the variation name - static CSS cannot match a dynamic name.
- **A hydration warning that only reproduces under `next dev` is probably HMR, not your code.** The soft-nav swap threw one on ~1 in 10 dev first loads while a production build of the same commit was clean over 40 loads; Turbopack can serve the HTML and the client RSC payload from different compilations. Verify against `npm run build && npm start` before changing rendering code to chase it. `WxVariationSwap` still gates its work on a `useSyncExternalStore` hydration signal, which cut the dev rate ~5x and is correct regardless.
- **Hide the inactive variant subtree with `display:none`, never `visibility:hidden`.** A `visibility:hidden` element still intersects, so `AutoTracker`'s `IntersectionObserver` would fire `feature_viewed` for the hidden copy. `display:none` generates no boxes.
- **Any client component inside a variation must guard with `isInactiveVariant(el)`** (`wxVariation.ts`), because both subtrees hydrate and effects run regardless of CSS. Three call sites do today: `FxBucketingEvent` (whose `decide(flagKey, [])` fires a REAL impression, so a duplicate skews the experiment), `AutoTracker` and `RecommendationBlockClient`.
- **FX pre-empts WX only when the FX variation actually exists on that page.** Do not gate on "a `__v_` segment is present" - that was a real bug. The `homepage` flag ships its persona variations (`personal`/`business`/`mortgages`/`investments`) through a **rollout** with `cms_flag: true`, and it once had no page scope at all, which middleware then read as *every* page. So middleware appended `__v_homepage--investments` on pages that have no `investments` variation; Graph falls back to base via `includeOriginal` so FX changes nothing there, but gating on the segment silently disabled the WX bridge. Worse, `AutoTracker` writes `demo_persona` from the browsed path, so simply visiting `/investments` was enough to kill the bridge on it from the next load. The page now compares the decided variation names against the page's own (`decidedVariationApplies`). Since then `homepage` names its pages in `cms_key`, and a flag with no target applies nowhere.
- **A variation route is the SAME page as its clean path.** Use `cleanPathname()` (`variationPath.ts`) for anything that treats a pathname change as a new pageview. Measured: without it the soft-nav swap re-fired one FX impression per hero flag and a duplicate `feature_viewed`, because the swap remounts the tree and `AutoTracker` resets its dedupe set on pathname change.
- There was a cookie transport (`opti_wx_variation`) before this. It is gone: it needed a second pageview, and it validated WX names against the FX datafile, so it silently did nothing unless a phantom FX flag was mirrored for every WX experiment.

### The variation filter is required to see variation items at all

`_Page`/`_Content` exclude variations by default. Verified against Graph: `_Page(limit: 50)` with no `variation` argument returned 0 items with a non-null `variation`, while `variation: { include: ALL }` on the same query returned them. So any query that reads `_metadata.variation` must pass a `variation` argument or the field is always null. `limit` is capped at 100 (1000 is a `400 Invalid 'limit'`), so prefer the facet - `facets { _metadata { variation(limit: 100) { name } } }` with `limit: 0` - when you want the distinct names rather than the items.

Add a similar early-return whenever a new non-CMS route is introduced (landing pages, auth flows, etc.).

---

## Graph Caching

| Content | Mechanism | TTL | Tag | Revalidation |
|---------|-----------|-----|-----|-------------|
| Published pages | page-output ISR | `revalidate: 3600` | `"page"` | Publish webhook |
| The homepage `/` alone | **none** — its ODP branch calls `noStore()` | — | — | Server-rendered per request |
| Site chrome + content data | `"use cache"` + `cacheTag` | `cacheLife({ revalidate: 3600 })` | `"navigation"` / `"footer"` / `"settings"` / `"banner"` / `"quotes"` / `"quote-blocks"` / `"redirects"` / `"locations"` / `"page"` | Publish webhook |
| FX datafile | fetch-level `next` options | `next: { revalidate: 60 }` | — | Automatic |
| Search, autocomplete, nearby-branch lookup | uncached — args are unbounded user input | — | — | Never cached (Graph's own CDN still applies) |
| Draft/preview | uncached, outside any cache boundary | — | — | Never cached |

Time-based TTL is 1 hour (`CACHE_TTL = 3600` in `src/lib/optimizely/client.ts`) across page output, site chrome, and content data — it is the single source of truth, feeding both `cacheLife({ revalidate })` and the catch-all's `export const revalidate`. No Graph query uses fetch-level `next` options any more; the SDK client discards them (see above), so the FX datafile is the only remaining fetch-level consumer. Freshness is driven by the publish webhook (`revalidatePath`/`revalidateTag`); the 1-hour window is only the fallback ceiling. The FX datafile stays at 60s (see below) and search/preview stay uncached — those are deliberately excluded from the 1-hour policy.

Every tag lives in `CACHE_TAGS` (`src/lib/optimizely/cacheProfile.ts`), and `src/app/api/webhooks/route.ts` revalidates all of them. **Always call `cacheTag(CACHE_TAGS.x)`, never a string literal** - a new tag added anywhere else would have no webhook line and silently pin that data to the 1-hour ceiling.

For a new manual query, write a `"use cache"` function over `graphClient().request()` — see the section above.

### `_metadata.url.graph` — graph:// reference string
Every content item's `_metadata.url` now includes a `graph` field (e.g. `graph://cms/Page/abc123?loc=en`). Pass it directly to `getClient().getContent(graphRef)` to fetch that item without constructing a `GraphReference` object manually.

### External preview links — `/preview/share`

Lets editors share a link that opens a **draft** in the front end for people with **no CMS login**.

- The CMS `preview_token` is a ~5 min JWT and Optimizely provides **no way to extend it or mint a stable one**. Instead the draft is fetched with **App Key + Secret Basic auth** (`OPTIMIZELY_APP_KEY` / `_SECRET`) — Optimizely Graph treats that as super-user and returns content of any publish status, with no expiry. Those creds stay server-side only.
- The shareable URL carries **no Graph credential** — just `key` / `loc` / optional `ver` plus an HMAC-SHA256 `sig` signed with `OPTIMIZELY_PREVIEW_SECRET` (`src/lib/preview/shareLink.ts`). The signature only stops a recipient from editing the query string to pull other content keys. **Links never expire; rotating `OPTIMIZELY_PREVIEW_SECRET` is the kill switch** for every outstanding link.
- `src/lib/optimizely/adminPreviewClient.ts` is a `GraphClient` with its `request()` replaced on the instance to force the Basic header, so the full `getPreviewContent` pipeline runs unchanged over super-user auth. Both it and `previewClient.ts` are **async factories**: the DAM mode is a constructor-time `fragment` setting, so it has to be resolved before the client exists. See `damMode.ts`.
- **The Share preview CMS UI extension (`../preview-link-cms-extension`) signs these links too**, with the same secret and algorithm. Don't change the canonical string (`key\nver\nloc`), the hash or the query parameters without updating its `shareLink.ts` - its test pins a signature produced by this repo's code.
- `src/app/preview/share/page.tsx` renders read-only — no `communicationinjector.js`, no `NextPreviewComponent`, no debug overlay. Covered by the existing `/preview` middleware exemption.
- `src/components/preview/PreviewToolbar.tsx` is one client component: a **Share link** button (one click → `copyToClipboard()` copies the signed pinned link; falls back to `execCommand` because the CMS iframe withholds the `clipboard-write` permission) and a diagnostics pill whose panel expands **inside the bar**. It is **portalled into `<div id="preview-topbar-slot">`** (declared first in `src/app/layout.tsx`, so the bar sits above the site nav at the very top). Nothing is `fixed`/`sticky` (both strand at the document bottom inside the CMS preview iframe) and nothing floats over the content. Visitor chrome is stripped on `/preview`: `AudienceSwitcher` via `DemoToolbar`, the FX/ODP banners via `HideOnPreview` in the layout.

### `damAssets` — DAM image/video/file utilities (SDK 2.0.0)
```ts
import { damAssets } from "@optimizely/cms-sdk";

const { getSrcset, getAlt, isDamImageAsset } = damAssets(content);
// getSrcset(content.image) → responsive srcset string with preview tokens in edit mode
// getAlt(content.image, "fallback") → AltText from DAM or fallback
// isDamImageAsset / isDamVideoAsset / isDamRawFileAsset → TypeScript type guards
```

### CMP CDN resize `action` must be lowercase
The on-the-fly resize params on `*.cmp.optimizely.com` URLs (via `damImageUrl` / `buildDamSrcset` in `src/lib/optimizely/damImage.ts`) require the `action` value to be **lowercase**: `crop | padding | border | crop+rescale`. Title-case (`action=Crop`) returns `400 Invalid action. Allowed: padding, crop, border, crop+rescale`. Optimizely's support article spells them title-case in prose — that casing is wrong vs. the live API. `damImageUrl` lowercases the value defensively, but always pass lowercase in code. `center_width`/`center_height` (0-100 % focal point) are unaffected; there is no format/quality param.

`getPreviewUtils` also now returns a `src(contentRef)` helper that appends the preview token to a single DAM image URL. Destructure it alongside `pa`:
```ts
const { pa, src } = getPreviewUtils(content);
<Image src={src(content.backgroundImage)} />
```

---

## External Content Sources (Content Source API)

See [docs/content-source-api.md](docs/content-source-api.md). Key traps: data indexing needs account activation (200 + journalId while nothing indexes); a 200-but-0-indexed source with activation means a corrupted mapping - delete the source (`id` REQUIRED, an empty id deletes all sources) and re-register; `_rbac` is the string `"r:Everyone:Read"`; auth needs app key AND secret.

## Mark workflows (Agent Platform)

Mark is Optimizely's Agent Platform, formerly Opal (packages and many docs URLs still say Opal). Six workflows tag pages, fill in metadata, translate pages, audit the site, review submissions and keep content tests improving. Runbook, agent specs, skill and payload schemas: [mark/README.md](mark/README.md). It is the SaaS port of `../AlloyCms13/mark/`. Rules for changing it:

- **There is no API for creating agents.** They are built in the Mark UI from `mark/agents/*.md`, or imported from JSON exports committed there. Importing gives every webhook trigger a new URL.
- **The site's tools are read-only, and writes go through Mark's own `cms_update_content_item`.** `MARK_TOOLS` in `src/lib/mark/tools.ts` is the whole list (`mosey_get_page_profile`, `mosey_list_categories`, `mosey_audit_page`, `mosey_audit_site`, `mosey_get_review_context`, `mosey_get_translation_plan`, `mosey_get_experiment_brief`, `mosey_list_experiments`), served by `GET /api/mark/discovery` and `POST /api/mark/tools/{tool}`. A new tool is one entry there plus a sync of the Tool Registry entry in Mark. **Do not add a tool that changes content without asking**: it would put a content-writing endpoint on a public demo site.
- **The test rounds change nothing in how tests are served.** The FX Experiments extension still makes and starts every test. The two experiment tools (`src/lib/mark/experiments.ts`) read the rules whose flag has `cms_flag` default `true`, the results (`GET /v2/experiments/{id}/results`, with `OPTIMIZELY_FX_API_TOKEN`) and the page's variations from Graph, and return an `action`: `wait`, `revise_variation` or `write_new_variation`. The decision is code (`decideAction`, and `summarizeResults` in the pure `experimentResults.ts`), not the model's; the `mosey_variation_writer` agent only writes, through Mark's `cms_create_content_variation` and `cms_update_content_item`, and it is the one agent with `cms_publish_content_item`: with `publish` set to `yes` it publishes the variation it rewrote, never an original page. The site still has no tool that writes.
  - **A variation Mark creates is named after its variation key unless `DisplayName` is the page's name**, and the CMS derives the URL segment from that name. Graph then indexes the variation at a URL of its own and the catch-all, which looks variations up at the page's URL, serves the original (Sarah Chen's `mark_test`, 2026-11-26). The brief reports it under `problems`. Mark's tools cannot change a segment; `PATCH /v1/content/{key}/versions/{v}` with `routeSegment` on the draft can (reads lag the write by a second or two).
  - **Mark's create call and update call can leave two drafts**, and the CMS editor then opens and publishes the empty one. The agent passes the created draft's version as `ContentVersion`.
  - **The seeder gives each published version of a content test's variation its own effect** (`versionEffect` in `scripts/send-experiment-odp-events.mjs`), so the demo's results move after a rewrite: a first version trails the original, three later rewrites in four beat it. It reads the live versions from `mosey_list_experiments` (`flagKey`, `variations[].publishedVersion`, `timesPublished`), which needs `MARK_TOOLS_BEARER` as a GitHub Actions secret; without it a content test keeps one fixed outcome from its flag key. Change that tool's output and the seeder together.
- **Every tool call needs `Authorization: Bearer $MARK_TOOLS_BEARER`** and answers 503 while that is unset. The tools return unpublished content (a version in review, pending drafts), so there is no anonymous mode. Discovery is public, like the Opal Tools SDKs'.
- **Tools read through `markGraph()`** (`src/lib/mark/graph.ts`): Graph with App Key + Secret, which returns every status, never cached. Filter on `_metadata.status` in every query, or drafts and previous versions come back as well. Pages are the Graph type `SEO` (every routable type extends that contract), limited to this site's `url.base`.
- **Graph is not the authority on which pages exist.** It indexes blueprints as published pages (under `/blueprints/`) and can keep the document of an item deleted from the CMS: 11 of joshCMS's 99 pages are one or the other, and nothing in the document tells them apart. `keysMissingFromCms()` (`src/lib/mark/cms.ts`) asks `GET /v1/content/{key}` for each key; the audit leaves those pages out and the single-page tools return an error. It needs `OPTIMIZELY_CMS_CLIENT_ID/SECRET` on the deployment and says so in the tool output when they are missing. Any new tool that hands Mark a page to edit must go through it.
- **The triggers hang off the Graph webhook** (`after()` in `/api/webhooks` calls `forwardGraphEventToMark`). Nothing else is registered. A docId says what happened: `{guid}_{locale}_Published`, `{guid}_{version}_{locale}_{Status}`, with `_{variationKey}` appended for a variation.
  - **Graph re-sends a page's Published document on every draft save**, including the draft Mark writes. The freshness, "something is missing" and "no newer draft" guards in `src/lib/mark/triggers.ts` are what keep that from starting a run or a loop. Read them before changing any.
  - **A publish can start two workflows: tagging and translation** (`onPublished`). Translation is a first translation only: the published version must be in `MARK_TRANSLATE_SOURCE_LOCALE` (`en`), and a language in `MARK_TRANSLATE_LOCALES` (`nl`) that the page already has any version in is skipped, which is also what stops Mark's own draft from starting another run. While tagging is configured an incomplete page waits for it, so the translation carries the categories and metadata. Nothing on the site translates; Mark's agent does, through its own CMS tools.
  - **A person is an email address in `lastModifiedBy`; an API client is a client id.** Seed runs and extensions never start a run.
  - The in-memory once-per-version memory is per server instance. Don't lean on it for correctness.
  - Outcomes are logged as `[mark] started|skipped|failed ...` with `console.error`.
- **A translated page needs its shared blocks translated as separate items.** A shared block has language versions of its own, and Graph resolves a page's references in the page's language with no fallback: a block with no version in that language is not on the page. `getTranslationPlan()` (`src/lib/mark/translation.ts`) lists them for the translator agent, which saves a draft of each before the page's.
  - In a Graph document a `type: "content"` reference is written out in place with the item's `_metadata.key` (a block stored on the page has none), and a `contentReference` is `{ key, url }`. Media and DAM assets have no `_Content` row in the page's language, which is what leaves them out.
  - **Whether a content area is localized differs per instance** (`TraditionalPage.mainContent` is on joshCMS only), and a localized one left out of a translation is empty in that language. The agent goes by `cms_get_content_type_details`, never by the code definition.
- **The trigger URLs and their auth values are secrets** (a POST starts a paid run): Vercel environment variables only. With no URL set no run starts. `MARK_WORKFLOWS_ENABLED=false` is the kill switch.
- **CMS (SaaS) has webhooks of its own** (`/v1/experimental/webhooks`), which can post straight to Mark. They are not used: no guards, and no "sent for review" event (`/v1/experimental/webhookdefinitions` lists `published`, `scheduled` and `localeDeleted`). joshCMS has one a colleague made; leave it alone.
- **`src/lib/mark/audit.ts`, `text.ts` and `experimentResults.ts` are pure**; the other modules import `server-only`, so they can't be reached from `src/components/**` or `scripts/`.
- **Local testing:** Mark can't reach localhost. Point the trigger URLs at a local listener, set `MARK_FRESH_MINUTES` very high and post Graph events by hand; see "Local testing" in the runbook.

## Security headers and CSP

Documented for visitors of the demo on `/demo/security`. Rules for changing it:

- **Every CSP source lives in `CSP_SOURCES` in `src/lib/security/csp.ts`**, with the product that needs it and why. `next.config.ts` (site-wide header), the middleware (strict route) and the `/demo/security` table are all built from it, so a new third-party origin is one entry there and nowhere else. Name hosts exactly: no `'strict-dynamic'`, no `'unsafe-eval'` outside `next dev`, no `https:` or broad wildcards on `script-src`. Together they stop a third-party script that goes bad from loading more code or sending data to a host the policy does not name.
- **The policy ships as `Content-Security-Policy-Report-Only`** until `CSP_MODE=enforce` is set on a Vercel project (headers are baked in at build time, so it needs a redeploy). `frame-ancestors`, `object-src` and `base-uri` stay in an always-enforced header: browsers IGNORE `frame-ancestors` in a report-only policy, so moving it there would drop clickjacking protection and still let Visual Builder frame the site, which hides the mistake. `upgrade-insecure-requests` goes only into a whole enforced policy (ignored with a console warning in report-only, and it breaks http://localhost).
- **Reports use `report-uri` only.** With `report-to` present, Chrome suppresses `report-uri`, and in testing it never delivered a `report-to` report (relative or absolute endpoint). `/api/csp-report` logs one `[csp]` line per violation via `console.error` (the only console method `removeConsole` keeps), with query strings cut so preview tokens and signed links never reach the logs. Read them in Vercel's runtime logs.
- **The root layout's four inline `<head>` scripts live in `src/lib/headScripts.ts`.** The strict route allows them by SHA-256 hash, so never inline a new script in `layout.tsx` or edit one there: add it to `HEAD_SCRIPTS` and the hash follows. The layout must never read `headers()` for a nonce - that turns every route dynamic.
- **`import "server-only"` cannot go in a module reachable from `src/components/**`** (cms-cli bundles every component with esbuild to read content types, and `server-only` does not resolve outside Next, so `opti:push` would fail) **or from `scripts/`** (it throws under `tsx`). That is why `adminPreviewClient.ts` (reached by Footer and NavigationItemBlock) and `auth.ts` (seed scripts) have no guard while `odp.ts`, `shareLink.ts` and `verifySecret.ts` do.
- **Testing CSP with CDP: pass `allowUnsafeEvalBlockedByCSP: false` to `Runtime.evaluate`.** It defaults to true, and the exemption covers everything the evaluate call triggers, including a button click, so `eval()` looks allowed when it is not.

## Project Structure

```
src/
  app/[[...slug]]/     — catch-all route, evaluates FX flags → passes variation keys to Graph
  app/demo/            — SDK documentation pages, do NOT change content unless explicitly asked
  components/blocks/   — each block: index.tsx (content type + display templates + component)
  lib/optimizely/
    client.ts          — CACHE_TTL only, the shared 1-hour TTL constant
    graphClient.ts     — graphClient() — getClient() that is guaranteed configured; use it in anything reachable from layout.tsx
    auth.ts            — OAuth token cache for Management API
    experimentation.ts — FX SDK wrapper (low-level: getOptimizelyClient, getDecision, etc.)
    fxAttributes.ts    — buildFxAttributes() - the one attribute set for middleware, server and browser decisions
    cookieNames.ts     — optimizelyEndUserId / demo_* cookie names (the literal names must not change)
    cacheProfile.ts    — CACHE_TAGS, cachePublishedContent(), cachedQueryFailed()
    variationPath.ts   — __v_flag--variation URL segment parse/format + datafile validation
    visitor.ts         — getVisitorContext() — reads optimizelyEndUserId, demo_persona, demo_bucketing_id cookies; derives device from User-Agent
    user.ts            — getOptimizelyUser() — combines visitor context + SDK into one cached helper
    componentRegistry.ts — registers all content types + React components (derived from BLOCK_MODULES)
  lib/graphql/
    queries/           — named Graph queries with fallback data
  lib/mark/            — Mark (Agent Platform): read-only tools, audit rules, webhook-to-workflow triggers
scripts/
  seed-*.ts            — Management API content creation scripts
  seed-quotes.ts       — Content Source API (external data, not Management API)
  maintenance/         — one-off repair / diagnostic scripts (not run by the seed runner)
docs/                  — seeding runbook, Management API, categories, Content Source API references
mark/                  — Mark runbook, agent and workflow specs, skill, webhook payload schemas
```

---

## Code Style Anti-Patterns

Do not introduce these patterns — they were cleaned up in a codebase pass and should not reappear.

### `// ---` divider comments
```ts
// ---------------------------------------------------------------------------
// Code snippets
// ---------------------------------------------------------------------------
```
This is an AI code-generation artifact. File structure (constants → helpers → page export) is self-evident. Never use horizontal rule comments as section dividers.

The ban is on the horizontal-rule *decoration*, not on section comments themselves. A plain single-line comment (e.g. `// Part 2 — Create FaqContainerBlock referencing all FAQ items`) is fine — keep or add one wherever it genuinely helps a reader (human or Claude) understand what a section does; drop labels that restate the obvious (`// Main` above `main()`).

### Multi-line JSDoc file headers on utility modules
```ts
/**
 * Optimizely Graph client.
 *
 * Provides a thin fetch wrapper for making authenticated GraphQL requests
 * to the Optimizely Graph delivery API. Supports two authentication modes...
 */
```
File names and exports already communicate purpose. Remove these on sight.

### `export const dynamic` before imports
```ts
// WRONG — non-standard placement
export const dynamic = "force-dynamic";

import type { Metadata } from "next";
```
Route config exports (`dynamic`, `revalidate`) belong after imports, before the page function.

### Module-level constants defined inside functions
```ts
// WRONG
export default async function CmsPage() {
  const KEY_QUERY = /* GraphQL */ `query FindPageKey(...) { ... }`;
  // ...
}
```
All query strings and constant data belong at module level so the file is scannable: constants at the top, logic in functions.

### Missing `data-component` attribute

Every component's outermost rendered element must have `data-component="ComponentName"` as its first attribute. This enables client-side scripts to target components reliably without coupling to class names (e.g. `document.querySelector('[data-component="HeroBlock"]')`). Apply it to all components in `src/components/` — blocks, layout, demo, pages, and experience. Skip components that render `null` or are effect-only.

### `data-track-view` — component visibility tracking

Add `data-track-view="ComponentName"` to the outermost rendered element of any block that is a significant content section (hero, CTA, product feature, pricing, etc.). `AutoTracker` observes all elements with this attribute via `IntersectionObserver` and fires `feature_viewed` with `{ component, depth: 50 | 100 }` at 50% and 100% visibility thresholds. Each fires at most once per element per page load — no spam, no scroll listener overhead.

```tsx
<section
  data-component="MyBlock"
  data-track-view="MyBlock"
  className="..."
>
```

Place it on the same element as `data-component`. Skip it on utility/layout components (navigation, footer, wrappers) and on components that render `null` or are effect-only.

### Em dashes in prose and code comments
Do not use em dashes (`—`) anywhere in the demo pages: prose, JSX text, code snippet strings, or code comments. Use a regular hyphen with spaces (` - `) instead. Em dashes read as an AI-generation artifact.

---

## Adding a New Block — Checklist

1. `src/components/blocks/<Name>/index.tsx` — export exactly one `NameType` (`contentType()`), its `displayTemplate()`s, and the component as the default export. Add `data-component="Name"` as the first attribute on the outermost rendered element of the default export.
2. `src/lib/optimizely/componentRegistry.ts` — one import and one entry: `import * as NameModule from "@/components/blocks/Name";` plus `NameModule` in `BLOCK_MODULES`. The registry derives the content type, every display template and the component (keyed by the type's `.key`) from the module's exports; it throws if the module exports zero or several content types.
3. `scripts/cleanup-types.ts` — two edits (prevents accidental CMS deletion):
   - Add the type's `.key` string (e.g. `"MyBlock"`) to the `KEEP` set — use the actual `.key` value from `contentType({ key: "..." })`, **not** the TypeScript variable name
   - If the block exports display template variants, add each template's `.key` string (e.g. `"MyBlockCompactTemplate"`) to `KEEP_TEMPLATES`
4. Run `npm run opti:push` with credentials injected

### Adding a display template to `optimizely.config.mjs`

When adding a `displayTemplate({ key: "MyTemplate", ... })` to `optimizely.config.mjs`, also add `"MyTemplate"` to `KEEP_TEMPLATES` in `scripts/cleanup-types.ts`. Templates absent from `KEEP_TEMPLATES` (and whose key doesn't appear in `src/`) will be deleted the next time cleanup runs.

---

## Display Templates — Conventions

Every new block component must export at least one `displayTemplate()` alongside its `contentType()`. Add templates in the same `index.tsx` as the content type definition.

### Naming rules (for a non-technical editor audience)

- **Template `displayName`**: plain English describing the visual layout, e.g. "Default", "Card", "Compact", "Horizontal card". Never include "Template", "Block", or technical class names.
- **Setting `displayName`**: a label the editor would understand without any CMS knowledge, e.g. "Background color", "Heading size", "Text alignment".
- **Choice `displayName`**: plain English only. Never expose CSS class names or design token names:
  - Use "White" not "Surface (white)"
  - Use "Blue" not "Brand blue"
  - Use "Off-white" not "surfaceLow"
  - Use "Extra large (H1)" not "xl" or "5xl"
  - Use "None" not "Transparent"

### Shared settings library

Import from `src/components/blocks/_shared/displayTemplateSettings.ts` rather than defining the same settings inline. Spread the constants directly into the `settings` object:

```ts
import { BACKGROUND, HEADING_SIZE, TEXT_ALIGN, FONT_STYLE } from "../_shared/displayTemplateSettings";

export const MyBlockCardTemplate = displayTemplate({
  key: "MyBlockCardTemplate",
  settings: {
    ...BACKGROUND,
    ...HEADING_SIZE,
    ...TEXT_ALIGN,
    ...FONT_STYLE,
    // block-specific settings below
    showIcon: { editor: "checkbox" as const, displayName: "Show icon", sortOrder: 10, choices: {} },
  },
});
```

Available shared constants: `BACKGROUND`, `BACKGROUND_NONE_DEFAULT`, `BACKGROUND_BRAND_DEFAULT`, `BACKGROUND_OFFWHITE_DEFAULT`, `TEXT_COLOR`, `HEADING_SIZE`, `HEADING_SIZE_CARD`, `TEXT_ALIGN`, `FONT_STYLE`, `TEXT_SIZE`.
Helpers: `withDefault(SETTING, "choice")` returns a copy with that choice at sortOrder 0 (see below), `isChecked(ds, "key")` reads a checkbox.
Tailwind class lookup maps: `BG_CLASSES`, `HEADING_CLASSES`, `FONT_CLASSES`, `TEXT_SIZE_CLASSES`, `TEXT_ALIGN_CLASSES`.

### `BACKGROUND` vs `BACKGROUND_NONE_DEFAULT` — which background default

Both expose the same eight color choices; they differ only in which one sits at `sortOrder: 0`, and **the `sortOrder: 0` choice is the default the CMS materializes into `displaySettings` when the editor never touches the control** (same mechanic as `HEADING_SIZE_CARD`). That materialized value wins in `resolveStyleClasses`'s `pick()` over the block's own code fallback, so the `sortOrder: 0` choice — not the code fallback — is what an untouched block actually renders.

- `BACKGROUND` — **White** is the default. Use on **card / solid blocks** that should paint their own surface when unset: ProductCard, Quote, Testimonial, TeamMember, Author, Spotlight, Callout, FeatureItem, FaqItem, PricingTier, StatsCounter, CustomerVoices, Hero, ProductHero, FeaturedContent.
- `BACKGROUND_NONE_DEFAULT` — **None** (transparent, `BG_CLASSES.transparent` emits an empty wrapper) is the default, so an untouched block inherits the parent section's background instead of a white card. Use on **flat / content blocks** that should blend into their section: SectionHeading, RichText, LogoGrid, TeamGrid, Timeline, TimelineMilestone, Image, RenditionImage, ComparisonTable, ContactForm, BranchFinder, FaqContainer, RawHtml, CallToAction, OutcomeItem.

**When the intended default is anything else, wrap the setting in `withDefault()`** (e.g. `...withDefault(HEADING_SIZE, "lg")`) so the CMS default agrees with the code fallback. It only reorders choices - keys stay the same, so stored values are never orphaned - and it only affects nodes created afterwards. `optimizely.config.mjs` cannot import the shared `.ts` file (`opti:push` loads it with a plain Node `import()`), so it keeps its own inline copy of `TEXT_COLOR`.

Rule of thumb: if the block's `resolveStyleClasses(ds, { background: "transparent" })` code fallback is already `transparent`, spread `BACKGROUND_NONE_DEFAULT` so the CMS default agrees with the code. Both templates keep every color selectable — this only changes the untouched default. Changing which constant a block spreads is a display-template change → `opti:push` to every instance (see below).

**Sections (`DefaultSectionTemplate`) default to "Default" vertical padding (`py-16`)** since 2026-11-11 - with "None" first, every section an editor added stamped `paddingY: "none"` and sat flush against the block above it (product cards touching the hero). Two deliberate exceptions keep existing pages unchanged: `BlankSection.tsx` still renders an **unset** `paddingY` as no padding (seeded pages store no settings), and `gridSection()` in `scripts/_shared.ts` writes `paddingY: "none"` explicitly so Visual Builder doesn't stamp the new default onto seeded sections (pass `"default"` for a section whose blocks bring no spacing of their own, like a card grid). Changing only a template's choice order doesn't need a full `opti:push`: a `PATCH /v1/displaytemplates/{key}` with `application/merge-patch+json` on each instance does it without resetting `mayContainTypes` or the DAM fields.

### Choosing which settings to include per block

- Any block with a visible heading or title - add `HEADING_SIZE` and `FONT_STYLE`
- Any card / solid block that paints its own surface - add `BACKGROUND` (White default)
- Any flat / content block that should inherit its section's background - add `BACKGROUND_NONE_DEFAULT` (None default)
- Any block with multi-line text content - add `TEXT_ALIGN`
- Any block with prose or body text - add `TEXT_SIZE`
- Any **section-level** block (placed directly on the page, so no BlankSection spacing applies) - add `SPACING` and `CONTENT_WIDTH`, plus `COLUMNS` if it lays items out in a grid. Also add heading size and alignment for its header (`BlockHeader` takes `headingSize={style.heading}` and `align={style.align}`)
- Any element block with fixed vertical padding - add `SPACING`

### Layout settings: "Standard" means the block's own layout

`SPACING`, `CONTENT_WIDTH` and `COLUMNS` differ per block, so their first choice is "Standard". Read them with `spacingClass(ds, "py-20")`, `widthClass(ds, "max-w-3xl")` and `columnsClass(ds, "sm:grid-cols-2 lg:grid-cols-3")`, passing the block's current class as the standard. Stored content that never set them keeps rendering unchanged. When adding a heading size to a block whose current size isn't one of `HEADING_CLASSES`, only use `style.heading` when `ds.headingSize` is set (see BranchFinder/ContactForm).

### Placement: section vs element

`GridComponentWrapper` passes `placement="element"` to every block inside a row/column; blocks at the composition root get no prop (a section). A block enabled for both that brings its own page container (`max-w-* mx-auto px-8`) must wrap it in `pageContainer(props.placement, "...")`, because the row already centers and pads. See ImageBlock, TextBlock, FaqItemBlock, RawHtmlBlock.

Rows have `columnRatio` (two-column rows only), and columns have `contentAlign`.

### Template variants

If a block has more than one visual layout (e.g. card vs minimal, horizontal vs vertical), create a separate `displayTemplate()` for each with a `tag` value matching the resolver entry in `componentRegistry.ts`. Always set one template as `isDefault: true`.

Registering the block module is enough: every block renders all of its own templates (branching on `props.displayTemplateKey`), so `componentRegistry.ts` has no per-tag entries.

**The SDK never passes `displayTemplateKey` to a component** (still true in 3.0.0) - `OptimizelyComponent` forwards only `content`, `displaySettings` and `tag`. The key is injected by the wrappers in `src/components/experience/CompositionExperience.tsx`: `NodeWrapper` (every `OptimizelyComposition`) and `GridComponentWrapper` (`OptimizelyGridSection` in `BlankSection.tsx`). Any new composition renderer must pass one of them as `ComponentWrapper`, or every variant silently renders as the default. Until 2026-09-17 this was missing and no variant had ever rendered on a CMS page.

Only add a template when the **layout** changes (different markup/structure). A variant that only changes one style - alignment, a background, rounded corners, width - is a setting on the default template instead. Duplicated templates with identical settings were folded into settings on 2026-09-17 (SectionHeading Centered, FeatureItem Outlined/Brand, OutcomeItem Brand, Image Rounded, Text Narrow, LogoGrid Color, ProductCard Featured).

### Checkbox settings arrive as "True"/"False"

Graph returns checkbox values as the capitalised strings `"True"`/`"False"`, and the SDK's `parseDisplaySettings` only converts lowercase `"true"`/`"false"`. So `ds.x === true` never fires and `ds.x !== false` is always true. **Always read checkboxes with `isChecked(ds, "key")`.** Name checkboxes so unticked (the stored default) is the historic look - e.g. ProductCard's "Hide icon", not "Show icon".

### Checking template usage before removing one

`npx tsx scripts/maintenance/template-usage.ts --removed=KeyA,KeyB` counts which templates published experiences use on every instance and lists nodes still pointing at the given keys. Delete a template from an instance with `DELETE /v1/displaytemplates/{key}` only once nothing uses it there - `opti:push` never deletes templates.

### cleanup-types.ts

When adding a new display template, add its `.key` string to `KEEP_TEMPLATES` in `scripts/cleanup-types.ts`. Templates absent from this set will be deleted by the cleanup script on the next run.

---

