"use client";
import { useEffect } from "react";

/** Home page analytics beacon: one visit per page load and the door picked (links to /browse?who=student|public|pro). */
export function HomeTracker() {
  useEffect(() => {
    const send = (data: object) => {
      const body = JSON.stringify(data);
      if (navigator.sendBeacon) navigator.sendBeacon("/api/home-event", new Blob([body], { type: "application/json" }));
      else fetch("/api/home-event", { method: "POST", body, headers: { "content-type": "application/json" }, keepalive: true }).catch(() => {});
    };
    send({ kind: "visit" });
    const onClick = (e: MouseEvent) => {
      const a = (e.target as HTMLElement | null)?.closest("a");
      const href = a?.getAttribute("href") ?? "";
      const m = href.includes("from=") ? null : href.match(/^\/browse\?who=(student|public|pro)/); // bottom-bar links aren't door picks
      if (m) send({ kind: "pick", door: m[1] });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);
  return null;
}
