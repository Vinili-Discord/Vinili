import type { Metadata } from "next";

export const metadata: Metadata = { title: "Vantaggi Premium · Dashboard", robots: { index: false } };

export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/dashboard/premium/?tab=vantaggi" />;
}
