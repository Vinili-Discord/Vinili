import snapshot from "./mc-rules-snapshot.json";
import type { RulesData } from "@/lib/rules";
import { ruleAnchor } from "@/lib/rules";

/** Regolamento Survival RPG (snapshot locale finché non c’è webhook dedicato). */
export const MC_RULES_SNAPSHOT: RulesData = snapshot as RulesData;

export function loadMcRules(): RulesData {
  return MC_RULES_SNAPSHOT;
}

export { ruleAnchor };
