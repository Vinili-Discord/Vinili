"use client";

import { useEffect, useState } from "react";
import { BOT_FEEDBACK_API, FeedbackApiProvider, SITE_FEEDBACK_API } from "@/lib/feedback-api";
import type { FeedbackCategory, FeedbackScope } from "@/lib/feedback";
import { networkBotMcUnlocked } from "@/lib/site";
import { useAuth } from "@/lib/auth";
import { loadStaffAccess } from "@/lib/staff";
import { FeedbackBoard } from "./FeedbackBoard";

/**
 * Feedback: area (Sito / Discord / Bots / Minecraft) + categoria (Generale / Eventi / Altro).
 * Staff è una bacheca separata con le stesse area+categorie.
 * Bots/MC: pubblici o solo high staff; Bots (community) usa l’archivio feedback bot.
 */
export function SiteFeedback() {
  const { token } = useAuth();
  const [scope, setScope] = useState<FeedbackScope>("discord");
  const [category, setCategory] = useState<FeedbackCategory>("generale");
  const [staffBoard, setStaffBoard] = useState(false);
  const [staffAllowed, setStaffAllowed] = useState(false);
  const [highStaff, setHighStaff] = useState(false);
  const botMcOpen = networkBotMcUnlocked(highStaff);

  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        if (localStorage.getItem("vc-feedback-staff") === "1") setStaffAllowed(true);
      } catch {
        /* ignore */
      }
    }, 0);
    return () => window.clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!token) {
      setHighStaff(false);
      return;
    }
    let alive = true;
    loadStaffAccess(token).then((r) => {
      if (!alive) return;
      setHighStaff(Boolean(r.ok && (r.data.isHighStaff || r.data.canManage)));
    });
    return () => {
      alive = false;
    };
  }, [token]);

  const onStaffAccess = (allowed: boolean) => {
    setStaffAllowed(allowed);
    try {
      if (allowed) localStorage.setItem("vc-feedback-staff", "1");
      else localStorage.removeItem("vc-feedback-staff");
    } catch {
      /* ignore */
    }
  };

  useEffect(() => {
    const read = () => {
      const hash = (location.hash || "").replace(/^#/, "").toLowerCase();
      const params = new URLSearchParams(location.search);
      const onStaff = params.get("board") === "staff";
      setStaffBoard(onStaff);
      if (hash === "bot" || hash.startsWith("bot")) {
        setScope(botMcOpen ? "bots" : "discord");
      } else if (hash === "minecraft" || hash.startsWith("minecraft")) {
        setScope(botMcOpen ? "minecraft" : "discord");
      } else if (hash === "sito" || hash.startsWith("sito")) {
        setScope("sito");
      } else if (hash === "server" || hash === "discord") {
        setScope("discord");
      }
    };
    const t = window.setTimeout(read, 0);
    window.addEventListener("hashchange", read);
    window.addEventListener("popstate", read);
    return () => {
      window.clearTimeout(t);
      window.removeEventListener("hashchange", read);
      window.removeEventListener("popstate", read);
    };
  }, [botMcOpen]);

  useEffect(() => {
    if ((scope === "bots" || scope === "minecraft") && !botMcOpen) setScope("discord");
  }, [scope, botMcOpen]);

  const select = (next: { scope?: FeedbackScope; category?: FeedbackCategory; staffBoard?: boolean }) => {
    const nextScope = next.scope ?? scope;
    const nextCat = next.category ?? category;
    const nextStaff = next.staffBoard ?? staffBoard;
    const safeScope: FeedbackScope =
      !botMcOpen && (nextScope === "bots" || nextScope === "minecraft") ? "discord" : nextScope;
    try {
      const url = new URL(window.location.href);
      if (nextStaff) url.searchParams.set("board", "staff");
      else url.searchParams.delete("board");
      url.hash =
        safeScope === "discord" ? "" : safeScope === "bots" ? "bot" : safeScope === "minecraft" ? "minecraft" : "sito";
      window.history.replaceState(window.history.state, "", url.toString());
    } catch {
      /* ignore */
    }
    if (next.scope !== undefined) setScope(safeScope);
    if (next.category !== undefined) setCategory(nextCat);
    if (next.staffBoard !== undefined) setStaffBoard(nextStaff);
  };

  const bot = !staffBoard && scope === "bots";
  const api = bot ? BOT_FEEDBACK_API : SITE_FEEDBACK_API;
  const title = staffBoard
    ? "Idee per lo staff"
    : scope === "bots"
      ? "Idee per Vinili"
      : scope === "minecraft"
        ? "Idee per Minecraft"
        : scope === "sito"
          ? "Idee per il sito"
          : "Idee e feedback";

  return (
    <FeedbackApiProvider api={api}>
      <FeedbackBoard
        key={`${staffBoard ? "staff" : "community"}-${scope}`}
        title={title}
        highStaff={highStaff}
        area={{
          scope,
          category,
          staffBoard,
          staffAllowed,
          onSelect: select,
          onStaffAccess,
        }}
      />
    </FeedbackApiProvider>
  );
}
