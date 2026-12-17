"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  acknowledgeAlert,
  canPersistFarmData,
  completeTask,
  getDevice,
  getTree,
  getTask,
  insertAnimal,
  insertDevice,
  insertLedger,
  insertObservation,
  insertPlantStand,
  insertPlot,
  insertTask,
  insertTree,
  insertWorker,
  listAnimals,
  listObservations,
  listPlantStands,
  listTasks,
  listWorkers,
  nearbyTrees,
  saveFarmBoundary,
  saveFarmProfileRecord,
  updateAnimal,
  updatePlot,
  updateTask,
  updateTree,
  updateWorker,
  upsertSpecies,
  getStudy,
  insertStudy,
  insertStudyNote,
  insertTeamMember,
  listTeam,
  updateStudy,
  updateTeamMember,
} from "@/db/queries";
import { parseTeamInput } from "@/lib/team";
import { studyTopics } from "@/lib/research";
import type {
  AiSuggestion,
  DeviceKind,
  DeviceProtocol,
  GeoPolygon,
  LedgerKind,
  ObservationDetails,
  ObservationDomain,
  ObservationSource,
  PlotKind,
  TreeHabit,
  TreeHealth,
  WorkerDay,
} from "@/db/schema";
import { requireAdmin, requireOperator, sessionRole } from "@/lib/admin";
import { askFarm, askGuide } from "@/lib/ask";
import { loadFieldGuide, type GuideScale } from "@/lib/guide";
import { generateFarmBrief } from "@/lib/brief";
import { dayFacts, daySummaryText } from "@/lib/day-summary";
import { istDateKey, istDayStart, isValidDateKey } from "@/lib/farm-day";
import { detailsFromFields, resolveFieldOptions } from "@/lib/capture";
import { applyPhi } from "@/lib/phi";
import { parseSpokenLog } from "@/lib/voice-log";
import { isObservationDomain, plotKindOptions } from "@/lib/farm";
import { polygonAcres } from "@/lib/geo";
import { hashDeviceToken, mintDeviceToken } from "@/lib/iot/tokens";
import { actuationAllowed, recordActuation } from "@/lib/iot/ota";
import { isPackId } from "@/lib/packs/resolve";
import type { FarmProfile, PackId } from "@/lib/packs/types";
import { biomeById } from "@/lib/profiles/biomes";
import { clearFarmProfileCache, getFarmProfile, getRuntimeFarm } from "@/lib/profile";
import { uploadPhoto } from "@/lib/photos";
import { deriveFarmTasks } from "@/lib/tasks";
import { suggestFromImage, visionPackForDomain, type VisionPack } from "@/lib/vision";
import { getFarmWeather, weatherSnapshot } from "@/lib/weather";

function revalidateAdmin() {
  revalidatePath("/admin");
  revalidatePath("/admin/map");
  revalidatePath("/admin/log");
  revalidatePath("/admin/brief");
  revalidatePath("/admin/tasks");
  revalidatePath("/admin/search");
  revalidatePath("/admin/season");
  revalidatePath("/admin/ledger");
  revalidatePath("/admin/plots");
  revalidatePath("/admin/animals");
  revalidatePath("/admin/nodes");
  revalidatePath("/admin/stands");
  revalidatePath("/admin/setup");
  revalidatePath("/admin/today");
  revalidatePath("/admin/workers");
  revalidatePath("/admin/team");
  revalidatePath("/admin/research");
  revalidatePath("/harvest");
}

function str(form: FormData, key: string) {
  const value = form.get(key);
  if (typeof value !== "string") return "";
  return value.trim();
}

