import { insertTask, listAnimals, listObservations, listTasks, listTrees } from "@/db/queries";
import type { ObservationDomain, TaskRow } from "@/db/schema";
import { evaluateFarmRules } from "@/lib/iot/rules";
import { phiHolds, phiLabel } from "@/lib/phi";
import { getRuntimeFarm } from "@/lib/profile";

const DAY = 24 * 60 * 60 * 1000;

function daysAgo(date: Date | string | null | undefined) {
  if (!date) return Infinity;
  return (Date.now() - new Date(date).getTime()) / DAY;
}

export async function deriveFarmTasks(): Promise<TaskRow[]> {
  const runtime = await getRuntimeFarm();
  const modules = new Set(runtime.modules);
  const [trees, observations, existing] = await Promise.all([
    listTrees(),
    listObservations({ limit: 200 }),
    listTasks(true),
  ]);
  const lastByDomain: Record<string, Date> = {};
  const lastSoilAction = observations.find(
    (row) => row.domain === "soil" && (row.details?.action === "Compost" || row.note?.toLowerCase().includes("compost")),
  );
  const lastRain = observations.find((row) => row.domain === "rain");
  const lastHarvest = observations.find((row) => row.domain === "harvest");
  const lastKit = observations.find((row) => row.domain === "kit" || row.details?.irrigationMinutes);
  for (const row of observations) {
    if (!lastByDomain[row.domain] || row.occurredAt > lastByDomain[row.domain]) {
      lastByDomain[row.domain] = row.occurredAt;
    }
  }

  const wanted: { title: string; domain: ObservationDomain | null; treeId: string | null }[] = [];

  if (modules.has("trees")) {
    for (const tree of trees) {
      if (tree.health !== "watch" && tree.health !== "stressed") continue;
      const last = observations.find((row) => row.treeId === tree.id);
      if (daysAgo(last?.occurredAt ?? tree.updatedAt) >= 3) {
        wanted.push({
          title: `Recheck ${tree.species} (${tree.health})`,
          domain: "plant_health",
          treeId: tree.id,
        });
      }
    }
  }

  if (runtime.domains.some((d) => d.slug === "rain") && daysAgo(lastByDomain.rain) >= 7) {
    wanted.push({ title: "Log rain and pond level", domain: "rain", treeId: null });
  }
  if (runtime.domains.some((d) => d.slug === "soil") && daysAgo(lastSoilAction?.occurredAt ?? lastByDomain.soil) >= 9) {
    wanted.push({ title: "Turn compost / note the heap", domain: "soil", treeId: null });
  }
  if (runtime.domains.some((d) => d.slug === "kit") && lastRain && daysAgo(lastRain.occurredAt) <= 2 && daysAgo(lastKit?.occurredAt) >= 2) {
    wanted.push({ title: "Inspect drip after rain", domain: "kit", treeId: null });
  }
  if (runtime.domains.some((d) => d.slug === "harvest") && daysAgo(lastHarvest?.occurredAt) >= 6) {
    wanted.push({ title: "Walk harvest beds", domain: "harvest", treeId: null });
  }
  if (modules.has("animals")) {
    const herd = (await listAnimals()).filter((animal) => animal.status === "active");
    const lastDeworm = observations.find((row) => row.domain === "animals" && row.details?.animalEvent === "Deworm");
    const planned = existing.some((task) => !task.completedAt && task.title.startsWith("Deworm the goats"));
    if (herd.length && !planned && daysAgo(lastDeworm?.occurredAt) >= 90) {
      wanted.push({ title: "Deworm the goats", domain: "animals", treeId: null });
    }
  }
  for (const hold of phiHolds(observations)) {
    wanted.push({
      title: `${hold.crop}: ${phiLabel(hold.until)}${hold.product ? ` after ${hold.product}` : ""}`,
      domain: "harvest",
      treeId: null,
    });
  }

  const openTitles = new Set(
    existing.filter((task) => !task.completedAt).map((task) => `${task.title}|${task.treeId ?? ""}`),
  );

  const created: TaskRow[] = [];
  for (const item of wanted.slice(0, 20)) {
    const key = `${item.title}|${item.treeId ?? ""}`;
    if (openTitles.has(key)) continue;
    created.push(
      await insertTask({
        title: item.title,
        dueAt: new Date(),
        source: "ai",
        domain: item.domain,
        treeId: item.treeId,
        plotId: null,
        animalId: null,
        completedAt: null,
        completedObservationId: null,
      }),
    );
  }

  await evaluateFarmRules().catch(() => undefined);
  return created;
}
