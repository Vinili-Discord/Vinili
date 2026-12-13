import type { Metadata } from "next";

export const metadata: Metadata = { title: "Shop premi · Staff", robots: { index: false } };

/** Ex /staff/pm → hub strumenti tab shop PM */
export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/staff/?tab=pm" />;
}
