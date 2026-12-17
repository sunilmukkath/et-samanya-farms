import { listObservations, listZones, canPersistFarmData } from "@/db/queries";
import { censusTotals, sectionCensus, type SectionCensus } from "@/lib/census";
import { getRuntimeFarm } from "@/lib/profile";

export type FieldStartStep = "fence" | "count" | "ready";

export type FieldStart = {
  step: FieldStartStep;
  fence: boolean;
  sections: SectionCensus[];
  trees: number;
  plants: number;
  acres: number | null;
  onboarded: boolean;
};

export async function loadFieldStart(): Promise<FieldStart> {
  const runtime = await getRuntimeFarm();
  const persist = canPersistFarmData();
  const zones = persist ? await listZones().catch(() => []) : [];
  const rows = persist ? await listObservations({ domain: "trees", limit: 200 }).catch(() => []) : [];
  const fence = zones.some((zone) => zone.name === "Farm boundary" && zone.polygon);
  const sections = sectionCensus(rows);
  const totals = censusTotals(sections);
  const step: FieldStartStep = !fence ? "fence" : runtime.censusDoneAt ? "ready" : "count";
  return {
    step,
    fence,
    sections,
    trees: totals.trees,
    plants: totals.plants,
    acres: runtime.acres,
    onboarded: Boolean(runtime.onboardedAt),
  };
}
