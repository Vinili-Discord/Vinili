"use client";

import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { PaymentCheckoutModal, type PaymentCheckoutPayload } from "@/components/checkout/PaymentCheckoutModal";
import { craftingStorePackageUrl } from "@/lib/craftingStore";
import { showToast } from "@/components/ui";

type Props = {
  packId: string;
  label: string;
  amountEuro: number;
  /** giftcard | mc_pack */
  kind?: "giftcard" | "mc_pack";
  className?: string;
  style?: React.CSSProperties;
  children?: React.ReactNode;
};

/** CTA store MC: giftcard → checkout Vinili; altri pack → CraftingStore (buy.vinili.xyz). */
export function McStoreBuyCta({ packId, label, amountEuro, kind, className, style, children }: Props) {
  const { token, ready, login } = useAuth();
  const [open, setOpen] = useState(false);
  const resolvedKind: "giftcard" | "mc_pack" =
    kind || (String(packId).startsWith("gift-") ? "giftcard" : "mc_pack");
  const isGiftcard = resolvedKind === "giftcard";
  const payload: PaymentCheckoutPayload = {
    kind: resolvedKind,
    label,
    amountEuro,
    tier: packId,
  };

  const onClick = () => {
    if (isGiftcard) {
      if (!ready) return;
      if (!token) {
        login();
        return;
      }
      setOpen(true);
      return;
    }

    const href = craftingStorePackageUrl(packId);
    if (!href) {
      showToast("Pacchetto in arrivo: checkout CraftingStore non ancora collegato.", true);
      return;
    }
    window.open(href, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <button type="button" onClick={onClick} className={className} style={style}>
        {children || "Acquista"}
      </button>
      {isGiftcard ? (
        <PaymentCheckoutModal open={open} onClose={() => setOpen(false)} payload={payload} />
      ) : null}
    </>
  );
}
