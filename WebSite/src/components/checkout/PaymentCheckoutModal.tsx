"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "motion/react";
import { ArrowLeft, ArrowRight, BellRing, Check, Clapperboard, ExternalLink, Gift, Hash, Heart, ImagePlus, Link2, Loader2, Megaphone, Newspaper, PartyPopper, Receipt, Send, Sparkles, Tag, UserPlus, X } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { applyReferralFromCode } from "@/lib/staffReferral";
import { useActiveReferral } from "@/lib/useActiveReferral";
import { buildPayPalMeUrl, formatEuroIt, PAYPAL_ME_BASE } from "@/lib/paypalCheckout";
import { MAX_IMAGE_BYTES, MAX_IMAGES, createTicket, enablePush, loadMeta, pushIsOn } from "@/lib/tickets";
import { createShopOrder, loadShopOrder, markShopOrderOpened, searchShopMembers, type ShopGiftBlocked, type ShopGiftUser, type ShopOrder } from "@/lib/shopOrder";
import { previewGiftcards } from "@/lib/mcGiftcards";
import { giftRequiredForTier, useSupporterShopInfo } from "@/lib/supporter-discount";
import { imageToDataUrl } from "@/lib/feedback";
import { page } from "@/lib/site";
import { useBodyScrollLock } from "@/lib/use-body-scroll-lock";
import { DateTimeField, toLocalDateTime, turnstileGate } from "@/components/ui";
import { Avatar } from "@/components/Avatar";
import { cn } from "@/lib/cn";

export type PaymentCheckoutKind = "donazione" | "sponsor" | "giftcard" | "mc_pack";

export type SponsorChoice = {
  product: "channel" | "blog" | "website" | "events";
  /** null = permanente */
  durationDays: number | null;
  /** solo passaggi: null = evento stagionale */
  eventsCount: number | null;
  extraEveryone: number;
  newUserPing: boolean;
};

export type PaymentCheckoutPayload = {
  kind: PaymentCheckoutKind;
  /** es. VIP / Sponsor canale 7 giorni / Giftcard €25 */
  label: string;
  amountEuro: number;
  /** donator | vip | vipPlus | gift-25 | keys-i — pack id */
  tier?: string | null;
  /** solo sponsor: cosa ha scelto nel preventivo */
  sponsor?: SponsorChoice | null;
};

type Step = "ad" | "pay" | "proof" | "done";

const MAX_TEXT = 1500;
/** Il pop-up sul sito vuole una descrizione corta. */
const WEBSITE_TEXT_MAX = 200;
const EMOJIS = ["🤝", "🎮", "🎵", "🎨", "🌸", "🔥", "⭐", "💬", "🎬", "📚"];

