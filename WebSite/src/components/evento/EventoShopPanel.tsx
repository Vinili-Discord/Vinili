"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence } from "motion/react";
import { attackEventoFaction, buyEventoUnit, fetchEventoShop } from "@/lib/evento-api";
import { notifyEventoFactionSync, useEventoFactionSync } from "@/lib/evento-faction-sync";
import { useAuth } from "@/lib/auth";
import { showToast } from "@/components/ui/toast";
import { EventoBtn, EventoKicker, EventoPanel } from "@/components/evento/EventoUi";
import { EventoBattleFx, type BattleFxData } from "@/components/evento/EventoBattleFx";
import { EventoCreditsIcon } from "@/components/evento/EventoCreditsIcon";
import { EventoTroopIcon } from "@/components/evento/EventoTroopIcon";
import {
  EventoWarDeployModal,
  type WarDeployUnit,
} from "@/components/evento/EventoWarDeployModal";
import { cn } from "@/lib/cn";

type Unit = { id: string; label: string; cost: number; power: number; tier: number };

/** Shop + attacco/difesa: gated dal rango fazione (permessi buy/war). */
export function EventoShopPanel({
  embedded = false,
  className,
  refreshKey = 0,
}: {
  embedded?: boolean;
  className?: string;
  /** Incrementa dopo promote/demote per ricalcolare i permessi subito. */
  refreshKey?: number;
}) {
  const { token, ready, login } = useAuth();
  const [units, setUnits] = useState<Unit[]>([]);
  const [army, setArmy] = useState<Record<string, number>>({});
  const [buyEnabled, setBuyEnabled] = useState(false);
  const [attackEnabled, setAttackEnabled] = useState(false);
  const [canBuyTroops, setCanBuyTroops] = useState(false);
  const [canWar, setCanWar] = useState(false);
  const [hourActed, setHourActed] = useState(false);
  const [hourStance, setHourStance] = useState<"attack" | "defend" | null>(null);
  const [pendingStance, setPendingStance] = useState(false);
  const [stanceUnits, setStanceUnits] = useState<Record<string, number>>({});
  const [deployModalKey, setDeployModalKey] = useState(0);
  const [credits, setCredits] = useState(0);
  const [bactaQty, setBactaQty] = useState(0);
  const [factionId, setFactionId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [battle, setBattle] = useState<BattleFxData | null>(null);
  const [warMode, setWarMode] = useState<"attack" | "defend" | null>(null);
  const [warViewOnly, setWarViewOnly] = useState(false);

  const reload = useCallback(async (opts?: { soft?: boolean }) => {
    if (!ready) return;
    if (!opts?.soft) setLoading(true);
    const st = await fetchEventoShop(token);
    if (!opts?.soft) setLoading(false);
    if (!st?.ok) return;
    setUnits(st.shop?.units || []);
    setBuyEnabled(Boolean(st.buyEnabled));
    setCanBuyTroops(Boolean(st.canBuyTroops ?? st.buyEnabled));
    setCanWar(Boolean(st.canWar));
    const acted = Boolean(st.hourActed || st.stance);
    const pending = Boolean(st.pendingStance);
    setHourActed(acted);
    setPendingStance(pending);
    setHourStance(st.stance === "attack" || st.stance === "defend" ? st.stance : null);
    setStanceUnits(
      st.stanceUnits && typeof st.stanceUnits === "object" ? { ...st.stanceUnits } : {},
    );
    setAttackEnabled(Boolean(st.attackEnabled));
    /* Shop paga dalla banca fazione, non dai crediti personali. */
    setCredits(Math.max(0, Math.floor(Number(st.bankCredits) || 0)));
    const hangar =
      st.hangarUnits && typeof st.hangarUnits === "object"
        ? st.hangarUnits
        : st.wallet?.army && typeof st.wallet.army === "object"
          ? st.wallet.army
          : {};
    setArmy({ ...hangar });
    const bQty = Math.max(0, Math.floor(Number(st.wallet?.items?.bacta) || 0));
    setBactaQty(bQty);
    setFactionId(st.wallet?.factionId || null);
  }, [ready, token]);

  const softReload = useCallback(() => {
    void reload({ soft: true });
  }, [reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  useEffect(() => {
    if (refreshKey > 0) softReload();
  }, [refreshKey, softReload]);

  /* Promote/demote (anche da altro tab) + poll: shop appare/scompare col rango. */
  /* Live economy + backup lento per caveau/guerre non riflesse nel solo wallet.
     Non pollare mentre si sta modificando lo schieramento: il refresh riscrive hangar/stance. */
  useEventoFactionSync(softReload, { pollMs: 8_000, enabled: !warMode || warViewOnly });

  const deployUnits: WarDeployUnit[] = useMemo(() => {
    const byId = new Map(units.map((u) => [u.id, u]));
    const ids = new Set<string>([
      ...units.map((u) => u.id),
      ...Object.keys(army || {}),
      ...Object.keys(stanceUnits || {}),
    ]);
    const rows: WarDeployUnit[] = [];
    for (const id of ids) {
      const hangar = Math.max(0, Math.floor(Number(army?.[id]) || 0));
      const out = pendingStance ? Math.max(0, Math.floor(Number(stanceUnits[id]) || 0)) : 0;
      const available = hangar + out;
      if (available < 1) continue;
      const cat = byId.get(id);
      rows.push({
        id,
        label: cat?.label || id.replace(/_/g, " "),
        power: Math.max(0, Math.floor(Number(cat?.power) || 0)),
        available,
        hangar,
        deployed: out,
      });
    }
    rows.sort((a, b) => {
      const aOut = (a.deployed || 0) > 0 ? 1 : 0;
      const bOut = (b.deployed || 0) > 0 ? 1 : 0;
      if (aOut !== bOut) return bOut - aOut;
      return b.power - a.power || a.label.localeCompare(b.label, "it");
    });
    return rows;
  }, [army, units, stanceUnits, pendingStance]);

  async function buy(unitId: string) {
    if (!token || busy || !buyEnabled) return;
    setBusy(true);
    const out = await buyEventoUnit(token, unitId, 1);
    setBusy(false);
    if (!out?.ok) {
      showToast(out?.message || "Acquisto fallito.", true);
      return;
    }
    showToast("Unità acquistata dalla banca fazione.");
    void reload({ soft: true });
    notifyEventoFactionSync("shop_buy");
  }

  function openWar(mode: "attack" | "defend") {
    if (!token || busy) return;
    if (pendingStance && hourStance && mode !== hourStance) {
      showToast(
        hourStance === "attack"
          ? "Hai già dichiarato attacco: modifica solo le truppe schierate."
          : "Hai già dichiarato difesa: modifica solo le truppe schierate.",
        true,
      );
      return;
    }
    if (!attackEnabled) {
      if (hourActed && !pendingStance) showToast("La fazione ha già scelto per quest'ora.", true);
      return;
    }
    if (!deployUnits.length) {
      showToast("Hangar vuoto: non ci sono truppe da schierare.", true);
      return;
    }
    setWarViewOnly(false);
    setDeployModalKey((k) => k + 1);
    setWarMode(mode);
  }

  function openDeployEditor() {
    if (!hourStance || !pendingStance) return;
    openWar(hourStance);
  }

  function openDeployView() {
    if (!hourStance || !pendingStance) return;
    setWarViewOnly(true);
    setDeployModalKey((k) => k + 1);
    setWarMode(hourStance);
  }

  useEffect(() => {
    if (hourActed && !pendingStance && warMode && !busy) setWarMode(null);
  }, [hourActed, pendingStance, warMode, busy]);

  async function confirmWar(payload: { deploy: Record<string, number>; useBacta: boolean }) {
    if (!token || busy || !warMode) return;
    if (hourActed && !pendingStance) return;
    const defend = warMode === "defend";
    setBusy(true);
    const out = await attackEventoFaction(token, {
      defend,
      useBacta: !defend && payload.useBacta,
      deploy: payload.deploy,
    });
    setBusy(false);
    if (!out?.ok) {
      showToast(out?.message || "Azione non riuscita.", true);
      if (out?.error === "cooldown" || out?.error === "stance_locked" || out?.error === "bacta_locked") {
        if (out?.error === "cooldown") setHourActed(true);
        setWarMode(null);
        void reload({ soft: true });
      }
      return;
    }
    setHourActed(true);
    setHourStance(defend ? "defend" : "attack");
    setPendingStance(Boolean(out.pending));
    setAttackEnabled(Boolean(out.pending));
    setWarMode(null);
    const healed =
      out.bactaUsed && out.bactaHealed && typeof out.bactaHealed === "object" ? out.bactaHealed : null;
    const healedN = healed
      ? Object.values(healed).reduce((a, n) => a + Math.max(0, Math.floor(Number(n) || 0)), 0)
      : 0;
    const bactaBit =
      out.bactaUsed && healedN > 0
        ? ` Bacta: +${healedN.toLocaleString("it-IT")} truppe recuperate.`
        : out.bactaUsed
          ? " Bacta iniettato."
          : "";
    if (out.pending) {
      const short = out.updated
        ? "Schieramento aggiornato."
        : defend
          ? "Difesa dichiarata."
          : "Attacco dichiarato.";
      showToast(bactaBit ? `${short} Bacta usato.` : short);
      void reload({ soft: true });
      notifyEventoFactionSync(out.bactaUsed ? "war_bacta" : "war_pending");
      return;
    }
    setBattle({
      defend,
      ok: true,
      message: out?.message,
      winner: out?.winner,
      attackPower: out?.attackPower ?? out?.deployPower,
      defendPower: out?.defendPower,
    });
    if (bactaBit) showToast(bactaBit.trim());
    void reload({ soft: true });
    notifyEventoFactionSync(out.bactaUsed ? "war_bacta" : "war_resolved");
  }

  if (loading && !battle) {
    return embedded ? <div className="h-40 animate-pulse rounded-3xl bg-crema/8" /> : null;
  }
  if (!token) {
    if (embedded) return null;
    return (
      <div className="mx-auto mb-10 max-w-4xl px-6 text-center">
        <button
          type="button"
          onClick={login}
          className="text-sm text-cyan-300 underline underline-offset-2 hover:text-cyan-100"
        >
          Accedi per lo shop fazioni
        </button>
      </div>
    );
  }

  const showShop = canBuyTroops;
  const showWar = canWar;

  const canViewDeploy = Boolean(pendingStance && hourStance);
  if (!showShop && !showWar && !canViewDeploy) {
    return (
      <div className={cn(embedded ? "" : "mx-auto mb-12 max-w-4xl px-6", className)}>
        <EventoPanel glow="none">
          <EventoKicker>Comando militare</EventoKicker>
          <p className="mt-2 text-sm text-crema/60">
            Il tuo rango non può acquistare truppe né dichiarare guerra. Chiedi una promozione al rango massimo della
            fazione.
          </p>
        </EventoPanel>
      </div>
    );
  }

  return (
    <div className={cn(embedded ? "" : "mx-auto mb-12 max-w-4xl px-6", className)}>
      <EventoPanel glow="gold">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
          <div>
            <EventoKicker>Comando militare</EventoKicker>
            <p className="mt-1 flex items-center gap-2 font-sans text-2xl font-semibold tracking-tight text-crema">
              <EventoCreditsIcon size="md" className="shrink-0" />
              <span className="tabular-nums">{credits.toLocaleString("it-IT")}</span>
              <span className="text-base text-crema/55">crediti banca fazione</span>
            </p>
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            {showWar && !pendingStance && !hourActed ? (
              <>
                <EventoBtn variant="danger" disabled={!attackEnabled || busy} onClick={() => openWar("attack")}>
                  Attacca
                </EventoBtn>
                <EventoBtn variant="blue" disabled={!attackEnabled || busy} onClick={() => openWar("defend")}>
                  Difendi
                </EventoBtn>
              </>
            ) : null}
            {pendingStance && hourStance && showWar ? (
              <EventoBtn
                variant={hourStance === "attack" ? "danger" : "blue"}
                disabled={busy}
                onClick={() => openDeployEditor()}
              >
                Modifica
              </EventoBtn>
            ) : null}
            {pendingStance && hourStance && !showWar ? (
              <EventoBtn
                variant={hourStance === "attack" ? "danger" : "blue"}
                disabled={busy}
                onClick={() => openDeployView()}
              >
                Guarda schieramento
              </EventoBtn>
            ) : null}
          </div>
        </div>

        {showShop ? (
          <>
            <ul className="grid gap-2.5 sm:grid-cols-2">
              {units.map((u) => (
                <li
                  key={u.id}
                  className="flex items-center justify-between gap-3 rounded-xl bg-black/40 px-3.5 py-3 ring-1 ring-cyan-300/15"
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <EventoTroopIcon
                      unitId={u.id}
                      factionId={factionId}
                      size="sm"
                      alt={u.label}
                      className="shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-crema">{u.label}</p>
                      <p className="flex flex-wrap items-center gap-1 text-xs text-crema/45">
                        <span>
                          Tier {u.tier} · potenza {u.power} ·
                        </span>
                        <EventoCreditsIcon size="xs" className="opacity-90" />
                        <span className="tabular-nums">{u.cost.toLocaleString("it-IT")}</span>
                      </p>
                    </div>
                  </div>
                  <EventoBtn
                    className="!px-3 !py-1.5 !text-xs"
                    disabled={!buyEnabled || busy || credits < u.cost}
                    onClick={() => void buy(u.id)}
                  >
                    Compra
                  </EventoBtn>
                </li>
              ))}
            </ul>
            {!buyEnabled ? (
              <p className="mt-3 text-xs text-crema/45">Acquisti disponibili quando l&apos;economia è attiva.</p>
            ) : null}
          </>
        ) : (
          <p className="text-sm text-crema/55">Il tuo rango non può acquistare truppe.</p>
        )}
      </EventoPanel>

      <AnimatePresence>
        {warMode ? (
          <EventoWarDeployModal
            key={`${warMode}-${deployModalKey}`}
            mode={warMode}
            units={deployUnits}
            bactaQty={bactaQty}
            factionId={factionId}
            busy={busy}
            updating={pendingStance && !warViewOnly}
            readonly={warViewOnly}
            initialDeploy={pendingStance ? stanceUnits : undefined}
            onClose={() => {
              if (!busy) setWarMode(null);
            }}
            onConfirm={(payload) => void confirmWar(payload)}
          />
        ) : null}
        {battle ? <EventoBattleFx data={battle} onClose={() => setBattle(null)} /> : null}
      </AnimatePresence>
    </div>
  );
}
