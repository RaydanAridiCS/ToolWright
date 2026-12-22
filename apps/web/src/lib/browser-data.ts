"use client";

import { dropFromMemory } from "./local-list";
import { FILES_ITEMS, formatStored, parseStored, VALUE_ITEMS, valueItem, type ValueId, type Values } from "./stored-data";

/** Reads, deletes and puts back what the site stored in this browser. Used by /your-data only. */

const CACHE_PREFIX = FILES_ITEMS.find((item) => item.id === "offline")!.key;
/** The text recognition engine chooses the names of its database and store. */
const DATABASE = FILES_ITEMS.find((item) => item.id === "languages")!.key;
const STORE = "keyval";
const OFFLINE_PAGE = "/offline.html";

/** Puts back what a delete took away. */
export type Undo = () => Promise<void>;

/* ---------------------------------------------- localStorage ---------------------------------------------- */

export interface StoredValues {
  /** The browser does not let the page read its storage. */
  blocked: boolean;
  /** The text as it is stored. Null when nothing is stored. */
  raw: Record<ValueId, string | null>;
  /** The same, read and checked. An item that is stored in an unknown form is missing here. */
  values: Values;
}

export function readValues(): StoredValues {
  const raw: StoredValues["raw"] = { theme: null, favorites: null, recents: null, currency: null, boardCode: null, invoiceDraft: null, cvDraft: null };
  const values: Values = {};
  try {
    for (const { id, key } of VALUE_ITEMS) {
      const stored = window.localStorage.getItem(key);
      if (stored === null) continue;
      raw[id] = stored;
      const value = parseStored(id, stored);
      if (value !== null) Object.assign(values, { [id]: value });
    }
    return { blocked: false, raw, values };
  } catch {
    return { blocked: true, raw, values: {} };
  }
}

/** The browser tells other tabs about a change, but not the tab that made it, so this tab is told here. */
function announce(id: ValueId): void {
  const { key } = valueItem(id);
  dropFromMemory(key);
  window.dispatchEvent(new StorageEvent("storage", { key }));
}

type Entry = readonly [ValueId, string | null];

function writeAll(entries: readonly Entry[]): void {
  for (const [id, raw] of entries) {
    if (raw === null) window.localStorage.removeItem(valueItem(id).key);
    else window.localStorage.setItem(valueItem(id).key, raw);
  }
}

/** Writes all of it or none of it. False when the browser refused. */
export function writeValues(values: Values): boolean {
  const entries: Entry[] = VALUE_ITEMS.filter(({ id }) => values[id] !== undefined).map(({ id }) => [id, formatStored(id, values[id]!)]);
  let before: Entry[] = [];
  try {
    before = entries.map(([id]) => [id, window.localStorage.getItem(valueItem(id).key)]);
    writeAll(entries);
  } catch {
    try {
      writeAll(before.map(([id]) => [id, null])); // makes room first
      writeAll(before);
    } catch {
      /* the browser refuses every write, so nothing was written in the first place */
    }
    return false;
  }
  for (const [id] of entries) announce(id);
  return true;
}

export function deleteValue(id: ValueId): Undo {
  const { key } = valueItem(id);
  const before = window.localStorage.getItem(key);
  window.localStorage.removeItem(key);
  announce(id);
  return async () => {
    if (before === null) return;
    window.localStorage.setItem(key, before);
    announce(id);
  };
}

/* ---------------------------------------------- Cache Storage --------------------------------------------- */

export interface OfflineFiles {
  pages: string[];
  files: number;
  /** What the browser reports. Null in a browser that does not tell. */
  bytes: number | null;
}

let line: Promise<unknown> = Promise.resolve();
/** One at a time: opening a cache creates it, so a list that is read during a delete would bring an empty one back. */
function inTurn<T>(work: () => Promise<T>): Promise<T> {
  const turn = line.then(work, work);
  line = turn.catch(() => undefined);
  return turn;
}

async function cacheNames(): Promise<string[]> {
  if (!("caches" in window)) return [];
  return (await window.caches.keys()).filter((name) => name.startsWith(CACHE_PREFIX));
}

export const readOffline = () => inTurn(readCaches);

async function readCaches(): Promise<OfflineFiles | null> {
  const names = await cacheNames();
  if (names.length === 0) return null;
  const pages: string[] = [];
  let files = 0;
  for (const name of names) {
    const paths = (await (await window.caches.open(name)).keys()).map((request) => new URL(request.url).pathname);
    const saved = name.startsWith(`${CACHE_PREFIX}pages-`) ? paths.filter((path) => path !== OFFLINE_PAGE) : [];
    pages.push(...saved);
    files += paths.length - saved.length;
  }
  if (pages.length + files === 0) return null;
  const usage = (await navigator.storage?.estimate?.().catch(() => undefined)) as { usageDetails?: { caches?: number } } | undefined;
  return { pages: pages.sort(), files, bytes: usage?.usageDetails?.caches ?? null };
}

