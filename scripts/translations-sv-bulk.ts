// Swedish for the 80 articles scripts/seed-bulk-content.ts generates from 16 topics x 5 angles.
// The English side repeats that script's templates (it runs its seed on import, so it can't be
// imported); change both together. Each topic has a title form and a form that reads mid-sentence.

const TOPICS: Array<[english: string, title: string, inline: string]> = [
  ["Switching your current account", "Byta lönekonto", "byte av lönekonto"],
  ["Joint accounts explained", "Gemensamma konton", "gemensamma konton"],
  ["Understanding overdraft fees", "Avgifter för kontokredit", "avgifter för kontokredit"],
  ["Saving for a wedding", "Spara till bröllopet", "sparande till bröllop"],
  ["Protecting against card fraud", "Skydd mot kortbedrägerier", "skydd mot kortbedrägerier"],
  ["Building an emergency fund", "Bygga upp en buffert", "buffertsparande"],
  ["Getting a decision in principle", "Få ett lånelöfte", "lånelöften"],
  ["Choosing a savings account", "Välja sparkonto", "valet av sparkonto"],
  ["Managing a variable income", "Hantera en varierande inkomst", "varierande inkomster"],
  ["Setting up a standing order", "Lägga upp en stående överföring", "stående överföringar"],
  ["Reading your credit report", "Läsa din kreditupplysning", "kreditupplysningar"],
  ["Planning a career break", "Planera ett karriäruppehåll", "karriäruppehåll"],
  ["Opening a business account", "Öppna ett företagskonto", "att öppna ett företagskonto"],
  ["Claiming business expenses", "Dra av företagskostnader", "avdrag för företagskostnader"],
  ["Cutting international transfer fees", "Sänka avgifterna för utlandsbetalningar", "avgifter för utlandsbetalningar"],
  ["Preparing for a rate rise", "Förbereda dig för en räntehöjning", "räntehöjningar"],
];

// [English suffix, English lead, Swedish suffix, Swedish lead]. {topic}/{topicLower} as in
// seed-bulk-content; {x} is the Swedish inline form.
const ANGLES: Array<[string, string, string, string]> = [
  ["what you need to know",
    "There's more to {topicLower} than most people realise, and getting the basics right early saves time later.",
    "det här behöver du veta",
    "Det finns mer att tänka på när det gäller {x} än de flesta tror, och att få grunderna rätt tidigt sparar tid senare."],
  ["a beginner's guide",
    "If {topicLower} feels unfamiliar, start here - this is the plain-English version, no jargon.",
    "en guide för nybörjare",
    "Om {x} känns obekant, börja här – det här är versionen på klarspråk, utan fackspråk."],
  ["5 things to know",
    "We get asked about {topicLower} every week at Mosey. Here are the five answers that come up most.",
    "5 saker att veta",
    "Vi får frågor om {x} varje vecka på Mosey. Här är de fem svar som oftast kommer upp."],
  ["common mistakes to avoid",
    "Most of the trouble around {topicLower} comes down to a handful of avoidable mistakes.",
    "vanliga misstag att undvika",
    "De flesta problem kring {x} beror på en handfull misstag som går att undvika."],
  ["explained simply",
    "{topic} doesn't need to be complicated. Here's the short version.",
    "enkelt förklarat",
    "Det behöver inte vara krångligt med {x}. Här är den korta versionen."],
];

const SUMMARY_EN = " Here's what Mosey customers should keep in mind about {topicLower}.";
const SUMMARY_SV = " Här är vad Moseys kunder bör tänka på när det gäller {x}.";
const BODY: Array<[string, string]> = [
  ["At Mosey Bank, we talk to customers about {topicLower} most often when they're making a change - moving banks, hitting a milestone, or just reviewing where their money sits. The short version: understand the terms, compare what's actually on offer, and don't assume your current setup is still the best one for you.",
    "På Mosey Bank pratar vi oftast med kunder om {x} när de står inför en förändring – byter bank, når en milstolpe eller bara ser över var pengarna finns. Kortfattat: förstå villkoren, jämför vad som faktiskt erbjuds och utgå inte från att din nuvarande lösning fortfarande är den bästa för dig."],
  ["If {topicLower} applies to your situation, it's worth a 10-minute look at your account this month rather than leaving it for \"someday.\" Small adjustments now tend to compound into real savings over a year.",
    "Om {x} är aktuellt för dig är det värt att ägna tio minuter åt ditt konto den här månaden i stället för att skjuta upp det till \"någon gång\". Små justeringar nu brukar växa till verkliga besparingar under ett år."],
];

// A few seeded strings that mention a topic but aren't generated from these templates.
const ONE_OFFS: Record<string, string> = {
  "Priya helps customers get their finances in order - whether that means building an emergency fund, paying down debt, or finding the right savings product for a specific goal.":
    "Priya hjälper kunder att få ordning på ekonomin – oavsett om det handlar om att bygga upp en buffert, betala av skulder eller hitta rätt sparprodukt för ett visst mål.",
  "Saving for a wedding in 14 months without the stress": "Spara till bröllopet på 14 månader utan stress",
  "Start by getting a decision in principle online - it takes around 10 minutes and won't affect your credit score. One of our advisors will then call you to discuss your options and guide you through the full application.":
    "Börja med ett lånelöfte online – det tar cirka 10 minuter och påverkar inte din kreditvärdighet. En av våra rådgivare ringer dig sedan för att gå igenom alternativen och guida dig genom hela ansökan.",
  "Whether you're building an emergency fund, saving for a home, or making idle cash work harder, Mosey savings accounts give you competitive rates without the complexity.":
    "Oavsett om du bygger upp en buffert, sparar till en bostad eller vill få stillastående pengar att jobba hårdare ger Moseys sparkonton dig konkurrenskraftiga räntor utan krångel.",
};

function fill(template: string, topic: string, inline: string): string {
  const topicLower = topic[0].toLowerCase() + topic.slice(1);
  return template.replace(/\{topicLower\}/g, topicLower).replace(/\{topic\}/g, topic).replace(/\{x\}/g, inline);
}

function build(): Record<string, string> {
  const out: Record<string, string> = { ...ONE_OFFS };
  for (const [topic, title, inline] of TOPICS) {
    for (const [suffixEn, leadEn, suffixSv, leadSv] of ANGLES) {
      const lead = fill(leadEn, topic, inline);
      const leadSwedish = fill(leadSv, topic, inline);
      out[`${topic}: ${suffixEn}`] = `${title}: ${suffixSv}`;
      out[lead] = leadSwedish;
      out[lead + fill(SUMMARY_EN, topic, inline)] = leadSwedish + fill(SUMMARY_SV, topic, inline);
    }
    for (const [en, sv] of BODY) out[fill(en, topic, inline)] = fill(sv, topic, inline);
  }
  return out;
}

export const SV_BULK_ARTICLES: Record<string, string> = build();
