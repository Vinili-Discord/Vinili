import type { Metadata } from "next";

export const metadata: Metadata = { title: "Punti tolti · Staff", robots: { index: false } };

/** Ex /staff/punti-tolti → hub strumenti */
export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/staff/?tab=punti-tolti" />;
}
