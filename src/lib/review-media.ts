/**
 * Photos and videos shown with a client's review — the professional's own shots from that appointment AND, since
 * 2026-12-14, the client's own photos/video from Finish when the client chose to share them.
 * Public only when the client has a visible review AND has agreed: they allowed sharing at finish, they approved when
 * Nearest asked, or (adults only) they didn't answer within review.media_auto_days days of being asked.
 * Limits are shared by the screens and the server.
 */
export const REVIEW_MEDIA_MAX = 10;         // photos + videos per review (client + professional together)
export const REVIEW_VIDEO_MAX = 3;          // videos per review
export const REVIEW_VIDEO_SECONDS = 60;
export const REVIEW_VIDEO_MB = 100;

/** The client's own Finish uploads (2026-12-14): the required photo + up to 3 more photos + 1 video. */
export const CLIENT_EXTRA_PHOTOS = 3;
export const CLIENT_VIDEOS = 1;

export type ReviewMediaItem = { id: string; kind: "image" | "video"; url: string; durationSec?: number; source?: "pro" | "client" };

/** What the public may see: the list when the client agreed, else nothing. */
export function publicReviewMedia(items: ReviewMediaItem[] | null | undefined, consent: string | null | undefined) {
  return consent === "approved" ? (items ?? []) : [];
}

export const reviewMediaFolder = (proId: string, bookingId: string, kind: "image" | "video") => `pros/${proId}/review-${kind === "video" ? "video" : "photo"}/${bookingId}/`;

/** Where a client's Finish video goes (photos stay in students/<id>/results/). */
export const clientVideoFolder = (userId: string) => `students/${userId}/results-video/`;
