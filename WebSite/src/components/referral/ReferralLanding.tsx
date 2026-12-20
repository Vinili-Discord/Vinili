"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Heart, Link2, Ticket } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { page } from "@/lib/site";
import { applyReferralFromCode, type ReferralStaff } from "@/lib/staffReferral";
import { Avatar } from "@/components/Avatar";
import { SmartLink } from "@/components/SmartLink";

function readCodeFromLocation(): { code: string; to: string } {
  if (typeof window === "undefined") return { code: "", to: "" };
  const q = new URLSearchParams(window.location.search);
  let code = String(q.get("c") || q.get("code") || q.get("ref") || "").trim();
  /* supporto path /r/CODICE/ se un giorno c’è rewrite */
  if (!code) {
    const parts = window.location.pathname.split("/").filter(Boolean);
    const i = parts.indexOf("r");
    if (i >= 0 && parts[i + 1] && !["index"].includes(parts[i + 1])) code = parts[i + 1];
  }
  const to = String(q.get("to") || "").trim().toLowerCase();
  return { code, to };
}

/** Landing /r/?c=CODICE[&to=donazioni|sponsor]: cookie + bind + redirect. */
export function ReferralLanding() {
  const { token, ready, login } = useAuth();
  const router = useRouter();
  const [err, setErr] = useState("");
  const [staff, setStaff] = useState<ReferralStaff | null>(null);
  const [code, setCode] = useState("");
  const [to, setTo] = useState("");

  useEffect(() => {
    if (!ready) return;
    const { code: c, to: dest } = readCodeFromLocation();
    setCode(c);
    setTo(dest);
    if (!c) {
      setErr("Link referral incompleto.");
      return;
    }
    let alive = true;
    void (async () => {
      const r = await applyReferralFromCode(c, token);
      if (!alive) return;
      if (!r.ok) {
        setErr(r.message || "Link non valido.");
        return;
      }
      if ("staff" in r && r.staff) setStaff(r.staff);
      const target =
        dest === "sponsor" ? page("/sponsor/") : dest === "donazioni" ? page("/donazioni/") : "";
      if (target) {
        router.replace(`${target}${target.includes("?") ? "&" : "?"}ref=${encodeURIComponent(c)}`);
      }
    })();
    return () => {
      alive = false;
    };
  }, [ready, token, router]);

  if (err) {
    return (
      <section className="mx-auto max-w-lg px-6 py-24 text-center">
        <Link2 className="mx-auto size-10 text-sand/40" />
        <p className="mt-4 font-display text-3xl text-crema/90">Referral</p>
        <p className="mt-2 text-ember">{err}</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <SmartLink href={page("/donazioni/")} className="rounded-full bg-crema/10 px-4 py-2 text-sm font-semibold text-crema">
            Negozio
          </SmartLink>
          <SmartLink href={page("/sponsor/")} className="rounded-full bg-crema/10 px-4 py-2 text-sm font-semibold text-crema">
            Sponsor
          </SmartLink>
        </div>
      </section>
    );
  }

  if (!staff && code) {
    return (
      <section className="mx-auto max-w-lg px-6 py-24 text-center" aria-busy="true">
        <p className="font-display text-3xl text-crema/80">Referral</p>
        <p className="mt-3 text-crema/50">Collegamento in corso…</p>
      </section>
    );
  }

  return (
    <section className="mx-auto max-w-lg px-6 py-20 text-center">
      {staff ? (
        <div className="mx-auto mb-6 flex justify-center">
          <Avatar src={staff.avatarUrl} name={staff.displayName} className="size-16 rounded-full" userId={staff.userId} />
        </div>
      ) : null}
      <p className="font-display text-3xl text-crema">Grazie!</p>
      <p className="mt-2 text-crema/65">
        {staff ? (
          <>
            Stai supportando Vinili tramite <strong className="text-crema">{staff.displayName}</strong>.
          </>
        ) : (
          "Scegli dove continuare."
        )}
      </p>
      {!token ? (
        <button type="button" onClick={login} className="mt-4 text-sm font-semibold text-ember underline-offset-2 hover:underline">
          Accedi con Discord per collegare il referral al tuo account
        </button>
      ) : null}
      <div className="mt-8 flex flex-wrap justify-center gap-3">
        <SmartLink
          href={`${page("/donazioni/")}${code ? `?ref=${encodeURIComponent(code)}` : ""}`}
          className="inline-flex items-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-5 py-2.5 font-semibold text-ink"
        >
          <Heart className="size-4" /> Negozio
        </SmartLink>
        <SmartLink
          href={`${page("/sponsor/")}${code ? `?ref=${encodeURIComponent(code)}` : ""}`}
          className="inline-flex items-center gap-2 rounded-full bg-crema/10 px-5 py-2.5 font-semibold text-crema ring-1 ring-sand/25"
        >
          <Ticket className="size-4" /> Sponsor
        </SmartLink>
      </div>
      {to ? <p className="mt-4 text-xs text-crema/40">Reindirizzamento…</p> : null}
    </section>
  );
}
