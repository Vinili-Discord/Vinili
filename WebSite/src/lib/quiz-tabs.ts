import { page } from "@/lib/site";

export type QuizMusicView = "hub" | "crea" | "pack" | "party";
export type QuizNumeriView = "hub" | "gioca";

export function quizMusicHref(view: QuizMusicView = "hub", extra?: Record<string, string>): string {
  if (view === "hub") return page("/quiz/?t=music");
  const qs = new URLSearchParams({ t: "music", view, ...(extra || {}) });
  return page(`/quiz/?${qs.toString()}`);
}

export function quizNumeriHref(view: QuizNumeriView = "hub", extra?: Record<string, string>): string {
  if (view === "hub") return page("/quiz/?t=numeri");
  const qs = new URLSearchParams({ t: "numeri", view, ...(extra || {}) });
  return page(`/quiz/?${qs.toString()}`);
}

export function parseQuizMusicView(raw: string | null | undefined): QuizMusicView {
  const v = String(raw || "hub")
    .trim()
    .toLowerCase();
  if (v === "crea" || v === "pack" || v === "party") return v;
  return "hub";
}

export function parseQuizNumeriView(raw: string | null | undefined): QuizNumeriView {
  const v = String(raw || "hub")
    .trim()
    .toLowerCase();
  return v === "gioca" ? "gioca" : "hub";
}