function num(form: FormData, key: string) {
  const value = str(form, key);
  if (!value) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function photoFile(form: FormData) {
  const file = form.get("photo");
  return file instanceof File && file.size > 0 ? file : null;
}

function healthValue(value: string): TreeHealth {
  if (value === "watch" || value === "stressed" || value === "dead") return value;
  return "healthy";
}

function habitValue(value: string): TreeHabit | null {
  if (value === "sapling" || value === "young" || value === "mature") return value;
  return null;
}

function sourceValue(value: string, role: "operator" | "staff" | null): ObservationSource {
  if (value === "sensor" || value === "drone" || value === "voice") return value;
  if (role === "staff") return "staff";
  return "operator";
}

function detailsFromForm(_domain: ObservationDomain, form: FormData, fields: import("@/lib/packs/types").CaptureField[]): ObservationDetails {
  const details = detailsFromFields(fields, form);
  const sensorId = str(form, "sensorId");
  if (sensorId) details.sensorId = sensorId;
  const voiceLang = str(form, "voiceLang");
  if (voiceLang) details.voiceLang = voiceLang;
  const aiRaw = str(form, "aiSuggestion");
  if (aiRaw) {
    try {
      details.aiSuggestion = JSON.parse(aiRaw) as AiSuggestion;
    } catch {
      /* ignore */
    }
  }
  return details;
}

export async function createObservationAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) {
    return { ok: false as const, error: "Add Railway DATABASE_URL to save logs on Vercel." };
  }

  const domainRaw = str(formData, "domain");
  if (!isObservationDomain(domainRaw)) {
    return { ok: false as const, error: "Pick a farm domain." };
  }

  let photoUrl: string | null = null;
  try {
    const file = photoFile(formData);
    photoUrl = file ? await uploadPhoto(file) : null;
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }

  const weather = weatherSnapshot(await getFarmWeather());
  const runtime = await getRuntimeFarm();
  const details = detailsFromForm(domainRaw, formData, runtime.domainBySlug[domainRaw]?.fields ?? []);
  if (domainRaw === "plant_health") applyPhi(details);
  const treeId = str(formData, "treeId") || null;
  const plotId = str(formData, "plotId") || null;
  const animalId = str(formData, "animalId") || null;
  const plantStandId = str(formData, "plantStandId") || details.plantStandId || null;
  const role = await sessionRole(session);
  const source = sourceValue(str(formData, "source"), role);

  const saved = await insertObservation({
    domain: domainRaw,
    occurredAt: whenQueued(formData),
    note: str(formData, "note") || null,
    photoUrl,
    lat: num(formData, "lat"),
    lng: num(formData, "lng"),
    accuracyM: num(formData, "accuracyM"),
    weather,
    details: Object.keys(details).length ? details : null,
    treeId,
    plotId,
    animalId,
    plantStandId,
    source,
    createdBy: session.user?.email ?? null,
  });

  if (treeId && domainRaw === "plant_health") {
    const severity = details.severity;
    if (severity === "watch" || severity === "stressed" || severity === "dead" || severity === "healthy") {
      await updateTree(treeId, { health: severity });
    }
  }

  if (domainRaw === "animals" && details.animalEvent) {
    await applyAnimalEvent(details, animalId, saved.id, session.user?.email ?? null);
  }

  revalidateAdmin();
  return { ok: true as const, id: saved.id };
}

/**
 * An entry sent from the phone's waiting list keeps the time it was written,
 * not the time the signal came back. Anything odd falls back to now.
 */
function whenQueued(form: FormData) {
  const raw = str(form, "queuedAt");
  if (!raw) return new Date();
  const at = new Date(raw);
  const now = Date.now();
  if (Number.isNaN(at.getTime()) || at.getTime() > now || now - at.getTime() > 30 * 24 * 60 * 60 * 1000) {
    return new Date();
  }
  return at;
}

const herdTaskTitles: Record<string, string> = {
  Deworm: "Deworm the goats",
  Vaccine: "Vaccinate the goats",
};

/** Goat records that change the herd: kids join it, deaths and sales leave it, and the next dose goes on the work list. */
async function applyAnimalEvent(
  details: ObservationDetails,
  animalId: string | null,
  observationId: string,
  createdBy: string | null,
) {
  const event = details.animalEvent ?? "";
  const runtime = await getRuntimeFarm();
  const herd = animalId ? await listAnimals() : [];
  const animal = animalId ? herd.find((row) => row.id === animalId) : undefined;

  if (event === "Kidding" && details.kidsBorn && details.kidsBorn > 0) {
    const count = Math.min(Math.round(details.kidsBorn), 6);
    const today = istDateKey();
    for (let i = 1; i <= count; i += 1) {
      await insertAnimal({
        name: animal ? `${animal.name} kid ${i}` : `Kid ${today} ${i}`,
        species: animal?.species ?? runtime.defaultAnimalKind,
        sex: null,
        tag: null,
        bornOn: istDayStart(today),
        status: "active",
        note: animal ? `Born to ${animal.name}` : "Born on the farm",
      });
    }
  }
  if (animal && (event === "Death" || event === "Sold")) {
    await updateAnimal(animal.id, { status: event === "Death" ? "dead" : "sold" });
  }

  const title = herdTaskTitles[event];
  if (title) {
    const open = await listTasks(false);
    for (const task of open) {
      if (task.title.startsWith(title)) await completeTask(task.id, observationId);
    }
    if (details.nextDueOn && isValidDateKey(details.nextDueOn)) {
      await insertTask({
        title,
        dueAt: istDayStart(details.nextDueOn),
        source: "human",
        domain: "animals",
        treeId: null,
        plotId: null,
        animalId: null,
        completedAt: null,
        completedObservationId: null,
        note: details.product ? `Last time: ${details.product}` : null,
        createdBy,
      });
    }
  }
}

