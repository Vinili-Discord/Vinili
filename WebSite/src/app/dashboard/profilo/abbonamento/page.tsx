import type { Metadata } from "next";

export const metadata: Metadata = { title: "Abbonamento · Dashboard", robots: { index: false } };

export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/dashboard/premium/?tab=abbonamento" />;
}