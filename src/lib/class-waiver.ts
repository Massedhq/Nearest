/**
 * Free class waiver (2026-12-25, owner). Every model signs it before class — the model (18+) or a parent / legal
 * guardian (under 18). DRAFT WORDING: the owner is having a Texas attorney review it; change WAIVER_VERSION whenever
 * the text changes (each signed waiver keeps the version it was signed under).
 */
export const WAIVER_VERSION = "2026-12-25-draft";

export const WAIVER_DRAFT_NOTE = "Draft wording — to be reviewed by a Texas attorney before final use. Parental consent does not automatically waive every liability or replace licensing requirements.";

export const WAIVER_SECTIONS = {
  service: {
    title: "Consent to hair styling services",
    text: (who: string) => `I consent to ${who} receiving hair styling services during this class, performed by a professional who is learning the technique under an educator's guidance. Products, hair and tools are provided by Nearest.`,
    box: (who: string) => `I consent to ${who} receiving hair styling services during the class.`,
  },
  participation: {
    title: "Hands-on educational environment",
    text: (who: string) => `I understand this is a hands-on class where professionals practice the look. Results may differ from a standard salon service, the class may take the full scheduled time, and ${who === "me" ? "I" : `${who}`} may be photographed before and after only as chosen below.`,
    box: () => "I acknowledge this is a hands-on educational class and results may differ from a standard service.",
  },
  allergies: {
    title: "Allergies and scalp sensitivities",
    text: () => "Tell us about any allergies (for example to hair products, adhesives, fibers or fragrance), scalp sensitivities, recent chemical services, or scalp conditions so the professional can avoid them.",
  },
  media: {
    title: "Photography, video and promotional media (separate consent)",
    text: () => "This is separate from the service consent. You can say no to any of these and still attend. Finished-look photos, the model lineup and video recordings include only people who say yes.",
    photo: "Photos of the finished look",
    video: "Video recordings (including the model lineup)",
    promo: "Nearest may use these photos and videos in its promotions and on social media",
  },
} as const;

/** "your child" / "me" wording for the two signers. */
export const whoFor = (signer: "self" | "guardian", first?: string | null) => (signer === "self" ? "me" : first ? first : "my child");
