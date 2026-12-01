import { NextResponse } from "next/server";
import { fetchDatafile } from "@/lib/optimizely/datafile";
import { contentKeysInDatafile } from "@/lib/optimizely/cmsContent";
import { getContentTargetUrls } from "@/lib/graphql/queries/GetContentTargetUrls";

// Source of truth for the middleware cms_content check: the URLs of every page an FX flag
// targets by content key. Middleware has no Data Cache, so it reads this route, as it
// does /api/cms-variations. 60 seconds, the datafile's own TTL, so a new experiment's
// page is picked up as fast as the experiment itself; the Graph lookup is cached
// separately under CACHE_TAGS.page and busted on publish, so a renamed page moves too.
export const revalidate = 60;

export async function GET() {
  const datafile = await fetchDatafile();
  const urls = datafile ? await getContentTargetUrls(contentKeysInDatafile(datafile)) : {};
  return NextResponse.json({ urls });
}
