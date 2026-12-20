import type { LucideIcon } from "lucide-react";
import {
  Activity,
  BookOpen,
  Brain,
  CalendarDays,
  CircleHelp,
  ClipboardList,
  Cookie,
  Database,
  Disc3,
  Download,
  FileText,
  Flag,
  Gamepad2,
  Gem,
  GraduationCap,
  Grid3x3,
  Handshake,
  Heart,
  Headphones,
  Home,
  Inbox,
  Info,
  ScrollText,
  Shield,
  LayoutDashboard,
  Lightbulb,
  Map,
  MessagesSquare,
  Scale,
  ShoppingBag,
  Sparkles,
  Star,
  Swords,
  ThumbsUp,
  Ticket,
  TreePine,
  Trophy,
  Pickaxe,
  Pin,
  Users,
} from "lucide-react";
import type { EventoPageId } from "@/lib/evento-starwars";

/** Icone snav — stesse voci del sito vecchio (Font Awesome → Lucide). */
export const NAV_ICONS: Record<string, LucideIcon> = {
  "nav.wiki": Map,
  "nav.sponsor": Handshake,
  "nav.mcStore": Pickaxe,
  "nav.support": Heart,
  "nav.community": Users,
  "nav.games": Gamepad2,
  "nav.requests": Inbox,
  "nav.info": Info,
  "footer.status": Activity,
  "footer.installApp": Download,
  "footer.terms": ScrollText,
  "footer.privacy": Shield,
  "footer.cookies": Cookie,
  "footer.yourData": Database,
  "footer.guidelines": BookOpen,
  "nav.main": Map,
  "nav.voteServer": ThumbsUp,
  "nav.reviews": Star,
  "nav.donations": ShoppingBag,
  "nav.perks": Gem,
  "nav.users": Trophy,
  "nav.roles": Shield,
  "nav.rules": FileText,
  "nav.faq": CircleHelp,
  "nav.confessionale": MessagesSquare,
  "nav.propositi": Sparkles,
  "nav.bachecaWall": Pin,
  "nav.wordle": Grid3x3,
  "nav.musicQuiz": Headphones,
  "nav.quiz": Brain,
  "nav.albero": TreePine,
  "nav.wrapped": Disc3,
  "nav.evento": Sparkles,
  "nav.appeals": Scale,
  "nav.applications": ClipboardList,
  "nav.suggestions": Lightbulb,
  "nav.tickets": Ticket,
  "mc.negozio": ShoppingBag,
  "mc.regole": FileText,
  "mc.vota": ThumbsUp,
  "mc.candidature": ClipboardList,
  "mc.sanzioni": Shield,
  "mc.appelli": Scale,
  "mc.ticket": Ticket,
};

/** Icone distinte per le voci nav dell’evento Star Wars. */
export const EVENTO_NAV_ICONS: Record<EventoPageId | "sito", LucideIcon> = {
  hub: LayoutDashboard,
  fazione: Shield,
  classifiche: Trophy,
  avvento: CalendarDays,
  smistamento: Swords,
  accademia: GraduationCap,
  gara: Flag,
  miniera: Gem,
  puzzle: Grid3x3,
  sito: Home,
};

export function NavIcon({ labelKey, className = "size-3.5 shrink-0 opacity-80" }: { labelKey: string; className?: string }) {
  const Icon = NAV_ICONS[labelKey];
  if (!Icon) return null;
  return <Icon className={className} aria-hidden strokeWidth={2} />;
}

export function EventoNavIcon({
  id,
  className = "size-3.5 shrink-0 opacity-75",
}: {
  id: EventoPageId | "sito";
  className?: string;
}) {
  const Icon = EVENTO_NAV_ICONS[id] || Sparkles;
  return <Icon className={className} aria-hidden strokeWidth={2} />;
}