export async function createTreeAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) {
    return { ok: false as const, error: "Add Railway DATABASE_URL to save trees on Vercel." };
  }

  const lat = num(formData, "lat");
  const lng = num(formData, "lng");
  if (lat == null || lng == null) {
    return { ok: false as const, error: "GPS or a map pin is required." };
  }

  const species = str(formData, "species");
  if (!species) return { ok: false as const, error: "Choose or type a species." };

  const force = str(formData, "force") === "1";
  if (!force) {
    const nearby = await nearbyTrees(lat, lng);
    if (nearby[0]) {
      return {
        ok: false as const,
        duplicate: {
          id: nearby[0].item.id,
          species: nearby[0].item.species,
          meters: Math.round(nearby[0].meters * 10) / 10,
        },
      };
    }
  }

  await upsertSpecies(species, str(formData, "tamil") || null);

  let photoUrl: string | null = null;
  try {
    const file = photoFile(formData);
    photoUrl = file ? await uploadPhoto(file) : null;
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }
  const health = healthValue(str(formData, "health"));
  const habit = habitValue(str(formData, "habit"));
  const plantingYear = num(formData, "plantingYear");
  const note = str(formData, "note") || null;
  const aiRaw = str(formData, "aiSuggestion");
  let aiSuggestion: AiSuggestion | null = null;
  if (aiRaw) {
    try {
      aiSuggestion = JSON.parse(aiRaw) as AiSuggestion;
    } catch {
      aiSuggestion = null;
    }
  }

  const tree = await insertTree({
    lat,
    lng,
    accuracyM: num(formData, "accuracyM"),
    species,
    plantingYear,
    plantedOn: null,
    health,
    habit,
    photoUrl,
    aiSuggestion,
    zone: str(formData, "zone") || null,
    note,
  });

  const weather = weatherSnapshot(await getFarmWeather());
  await insertObservation({
    domain: "trees",
    occurredAt: new Date(),
    note: note ?? `Census: ${species}`,
    photoUrl,
    lat,
    lng,
    accuracyM: num(formData, "accuracyM"),
    weather,
    details: { crop: species, action: "census" },
    treeId: tree.id,
    plotId: str(formData, "plotId") || null,
    animalId: null,
    source: (await sessionRole(session)) === "staff" ? "staff" : "operator",
    createdBy: session.user?.email ?? null,
  });

  revalidateAdmin();
  return { ok: true as const, id: tree.id };
}

export async function updateTreeAction(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "id");
  if (!id) return { ok: false as const, error: "Missing tree." };

  const species = str(formData, "species");
  const patch: Parameters<typeof updateTree>[1] = {
    health: healthValue(str(formData, "health")),
    habit: habitValue(str(formData, "habit")),
    plantingYear: num(formData, "plantingYear"),
    note: str(formData, "note") || null,
    zone: str(formData, "zone") || null,
  };
  if (species) {
    await upsertSpecies(species);
    patch.species = species;
  }
  const lat = num(formData, "lat");
  const lng = num(formData, "lng");
  if (lat != null && lng != null) {
    patch.lat = lat;
    patch.lng = lng;
    patch.accuracyM = num(formData, "accuracyM");
  }
  const file = photoFile(formData);
  if (file) patch.photoUrl = await uploadPhoto(file);

  await updateTree(id, patch);
  revalidateAdmin();
  return { ok: true as const };
}

export async function suggestTreeVisionAction(formData: FormData) {
  await requireAdmin();
  const file = photoFile(formData);
  if (!file) return { ok: false as const, error: "Take a photo first." };
  const packRaw = str(formData, "pack") as VisionPack | "";
  const domainRaw = str(formData, "domain");
  const pack: VisionPack =
    packRaw === "tree" || packRaw === "plant_health" || packRaw === "compost" || packRaw === "cattle"
      ? packRaw
      : isObservationDomain(domainRaw)
        ? visionPackForDomain(domainRaw)
        : "tree";
  const suggestion = await suggestFromImage(file, pack);
  if (!suggestion) {
    return { ok: false as const, error: "Vision is off or could not read this photo." };
  }
  return { ok: true as const, suggestion };
}

export async function askFarmAction(question: string) {
  await requireAdmin();
  return askFarm(question);
}

export async function askGuideAction(question: string, scale: GuideScale) {
  await requireAdmin();
  const guide = await loadFieldGuide(scale === "home" ? "home" : "farm", { satellite: false });
  return askGuide(question, guide);
}

export async function suggestVoiceLogAction(formData: FormData) {
  await requireAdmin();
  const transcript = str(formData, "transcript");
  const domainRaw = str(formData, "domain");
  if (!transcript || !isObservationDomain(domainRaw)) {
    return { ok: false as const, error: "Speak a note first." };
  }
  const runtime = await getRuntimeFarm();
  const fields = runtime.domainBySlug[domainRaw]?.fields ?? [];
  const [animals, plantStands] = await Promise.all([listAnimals(), listPlantStands()]);
  const resolved = fields.map((field) => ({
    name: field.name,
    label: field.label,
    ...resolveFieldOptions(field, runtime, { animals, plantStands }),
  }));
  const fill = await parseSpokenLog(transcript, fields, resolved);
  if (!fill) return { ok: false as const, error: "Could not hear that." };
  return { ok: true as const, fill };
}

export async function saveBoundaryAction(points: { lat: number; lng: number }[]) {
  await requireAdmin();
  if (points.length < 3) return { ok: false as const, error: "Walk at least three points." };
  const ring = [...points];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first.lat !== last.lat || first.lng !== last.lng) ring.push(first);
  const polygon: GeoPolygon = {
    type: "Polygon",
    coordinates: [ring.map((point) => [point.lng, point.lat])],
  };
  await saveFarmBoundary(polygon);
  const acres = polygonAcres(ring);
  if (acres > 0) {
    const profile = await getFarmProfile();
    await saveFarmProfileRecord({ ...profile, acres });
    clearFarmProfileCache();
  }
  revalidateAdmin();
  return { ok: true as const, acres };
}

