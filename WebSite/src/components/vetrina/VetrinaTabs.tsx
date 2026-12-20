"use client";

import dynamic from "next/dynamic";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Library, PlusCircle, ScrollText, Shield, ThumbsUp } from "lucide-react";

import { VetrinaGate, VetrinaHeader } from "@/components/vetrina/VetrinaChrome";
import { VetrinaHome } from "@/components/vetrina/VetrinaHome";
import { parseVetrinaTab, type VetrinaTabId } from "@/lib/vetrina-tabs";

const MyListings = dynamic(() => import("@/components/bacheca/MyListings").then((m) => m.MyListings));
const SubmitListing = dynamic(() => import("@/components/bacheca/SubmitListing").then((m) => m.SubmitListing));
const ModQueue = dynamic(() => import("@/components/bacheca/ModQueue").then((m) => m.ModQueue));
const VoteListing = dynamic(() => import("@/components/bacheca/VoteListing").then((m) => m.VoteListing));
const CompareListings = dynamic(() => import("@/components/vetrina/CompareListings").then((m) => m.CompareListings));
const Guidelines = dynamic(() => import("@/components/bacheca/Guidelines").then((m) => m.Guidelines));
const ListingPage = dynamic(() => import("@/components/vetrina/ListingPage").then((m) => m.ListingPage));
const ManageListing = dynamic(() => import("@/components/vetrina/manage/ManageListing").then((m) => m.ManageListing));

function Tool({
  tab,
  icon,
  title,
  accent,
  text,
  children,
  gate = true,
}: {
  tab: VetrinaTabId;
  icon: React.ReactNode;
  title: string;
  accent: string;
  text: string;
  children: React.ReactNode;
  gate?: boolean;
}) {
  const body = (
    <>
      <VetrinaHeader icon={icon} kicker={tab === "mod" ? "Staff" : "Vetrina"} title={title} accent={accent} text={text} />
      <div className="pt-10">{children}</div>
    </>
  );
  return gate ? <VetrinaGate>{body}</VetrinaGate> : body;
}

function VetrinaTabsInner() {
  const sp = useSearchParams();
  const tab = parseVetrinaTab(sp.get("t"));

  if (tab === "home") {
    return (
      <VetrinaGate>
        <VetrinaHome />
      </VetrinaGate>
    );
  }

  if (tab === "le-mie") {
    return (
      <Tool tab={tab} icon={<Library />} title="Le tue" accent="schede" text="Le tue bozze, le schede pubblicate e quelle che segui per sapere quando puoi votare o fare un bump.">
        <MyListings />
      </Tool>
    );
  }

  if (tab === "invia") {
    return (
      <Tool
        tab={tab}
        icon={<PlusCircle />}
        title="Metti in"
        accent="vetrina"
        text="Presenta il tuo server o il tuo bot: compila la scheda e, dopo il controllo dello staff, compare nella Vetrina."
      >
        <SubmitListing />
      </Tool>
    );
  }

  if (tab === "mod") {
    return (
      <Tool tab={tab} icon={<Shield />} title="Coda di" accent="moderazione" text="Schede in attesa: controlla, approva o rimanda indietro con un motivo.">
        <ModQueue />
      </Tool>
    );
  }

  if (tab === "vota") {
    return (
      <Tool
        tab={tab}
        icon={<ThumbsUp />}
        title="Dai il tuo"
        accent="voto"
        text="Ogni voto fa salire la scheda nell’elenco, così la trovano più persone. Ci vogliono pochi secondi."
      >
        <VoteListing />
      </Tool>
    );
  }

  if (tab === "confronta") {
    return (
      <VetrinaGate>
        <CompareListings />
      </VetrinaGate>
    );
  }

  if (tab === "scheda") {
    return (
      <VetrinaGate>
        <ListingPage />
      </VetrinaGate>
    );
  }

  if (tab === "modifica") {
    return (
      <VetrinaGate>
        <ManageListing />
      </VetrinaGate>
    );
  }

  return (
    <Tool
      tab="linee-guida"
      icon={<ScrollText />}
      title="Linee"
      accent="guida"
      text="Come scrivere una recensione utile, cosa è vietato e come gestiamo le segnalazioni."
      gate={false}
    >
      <Guidelines />
    </Tool>
  );
}

function VetrinaTabsFallback() {
  return <div className="mx-auto h-96 max-w-6xl animate-pulse rounded-3xl bg-roast/50" />;
}

/** Hub Vetrina `/vetrina/?t=` + home `?kind=`. */
export function VetrinaTabs() {
  return (
    <Suspense fallback={<VetrinaTabsFallback />}>
      <VetrinaTabsInner />
    </Suspense>
  );
}
