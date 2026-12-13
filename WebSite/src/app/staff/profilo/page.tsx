import type { Metadata } from "next";

export const metadata: Metadata = { title: "Profilo staff", robots: { index: false } };

/** Ex /staff/profilo → hub strumenti */
export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/staff/?tab=profilo" />;
}