export async function suggestSectionCountAction(formData: FormData) {
  await requireAdmin();
  const file = photoFile(formData);
  if (!file) return { ok: false as const, error: "Take a photo of this section first." };
  const { countSectionFromImage } = await import("@/lib/section-count");
  const guess = await countSectionFromImage(file);
  if (!guess) return { ok: false as const, error: "Vision is off or could not count this photo." };
  return { ok: true as const, guess };
}

export async function saveSectionCountAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) {
    return { ok: false as const, error: "Add Railway DATABASE_URL to save the census." };
  }
  const trees = num(formData, "trees");
  const plants = num(formData, "plants");
  if (trees == null && plants == null) {
    return { ok: false as const, error: "Enter how many trees and plants you see." };
  }
  let plotId = str(formData, "plotId") || null;
  let section = str(formData, "section");
  if (!plotId && section) {
    const plot = await insertPlot({
      name: section,
      kind: "trees",
      polygon: null,
      note: "Named while counting a section from a photo.",
    });
    plotId = plot.id;
  }
  if (!section && plotId) section = "Section";
  if (!section) return { ok: false as const, error: "Name this belt, bed, or yard." };

  let photoUrl: string | null = null;
  try {
    const file = photoFile(formData);
    photoUrl = file ? await uploadPhoto(file) : null;
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }

  const treeCount = Math.max(0, Math.round(trees ?? 0));
  const plantCount = Math.max(0, Math.round(plants ?? 0));
  const weather = weatherSnapshot(await getFarmWeather());
  await insertObservation({
    domain: "trees",
    occurredAt: new Date(),
    note: str(formData, "note") || `${section}: ${treeCount} trees, ${plantCount} plants`,
    photoUrl,
    lat: num(formData, "lat"),
    lng: num(formData, "lng"),
    accuracyM: num(formData, "accuracyM"),
    weather,
    details: {
      action: "section-count",
      section,
      treeCount,
      plantCount,
      crop: str(formData, "species") || undefined,
    },
    treeId: null,
    plotId,
    animalId: null,
    source: (await sessionRole(session)) === "staff" ? "staff" : "operator",
    createdBy: session.user?.email ?? null,
  });
  revalidateAdmin();
  return { ok: true as const, plotId, trees: treeCount, plants: plantCount };
}

export async function finishTreeCountAction() {
  await requireAdmin();
  const rows = await listObservations({ domain: "trees", limit: 200 });
  const counted = rows.some((row) => row.details?.action === "section-count");
  if (!counted) return;
  const profile = await getFarmProfile();
  if (!profile.censusDoneAt) {
    await saveFarmProfileRecord({ ...profile, censusDoneAt: new Date().toISOString() });
    clearFarmProfileCache();
  }
  revalidateAdmin();
  redirect("/admin");
}

export async function clearBoundaryAction() {
  await requireAdmin();
  await saveFarmBoundary(null);
  revalidateAdmin();
  return { ok: true as const };
}

export async function getTreeDetailAction(id: string) {
  await requireAdmin();
  const tree = await getTree(id);
  if (!tree) return null;
  const notes = await listObservations({ treeId: id, limit: 8 });
  return {
    tree: {
      ...tree,
      plantedOn: tree.plantedOn ? new Date(tree.plantedOn).toISOString() : null,
      createdAt: tree.createdAt.toISOString(),
      updatedAt: tree.updatedAt.toISOString(),
    },
    notes: notes.map((row) => ({
      id: row.id,
      domain: row.domain,
      note: row.note,
      occurredAt: row.occurredAt.toISOString(),
      photoUrl: row.photoUrl,
    })),
  };
}

export async function refreshBriefAction() {
  await requireAdmin();
  if (!canPersistFarmData()) return;
  await generateFarmBrief("weekly");
  revalidateAdmin();
}

export async function deriveTasksAction() {
  await requireAdmin();
  if (!canPersistFarmData()) return;
  await deriveFarmTasks();
  revalidateAdmin();
}

export async function completeTaskAction(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "id");
  if (!id) return;
  await completeTask(id, null);
  revalidateAdmin();
}

/** Mark a job done, with an optional photo and line, so the proof sits in the log. */
export async function finishTaskAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) return { ok: false as const, error: "Add Railway DATABASE_URL to save on Vercel." };
  const id = str(formData, "id");
  const task = id ? await getTask(id) : null;
  if (!task) return { ok: false as const, error: "That job is gone." };
  if (task.completedAt) return { ok: true as const };

  let photoUrl: string | null = null;
  try {
    const file = photoFile(formData);
    photoUrl = file ? await uploadPhoto(file) : null;
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }
  const note = str(formData, "note");
  let observationId: string | null = null;
  if (photoUrl || note) {
    const role = await sessionRole(session);
    const domain: ObservationDomain = task.domain ?? "activity";
    const saved = await insertObservation({
      domain,
      occurredAt: whenQueued(formData),
      note: [`Done: ${task.title}`, note].filter(Boolean).join(". "),
      photoUrl,
      lat: null,
      lng: null,
      accuracyM: null,
      weather: weatherSnapshot(await getFarmWeather()),
      details: domain === "activity" ? { activityType: "Job done" } : null,
      treeId: task.treeId,
      plotId: task.plotId,
      animalId: task.animalId,
      plantStandId: null,
      source: sourceValue("", role),
      createdBy: session.user?.email ?? null,
    });
    observationId = saved.id;
  }
  await completeTask(task.id, observationId);
  revalidateAdmin();
  return { ok: true as const };
}

