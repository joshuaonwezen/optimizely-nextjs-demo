import { stableKey } from "./_shared";

// The savings_offer Variation Container content, shared by seed-variation-container.ts
// (which creates it) and seed-homepage-variation-container.ts (which places the same
// container at the bottom of the homepage). The variation keys must match the
// savings_offer flag in scripts/fx-project-data.ts takes its variation keys from VARIATIONS.

export const NAMESPACE = "mb-experiments";
export const FLAG_KEY = "savings_offer";
// The Savings Offer page's content key. Stable, so it is the same on every instance the
// seed ran on, which is what lets one savings_offer flag target the page on all of them.
export const PAGE_ROUTE = "savings-offer";
export const PAGE_KEY = stableKey(NAMESPACE, `/${PAGE_ROUTE}`);

// Order matters: the first variation is the container's fallback.
export const VARIATIONS = [
  {
    key: "control",
    heading: "Put your savings to work",
    subheading: "A flexible Easy Saver with instant access, no fees and no notice period.",
    cta: "Open an Easy Saver",
  },
  {
    key: "rate_led",
    heading: "Earn 5.10% AER on every penny",
    subheading: "Our best instant-access rate, variable. No withdrawal limits, interest paid monthly.",
    cta: "Start earning 5.10%",
  },
  {
    key: "bonus_led",
    heading: "Get £150 when you switch",
    subheading: "Open an Easy Saver and move your salary to Mosey Bank within 60 days - we'll add £150.",
    cta: "Claim my £150",
  },
] as const;

/** Stable key of the shared VariationItemBlock for one variation. */
export function variationItemKey(variation: string): string {
  return stableKey(NAMESPACE, `${FLAG_KEY}:${variation}`);
}

/** Content-area value referencing every Variation, in fallback-first order. */
export function variationRefs(): Array<{ reference: string }> {
  return VARIATIONS.map((v) => ({ reference: `cms://content/${variationItemKey(v.key)}` }));
}
