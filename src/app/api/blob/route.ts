import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { actsAsStudent } from "@/lib/student-side";
import { NextResponse } from "next/server";
import { proAccess } from "@/lib/viewer";
import { getProViewer } from "@/lib/build-mode";

// Issues short-lived upload tokens so photos go straight from the phone to Blob storage.
export async function POST(request: Request) {
  const body = (await request.json()) as HandleUploadBody;
  try {
    const json = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname) => {
        const viewer = await getProViewer();
        const u = viewer?.user;
        // Owners: Learn at Nearest class videos and covers (stored private; only streamed through /api/learn/[id]).
        if (u && viewer?.admin?.role === "OWNER" && pathname.startsWith(`learn/${u.id}/`)) {
          const { LEARN_LIMITS } = await import("@/lib/learn");
          if (pathname.startsWith(`learn/${u.id}/video/`)) return { allowedContentTypes: LEARN_LIMITS.videoTypes, maximumSizeInBytes: LEARN_LIMITS.videoBytes, addRandomSuffix: true };
          if (pathname.startsWith(`learn/${u.id}/cover/`)) return { allowedContentTypes: LEARN_LIMITS.coverTypes, maximumSizeInBytes: LEARN_LIMITS.coverBytes, addRandomSuffix: true };
          throw new Error("Invalid upload.");
        }
        // Main owner: Growth Partner marketing materials (flyers, graphics, short videos) — public files partners download (2026-12-30).
        if (u && viewer?.admin?.role === "OWNER" && pathname.startsWith(`growth/${u.id}/material/`)) {
          const { isMainOwner } = await import("@/lib/admin");
          if (!(await isMainOwner(u.id))) throw new Error("Invalid upload.");
          return { allowedContentTypes: ["application/pdf", "image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "application/zip", "application/x-zip-compressed"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
        }
        // Field team (owners + their assistants): photos of marketing drop-off spots and of materials once they're up.
        if (u && (pathname.startsWith(`field/${u.id}/dropoff/`) || pathname.startsWith(`field/${u.id}/supporter/`))) { // + community supporter logos (2026-12-02)
          const { fieldActor } = await import("@/lib/team");
          if (!(await fieldActor())) throw new Error("Invalid upload.");
          return { allowedContentTypes: ["image/jpeg", "image/png", "image/webp"], maximumSizeInBytes: 15 * 1024 * 1024, addRandomSuffix: true };
        }
        // Pros upload portfolio/profile photos; students upload their appointment result photo.
        const ok = u && (((await proAccess(viewer)) && pathname.startsWith(`pros/${u.id}/`)) || ((actsAsStudent(u) || viewer?.admin?.role === "OWNER") && pathname.startsWith(`students/${u.id}/`))
          // Partner clients (customers, 2026-12-06): only their appointment check-in and result photos.
          || (u.accountType === "customer" && (pathname.startsWith(`students/${u.id}/checkin/`) || pathname.startsWith(`students/${u.id}/results/`) || pathname.startsWith(`students/${u.id}/results-video/`))));
        if (!ok) throw new Error("Invalid upload.");
        // A partner's assistant: only photos/videos for the work they manage (portfolio, looks, services, Model Calls).
        if (viewer?.assisting && !/^pros\/[0-9a-f-]{36}\/(portfolio|portfolio-video|look-photo|look-video|service|modelcalls)\//.test(pathname)) throw new Error("Invalid upload.");
        if (viewer?.admin?.role === "OWNER" && pathname.startsWith(`students/${u!.id}/class-video/`)) {
          // Owners: the free class video (Fluffy Ponytail, 2026-12-25) — shown on the class page and card.
          return { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
        }
        if (viewer?.admin?.role === "OWNER" && pathname.startsWith(`students/${u!.id}/explainer-video/`)) {
          // Owners: the supporter explainer video (shown on the supporter invitation form).
          return { allowedContentTypes: ["video/mp4", "video/quicktime", "video/webm"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`pros/${u!.id}/shop-file/`)) {
          // Partner shop digital downloads (workbooks, guides, presets…). Never shown publicly — served by /api/shop/download.
          return { allowedContentTypes: ["application/pdf", "application/zip", "application/x-zip-compressed", "application/epub+zip", "image/jpeg", "image/png", "video/mp4", "audio/mpeg", "audio/mp4"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`students/${u!.id}/results-video/`)) {
          // A client's Finish video (2026-12-14): up to 60 seconds (checked again from the file after upload).
          return { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 100 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`pros/${u!.id}/review-video/`)) {
          // Videos a pro adds to a client's review: up to 60 seconds (checked again from the file after upload).
          return { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 100 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`pros/${u!.id}/look-video/`)) {
          // 360° video of one look: up to 60 seconds (checked again from the file after upload), MP4 or iPhone MOV.
          return { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 200 * 1024 * 1024, addRandomSuffix: true };
        }
        if (pathname.startsWith(`pros/${u!.id}/portfolio-video/`)) {
          // Portfolio videos: 15 seconds max (checked again from the file after upload), MP4 or iPhone MOV.
          return { allowedContentTypes: ["video/mp4", "video/quicktime"], maximumSizeInBytes: 100 * 1024 * 1024, addRandomSuffix: true };
        }
        return {
          allowedContentTypes: ["image/jpeg", "image/png", "image/webp"],
          maximumSizeInBytes: 15 * 1024 * 1024,
          addRandomSuffix: true,
        };
      },
    });
    return NextResponse.json(json);
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 400 });
  }
}