/** A job someone hands out, with a day it is due and who should do it. */
export async function createTaskAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) return;
  const title = str(formData, "title");
  if (!title) return;
  const due = str(formData, "dueOn");
  const domain = str(formData, "domain");
  await insertTask({
    title: title.slice(0, 140),
    dueAt: isValidDateKey(due) ? istDayStart(due) : null,
    source: "human",
    domain: isObservationDomain(domain) ? domain : null,
    treeId: null,
    plotId: null,
    animalId: null,
    completedAt: null,
    completedObservationId: null,
    assignee: str(formData, "assignee") || null,
    note: str(formData, "note") || null,
    createdBy: session.user?.email ?? null,
  });
  revalidateAdmin();
}

export async function moveTaskAction(formData: FormData) {
  await requireOperator();
  const id = str(formData, "id");
  const due = str(formData, "dueOn");
  if (!id) return;
  await updateTask(id, { dueAt: isValidDateKey(due) ? istDayStart(due) : null });
  revalidateAdmin();
}

export async function createWorkerAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) return;
  const name = str(formData, "name");
  if (!name) return;
  const operator = (await sessionRole(session)) === "operator";
  const rate = num(formData, "dailyRate");
  await insertWorker({
    name: name.slice(0, 60),
    dailyRate: operator && rate != null && rate >= 0 ? Math.round(rate) : null,
    phone: str(formData, "phone") || null,
    active: true,
  });
  revalidateAdmin();
}

export async function updateWorkerAction(formData: FormData) {
  await requireOperator();
  const id = str(formData, "id");
  if (!id) return;
  const patch: Parameters<typeof updateWorker>[1] = {};
  const rate = num(formData, "dailyRate");
  if (formData.has("dailyRate")) patch.dailyRate = rate != null && rate >= 0 ? Math.round(rate) : null;
  const active = str(formData, "active");
  if (active === "yes" || active === "no") patch.active = active === "yes";
  const name = str(formData, "name");
  if (name) patch.name = name.slice(0, 60);
  await updateWorker(id, patch);
  revalidateAdmin();
}

/**
 * The day report: one screen, saved as the usual entries so the log, the water card,
 * the herd and the weekly brief all pick it up.
 */
export async function saveDayReportAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) {
    return { ok: false as const, error: "Add Railway DATABASE_URL to save logs on Vercel." };
  }
  const occurredAt = whenQueued(formData);
  const requestedDay = str(formData, "reportDate");
  const reportDate = isValidDateKey(requestedDay) ? requestedDay : istDateKey(occurredAt);
  const reportId = str(formData, "reportId") || crypto.randomUUID();
  const role = await sessionRole(session);
  const source = sourceValue("", role);
  const createdBy = session.user?.email ?? null;
  const runtime = await getRuntimeFarm();

  const files = formData
    .getAll("photos")
    .filter((value): value is File => value instanceof File && value.size > 0)
    .slice(0, 5);
  const photoUrls: string[] = [];
  try {
    for (const file of files) {
      const url = await uploadPhoto(file);
      if (url) photoUrls.push(url);
    }
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }

  const roster = await listWorkers(true);
  const workers: WorkerDay[] = [];
  for (const raw of formData.getAll("attendance")) {
    if (typeof raw !== "string") continue;
    const [workerId, day] = raw.split(":");
    const worker = roster.find((row) => row.id === workerId);
    if (!worker || (day !== "full" && day !== "half")) continue;
    workers.push({ workerId: worker.id, name: worker.name, day, rate: worker.dailyRate });
  }
  const extraHelpers = Math.max(0, Math.min(50, Math.round(num(formData, "extraHelpers") ?? 0)));
  const workDone = str(formData, "workDone");

  const weather = weatherSnapshot(await getFarmWeather());
  const base = {
    occurredAt,
    lat: num(formData, "lat"),
    lng: num(formData, "lng"),
    accuracyM: num(formData, "accuracyM"),
    weather,
    treeId: null,
    plotId: null,
    animalId: null,
    plantStandId: null,
    source,
    createdBy,
  };
  const stamp = { reportId, reportDate };
  const saved: string[] = [];
  let photosLeft = [...photoUrls];
  function takePhotos() {
    const [first = null, ...rest] = photosLeft;
    photosLeft = [];
    return { photoUrl: first, photos: rest.length ? rest : undefined };
  }

  if (workers.length || extraHelpers || workDone) {
    const pics = takePhotos();
    const row = await insertObservation({
      ...base,
      domain: "activity",
      note: workDone || null,
      photoUrl: pics.photoUrl,
      details: {
        ...stamp,
        activityType: "Labour",
        workers,
        attendees: workers.length + extraHelpers,
        who: workers.map((worker) => worker.name).join(", ") || undefined,
        photos: pics.photos,
      },
    });
    saved.push(row.id);
  }

  const goatCount = num(formData, "goatCount");
  const goatSick = num(formData, "goatSick");
  const feedKg = num(formData, "feedKg");
  const goatNote = str(formData, "goatNote");
  if (goatCount != null || goatSick != null || feedKg != null || goatNote) {
    const row = await insertObservation({
      ...base,
      domain: "animals",
      note: goatNote || null,
      photoUrl: null,
      details: {
        ...stamp,
        animalKind: runtime.defaultAnimalKind,
        animalEvent: "Check",
        animalCount: goatCount ?? undefined,
        sickCount: goatSick ?? undefined,
        animalCondition: goatSick ? "Watch" : "Healthy",
        feedKg: feedKg ?? undefined,
      },
    });
    saved.push(row.id);
  }

  const pump = str(formData, "pump");
  const pumpMinutes = num(formData, "pumpMinutes");
  const tankLevel = str(formData, "tankLevel");
  const rainMm = num(formData, "rainMm");
  if (pump || pumpMinutes != null || tankLevel || rainMm != null) {
    const row = await insertObservation({
      ...base,
      domain: "rain",
      note: null,
      photoUrl: null,
      details: {
        ...stamp,
        pumpOn: pump === "on" ? true : pump === "off" ? false : undefined,
        irrigationMinutes: pumpMinutes ?? undefined,
        tankLevel: tankLevel || undefined,
        rainMm: rainMm ?? undefined,
      },
    });
    saved.push(row.id);
  }

  const problem = str(formData, "problem");
  if (problem || photosLeft.length) {
    const pics = takePhotos();
    const row = await insertObservation({
      ...base,
      domain: "activity",
      note: problem || "Photos from the day",
      photoUrl: pics.photoUrl,
      details: {
        ...stamp,
        activityType: problem ? "Problem" : "Other",
        problem: problem || undefined,
        photos: pics.photos,
      },
    });
    saved.push(row.id);
  }

  const doneIds = formData.getAll("doneTask").filter((value): value is string => typeof value === "string");
  for (const id of doneIds) await completeTask(id, saved[0] ?? null);

  if (!saved.length && !doneIds.length) {
    return { ok: false as const, error: "Nothing to save yet. Mark who came, or add a line." };
  }

  revalidateAdmin();
  const [rows, tasks] = await Promise.all([
    listObservations({ since: istDayStart(reportDate), limit: 200 }),
    listTasks(true),
  ]);
  const summary = daySummaryText(dayFacts(rows, tasks, reportDate), runtime.shortName);
  return { ok: true as const, summary };
}

