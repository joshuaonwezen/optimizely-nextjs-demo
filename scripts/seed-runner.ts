import { config as loadEnv } from "dotenv";
import { spawn } from "child_process";

loadEnv({ path: ".env.local" });

function run(cmd: string, args: string[], env: NodeJS.ProcessEnv): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { env, stdio: "inherit", shell: false });
    child.on("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`"${[cmd, ...args].join(" ")}" exited with code ${code}`));
    });
  });
}

async function main() {
  // Values come from .env.local, or from whatever the caller injected into the
  // environment (the /demo/management-api seed tool resolves the input fields and
  // passes them through). Children inherit this env, so overrides propagate.
  const env: NodeJS.ProcessEnv = { ...process.env };

  console.log(`\nSeeding -> ${env.OPTIMIZELY_CMS_URL ?? "(OPTIMIZELY_CMS_URL not set)"}\n`);

  // Fail fast if core credentials are missing - avoids cryptic errors deep in subprocesses.
  const REQUIRED_VARS = [
    "OPTIMIZELY_CMS_CLIENT_ID",
    "OPTIMIZELY_CMS_CLIENT_SECRET",
    "OPTIMIZELY_GRAPH_SINGLE_KEY",
    "OPTIMIZELY_GRAPH_GATEWAY",
    "OPTIMIZELY_CMS_URL",
    "OPTIMIZELY_APP_KEY",
    "OPTIMIZELY_APP_SECRET",
  ];
  const missingVars = REQUIRED_VARS.filter((v) => !env[v]);
  if (missingVars.length > 0) {
    console.error(
      `\nMissing required env vars:\n` +
      missingVars.map((v) => `  - ${v}`).join("\n") +
      "\n\nSet these in .env.local (or fill them into the /demo/management-api seed tool)." +
      "\nSee CLAUDE.md -> Seeding Content -> Before your first seed for details."
    );
    process.exit(1);
  }

  // Required steps - any failure aborts the run. Keep this list to core CMS
  // content only. The external Content Source API steps (seed-quotes,
  // seed-locations) are intentionally NOT here: they depend on the external
  // sources pipeline being activated for the account and would otherwise abort
  // the run before the optional CMS-content steps (seed-consultants) ever run.
  // They live in optional[] below.
  const required: [string, string[]][] = [
    // `--no-install` + no `@latest`: always run the @optimizely/cms-cli version pinned
    // in package.json, from node_modules.
    //
    // Never reintroduce `@latest` here. cms-cli depends on cms-sdk, whose root entry
    // imports `react` (for initForms) as of 3.0.0, and react is a PEER dependency - so
    // a standalone npx install has no react on disk and every command fails to load
    // ("Cannot find package 'react'" from @optimizely/cms-sdk/dist/esm/react/server.js).
    // `config push` was then reported as an unknown command and every instance's seed
    // aborted on step 1. Resolving from node_modules, where react is installed, works.
    ["npx", ["--no-install", "@optimizely/cms-cli", "config", "push", "optimizely.config.mjs", "--force"]],
    ["npx", ["tsx", "scripts/seed-content.ts"]],
    // The wider page tree under the pages seed-content made. Before seed-nav, which links the
    // new hubs; after seed-content, which resets the Main Content these pages' cards go into.
    // Its articles need seed-modeling's Articles hub, so on a brand-new instance they arrive on
    // the second run.
    ["npx", ["tsx", "scripts/seed-page-tree.ts"]],
    // QuoteBlock shared blocks that back the homepage CustomerVoicesBlock content
    // areas. Pure Management API (no Graph dependency), so it's required, not
    // optional - the homepage Customer Voices section is empty without it.
    ["npx", ["tsx", "scripts/seed-quote-blocks.ts"]],
    ["npx", ["tsx", "scripts/seed-nav.ts"]],
    ["npx", ["tsx", "scripts/seed-modeling.ts"]],
    ["npx", ["tsx", "scripts/seed-faqs.ts"]],
  ];

  // Localization is opt-in: only runs with --localize or SEED_LOCALIZE truthy
  // (the /demo/management-api seed tool sets SEED_LOCALIZE via its checkbox).
  const localize =
    process.argv.includes("--localize") || /^(1|true|yes)$/i.test(env.SEED_LOCALIZE ?? "");
  // Normalize into env so the spawned seed-localization child sees it (the child's
  // own guard checks SEED_LOCALIZE / its argv, and it won't inherit the runner's --localize arg).
  if (localize) env.SEED_LOCALIZE = "1";

  // Destructive rebuild is opt-in (--fresh or SEED_FRESH truthy). Default is a
  // non-destructive upsert: existing pages are updated in place and editor-created
  // content is left intact. Normalize into env so every spawned seed child sees it
  // (children check SEED_FRESH env, not the runner's --fresh arg they don't inherit).
  const fresh =
    process.argv.includes("--fresh") || /^(1|true|yes)$/i.test(env.SEED_FRESH ?? "");
  env.SEED_FRESH = fresh ? "1" : "";
  console.log(fresh
    ? "Mode: --fresh (destructive rebuild - deletes and recreates all seeded content)"
    : "Mode: upsert (non-destructive - updates seeded pages in place, keeps editor content)");

  // Optional steps - failures print a warning and the run continues.
  // These may depend on Graph indexing the content from required steps (~60s lag).
  const optional: [string, string[]][] = [
    // The config push (step 1) resets every image field to "_image"; this re-allows
    // CMP DAM images where the CMS has the DAM integration and skips the rest.
    // Optional so an unexpected CMS answer warns instead of aborting the seed.
    ["npx", ["tsx", "scripts/push-dam-allowed-types.ts"]],
    // External Content Source API data (Quote / BankLocation). Kept before the
    // CMS-content steps so BankLocation exists for seed-branch-finder, but
    // optional so a Content Source failure never blocks the steps below. Each
    // self-heals a corrupted source mapping (see scripts/_contentSource.ts).
    ["npx", ["tsx", "scripts/seed-quotes.ts"]],
    ["npx", ["tsx", "scripts/seed-locations.ts"]],
    ["npx", ["tsx", "scripts/seed-consultants.ts"]],
    ["npx", ["tsx", "scripts/seed-homepage-variations.ts"]],
    // BlogExperience pages under an empty /blogs/ hub. Needs the AuthorBlocks
    // from seed-modeling to be indexed in Graph (~60s lag), so it's optional and
    // self-polls; re-run individually if authors weren't indexed yet.
    ["npx", ["tsx", "scripts/seed-blogs.ts"]],
    ["npx", ["tsx", "scripts/seed-nav-strategy-demo.ts"]],
    // Geo branch-finder shared block on /en/help/branches. seed-locations (above)
    // has already run, so BankLocation data exists; needs the branches page in Graph.
    ["npx", ["tsx", "scripts/seed-branch-finder.ts"]],
    // Personalised article rail on /insights/articles. Optional: it needs that
    // experience indexed in Graph, and RecommendationBlock pushed to the instance.
    ["npx", ["tsx", "scripts/seed-recommendations.ts"]],
    ["npx", ["tsx", "scripts/seed-contact-pages.ts"]],
    // Requires a published "Form Container" shared block authored in the CMS UI
    // (native forms cannot be created via the API). Warns and skips if none exists.
    // Build out the block's elements first, then place it on the contact page.
    ["npx", ["tsx", "scripts/seed-form-block.ts"]],
    ["npx", ["tsx", "scripts/seed-contact-form.ts"]],
    // Savings Offer page with a VariationContainerBlock (FX flag savings_offer). Pure
    // Management API; optional so an instance without the Variation types pushed warns
    // instead of aborting. The CTA links resolve /personal/savings from Graph and fall
    // back to the bare path when it isn't indexed yet.
    ["npx", ["tsx", "scripts/seed-variation-container.ts"]],
    // Bulk content volume (Articles/Consultants/Case Studies/Blog posts) using
    // existing types. Must run after seed-consultants and seed-blogs above -
    // it reuses their hubs and the shared blog hero image.
    ["npx", ["tsx", "scripts/seed-bulk-content.ts"]],
    // Footer links point at pages from seed-content/seed-nav - needs Graph to
    // have indexed them (~60s lag on a fresh seed; re-run individually if links
    // are missing). Must run before seed-localization so nl versions cover it.
    ["npx", ["tsx", "scripts/seed-footer.ts"]],
    ["npx", ["tsx", "scripts/seed-settings.ts"]],
    // CMS-controlled redirect rules (RedirectConfig singleton). Pure Management
    // API, no Graph dependency, but optional so a missing type on an un-pushed
    // instance warns instead of aborting the run.
    ["npx", ["tsx", "scripts/seed-redirects.ts"]],
    // Search relevance (pinned results + synonyms). Resolves pin targets by URL
    // from Graph, so it needs the pages above indexed (~60s lag on a fresh seed;
    // re-run individually if pins are skipped). Cleans up old config each run.
    ["npx", ["tsx", "scripts/seed-search-config.ts"]],
    // CMS Categories: creates the taxonomy term tree, then tags each page by URL.
    // Terms go through the experimental taxonomy API; assignment resolves pages
    // from Graph, so it needs the pages above indexed (~60s lag on a fresh seed -
    // re-run individually if many pages are skipped).
    ["npx", ["tsx", "scripts/seed-categories.ts"]],
    // Last: needs every page above to be in Graph already (~60s indexing lag on
    // a fresh seed - re-run individually if many items are skipped/failed).
    // Opt-in only (see `localize` above); the child inherits SEED_LOCALIZE via env.
    // One run per language, each with its own dictionary (translations-nl.ts, translations-sv.ts).
    ...(localize
      ? [
          ["npx", ["tsx", "scripts/seed-localization.ts", "--locale=nl"]],
          ["npx", ["tsx", "scripts/seed-localization.ts", "--locale=sv"]],
        ] as [string, string[]][]
      : []),
    // Excluded:
    // register-webhook.mjs - interactive prompt for public URL
    // FX flags/experiments are managed via the Optimizely Experimentation MCP server.
  ];

  for (const [cmd, args] of required) {
    console.log(`\n-> ${[cmd, ...args].join(" ")}`);
    await run(cmd, args, env);
  }

  const optionalFailures: string[] = [];
  for (const [cmd, args] of optional) {
    const label = [cmd, ...args].join(" ").replace("npx tsx scripts/", "").replace(".ts", "");
    console.log(`\n-> ${[cmd, ...args].join(" ")}`);
    try {
      await run(cmd, args, env);
    } catch (err) {
      console.warn(`  [warn] ${(err as Error).message} - continuing`);
      optionalFailures.push(label);
    }
  }

  // Surface optional steps that did NOT complete - otherwise a single [warn] can
  // scroll past unnoticed (this is how QuoteBlock/ConsultantPage were silently
  // skipped on instances where their type wasn't registered yet).
  if (optionalFailures.length > 0) {
    console.warn(
      `\n[optional summary] ${optionalFailures.length} optional step(s) did NOT complete on ${env.OPTIMIZELY_CMS_URL ?? ""}:`
    );
    for (const step of optionalFailures) console.warn(`  - ${step}`);
    console.warn(`  Re-run any of the above individually once its prerequisites are met.`);
  } else {
    console.log(`\n[optional summary] all optional steps completed.`);
  }

  console.log(`\nDone. Seeded ${env.OPTIMIZELY_CMS_URL ?? ""}.`);
}

main().catch((err) => { console.error(err.message); process.exit(1); });