/** The offline worker may still be saving the page that was open before this one. Without the wait it would come back. */
async function savingDone(): Promise<void> {
  const worker = (await navigator.serviceWorker?.getRegistration())?.active;
  if (!worker) return;
  await new Promise<void>((resolve) => {
    const channel = new MessageChannel();
    channel.port1.onmessage = () => resolve();
    window.setTimeout(resolve, 3000); // a worker from before this question existed does not answer
    worker.postMessage({ type: "when-saved" }, [channel.port2]);
  });
}

export const deleteOffline = () => inTurn(deleteCaches);

async function deleteCaches(): Promise<Undo> {
  await savingDone();
  const names = await cacheNames();
  const kept: { name: string; url: string; init: ResponseInit; body: Blob }[] = [];
  for (const name of names) {
    const cache = await window.caches.open(name);
    for (const request of await cache.keys()) {
      const response = await cache.match(request);
      if (!response) continue;
      const init = { status: response.status, statusText: response.statusText, headers: [...response.headers] as [string, string][] };
      kept.push({ name, url: request.url, init, body: await response.blob() });
    }
  }
  await Promise.all(names.map((name) => window.caches.delete(name)));
  return () =>
    inTurn(async () => {
      for (const { name, url, init, body } of kept) await (await window.caches.open(name)).put(url, new Response(body, init));
    });
}

/* ----------------------------------------------- IndexedDB ------------------------------------------------ */

const settled = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("The database could not be read."));
  });

/** Opens the database of the text recognition engine. Null when there is none, because looking must not create one. */
function openDatabase(create = false): Promise<IDBDatabase | null> {
  return new Promise((resolve, reject) => {
    if (!window.indexedDB) return resolve(null);
    const request = window.indexedDB.open(DATABASE);
    let missing = false;
    request.onupgradeneeded = () => {
      if (create) request.result.createObjectStore(STORE);
      else {
        missing = true;
        request.transaction?.abort();
      }
    };
    request.onsuccess = () => {
      const database = request.result;
      database.onversionchange = () => database.close();
      resolve(database);
    };
    request.onerror = (event) => {
      event.preventDefault();
      if (missing) resolve(null);
      else reject(request.error ?? new Error("The database could not be opened."));
    };
  });
}

export interface LanguageFiles {
  /** Codes such as "eng". */
  codes: string[];
  bytes: number;
}

async function readDatabase(): Promise<(readonly [IDBValidKey, unknown])[]> {
  const database = await openDatabase();
  if (!database) return [];
  try {
    if (!database.objectStoreNames.contains(STORE)) return [];
    const store = database.transaction(STORE).objectStore(STORE);
    const [keys, values] = await Promise.all([settled(store.getAllKeys()), settled<unknown[]>(store.getAll())]);
    return keys.map((key, i) => [key, values[i]] as const);
  } finally {
    database.close();
  }
}

const sizeOf = (value: unknown) => (ArrayBuffer.isView(value) || value instanceof ArrayBuffer ? value.byteLength : value instanceof Blob ? value.size : 0);

export async function readLanguages(): Promise<LanguageFiles | null> {
  const entries = await readDatabase();
  if (entries.length === 0) return null;
  return {
    codes: entries.map(([key]) => /([\w+]+)\.traineddata$/.exec(String(key))?.[1] ?? String(key)).sort(),
    bytes: entries.reduce((sum, [, value]) => sum + sizeOf(value), 0),
  };
}

export async function deleteLanguages(): Promise<Undo> {
  const entries = await readDatabase();
  const database = await openDatabase();
  if (database) {
    // Emptied first: a tab that is reading text right now holds the database open, and deleting it would wait for that tab.
    if (database.objectStoreNames.contains(STORE)) await settled(database.transaction(STORE, "readwrite").objectStore(STORE).clear());
    database.close();
    await new Promise<void>((resolve) => {
      const request = window.indexedDB.deleteDatabase(DATABASE);
      request.onsuccess = request.onerror = request.onblocked = () => resolve();
    });
  }
  return async () => {
    const target = await openDatabase(true);
    if (!target) return;
    const store = target.transaction(STORE, "readwrite").objectStore(STORE);
    await Promise.all(entries.map(([key, value]) => settled(store.put(value, key))));
    target.close();
  };
}

/* ------------------------------------------------ everything ---------------------------------------------- */

/** Deletes everything on the list. Resolves to the names of what the browser did not let go. */
export async function deleteEverything(): Promise<string[]> {
  const failed: string[] = [];
  for (const { id, name } of VALUE_ITEMS) {
    try {
      deleteValue(id);
    } catch {
      failed.push(name);
    }
  }
  for (const { id, name } of FILES_ITEMS) {
    try {
      if (id === "languages") await deleteLanguages();
      else
        await inTurn(async () => {
          await savingDone();
          await Promise.all((await cacheNames()).map((cache) => window.caches.delete(cache)));
        });
    } catch {
      failed.push(name);
    }
  }
  return failed;
}