export async function createPlotAction(formData: FormData) {
  await requireAdmin();
  const name = str(formData, "name");
  if (!name) return;
  const kindRaw = str(formData, "kind");
  const kind: PlotKind = plotKindOptions.some((opt) => opt.value === kindRaw)
    ? (kindRaw as PlotKind)
    : "other";
  await insertPlot({ name, kind, polygon: null, note: str(formData, "note") || null });
  revalidateAdmin();
}

export async function savePlotPolygonAction(id: string, points: { lat: number; lng: number }[]) {
  await requireAdmin();
  if (!id || points.length < 3) return { ok: false as const, error: "Walk at least three points." };
  const ring = [...points];
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first.lat !== last.lat || first.lng !== last.lng) ring.push(first);
  await updatePlot(id, {
    polygon: { type: "Polygon", coordinates: [ring.map((point) => [point.lng, point.lat])] },
  });
  revalidateAdmin();
  return { ok: true as const };
}

export async function clearPlotPolygonAction(id: string) {
  await requireAdmin();
  if (!id) return { ok: false as const, error: "Missing plot." };
  await updatePlot(id, { polygon: null });
  revalidateAdmin();
  return { ok: true as const };
}

export async function createAnimalAction(formData: FormData) {
  await requireAdmin();
  const name = str(formData, "name");
  if (!name) return;
  const runtime = await getRuntimeFarm();
  const count = Math.max(1, Math.min(60, Math.round(num(formData, "count") ?? 1)));
  const born = str(formData, "bornOn");
  for (let i = 1; i <= count; i += 1) {
    const label = count > 1 ? `${name}-${String(i).padStart(2, "0")}` : name;
    await insertAnimal({
      name: label,
      species: str(formData, "species") || runtime.defaultAnimalKind,
      sex: str(formData, "sex") || null,
      tag: count > 1 ? label : str(formData, "tag") || null,
      bornOn: isValidDateKey(born) ? istDayStart(born) : null,
      status: str(formData, "status") || "active",
      note: str(formData, "note") || null,
    });
  }
  revalidateAdmin();
}

/** Goat page shortcut: a record for one goat or the whole herd, saved like any other log entry. */
export async function recordAnimalEventAction(formData: FormData) {
  formData.set("domain", "animals");
  await createObservationAction(formData);
}

export async function createLedgerAction(formData: FormData) {
  await requireOperator();
  const amount = num(formData, "amount");
  if (amount == null) return;
  const kindRaw = str(formData, "kind");
  const kind: LedgerKind = kindRaw === "income" ? "income" : "expense";
  await insertLedger({
    occurredAt: new Date(),
    kind,
    category: str(formData, "category") || "Other",
    amount,
    note: str(formData, "note") || null,
    observationId: null,
  });
  revalidateAdmin();
}

