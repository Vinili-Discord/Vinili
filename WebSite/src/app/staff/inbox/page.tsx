import type { Metadata } from "next";

export const metadata: Metadata = { title: "Notifiche staff", robots: { index: false } };

/** Ex inbox → hub tab notifiche (che apre /notifications/?view=staff) */
export default function Page() {
  return <meta httpEquiv="refresh" content="0; url=/staff/?tab=notifiche" />;
}
