import "server-only";
import { asc, eq } from "drizzle-orm";
import { db, coCampaigns, coScripts, coScriptVersions, coImports, platformSettings } from "@/db";
import { guessMapping, commitImport } from "./import";
import { GRANTED_SHOPS, GRANTED_SHOPS_HEADERS, GRANTED_SHOPS_FILE } from "./granted-shops";
import { DEFAULT_TALKING_POINTS } from "./constants";

/**
 * The first campaign (Nearest GRANTED — independent donut shops) and its approved script, made once.
 * The script is the owner's "Donut Shop Outreach Call Script & Caller Instructions" (2026-12-15), which takes
 * precedence over the placeholder wording in the CRM spec; sections the PDF doesn't cover use the spec's wording.
 */
export const GRANTED_SCRIPT: Record<string, string> = {
  intro: `"Hi there! Is the owner or manager available? This is [Your Name] calling with Nearest about a student foot-traffic promo."

If they ask what it's about: "We're running a local student self-care and voting campaign in DFW and partnering with select independent donut shops to be a card-release stop."`,
  owner: `"Hi [Name], I'm [Your Name] on the outreach team at Nearest. We're launching a student beauty, grooming, and self-care campaign across DFW and bringing on select independent donut shops because you're open early when students and parents are already out.

Here's the gist: students can vote on affordable student services and do a Charlie and the Chocolate Factory / Willy Wonka–style hunt for 25 Golden Cards plus Black Cards across the area. Your shop just acts as a card-release spot — no cost to you, no selling for your staff, and no training needed.

We set up a small counter display and sealed cards. When an eligible student shows a green screen on their phone, your cashier just enters your 6-digit PIN and hands them a sealed card. If anyone has questions, the QR code handles everything.

Would you be open to jumping in as a participating spot?"`,
  manager: `Use the same pitch as with an owner. If the manager can say yes for the store, record them as Authorized representative. If they need the owner's OK, mark material placement as "Pending owner approval" and ask when the owner will be in.`,
  employee: `"When will be the next time the owner or manager will be in — will they be coming in any time today?"

Write down the exact day and time they give you and schedule a callback for that window.`,
  campaign: `"We're launching a student-focused community campaign and inviting independent donut shops throughout the Dallas–Fort Worth area to participate. It brings awareness to affordable beauty, grooming and wellness services for everyday needs and special occasions like prom, homecoming, graduation and picture day. Your business would simply serve as one of our participating campaign stopping locations."`,
  requirements: `"There's no cost to participate and we're not asking you to purchase or sell anything. We provide a small display that takes very little space, and you choose where it goes. Nearest handles delivery and removal of all materials. Your staff get simple instructions for releasing a card, and every other question goes to the QR code."`,
  promotion: `"With your permission, we'd love to promote your business on our website and campaign platforms so students and families can find you. It's completely complimentary and optional."

Record this answer separately from participation. Ask separately about using their logo or photos — don't assume.`,
  faq: `"What is Nearest?" / "Is this a scam / what's the catch?":
"Nearest is a student-focused booking platform at usenearest.com that helps students find affordable beauty, grooming, and self-care services while helping local spots and pros get seen. There's zero fee, zero contract lock-in, and we handle the display and pickup — you can check out usenearest.com anytime."`,
  objections: `"Send me something" / "Let me think about it":
"No problem at all — a representative will be stopping by soon and can walk you through everything in more detail if you have any questions."

Keep it brief. Don't debate on the phone — a representative explains everything in person.`,
  confirm: `If YES: "Awesome, thank you! I have your address down as [Address], and I see your hours are between [Open Time] and [Close Time]. Since you're on board, we'll be scheduling a representative to stop by your store soon with your materials, and they can explain everything in more detail if you have any additional questions."

Do not promise a specific day or time for drop-off. Confirm the address and store hours only.`,
  followup: `"Hi, this is [Your Name] with Nearest — I called earlier about the student campaign and was told [Name] would be in around now. Is [he/she] available?"`,
  closing: `If NO: "Totally understand — thanks so much for your time and have a great rest of your day!"

Otherwise: "Thank you for your time. We'd be glad to have your business on board."`,
};

export const GRANTED_INSTRUCTIONS = `Your goal on each call is to reach the owner or manager, deliver the quick pitch, get a clear answer, and log the right details so our field representative can handle the store visit.

• Keep the call moving: read the script naturally and stay brief. If a shop has detailed questions, let them know a representative will walk them through everything in person.
• Do not schedule a specific date or time: don't promise an exact day or hour for drop-off. Confirm their store address and opening hours, and let them know a representative will be stopping by soon.
• If the owner or manager is away: ask when they will be in next (and whether they'll be in later today), record that time, and schedule a callback for that window.
• Record: the outcome, the decision-maker's name and role, the best callback window, the confirmed address and store hours, and notes for the field representative (best entrance, preferred contact method, questions asked).`;

export async function ensureGranted() {
  const existing = await db.select({ id: coCampaigns.id }).from(coCampaigns).orderBy(asc(coCampaigns.createdAt)).limit(1);
  const id = existing.length ? existing[0].id : await createGranted();
  await loadGrantedShops();
  return id;
}

/** Loads the built-in donut shop directory into Nearest GRANTED once (marker in platform_settings; never re-runs). */
async function loadGrantedShops() {
  const c = await db.query.coCampaigns.findFirst({ where: eq(coCampaigns.name, "Nearest GRANTED") });
  if (!c) return;
  const claimed = await db.insert(platformSettings).values({ key: "co.granted_shops_loaded", value: { campaignId: c.id, at: new Date().toISOString() } }).onConflictDoNothing().returning({ key: platformSettings.key });
  if (!claimed.length) return;
  const [imp] = await db.insert(coImports).values({ campaignId: c.id, fileName: GRANTED_SHOPS_FILE, headers: GRANTED_SHOPS_HEADERS, rows: GRANTED_SHOPS, mapping: guessMapping(GRANTED_SHOPS_HEADERS) }).returning({ id: coImports.id });
  await commitImport(imp.id, null);
}

async function createGranted() {
  const [script] = await db.insert(coScripts).values({ title: "Donut Shop Outreach Call Script", status: "published", sections: GRANTED_SCRIPT }).returning({ id: coScripts.id });
  const [v] = await db.insert(coScriptVersions).values({ scriptId: script.id, version: 1, sections: GRANTED_SCRIPT, note: "Approved script (Donut Shop Outreach Call Script & Caller Instructions)", publishedAt: new Date() }).returning({ id: coScriptVersions.id });
  const [c] = await db.insert(coCampaigns).values({
    name: "Nearest GRANTED", subtitle: "Independent donut shop outreach",
    description: "Student-focused community campaign inviting independent donut shops across DFW to serve as card-release stopping locations.",
    objectives: "Confirm independent donut shops across the 199 DFW cities as participating campaign stopping locations, verify each address and store hours, and collect optional promotional permission.",
    instructions: GRANTED_INSTRUCTIONS,
    requirements: "No cost. Nothing to buy, sell or collect. A small counter display and sealed cards; staff enter the store's 6-digit PIN when an eligible student shows a green screen, then hand over a sealed card. Nearest delivers and removes all materials.",
    talkingPoints: DEFAULT_TALKING_POINTS, status: "draft", scriptId: script.id,
  }).returning({ id: coCampaigns.id });
  await db.update(coScripts).set({ campaignId: c.id, publishedVersionId: v.id }).where(eq(coScripts.id, script.id));
  return c.id;
}