export async function createPlantStandAction(formData: FormData) {
  await requireAdmin();
  const name = str(formData, "name");
  const crop = str(formData, "crop");
  if (!name || !crop) return;
  const stageRaw = str(formData, "stage");
  const stage =
    stageRaw === "seedling" || stageRaw === "flowering" || stageRaw === "harvest" || stageRaw === "fallow"
      ? stageRaw
      : "growing";
  await insertPlantStand({
    name,
    crop,
    stage,
    plotId: str(formData, "plotId") || null,
    plantedOn: str(formData, "plantedOn") ? new Date(str(formData, "plantedOn")) : null,
    note: str(formData, "note") || null,
  });
  revalidateAdmin();
}

export async function createDeviceAction(formData: FormData) {
  await requireAdmin();
  const name = str(formData, "name");
  if (!name) return { ok: false as const, error: "Name the node." };
  const kindRaw = str(formData, "kind");
  const kind: DeviceKind =
    kindRaw === "pond" ||
    kindRaw === "weather" ||
    kindRaw === "pump" ||
    kindRaw === "valve" ||
    kindRaw === "camera" ||
    kindRaw === "counter" ||
    kindRaw === "tank"
      ? kindRaw
      : "soil";
  const protocolRaw = str(formData, "protocol");
  const protocol: DeviceProtocol =
    protocolRaw === "mqtt" || protocolRaw === "lora" ? protocolRaw : "http";
  const token = mintDeviceToken();
  const device = await insertDevice({
    name,
    kind,
    protocol,
    tokenHash: hashDeviceToken(token),
    plotId: str(formData, "plotId") || null,
    plantStandId: str(formData, "plantStandId") || null,
    treeId: null,
    animalId: null,
    lat: num(formData, "lat"),
    lng: num(formData, "lng"),
    firmware: str(formData, "firmware") || null,
    lastSeenAt: null,
    batteryV: null,
    rssi: null,
    config: null,
    status: "offline",
  });
  revalidateAdmin();
  return { ok: true as const, id: device.id, token };
}

export async function commandDeviceAction(formData: FormData) {
  await requireOperator();
  const id = str(formData, "id");
  const command = str(formData, "command") || "off";
  const device = await getDevice(id);
  if (!device) return;
  if (device.kind !== "pump" && device.kind !== "valve") return;
  const allowed = actuationAllowed(command, device.lastSeenAt);
  if (!allowed.ok) return;
  await recordActuation(id, command);
  await insertObservation({
    domain: "kit",
    occurredAt: new Date(),
    note: `Command ${command} → ${device.name}`,
    photoUrl: null,
    lat: device.lat,
    lng: device.lng,
    accuracyM: null,
    weather: weatherSnapshot(await getFarmWeather()),
    details: { kitItem: device.name, kitStatus: command === "on" ? "On" : "Off", deviceId: device.id, pumpOn: command === "on" },
    treeId: device.treeId,
    plotId: device.plotId,
    animalId: null,
    plantStandId: device.plantStandId,
    source: "sensor",
    createdBy: "operator",
  });
  revalidateAdmin();
}

export async function acknowledgeAlertAction(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "id");
  if (!id) return;
  await acknowledgeAlert(id);
  revalidateAdmin();
}

export async function saveFarmSetupAction(formData: FormData) {
  await requireOperator();
  const current = await getFarmProfile();
  const packs = formData.getAll("packs").map(String).filter(isPackId) as PackId[];
  const biome = biomeById(str(formData, "biomeId") || current.biomeId);
  const lat = num(formData, "lat") ?? current.location.lat;
  const lng = num(formData, "lng") ?? current.location.lng;
  const applyBiome = str(formData, "applyBiome") === "1";
  const next: FarmProfile = {
    ...current,
    name: str(formData, "name") || current.name,
    shortName: str(formData, "shortName") || current.shortName,
    timezone: str(formData, "timezone") || current.timezone,
    currency: str(formData, "currency") || current.currency,
    units: str(formData, "units") === "imperial" ? "imperial" : "metric",
    languages: str(formData, "languages")
      ? str(formData, "languages").split(",").map((part) => part.trim()).filter(Boolean)
      : current.languages,
    acres: num(formData, "acres") ?? current.acres,
    treeCensusTarget: num(formData, "treeCensusTarget"),
    animalCensusTarget: num(formData, "animalCensusTarget"),
    bedCensusTarget: num(formData, "bedCensusTarget"),
    enabledPacks: packs.length ? packs : current.enabledPacks,
    publicSite: str(formData, "publicSite") === "1",
    biomeId: biome.id,
    location: {
      ...current.location,
      lat,
      lng,
      village: str(formData, "village") || current.location.village,
      address: str(formData, "address") || current.location.address,
      timezone: str(formData, "timezone") || current.timezone,
    },
    onboardedAt: new Date().toISOString(),
  };
  if (applyBiome) {
    next.harvestCrops = biome.harvestCrops;
    next.seedSpecies = biome.seedSpecies;
    next.seedPlots = biome.seedPlots;
    next.zoneLabels = biome.zoneLabels;
    next.kitItems = biome.kitItems;
    next.defaultAnimalKind = biome.defaultAnimalKind;
    next.rules = biome.rules;
  }
  await saveFarmProfileRecord(next);
  clearFarmProfileCache();
  revalidateAdmin();
}

