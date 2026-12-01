/**
 * Rolls the wider page tree and the Swedish translation out to every CMS instance in
 * src/lib/optimizely/seedInstances.ts, without running the whole seed runner (whose seed-content
 * step rewrites the section pages): seed-page-tree, then seed-nav (which links the new hubs),
 * then, once Graph has indexed the new navigation, seed-localization --locale=sv.
 *
 * Each instance's suffixed vars are injected under the base names, the same contract
 * seed-all-instances.ts uses.
 *
 * Run: npx tsx scripts/page-tree-instances.ts [--only=id,id] [--skip-tree] [--dry-run]
 */
import { config as loadEnv } from "dotenv";
import { spawn } from "child_process";
import { SEED_INSTANCES } from "../src/lib/optimizely/seedInstances";

loadEnv({ path: ".env.local" });

const FIELDS = [
  "OPTIMIZELY_CMS_URL",
  "OPTIMIZELY_CMS_CLIENT_ID",
  "OPTIMIZELY_CMS_CLIENT_SECRET",
  "OPTIMIZELY_GRAPH_SINGLE_KEY",
  "OPTIMIZELY_GRAPH_GATEWAY",
  "OPTIMIZELY_ROOT_CONTAINER",
] as const;
const REQUIRED = ["OPTIMIZELY_CMS_URL", "OPTIMIZELY_CMS_CLIENT_ID", "OPTIMIZELY_CMS_CLIENT_SECRET", "OPTIMIZELY_GRAPH_SINGLE_KEY"];

// Graph needs about a minute to index the navigation seed-nav recreates before the Swedish step
// can find it.
const GRAPH_LAG_MS = 90_000;

function resolveEnv(suffix: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env };
  for (const name of FIELDS) {
    const shared = name === "OPTIMIZELY_GRAPH_GATEWAY";
    const value = process.env[`${name}${suffix}`] || (shared ? process.env[name] : undefined);
    if (value) env[name] = value;
    else delete env[name];
  }
  return env;
}

function run(args: string[], env: NodeJS.ProcessEnv): Promise<number> {
  return new Promise((resolve) => {
    const child = spawn("npx", ["tsx", ...args], { env, stdio: "inherit", shell: false });
    child.on("close", (code) => resolve(code ?? 1));
  });
}

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const skipTree = process.argv.includes("--skip-tree");
  const onlyArg = process.argv.find((a) => a.startsWith("--only="));
  const only = onlyArg ? new Set(onlyArg.slice("--only=".length).split(",").map((s) => s.trim())) : null;
  const instances = only ? SEED_INSTANCES.filter((i) => only.has(i.id)) : SEED_INSTANCES;

  const results: string[] = [];
  for (const instance of instances) {
    const env = resolveEnv(instance.suffix);
    const missing = REQUIRED.filter((name) => !env[name]);
    console.log(`\n=== ${instance.label} (${instance.id}) ===`);
    if (missing.length > 0) {
      console.warn(`  [skip] missing ${missing.join(", ")}`);
      results.push(`${instance.id}: skipped (no credentials)`);
      continue;
    }
    if (dryRun) {
      console.log(`  [dry-run] would seed the page tree and Swedish against ${env.OPTIMIZELY_CMS_URL}`);
      results.push(`${instance.id}: dry-run`);
      continue;
    }

    const failed: string[] = [];
    if (!skipTree) {
      if ((await run(["scripts/seed-page-tree.ts"], env)) !== 0) failed.push("page tree");
      if ((await run(["scripts/seed-nav.ts"], env)) !== 0) failed.push("nav");
      console.log(`  waiting ${GRAPH_LAG_MS / 1000}s for Graph to index the navigation...`);
      await new Promise((r) => setTimeout(r, GRAPH_LAG_MS));
    }
    if ((await run(["scripts/seed-localization.ts", "--localize", "--locale=sv"], env)) !== 0) failed.push("sv");
    results.push(`${instance.id}: ${failed.length ? `failed (${failed.join(", ")})` : "done"}`);
  }

  console.log("\n=== Summary ===");
  for (const line of results) console.log(`  ${line}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