/** Stesso nome che userà il bot: ༄emoji︲nome᲼server */
function channelNameFor(emoji: string, title: string) {
  const words = title.replace(/[#@:`]/g, "").trim().split(/\s+/).filter(Boolean);
  return `༄${emoji || "🤝"}︲${words.join("᲼") || "nome᲼server"}`.toLowerCase();
}

/** Dal campo data (ora locale) a un istante preciso, così sul server non slitta il fuso. */
function localToIso(v: string) {
  if (!v) return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
const POLL_MS = 4000;

function sanitizeRef(raw: string) {
  return String(raw || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, "")
    .slice(0, 32);
}

function cleanInvite(raw: string) {
  const u = raw.trim();
  if (!u) return "";
  if (/^(discord\.gg|discord\.com\/invite)\//i.test(u)) return `https://${u}`;
  return u;
}

const readRaw = (f: File) =>
  new Promise<string>((ok, ko) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result));
    r.onerror = ko;
    r.readAsDataURL(f);
  });

async function fileToData(f: File) {
  return f.type === "image/gif" && f.size <= MAX_IMAGE_BYTES ? readRaw(f) : imageToDataUrl(f);
}

/** Messaggio del ticket quando si manda lo screen a mano. */
function ticketBody(
  p: PaymentCheckoutPayload,
  amount: number,
  refCode: string,
  ad: { title: string; text: string; invite: string },
  gift?: ShopGiftUser | null,
) {
  const kindLabel =
    p.kind === "sponsor" ? "Sponsor" : p.kind === "giftcard" ? "Giftcard" : p.kind === "mc_pack" ? "Store MC" : "Donazione";
  const lines = [
    `**${kindLabel} · ${p.label}**`,
    amount > 0 ? `Importo pagato: **${formatEuroIt(amount)}** (PayPal, Amici e famiglia)` : `Pagato con giftcard (residuo €0).`,
    refCode ? `Codice staff: \`${refCode}\`` : "",
    gift?.id ? `Regalo per: **${gift.name}** (\`${gift.id}\`)` : "",
    "",
    amount > 0 ? "In allegato lo screen del pagamento." : "Nessuno screen: ordine coperto da giftcard.",
  ];
  if (p.kind === "sponsor") {
    lines.push("", `**Il mio annuncio**`, `Nome: ${ad.title || "—"}`);
    if (ad.invite) lines.push(`Link: ${ad.invite}`);
    if (ad.text) lines.push("", ad.text);
  }
  return lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n").slice(0, 1990);
}

/** Pagamento: (annuncio) → paga su PayPal → il bot lo riconosce da solo dall'email → fatto. */
export function PaymentCheckoutModal({ open, onClose, payload }: { open: boolean; onClose: () => void; payload: PaymentCheckoutPayload | null }) {
  const { token, ready, login } = useAuth();
  const { code: activeRef } = useActiveReferral();
  const { ownedTier } = useSupporterShopInfo();
  const isSponsor = payload?.kind === "sponsor";
  const isDonation = payload?.kind === "donazione";
  const isStore = payload?.kind === "giftcard" || payload?.kind === "mc_pack";
  const giftRequired = Boolean(isDonation && giftRequiredForTier(ownedTier, payload?.tier));
  const [step, setStep] = useState<Step>("pay");
  const [order, setOrder] = useState<ShopOrder | null>(null);
  const [creating, setCreating] = useState(false);
  const [paypalOpened, setPaypalOpened] = useState(false);
  const [refOpen, setRefOpen] = useState(false);
  const [refInput, setRefInput] = useState("");
  const [proofs, setProofs] = useState<string[]>([]);
  const [emoji, setEmoji] = useState("🤝");
  const [pingTimes, setPingTimes] = useState<string[]>([""]);
  const [adTitle, setAdTitle] = useState("");
  const [adText, setAdText] = useState("");
  const [adInvite, setAdInvite] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [pushOk, setPushOk] = useState<boolean | null>(null);
  const [giftOpen, setGiftOpen] = useState(false);
  const [gift, setGift] = useState<ShopGiftUser | null>(null);
  const [giftQ, setGiftQ] = useState("");
  const [giftHits, setGiftHits] = useState<ShopGiftUser[]>([]);
  const [giftBlocked, setGiftBlocked] = useState<ShopGiftBlocked[]>([]);
  const [giftSearching, setGiftSearching] = useState(false);
  const [refMsg, setRefMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [refBusy, setRefBusy] = useState(false);
  const [cardCodes, setCardCodes] = useState<string[]>([]);
  const [cardDraft, setCardDraft] = useState("");
  const [cardCredit, setCardCredit] = useState(0);
  const [cardBusy, setCardBusy] = useState(false);
  const proofRef = useRef<HTMLInputElement>(null);
  useBodyScrollLock(open);

  useEffect(() => {
    if (!open || !payload) return;
    setStep(payload.kind === "sponsor" ? "ad" : "pay");
    setOrder(null);
    setPaypalOpened(false);
    setRefInput(activeRef || "");
    setRefOpen(Boolean(activeRef));
    setRefMsg(activeRef ? { ok: true, text: `Codice «${activeRef}» già pronto: verrà collegato all’ordine.` } : null);
    setProofs([]);
    setPingTimes(Array.from({ length: 1 + (Number(payload.sponsor?.extraEveryone) || 0) }, () => ""));
    setErr("");
    setBusy(false);
    setGift(null);
    setGiftQ("");
    setGiftHits([]);
    setGiftBlocked([]);
    setGiftOpen(giftRequiredForTier(ownedTier, payload.tier) && payload.kind === "donazione");
    setCardCodes([]);
    setCardDraft("");
    setCardCredit(0);
  }, [open, payload?.label, payload?.amountEuro, payload?.kind, payload?.tier, payload?.sponsor?.extraEveryone, activeRef, ownedTier]);

  useEffect(() => {
    if (!open || !ready || !token) {
      setPushOk(null);
      return;
    }
    let alive = true;
    pushIsOn()
      .then((on) => alive && setPushOk(on))
      .catch(() => alive && setPushOk(false));
    return () => {
      alive = false;
    };
  }, [open, ready, token]);

  const product = payload?.sponsor?.product;
  const withPings = product === "channel" || product === "blog";
  const durationDays = payload?.sponsor?.durationDays ?? null;
  const textMax = product === "website" ? WEBSITE_TEXT_MAX : MAX_TEXT;
  const invite = cleanInvite(adInvite);
  const inviteOk = !isSponsor || /^https:\/\/\S+\.\S+/.test(invite);
  const channelPreviewName = channelNameFor(emoji, adTitle);
  const sponsorExtra = () =>
    withPings ? { emoji, pings: pingTimes.map(localToIso) } : { emoji: "", pings: [] as (string | null)[] };

  const giftReady = !isDonation || !giftRequired || Boolean(gift?.id);

  const staffNameFrom = (r: Awaited<ReturnType<typeof applyReferralFromCode>>) => {
    const s = r && "staff" in r ? (r as { staff?: { displayName?: string; username?: string } }).staff : null;
    if (!s || typeof s !== "object") return "";
    return String(s.displayName || s.username || "").trim();
  };

  /* crea (o riprende) l'ordine con l'importo unico */
  const makeOrder = useCallback(async () => {
    if (!payload || !token) return;
    if (isDonation && giftRequired && !gift?.id) {
      setErr("Scegli a chi regalare questo pacchetto.");
      return;
    }
    setErr("");
    setCreating(true);
    const code = sanitizeRef(refInput);
    if (code) {
      const r = await applyReferralFromCode(code, token);
      if (!r.ok || ("error" in r && r.error === "self_referral")) {
        setCreating(false);
        const msg =
          "error" in r && r.error === "self_referral"
            ? "Non puoi usare il tuo stesso codice staffer."
            : ("message" in r && r.message) || "Questo codice staffer non esiste.";
        setRefMsg({ ok: false, text: msg });
        setErr(msg);
        return;
      }
      const who = staffNameFrom(r);
      setRefMsg({ ok: true, text: who ? `Codice di ${who} collegato all’ordine.` : `Codice «${code}» collegato all’ordine.` });
    }
    const due =
      isStore && cardCredit > 0
        ? Math.round(Math.max(0, payload.amountEuro - cardCredit) * 100) / 100
        : payload.amountEuro;
    const r = await createShopOrder(token, {
      kind: payload.kind,
      tier: payload.tier || null,
      label: payload.label,
      amountEur: due,
      refCode: code || null,
      sponsor: isSponsor && payload.sponsor ? { ...payload.sponsor, ...sponsorExtra(), title: adTitle.trim(), text: adText.trim(), inviteUrl: invite } : null,
      giftUserId: isDonation && gift?.id ? gift.id : null,
      giftUserName: isDonation && gift?.id ? gift.name : null,
      giftUserAvatarUrl: isDonation && gift?.id ? gift.avatarUrl || null : null,
      giftCodes: isStore ? cardCodes : undefined,
    });
    setCreating(false);
    if (!r.ok) return setErr(r.message);
    setOrder(r.data.order);
    if (r.data.order.status === "paid") setStep("done");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [payload, token, refInput, isSponsor, isDonation, isStore, giftRequired, gift, adTitle, adText, invite, emoji, pingTimes, cardCodes, cardCredit]);

  const applyStaffCode = async () => {
    if (!token) return login();
    const code = sanitizeRef(refInput);
    if (!code) {
      setRefMsg({ ok: false, text: "Scrivi il codice dello staffer." });
      return;
    }
    setRefBusy(true);
    setErr("");
    const r = await applyReferralFromCode(code, token);
    setRefBusy(false);
    if (!r.ok || ("error" in r && r.error === "self_referral")) {
      const msg =
        "error" in r && r.error === "self_referral"
          ? "Non puoi usare il tuo stesso codice staffer."
          : ("message" in r && r.message) || "Questo codice staffer non esiste.";
      setRefMsg({ ok: false, text: msg });
      return;
    }
    const who = staffNameFrom(r);
    setRefMsg({ ok: true, text: who ? `Codice di ${who} collegato.` : `Codice «${code}» collegato.` });
    setOrder(null);
    void makeOrder();
  };

  useEffect(() => {
    if (open && step === "pay" && token && !order && !creating && giftReady && !(isStore && cardBusy)) void makeOrder();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, step, token, giftReady, gift?.id, cardCodes.join("|")]);

  const refreshCardCredit = useCallback(
    async (codes: string[]) => {
      if (!token || !payload || !isStore) {
        setCardCredit(0);
        return;
      }
      if (!codes.length) {
        setCardCredit(0);
        setOrder(null);
        return;
      }
      setCardBusy(true);
      const r = await previewGiftcards(token, { giftCodes: codes, packId: payload.tier || null });
      setCardBusy(false);
      if (!r.ok) {
        setErr(r.message);
        setCardCredit(0);
        return;
      }
      setErr("");
      setCardCredit(Number(r.data.creditEur) || 0);
      setOrder(null);
    },
    [token, payload, isStore],
  );

  const addCardCode = async () => {
    const c = cardDraft.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (c.length < 8) return setErr("Inserisci un codice giftcard valido (12 caratteri).");
    if (cardCodes.includes(c)) return setErr("Questo codice è già in lista.");
    const next = [...cardCodes, c];
    setCardDraft("");
    setCardCodes(next);
    await refreshCardCredit(next);
  };

  const removeCardCode = async (code: string) => {
    const next = cardCodes.filter((x) => x !== code);
    setCardCodes(next);
    await refreshCardCredit(next);
  };

  useEffect(() => {
    if (!open || !token || !isDonation || !(giftOpen || giftRequired)) {
      setGiftHits([]);
      setGiftBlocked([]);
      return;
    }
    const q = giftQ.trim();
    if (q.length < 2 && !/^\d{16,20}$/.test(q)) {
      setGiftHits([]);
      setGiftBlocked([]);
      return;
    }
    let alive = true;
    const t = setTimeout(() => {
      if (!alive) return;
      setGiftSearching(true);
      void searchShopMembers(token, q, payload?.tier)
        .then((res) => {
          if (!alive) return;
          setGiftHits(res.users);
          setGiftBlocked(res.blocked);
        })
        .catch(() => {
          if (!alive) return;
          setGiftHits([]);
          setGiftBlocked([]);
        })
        .finally(() => {
          if (alive) setGiftSearching(false);
        });
    }, 400);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [open, token, isDonation, giftOpen, giftRequired, giftQ, payload?.tier]);

  /* aspetta che il bot veda il pagamento */
  useEffect(() => {
    if (!open || !token || !order || !order.autoCheck || !paypalOpened || step === "done") return;
    let alive = true;
    const t = setInterval(async () => {
      const r = await loadShopOrder(token, order.id);
      if (!alive || !r.ok) return;
      setOrder(r.data.order);
      if (r.data.order.status === "paid") setStep("done");
    }, POLL_MS);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, [open, token, order?.id, order?.autoCheck, paypalOpened, step]);

  if (!open || !payload || typeof document === "undefined") return null;

  const pay =
    order?.amountEur ??
    (isStore && cardCredit > 0 ? Math.round(Math.max(0, payload.amountEuro - cardCredit) * 100) / 100 : payload.amountEuro);
  const paypalHref = buildPayPalMeUrl({ base: PAYPAL_ME_BASE, amount: pay });
  const maxProofs = MAX_IMAGES;
  const zeroPay = pay <= 0 && isStore;

  const goPay = () => {
    setErr("");
    if (!adTitle.trim()) return setErr("Scrivi il nome del tuo server o progetto.");
    if (!adText.trim()) return setErr("Scrivi il testo del tuo annuncio.");
    if (!invite || !inviteOk) return setErr("Il link d'invito non sembra giusto (es. https://discord.gg/...).");
    if (withPings && durationDays) {
      const limit = Date.now() + durationDays * 24 * 60 * 60 * 1000;
      if (pingTimes.some((v) => v && new Date(v).getTime() > limit)) return setErr(`I ping devono essere entro ${durationDays} giorni, finché la sponsor è attiva.`);
    }
    setOrder(null);
    setStep("pay");
  };

  const addProofs = async (files: FileList | null) => {
    if (!files) return;
    const out: string[] = [];
    for (const f of Array.from(files).slice(0, maxProofs - proofs.length)) {
      if (!/^image\//.test(f.type)) continue;
      try {
        out.push(await fileToData(f));
      } catch {
        /* skip */
      }
    }
    setProofs((x) => [...x, ...out].slice(0, maxProofs));
  };

  /* ripiego: screen allo staff */
  const sendProof = async () => {
    setErr("");
    if (!token) return login();
    if (!proofs.length) return setErr("Aggiungi lo screen del pagamento.");
    if (pushOk === false) {
      /* permesso subito (gesto del submit); setBusy dopo aver avviato enablePush */
      const pending = enablePush(token);
      setBusy(true);
      const pr = await pending;
      setBusy(false);
      if (!pr.ok) return setErr(pr.message || "Attiva le notifiche così ti avvisiamo quando lo staff risponde.");
      setPushOk(true);
    }
    let captcha = "";
    const meta = await loadMeta(token);
    const siteKey = meta.ok ? String(meta.data.turnstileSiteKey || "").trim() : "";
    if (meta.ok && meta.data.turnstileRequired && siteKey) {
      const tok = await turnstileGate({ siteKey, title: "Un ultimo controllo", message: "Conferma di non essere un robot.", confirmLabel: "Invia" });
      if (tok == null) return;
      if (!tok) return setErr("Completa il controllo anti-robot.");
      captcha = tok;
    }
    setBusy(true);
    const code = sanitizeRef(refInput);
    if (isDonation && giftRequired && !gift?.id) {
      setBusy(false);
      return setErr("Scegli a chi regalare questo pacchetto.");
    }
    const r = await createTicket(token, "high", ticketBody(payload, pay, code, { title: adTitle.trim(), text: adText.trim(), invite }, gift), proofs, {
      turnstileToken: captcha,
      shopOrder: {
        kind: payload.kind,
        tier: payload.tier || null,
        label: payload.label,
        amountEur: pay,
        refCode: code || null,
        orderId: order?.id || null,
        giftUserId: isDonation && gift?.id ? gift.id : null,
        giftUserName: isDonation && gift?.id ? gift.name : null,
        sponsor:
          isSponsor && payload.sponsor
            ? { ...payload.sponsor, ...sponsorExtra(), title: adTitle.trim(), text: adText.trim(), inviteUrl: invite, imageIndex: null }
            : null,
      },
    });
    setBusy(false);
    if (!r.ok) {
      if (r.error === "push_required") setPushOk(false);
      return setErr(r.message);
    }
    const tid = r.data.ticket.id;
    onClose();
    window.location.assign(`${page("/tickets/")}?ticketId=${encodeURIComponent(tid)}#${tid}`);
  };

  const steps: { id: Step[]; label: string }[] = [
    ...(isSponsor ? [{ id: ["ad"] as Step[], label: "Annuncio" }] : []),
    { id: ["pay", "proof"], label: "Paga" },
    { id: ["done"], label: "Fatto" },
  ];
  const curIdx = steps.findIndex((s) => s.id.includes(step));

  const fieldCls =
    "w-full rounded-2xl bg-espresso/70 px-4 py-3 text-sm text-crema outline-none ring-1 ring-sand/15 transition-shadow placeholder:text-crema/30 focus:ring-2 focus:ring-caramel/70 focus:shadow-[0_0_24px_-6px_var(--color-caramel)]";
  const primaryCls =
    "inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-gradient-to-r from-caramel to-ember px-6 py-3.5 font-semibold text-ink shadow-[0_12px_36px_-10px_var(--color-ember)] transition-[transform,filter] duration-200 hover:brightness-110 active:scale-[0.98] disabled:opacity-45";
  const backBtn = (to: Step) => (
    <button type="button" onClick={() => setStep(to)} aria-label="Indietro" className="grid size-12 shrink-0 place-items-center rounded-full bg-crema/[0.06] text-crema/70 ring-1 ring-sand/15 transition-colors hover:bg-crema/10">
      <ArrowLeft className="size-4" />
    </button>
  );

  /* porta sul body: dentro le card animate (transform) il «fixed» resterebbe intrappolato */
  return createPortal(
    <AnimatePresence>
      <motion.div key="pay-checkout-root" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-[80] flex items-end justify-center sm:items-center sm:p-6">
        <button type="button" aria-label="Chiudi" className="absolute inset-0 bg-black/70 backdrop-blur-md" onClick={onClose} />
        <motion.div
          initial={{ opacity: 0, y: 28, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 16 }}
          transition={{ type: "spring", stiffness: 380, damping: 32 }}
          role="dialog"
          aria-modal
          aria-labelledby="pay-checkout-title"
          className={cn(
            "relative z-[1] flex max-h-[min(94dvh,780px)] w-full flex-col overflow-hidden rounded-t-[2rem] bg-roast shadow-[0_30px_90px_-20px_rgba(0,0,0,0.8),0_0_60px_-20px_var(--color-caramel)] ring-1 ring-sand/20 sm:rounded-[2rem]",
            isSponsor && step === "ad" ? "max-w-2xl" : "max-w-lg",
          )}
        >
          <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 size-72 rounded-full bg-caramel/25 blur-3xl" />
          <div aria-hidden className="pointer-events-none absolute -right-20 top-10 size-56 rounded-full bg-ember/20 blur-3xl" />

          <div className="relative shrink-0 px-6 pb-5 pt-6 sm:px-8 sm:pt-7">
            <button type="button" aria-label="Chiudi" onClick={onClose} className="absolute right-4 top-4 rounded-full p-2 text-crema/50 transition-colors hover:bg-crema/8 hover:text-crema">
              <X className="size-5" />
            </button>
            <p className="flex items-center gap-2 pr-10 text-xs font-semibold uppercase tracking-[0.28em] text-caramel">
              {isSponsor ? <Megaphone className="size-3.5" /> : <Heart className="size-3.5" />}
              {isSponsor ? "Sponsor" : "Donazione"}
            </p>
            <div className="mt-1.5 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
              <h2 id="pay-checkout-title" className="font-display text-2xl font-semibold text-crema sm:text-3xl">
                {payload.label}
              </h2>
              <p className="bg-gradient-to-r from-caramel to-ember bg-clip-text font-display text-4xl font-bold lining-nums text-transparent drop-shadow-[0_0_18px_var(--color-ember)]">{formatEuroIt(pay)}</p>
            </div>

            <div className={cn("mt-5 grid gap-2", steps.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
              {steps.map((s, i) => {
                const on = i === curIdx;
                const done = i < curIdx || step === "done";
                return (
                  <div key={s.label}>
                    <div className="h-1 overflow-hidden rounded-full bg-crema/10">
                      <motion.div
                        className="h-full rounded-full bg-gradient-to-r from-caramel to-ember shadow-[0_0_12px_var(--color-caramel)]"
                        initial={false}
                        animate={{ width: on || done ? "100%" : "0%" }}
                        transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                      />
                    </div>
                    <p className={cn("mt-2 flex items-center gap-1.5 text-xs font-semibold", on ? "text-crema" : done ? "text-caramel" : "text-crema/40")}>
                      <span className={cn("grid size-5 place-items-center rounded-full text-[0.65rem]", on || done ? "bg-caramel text-ink" : "bg-crema/10")}>
                        {done && !on ? <Check className="size-3" strokeWidth={3} /> : i + 1}
                      </span>
                      {s.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          <div data-lenis-prevent className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-4 sm:px-8">
            <AnimatePresence mode="wait" initial={false}>
              {step === "ad" ? (
                <motion.section key="ad" initial={{ opacity: 0, x: -16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }} className="grid gap-5 pb-2 md:grid-cols-[1fr_15rem]">
                  <div className="space-y-3">
                    <div>
                      <h3 className="text-sm font-semibold text-crema">{product === "website" ? "Il tuo pop-up" : "Il tuo annuncio"}</h3>
                      <p className="mt-0.5 text-xs text-crema/45">
                        {product === "channel"
                          ? "Il bot crea il tuo canale e scrive questo testo, così com’è."
                          : product === "blog"
                            ? "Il bot apre il tuo post nel blog e scrive questo testo, così com’è."
                            : product === "website"
                              ? "Esce come pop-up in tutte le pagine del sito: titolo, due righe e il link."
                              : "Lo leggiamo a metà film e lo annunciamo a fine serata con il tuo link (il link deve essere permanente)."}
                      </p>
                    </div>

                    {withPings ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {EMOJIS.map((e) => (
                          <button
                            key={e}
                            type="button"
                            onClick={() => setEmoji(e)}
                            className={cn(
                              "grid size-9 place-items-center rounded-xl text-lg ring-1 transition-[background-color,box-shadow]",
                              emoji === e ? "bg-caramel/25 ring-caramel/60 shadow-[0_0_16px_-4px_var(--color-caramel)]" : "bg-crema/[0.04] ring-sand/15 hover:bg-crema/10",
                            )}
                            aria-label={`Emoji ${e}`}
                          >
                            {e}
                          </button>
                        ))}
                        <input
                          value={EMOJIS.includes(emoji) ? "" : emoji}
                          onChange={(e) => setEmoji(e.target.value.replace(/\s+/g, "").slice(0, 8) || "🤝")}
                          placeholder="altra"
                          aria-label="Un’altra emoji"
                          className="h-9 w-16 rounded-xl bg-espresso/70 px-2 text-center text-sm text-crema outline-none ring-1 ring-sand/15 placeholder:text-crema/30 focus:ring-2 focus:ring-caramel/70"
                        />
                      </div>
                    ) : null}

                    <input value={adTitle} onChange={(e) => setAdTitle(e.target.value.slice(0, 80))} placeholder="Nome del server o del progetto" className={fieldCls} />
                    <div className="relative">
                      <textarea
                        value={adText}
                        onChange={(e) => setAdText(e.target.value.slice(0, textMax))}
                        rows={product === "website" ? 3 : 6}
                        placeholder={product === "website" ? "Due righe per farti conoscere" : "Cosa offrite, perché entrare, eventi…"}
                        className={cn(fieldCls, "resize-none pb-7")}
                      />
                      <span className="pointer-events-none absolute bottom-2.5 right-4 text-[0.7rem] text-crema/35 lining-nums">
                        {adText.length}/{textMax}
                      </span>
                    </div>
                    <div className="relative">
                      <Link2 className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-crema/35" />
                      <input
                        value={adInvite}
                        onChange={(e) => setAdInvite(e.target.value.slice(0, 300))}
                        placeholder={product === "events" ? "Link d’invito permanente (che non scade)" : "Link d’invito (discord.gg/...)"}
                        className={cn(fieldCls, "pl-10", adInvite && !inviteOk && "ring-[#f0a493]/60")}
                      />
                    </div>

                    {withPings ? (
                      <div className="rounded-2xl bg-crema/[0.03] p-3.5 ring-1 ring-sand/10">
                        <p className="flex items-center gap-1.5 text-sm font-semibold text-crema">
                          <BellRing className="size-4 text-caramel" /> Quando mandare i ping @everyone
                        </p>
                        <p className="mt-0.5 text-xs text-crema/45">Vuoto = appena la sponsor è online.{durationDays ? ` Entro ${durationDays} giorni.` : ""}</p>
                        <div className="mt-3 space-y-2">
                          {pingTimes.map((v, i) => (
                            <div key={i} className="flex items-center gap-2">
                              <span className="w-16 shrink-0 text-xs font-semibold text-crema/55">{i === 0 ? "Compreso" : `Extra ${i}`}</span>
                              <DateTimeField
                                value={v}
                                onChange={(nv) => setPingTimes((x) => x.map((y, j) => (j === i ? nv : y)))}
                                min={toLocalDateTime(Date.now())}
                                placeholder="Appena è online"
                                aria-label={`Ping ${i + 1}`}
                                className="flex-1"
                              />
                              {v ? (
                                <button type="button" aria-label="Appena è online" onClick={() => setPingTimes((x) => x.map((y, j) => (j === i ? "" : y)))} className="rounded-full p-1.5 text-crema/45 hover:bg-crema/8 hover:text-crema">
                                  <X className="size-3.5" />
                                </button>
                              ) : null}
                            </div>
                          ))}
                        </div>
                        {payload.sponsor?.newUserPing ? (
                          <p className="mt-3 flex items-center gap-1.5 text-xs text-crema/55">
                            <UserPlus className="size-3.5 text-caramel" /> Chi entra nel server viene pingato {product === "blog" ? "nel tuo post" : "nel tuo canale"}
                            {durationDays ? " per tutta la durata." : "."}
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  <div className="md:pt-9">
                    <p className="mb-2 flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-widest text-crema/40">
                      <Sparkles className="size-3" /> Anteprima
                    </p>
                    {withPings ? (
                      <div className="overflow-hidden rounded-xl bg-[#2b2d31] text-left shadow-[0_0_40px_-14px_var(--color-caramel)]">
                        <p className="flex items-center gap-1 truncate bg-[#1e1f22] px-3 py-2 text-xs font-semibold text-[#dbdee1]">
                          {product === "blog" ? <Newspaper className="size-3.5 shrink-0 text-[#949ba4]" /> : <Hash className="size-3.5 shrink-0 text-[#949ba4]" />}
                          <span className="truncate">{channelPreviewName}</span>
                        </p>
                        <div className="p-3">
                          <p className="line-clamp-[10] whitespace-pre-wrap break-words text-xs leading-relaxed text-[#dbdee1]">{adText || "Il testo del tuo annuncio apparirà qui, così com’è."}</p>
                          {invite ? <p className="mt-2 truncate text-xs text-[#00a8fc]">{invite}</p> : null}
                          <p className="mt-2 inline-block rounded bg-[#5865f2]/30 px-1 text-xs font-medium text-[#c9cdfb]">@everyone</p>
                        </div>
                      </div>
                    ) : product === "website" ? (
                      <div className="relative overflow-hidden rounded-2xl bg-espresso/95 p-4 text-left ring-1 ring-sand/25 shadow-[0_0_40px_-14px_var(--color-caramel)]">
                        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,rgba(200,30,230,0.24),transparent_55%)]" aria-hidden />
                        <p className="relative text-[10px] font-semibold uppercase tracking-wide text-caramel">Sponsor</p>
                        <p className="relative mt-1 font-display text-base text-crema">{adTitle || "Nome del tuo server"}</p>
                        <p className="relative mt-1 line-clamp-4 text-xs leading-relaxed text-crema/65">{adText || "Le tue due righe."}</p>
                        <span className="relative mt-3 flex w-full items-center justify-center rounded-full bg-gradient-to-r from-caramel to-ember px-3 py-1.5 text-xs font-semibold text-ink">
                          Entra su {adTitle || "il server"}
                        </span>
                      </div>
                    ) : (
                      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-caramel/20 to-ember/15 p-4 text-left ring-1 ring-caramel/35 shadow-[0_0_40px_-14px_var(--color-caramel)]">
                        <Clapperboard className="size-4 text-caramel" />
                        <p className="mt-2 text-sm leading-snug text-crema">
                          La serata film di questa sera è sponsorizzata da <strong className="text-crema">{adTitle || "il tuo server"}</strong>
                        </p>
                        <p className="mt-2 text-[0.7rem] text-crema/45">Così appare su /seratafilm nelle sere scelte dallo staff.</p>
                      </div>
                    )}
                  </div>
                </motion.section>
              ) : null}

              {step === "pay" ? (
                <motion.div key="pay" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }} className="space-y-5 pb-2">
                  {!token && ready ? (
                    <button type="button" onClick={login} className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#5865f2] px-6 py-3.5 font-semibold text-white shadow-[0_12px_32px_-12px_#5865f2]">
                      Accedi con Discord per continuare
                    </button>
                  ) : (
                    <>
                      {isDonation ? (
                        <div className="rounded-3xl bg-crema/[0.04] p-4 ring-1 ring-sand/15">
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="flex items-center gap-1.5 text-sm font-semibold text-crema">
                                <Gift className="size-4 text-caramel" /> {giftRequired ? "A chi lo regali?" : "Vuoi regalarlo?"}
                              </p>
                              <p className="mt-1 text-xs leading-relaxed text-crema/50">
                                {giftRequired
                                  ? "Hai già acquistato questo pacchetto o uno superiore: scegli un’altra persona sul server. Lo sconto VIP resta tuo."
                                  : "Facoltativo: se lo prendi per te lascia vuoto. Se è un regalo, cerca il nome Discord (chi l’ha già comprato non compare)."}
                              </p>
                            </div>
                            {!giftRequired && !giftOpen && !gift ? (
                              <button
                                type="button"
                                onClick={() => setGiftOpen(true)}
                                className="rounded-full bg-crema/[0.07] px-3 py-1.5 text-xs font-semibold text-crema/80 ring-1 ring-sand/15 hover:bg-crema/10"
                              >
                                Scegli destinatario
                              </button>
                            ) : null}
                          </div>

                          {gift ? (
                            <div className="mt-3 flex items-center gap-3 rounded-2xl bg-espresso/70 px-3 py-2.5 ring-1 ring-caramel/30">
                              <Avatar src={gift.avatarUrl} name={gift.name} className="size-9" userId={gift.id} />
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-semibold text-crema">{gift.name}</p>
                                <p className="truncate font-mono text-[0.7rem] text-crema/40">{gift.id}</p>
                              </div>
                              <button
                                type="button"
                                onClick={() => {
                                  setGift(null);
                                  setOrder(null);
                                  setPaypalOpened(false);
                                  if (!giftRequired) setGiftOpen(false);
                                }}
                                className="rounded-full px-2 py-1 text-xs font-semibold text-crema/50 hover:text-crema"
                              >
                                {giftRequired ? "Cambia" : "Togli"}
                              </button>
                            </div>
                          ) : giftOpen || giftRequired ? (
                            <div className="mt-3 space-y-2">
                              <input
                                value={giftQ}
                                onChange={(e) => setGiftQ(e.target.value.slice(0, 40))}
                                placeholder="Nome Discord o ID"
                                autoComplete="off"
                                className={fieldCls}
                              />
                              {giftSearching ? <p className="text-xs text-crema/40">Cerco…</p> : null}
                              {giftHits.length || giftBlocked.length ? (
                                <ul className="max-h-48 space-y-1 overflow-y-auto rounded-2xl bg-espresso/50 p-1 ring-1 ring-sand/10">
                                  {giftHits.map((u) => (
                                    <li key={u.id}>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setGift(u);
                                          setGiftQ("");
                                          setGiftHits([]);
                                          setGiftBlocked([]);
                                          setOrder(null);
                                          setPaypalOpened(false);
                                        }}
                                        className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left hover:bg-crema/[0.06]"
                                      >
                                        <Avatar src={u.avatarUrl} name={u.name} className="size-8" userId={u.id} />
                                        <span className="min-w-0 flex-1 truncate text-sm text-crema">{u.name}</span>
                                      </button>
                                    </li>
                                  ))}
                                  {giftBlocked.map((u) => (
                                    <li key={`blocked-${u.id}`} className="flex items-start gap-3 rounded-xl px-2.5 py-2 opacity-70">
                                      <Avatar src={u.avatarUrl} name={u.name} className="size-8" userId={u.id} />
                                      <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm text-crema/70">{u.name}</span>
                                        <span className="mt-0.5 block text-[0.7rem] leading-snug text-[#f0a493]">{u.reason}</span>
                                      </span>
                                    </li>
                                  ))}
                                </ul>
                              ) : giftQ.trim().length >= 2 && !giftSearching ? (
                                <p className="text-xs text-crema/40">Nessuno trovato con quel nome. Deve essere già nel server.</p>
                              ) : null}
                              {!giftRequired ? (
                                <button type="button" onClick={() => { setGiftOpen(false); setGiftQ(""); setGiftHits([]); }} className="text-xs text-crema/45 hover:text-crema">
                                  Annulla
                                </button>
                              ) : null}
                            </div>
                          ) : null}
                        </div>
                      ) : null}

                      {isStore ? (
                        <div className="rounded-3xl bg-crema/[0.04] p-4 ring-1 ring-sand/15">
                          <p className="flex items-center gap-1.5 text-sm font-semibold text-crema">
                            <Gift className="size-4 text-caramel" /> Riscatta giftcard
                          </p>
                          <p className="mt-1 text-xs leading-relaxed text-crema/50">
                            Puoi aggiungere uno o più codici: il credito riduce (o azzera) quanto paghi su PayPal.
                          </p>
                          <div className="mt-3 flex gap-2">
                            <input
                              value={cardDraft}
                              onChange={(e) => setCardDraft(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 24))}
                              placeholder="Codice 12 caratteri"
                              autoComplete="off"
                              spellCheck={false}
                              className={cn(fieldCls, "font-mono tracking-wider")}
                            />
                            <button
                              type="button"
                              disabled={cardBusy || !cardDraft.trim()}
                              onClick={() => void addCardCode()}
                              className="shrink-0 rounded-2xl bg-crema/[0.07] px-4 text-sm font-semibold text-crema/80 ring-1 ring-sand/15 hover:bg-crema/10 disabled:opacity-50"
                            >
                              {cardBusy ? <Loader2 className="size-4 animate-spin" /> : "Aggiungi"}
                            </button>
                          </div>
                          {cardCodes.length ? (
                            <ul className="mt-3 space-y-1.5">
                              {cardCodes.map((c) => (
                                <li key={c} className="flex items-center justify-between gap-2 rounded-xl bg-espresso/70 px-3 py-2 text-sm ring-1 ring-sand/10">
                                  <code className="font-mono tracking-wider text-crema">{c}</code>
                                  <button type="button" onClick={() => void removeCardCode(c)} className="text-xs text-crema/45 hover:text-crema">
                                    Rimuovi
                                  </button>
                                </li>
                              ))}
                            </ul>
                          ) : null}
                          {cardCredit > 0 ? (
                            <p className="mt-2 text-xs text-caramel">Credito: −{formatEuroIt(cardCredit)}</p>
                          ) : null}
                        </div>
                      ) : null}

                      {!giftReady ? (
                        <div className="grid place-items-center rounded-3xl bg-crema/[0.03] py-8 ring-1 ring-sand/10">
                          <p className="text-sm text-crema/55">Scegli il destinatario per continuare.</p>
                        </div>
                      ) : !order ? (
                        <div className="grid place-items-center py-10">
                          <Loader2 className="size-6 animate-spin text-caramel" />
                        </div>
                      ) : (
                    <>
                      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-crema/[0.08] to-crema/[0.02] p-5 ring-1 ring-caramel/30">
                        <span aria-hidden className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full bg-caramel/20 blur-2xl" />
                        <p className="relative text-sm text-crema/70">Da pagare</p>
                        <p className="relative mt-0.5 font-display text-5xl font-bold lining-nums text-crema drop-shadow-[0_0_24px_var(--color-caramel)]">{formatEuroIt(order.amountEur)}</p>
                        {order.giftCreditEur ? (
                          <p className="relative mt-1 text-xs text-crema/55">
                            Listino {formatEuroIt(order.baseEur)} − giftcard {formatEuroIt(order.giftCreditEur || 0)}
                          </p>
                        ) : null}
                        {order.autoCheck && order.amountEur > 0 ? (
                          <p className="relative mt-2 text-xs leading-relaxed text-crema/55">Paga proprio questo importo e torna qui: riconosciamo il tuo pagamento da soli, senza screen.</p>
                        ) : null}
                        {order.amountEur > 0 ? (
                          <div className="relative mt-4 grid gap-2 sm:grid-cols-2">
                            <span className="flex items-center gap-2.5 rounded-2xl bg-caramel/12 px-3.5 py-2.5 text-sm font-semibold text-crema ring-1 ring-caramel/30">
                              <Heart className="size-4 shrink-0 text-caramel" /> Amici e famiglia
                            </span>
                            <span className="flex items-center gap-2.5 rounded-2xl bg-caramel/12 px-3.5 py-2.5 text-sm font-semibold text-crema ring-1 ring-caramel/30">
                              <Receipt className="size-4 shrink-0 text-caramel" /> Nessuna nota
                            </span>
                          </div>
                        ) : (
                          <p className="relative mt-2 text-xs leading-relaxed text-crema/55">Ordine coperto dalle giftcard: nessun PayPal.</p>
                        )}
                      </div>

                      {order.amountEur > 0 ? (
                      <a
                        href={paypalHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={(e) => {
                          if (!giftReady) {
                            e.preventDefault();
                            setErr("Scegli a chi regalare questo pacchetto.");
                            return;
                          }
                          setPaypalOpened(true);
                          if (token && order) void markShopOrderOpened(token, order.id);
                        }}
                        className="group relative flex w-full items-center justify-center gap-2.5 overflow-hidden rounded-full bg-[#0070ba] px-6 py-4 text-base font-semibold text-white shadow-[0_14px_40px_-12px_#0070ba] transition-[transform,filter] duration-200 hover:-translate-y-0.5 hover:brightness-110 active:scale-[0.98]"
                      >
                        <span aria-hidden className="absolute inset-y-0 -left-1/3 w-1/3 skew-x-[-20deg] bg-white/20 blur-md transition-transform duration-700 group-hover:translate-x-[400%]" />
                        <ExternalLink className="size-5" /> Paga {formatEuroIt(order.amountEur)} su PayPal
                      </a>
                      ) : null}

                      <AnimatePresence>
                        {paypalOpened && order.autoCheck ? (
                          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex items-center gap-4 rounded-3xl bg-crema/[0.04] p-4 ring-1 ring-sand/15">
                            <span className="relative grid size-11 shrink-0 place-items-center">
                              <span className="absolute inset-0 rounded-full bg-caramel/30 motion-safe:animate-ping" />
                              <span className="relative grid size-11 place-items-center rounded-full bg-caramel/20 ring-1 ring-caramel/50">
                                <Loader2 className="size-5 animate-spin text-caramel" />
                              </span>
                            </span>
                            <div className="min-w-0">
                              <p className="font-semibold text-crema">Aspetto il pagamento…</p>
                              <p className="text-xs leading-relaxed text-crema/50">Paga su PayPal e torna qui: si aggiorna da solo, di solito entro un paio di minuti.</p>
                            </div>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>

                      <div className="flex flex-wrap items-center justify-between gap-2">
                        {!refOpen ? (
                          <button type="button" onClick={() => setRefOpen(true)} className="inline-flex items-center gap-1.5 text-sm text-crema/45 transition-colors hover:text-crema/80">
                            <Tag className="size-3.5" /> Hai il codice di uno staffer?
                          </button>
                        ) : (
                          <div className="w-full space-y-2">
                            <label className="block w-full">
                              <span className="flex items-center gap-1.5 text-sm font-semibold text-crema/70">
                                <Tag className="size-3.5" /> Codice dello staffer che ti ha aiutato
                              </span>
                              <span className="mt-2 flex gap-2">
                                <input
                                  value={refInput}
                                  onChange={(e) => {
                                    setRefInput(sanitizeRef(e.target.value));
                                    setRefMsg(null);
                                  }}
                                  placeholder="es. mario"
                                  autoComplete="off"
                                  spellCheck={false}
                                  className={cn(fieldCls, "font-mono")}
                                />
                                <button
                                  type="button"
                                  disabled={creating || refBusy}
                                  onClick={() => void applyStaffCode()}
                                  className="shrink-0 rounded-2xl bg-crema/[0.07] px-4 text-sm font-semibold text-crema/80 ring-1 ring-sand/15 hover:bg-crema/10 disabled:opacity-50"
                                >
                                  {creating || refBusy ? <Loader2 className="size-4 animate-spin" /> : "Usa"}
                                </button>
                              </span>
                            </label>
                            {refMsg ? (
                              <p className={cn("text-xs leading-relaxed", refMsg.ok ? "text-[#7be0a5]" : "text-[#f0a493]")}>{refMsg.text}</p>
                            ) : null}
                          </div>
                        )}
                        {paypalOpened && order.autoCheck ? (
                          <button type="button" onClick={() => setStep("proof")} className="text-sm text-crema/45 underline-offset-2 hover:text-crema hover:underline">
                            Non si aggiorna? Manda lo screen
                          </button>
                        ) : null}
                      </div>
                    </>
                      )}
                    </>
                  )}
                </motion.div>
              ) : null}

              {step === "proof" ? (
                <motion.section key="proof" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -16 }} transition={{ duration: 0.22 }} className="space-y-3 pb-2">
                  <h3 className="text-sm font-semibold text-crema">Screen del pagamento</h3>
                  <p className="text-xs text-crema/45">Lo mandiamo allo staff in un ticket. Se nel frattempo arriva il pagamento, si conferma da solo lo stesso.</p>
                  <div className="flex flex-wrap gap-3">
                    {proofs.map((src, i) => (
                      <motion.span key={i} initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} className="relative">
                        <img src={src} alt="" className="size-24 rounded-2xl object-cover ring-1 ring-caramel/40 shadow-[0_0_20px_-8px_var(--color-caramel)]" />
                        <button type="button" aria-label={`Togli lo screen ${i + 1}`} onClick={() => setProofs((x) => x.filter((_, j) => j !== i))} className="absolute -right-2 -top-2 rounded-full bg-crema p-1 text-espresso shadow">
                          <X className="size-3" />
                        </button>
                      </motion.span>
                    ))}
                    {proofs.length < maxProofs && (
                      <button
                        type="button"
                        onClick={() => proofRef.current?.click()}
                        className={cn(
                          "inline-flex flex-col items-center justify-center gap-1.5 rounded-2xl border-2 border-dashed text-xs font-semibold transition-colors",
                          proofs.length ? "size-24 border-sand/20 text-crema/55 hover:border-caramel/50" : "h-24 flex-1 border-caramel/40 bg-caramel/[0.06] text-crema/75 hover:bg-caramel/10",
                        )}
                      >
                        <ImagePlus className="size-6 text-caramel" /> {proofs.length ? "Altro" : "Aggiungi lo screen"}
                      </button>
                    )}
                    <input
                      ref={proofRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        void addProofs(e.target.files);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  {pushOk === false && token ? (
                    <p className="rounded-2xl bg-caramel/10 px-4 py-3 text-sm text-crema/75 ring-1 ring-caramel/25">Quando invii ti chiediamo le notifiche, così sai subito quando lo staff risponde.</p>
                  ) : null}
                </motion.section>
              ) : null}

              {step === "done" ? (
                <motion.div key="done" initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ type: "spring", stiffness: 300, damping: 22 }} className="grid place-items-center py-8 text-center">
                  <span className="relative grid size-24 place-items-center">
                    <motion.span initial={{ scale: 0.6, opacity: 0.8 }} animate={{ scale: 1.8, opacity: 0 }} transition={{ duration: 1.4, repeat: Infinity }} className="absolute inset-0 rounded-full bg-caramel/40" />
                    <span className="relative grid size-24 place-items-center rounded-full bg-gradient-to-br from-caramel to-ember shadow-[0_0_50px_-6px_var(--color-caramel)]">
                      <PartyPopper className="size-10 text-ink" />
                    </span>
                  </span>
                  <h3 className="mt-6 font-display text-3xl font-semibold text-crema">Pagamento ricevuto!</h3>
                  <p className="mt-2 max-w-sm text-sm leading-relaxed text-crema/65">
                    {isSponsor
                      ? product === "events"
                        ? "Grazie! Ti inseriamo nelle prossime serate: trovi tutto nel ticket."
                        : "Grazie! La tua sponsor è già online. Ti avvisiamo noi prima che finisca."
                      : payload.kind === "giftcard"
                        ? order?.issuedGiftCode
                          ? `Grazie! Il tuo codice giftcard è ${order.issuedGiftCode}. Conservalo per il checkout store.`
                          : "Grazie! Trovi il codice giftcard nel ticket."
                        : payload.kind === "mc_pack"
                          ? "Grazie! Lo staff consegna il pack in-game dal ticket."
                          : gift?.id
                            ? `Grazie! Il ruolo ${payload.label} è stato regalato a ${gift.name}.`
                            : `Grazie! Il ruolo ${payload.label} è già tuo.`}
                  </p>
                  {payload.kind === "giftcard" && order?.issuedGiftCode ? (
                    <p className="mt-4 rounded-2xl bg-espresso/80 px-4 py-3 font-mono text-lg tracking-[0.2em] text-caramel ring-1 ring-caramel/35">
                      {order.issuedGiftCode}
                    </p>
                  ) : null}
                </motion.div>
              ) : null}
            </AnimatePresence>
            {err ? (
              <motion.p initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} className="mt-3 rounded-2xl bg-[#a83a2c]/15 px-4 py-3 text-sm text-[#f0a493] ring-1 ring-[#a83a2c]/30">
                {err}
              </motion.p>
            ) : null}
          </div>

          <div className="relative shrink-0 border-t border-sand/10 bg-roast/95 px-6 py-4 backdrop-blur sm:px-8">
            {step === "ad" ? (
              <button type="button" onClick={goPay} className={cn(primaryCls, "w-full")}>
                Vai al pagamento <ArrowRight className="size-4" />
              </button>
            ) : null}
            {step === "pay" ? (
              <div className="flex items-center gap-3">
                {isSponsor ? backBtn("ad") : null}
                {order && !order.autoCheck ? (
                  <button type="button" disabled={!paypalOpened} onClick={() => setStep("proof")} className={primaryCls}>
                    Ho pagato, continua <ArrowRight className="size-4" />
                  </button>
                ) : (
                  <p className="flex-1 text-center text-xs text-crema/45">{paypalOpened ? "Puoi lasciare aperta questa finestra." : "Dopo il pagamento torna qui."}</p>
                )}
              </div>
            ) : null}
            {step === "proof" ? (
              <div className="flex items-center gap-3">
                {backBtn("pay")}
                <button type="button" disabled={busy || !token} onClick={() => void sendProof()} className={primaryCls}>
                  {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Manda allo staff
                </button>
              </div>
            ) : null}
            {step === "done" ? (
              <div className="flex items-center gap-3">
                {order?.ticketId ? (
                  <a href={`${page("/tickets/")}?ticketId=${encodeURIComponent(order.ticketId)}#${order.ticketId}`} className={primaryCls}>
                    Vedi il riepilogo <ArrowRight className="size-4" />
                  </a>
                ) : (
                  <button type="button" onClick={onClose} className={primaryCls}>
                    Chiudi
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </motion.div>
      </motion.div>
    </AnimatePresence>,
    document.body,
  );
}