function teamFields(formData: FormData) {
  const fields: Record<string, unknown> = {};
  for (const key of ["name", "email", "phone", "title", "startedOn", "status", "monthlyPay", "dailyRate", "note"]) {
    fields[key] = str(formData, key);
  }
  fields.modules = formData.getAll("modules").map(String);
  return fields;
}

function teamBack(params: Record<string, string>): never {
  const query = new URLSearchParams(params).toString();
  redirect(`/admin/team${query ? `?${query}` : ""}`);
}

function sameEmailError(error: unknown) {
  const text = error instanceof Error ? `${error.message} ${String((error as { cause?: unknown }).cause ?? "")}` : String(error);
  return /already on the team|duplicate key|unique/i.test(text);
}

/** Team page: operators add people. A Gmail here lets that person sign in with Google as staff. */
export async function createTeamMemberAction(formData: FormData) {
  await requireOperator();
  if (!canPersistFarmData()) teamBack({ error: "The app can't save here yet. Add the database first." });
  const parsed = parseTeamInput(teamFields(formData));
  if (!parsed.ok) teamBack({ error: parsed.error });
  if (parsed.data.email && (await listTeam()).some((member) => member.email === parsed.data.email)) {
    teamBack({ error: "That email is already on the team." });
  }
  let failed = "";
  try {
    await insertTeamMember(parsed.data);
  } catch (error) {
    failed = sameEmailError(error) ? "That email is already on the team." : "Couldn't save. Try again.";
  }
  if (failed) teamBack({ error: failed });
  revalidateAdmin();
  teamBack({ saved: parsed.data.name });
}

export async function updateTeamMemberAction(formData: FormData) {
  await requireOperator();
  const id = str(formData, "id");
  if (!id) teamBack({});
  const parsed = parseTeamInput(teamFields(formData));
  if (!parsed.ok) teamBack({ error: parsed.error, open: id });
  let failed = "";
  try {
    await updateTeamMember(id, parsed.data);
  } catch (error) {
    failed = sameEmailError(error) ? "That email is already on the team." : "Couldn't save. Try again.";
  }
  if (failed) teamBack({ error: failed, open: id });
  revalidateAdmin();
  teamBack({ saved: parsed.data.name });
}

function studyTopic(value: string) {
  return studyTopics.some((item) => item.value === value) ? value : "other";
}

/** Research: start a study with a question, a place and how often to check it. */
export async function createStudyAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) return;
  const title = str(formData, "title").slice(0, 80);
  if (!title) return;
  const every = num(formData, "checkEveryDays");
  const started = str(formData, "startedOn");
  const study = await insertStudy({
    title,
    question: str(formData, "question").slice(0, 400) || null,
    topic: studyTopic(str(formData, "topic")),
    place: str(formData, "place").slice(0, 80) || null,
    plotId: str(formData, "plotId") || null,
    startedOn: isValidDateKey(started) ? started : istDateKey(),
    checkEveryDays: every != null && every > 0 && every <= 365 ? Math.round(every) : null,
    status: "running",
    finding: null,
    verdict: null,
    createdBy: session.user?.email ?? null,
  });
  revalidateAdmin();
  redirect(`/admin/research/${study.id}`);
}

/** Research: one observation on a study, with an optional reading and photo. */
export async function addStudyNoteAction(formData: FormData) {
  const session = await requireAdmin();
  if (!canPersistFarmData()) {
    return { ok: false as const, error: "The app can't save here yet." };
  }
  const studyId = str(formData, "studyId");
  const study = studyId ? await getStudy(studyId) : null;
  if (!study) return { ok: false as const, error: "That study is gone." };
  const note = str(formData, "note").slice(0, 1000);
  const reading = num(formData, "reading");
  let photoUrl: string | null = null;
  try {
    const file = photoFile(formData);
    photoUrl = file ? await uploadPhoto(file) : null;
  } catch (error) {
    return { ok: false as const, error: error instanceof Error ? error.message : "Photo upload failed." };
  }
  if (!note && reading == null && !photoUrl) return { ok: false as const, error: "Write what you saw, add a reading or a photo." };
  await insertStudyNote({
    studyId,
    occurredAt: whenQueued(formData),
    note: note || null,
    reading,
    unit: reading != null ? str(formData, "unit").slice(0, 20) || null : null,
    photoUrl,
    createdBy: session.user?.email ?? null,
  });
  revalidatePath(`/admin/research/${studyId}`);
  revalidateAdmin();
  return { ok: true as const };
}

/** Research: pause, restart or finish a study. Finishing records what was learned. */
export async function updateStudyStatusAction(formData: FormData) {
  await requireAdmin();
  const id = str(formData, "id");
  if (!id) return;
  const status = str(formData, "status");
  if (status === "running" || status === "paused") {
    await updateStudy(id, { status });
  } else if (status === "done") {
    const verdictRaw = str(formData, "verdict");
    const verdict = verdictRaw === "works" || verdictRaw === "mixed" || verdictRaw === "doesnt" ? verdictRaw : null;
    await updateStudy(id, { status: "done", finding: str(formData, "finding").slice(0, 1000) || null, verdict });
  }
  revalidatePath(`/admin/research/${id}`);
  revalidateAdmin();
}
