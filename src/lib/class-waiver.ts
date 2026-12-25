/**
 * Free class waiver (2026-12-25, owner). Every model signs it before class — the model (18+) or a parent / legal
 * guardian (under 18). This is the owner's final waiver; change WAIVER_VERSION whenever
 * the text changes (each signed waiver keeps the version it was signed under).
 */
export const WAIVER_VERSION = "2026-12-25"; // photo/video/promotional consent is required to take part


export const WAIVER_SECTIONS = {
  service: {
    title: "Consent to hair styling services",
    text: (who: string) => `I consent to ${who} receiving hair styling services during this class, performed by a professional who is learning the technique under an educator's guidance. Products, hair and tools are provided by Nearest.`,
    box: (who: string) => `I consent to ${who} receiving hair styling services during the class.`,
  },
  participation: {
    title: "Hands-on educational environment",
    text: (who: string) => `I understand this is a hands-on class where professionals practice the look. Results may differ from a standard salon service, the class may take the full scheduled time, and ${who === "me" ? "I" : `${who}`} will be photographed and recorded before, during and after the class.`,
    box: () => "I acknowledge this is a hands-on educational class and results may differ from a standard service.",
  },
  allergies: {
    title: "Allergies and scalp sensitivities",
    text: () => "Tell us about any allergies (for example to hair products, adhesives, fibers or fragrance), scalp sensitivities, recent chemical services, or scalp conditions so the professional can avoid them.",
  },
  media: {
    title: "Photography, video and promotional media (required)",
    text: () => "This class helps professionals build their portfolios, so every model is photographed and recorded. Agreeing to all three is required to sign up — if you don't agree, you can't take part in this class.",
    photo: "I agree to photos of the finished look",
    video: "I agree to video recordings, including the model lineup",
    promo: "I agree that Nearest and the professionals may use these photos and videos in their portfolios, promotions and on social media",
  },
} as const;

/** "your child" / "me" wording for the two signers. */
export const whoFor = (signer: "self" | "guardian", first?: string | null) => (signer === "self" ? "me" : first ? first : "my child");
