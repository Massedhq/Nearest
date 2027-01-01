/**
 * Nearest brand assets (2027-01-01, owner spec "Nearest Homepage — Brand Identity"). Use these everywhere — onboarding,
 * ads, dashboards, promotions — instead of copies. Never recreate or replace the logo or the approved photography without
 * the owner's written OK. Details: docs/BRAND.md.
 */
export const BRAND = {
  logo: {
    pearl: "/brand/nearest-wordmark-pearl.png", // original wordmark, pearl on transparent — for dark backgrounds (902×509)
    dark: "/brand/nearest-wordmark-dark.png", // original wordmark for light backgrounds
    full: "/brand/nearest-wordmark.png", // original wordmark on black (1200×800)
    monogram: "/brand/nearest-monogram.png",
    monogramDark: "/brand/nearest-monogram-dark.png",
  },
  photo: {
    // The six Nearest representatives (approved homepage photography). Same people, same order, never regenerated.
    six: { src: "/brand/photo/nearest-six.webp", width: 1000, height: 398 },
  },
  color: { black: "#050505", pearl: "#F4EADB", cream: "#EFE4D2", creamDeep: "#EBDAC3", emerald: "#0E5A3C", line: "#D9CFC0" },
  type: { display: "Bodoni Moda (italic for headlines)", body: "Manrope" },
  icons: "Simple line icons, stroke 1.6, never emoji (src/components/Icon.tsx)",
} as const;
