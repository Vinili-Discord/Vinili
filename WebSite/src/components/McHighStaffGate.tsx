"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Loader2, ShieldAlert } from "lucide-react";
import { AuthGateCard } from "@/components/AuthGateCard";
import { useAuth } from "@/lib/auth";
import { pressStart2p, silkscreen, vt323 } from "@/lib/fonts";
import { retainMcPage } from "@/lib/mc-page-active";
import { loadStaffAccess } from "@/lib/staff";
import { cn } from "@/lib/cn";

const stoneBg =
  "repeating-linear-gradient(0deg, rgba(255,255,255,0.03) 0 8px, transparent 8px 16px), repeating-linear-gradient(90deg, rgba(0,0,0,0.12) 0 8px, transparent 8px 16px), linear-gradient(180deg, #3a3a3a 0%, #2a2a2a 40%, #1c1c1c 100%)";

const mcFonts = `${pressStart2p.variable} ${vt323.variable} ${silkscreen.variable}`;

function McSkyBg() {
  return (
    <div className="pointer-events-none absolute inset-0 -z-10">
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(70% 55% at 50% 22%, rgba(98,196,58,0.28), transparent 58%), radial-gradient(50% 40% at 80% 70%, rgba(85,255,255,0.14), transparent 55%), radial-gradient(45% 35% at 15% 75%, rgba(255,216,61,0.12), transparent 50%), linear-gradient(180deg, #1a3a6e 0%, #1a3d18 38%, #2a180c 72%, #12081a 100%)",
        }}
      />
      <div
        className="absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "32px 32px",
        }}
        aria-hidden
      />
      <div className="absolute inset-x-0 bottom-0 h-32 bg-gradient-to-t from-espresso to-transparent" aria-hidden />
    </div>
  );
}

function StonePanel({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={cn("overflow-hidden border-4 border-[#1a1a1a]", className)}
      style={{
        background: stoneBg,
        boxShadow: "inset 3px 3px 0 rgba(255,255,255,0.08), inset -3px -3px 0 rgba(0,0,0,0.5)",
      }}
    >
      {children}
    </div>
  );
}

type Props = {
  children: ReactNode;
  /** Es. “Il pannello sanzioni Minecraft è in preview per l’high staff.” */
  deniedText: string;
  loginText?: string;
};

/** Preview sezioni MC: solo high staff (rispetta anche “vedi come”). */
export function McHighStaffGate({
  children,
  deniedText,
  loginText = "Accedi con Discord per continuare.",
}: Props) {
  const { ready, token } = useAuth();
  const [state, setState] = useState<"checking" | "open" | "denied" | "login" | "offline">("checking");

  /* Qualsiasi gate MC montato → jukebox pixel + OST + no Vinny (anche su www/play). */
  useEffect(() => retainMcPage(), []);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    void (async () => {
      if (!token) {
        if (alive) setState("login");
        return;
      }
      const r = await loadStaffAccess(token);
      if (!alive) return;
      if (!r.ok) {
        setState("offline");
        return;
      }
      setState(r.data.isHighStaff ? "open" : "denied");
    })();
    return () => {
      alive = false;
    };
  }, [ready, token]);

  if (!ready || state === "checking") {
    return (
      <div className={`mc-store relative isolate flex min-h-[50vh] items-center justify-center ${mcFonts}`}>
        <McSkyBg />
        <Loader2 className="size-8 animate-spin text-[var(--mc-gold)]" />
      </div>
    );
  }

  if (state === "login") {
    return (
      <div className={`mc-store relative isolate ${mcFonts}`}>
        <McSkyBg />
        <div className="mx-auto max-w-xl px-4 py-24">
          <StonePanel className="p-6 sm:p-8">
            <AuthGateCard title="Accedi per continuare" text={loginText} />
          </StonePanel>
        </div>
      </div>
    );
  }

  if (state === "offline") {
    return (
      <div className={`mc-store relative isolate ${mcFonts}`}>
        <McSkyBg />
        <div className="mx-auto max-w-xl px-4 py-24 text-center">
          <StonePanel className="p-8">
            <p className="mc-title text-sm text-[var(--mc-gold)]">Servizi non raggiungibili</p>
            <p className="mc-ui mt-3 text-lg text-[#b8ffe0]">Non riesco a verificare l’accesso high staff. Riprova tra poco.</p>
            <button
              type="button"
              className="mc-label mc-btn-grass mt-6 inline-flex border-4 border-[#1a1a1a] px-5 py-3 text-[0.62rem]"
              onClick={() => window.location.reload()}
            >
              Riprova
            </button>
          </StonePanel>
        </div>
      </div>
    );
  }

  if (state === "denied") {
    return (
      <div className={`mc-store relative isolate ${mcFonts}`}>
        <McSkyBg />
        <div className="mx-auto max-w-xl px-4 py-24 text-center">
          <StonePanel className="p-8">
            <ShieldAlert className="mx-auto size-10 text-[var(--mc-gold)]" />
            <p className="mc-title mt-4 text-sm text-[var(--mc-gold)]">Solo high staff</p>
            <p className="mc-ui mt-3 text-lg text-[#b8ffe0]">{deniedText}</p>
          </StonePanel>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
