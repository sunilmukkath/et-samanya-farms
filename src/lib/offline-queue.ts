"use client";

/**
 * Entries that could not be sent wait on the phone and go out when the signal is back.
 *
 * Stored in IndexedDB, so photos are kept as files and a day's report with several photos
 * fits. Entries left by the older localStorage queue are moved over on first use.
 */

export type QueueKind = "observation" | "day" | "task" | "study";

export type QueuedEntry = {
  id: string;
  kind: QueueKind;
  createdAt: string;
  fields: [string, string][];
  files: { key: string; name: string; type: string; blob: Blob }[];
  tries: number;
};

type SendResult = { ok: boolean; error?: string };
export type QueueSenders = Partial<Record<QueueKind, (form: FormData) => Promise<SendResult>>>;

const DB_NAME = "samanya-farm-queue";
const STORE = "entries";
const LEGACY_KEYS = ["farm-os-offline-logs", "samanya-offline-logs"];
export const QUEUE_EVENT = "farm-queue-changed";

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE, { keyPath: "id" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function withStore<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const request = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

function announce() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(QUEUE_EVENT));
}

async function allEntries(): Promise<QueuedEntry[]> {
  if (typeof indexedDB === "undefined") return [];
  await migrateLegacy();
  const rows = await withStore("readonly", (store) => store.getAll() as IDBRequest<QueuedEntry[]>);
  return rows.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function queuedCount() {
  try {
    return (await allEntries()).length;
  } catch {
    return 0;
  }
}

/** Kept for older callers. */
export const queuedLogCount = queuedCount;

export async function enqueueForm(kind: QueueKind, form: FormData) {
  const fields: [string, string][] = [];
  const files: QueuedEntry["files"] = [];
  for (const [key, value] of form.entries()) {
    if (value instanceof File) {
      if (!value.size) continue;
      files.push({ key, name: value.name || "photo.jpg", type: value.type || "image/jpeg", blob: value });
      continue;
    }
    fields.push([key, String(value)]);
  }
  const entry: QueuedEntry = {
    id: crypto.randomUUID(),
    kind,
    createdAt: new Date().toISOString(),
    fields,
    files,
    tries: 0,
  };
  await withStore("readwrite", (store) => store.put(entry));
  announce();
  return entry.id;
}

export function enqueueObservation(form: FormData) {
  return enqueueForm("observation", form);
}

function toForm(entry: QueuedEntry) {
  const form = new FormData();
  for (const [key, value] of entry.fields) form.append(key, value);
  for (const file of entry.files) form.append(file.key, new File([file.blob], file.name, { type: file.type }));
  if (!form.has("queuedAt")) form.set("queuedAt", entry.createdAt);
  return form;
}

let flushing: Promise<number> | null = null;

/** Send what is waiting. Returns how many entries are still on the phone. */
export function flushQueue(senders: QueueSenders): Promise<number> {
  if (flushing) return flushing;
  flushing = (async () => {
    try {
      const rows = await allEntries();
      if (!rows.length) return 0;
      if (typeof navigator !== "undefined" && !navigator.onLine) return rows.length;
      let left = 0;
      for (const row of rows) {
        const send = senders[row.kind];
        if (!send) {
          left += 1;
          continue;
        }
        let sent = false;
        try {
          const result = await send(toForm(row));
          sent = result.ok;
        } catch {
          sent = false;
        }
        if (sent) {
          await withStore("readwrite", (store) => store.delete(row.id));
        } else {
          left += 1;
          await withStore("readwrite", (store) => store.put({ ...row, tries: row.tries + 1 }));
        }
      }
      announce();
      return left;
    } catch {
      return queuedCount();
    } finally {
      flushing = null;
    }
  })();
  return flushing;
}

/** Kept for older callers. */
export function flushQueuedObservations(send: (form: FormData) => Promise<SendResult>) {
  return flushQueue({ observation: send });
}

/**
 * Send a form now. If the phone has no signal, or the send fails on the way,
 * keep it on the phone instead of losing it.
 */
export async function sendOrQueue<T extends SendResult>(
  kind: QueueKind,
  form: FormData,
  send: (form: FormData) => Promise<T>,
): Promise<{ status: "sent"; result: T } | { status: "queued" } | { status: "error"; error: string }> {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    await enqueueForm(kind, form);
    return { status: "queued" };
  }
  try {
    const result = await send(form);
    if (result.ok) return { status: "sent", result };
    return { status: "error", error: result.error ?? "Could not save." };
  } catch {
    await enqueueForm(kind, form);
    return { status: "queued" };
  }
}

type LegacyRow = {
  id: string;
  createdAt: string;
  fields: Record<string, string>;
  photo?: { name: string; type: string; dataUrl: string };
};

let migrated = false;

async function migrateLegacy() {
  if (migrated || typeof localStorage === "undefined") return;
  migrated = true;
  for (const key of LEGACY_KEYS) {
    const raw = localStorage.getItem(key);
    if (!raw) continue;
    let rows: LegacyRow[] = [];
    try {
      rows = JSON.parse(raw) as LegacyRow[];
    } catch {
      rows = [];
    }
    for (const row of rows) {
      const files: QueuedEntry["files"] = [];
      if (row.photo?.dataUrl) {
        const [, payload = ""] = row.photo.dataUrl.split(",");
        const bytes = Uint8Array.from(atob(payload), (char) => char.charCodeAt(0));
        files.push({
          key: "photo",
          name: row.photo.name,
          type: row.photo.type,
          blob: new Blob([bytes], { type: row.photo.type }),
        });
      }
      const entry: QueuedEntry = {
        id: row.id || crypto.randomUUID(),
        kind: "observation",
        createdAt: row.createdAt || new Date().toISOString(),
        fields: Object.entries(row.fields ?? {}),
        files,
        tries: 0,
      };
      await withStore("readwrite", (store) => store.put(entry));
    }
    localStorage.removeItem(key);
  }
}
