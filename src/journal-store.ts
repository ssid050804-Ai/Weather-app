export const JOURNAL_KEY = "astra-journal-v1";
export const JOURNAL_EVENT = "astra-journal-change";
export const JOURNAL_MOODS = ["Calm", "Grateful", "Bright", "Reflective", "Low"] as const;
export type JournalMood = (typeof JOURNAL_MOODS)[number];
export type JournalEntry = {
  id: string;
  createdAt: string;
  updatedAt: string;
  title: string;
  text: string;
  mood: JournalMood;
  location: string;
  weather: string;
  temperature: string;
  sceneImage: string;
  photo: string | null;
};
type StorageReader = Pick<Storage, "getItem">;
type StorageWriter = Pick<Storage, "setItem">;
const MAX_ENTRIES = 200;
export const MAX_PHOTO_BYTES = 900_000;

function boundedString(value: unknown, max: number): value is string {
  return typeof value === "string" && value.length <= max;
}
function validEntry(value: unknown): value is JournalEntry {
  if (!value || typeof value !== "object") return false;
  const entry = value as JournalEntry;
  return boundedString(entry.id, 100) && entry.id.length > 0 &&
    boundedString(entry.createdAt, 40) && Number.isFinite(Date.parse(entry.createdAt)) &&
    boundedString(entry.updatedAt, 40) && Number.isFinite(Date.parse(entry.updatedAt)) &&
    boundedString(entry.title, 100) && boundedString(entry.text, 6000) && entry.text.trim().length > 0 &&
    JOURNAL_MOODS.includes(entry.mood) && boundedString(entry.location, 200) &&
    boundedString(entry.weather, 120) && boundedString(entry.temperature, 30) &&
    boundedString(entry.sceneImage, 300) && /^\/images\/[a-zA-Z0-9/_.-]+$/.test(entry.sceneImage) &&
    (entry.photo === null || (boundedString(entry.photo, 1_200_100) && /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]+=*$/.test(entry.photo)));
}

export function loadJournal(storage?: StorageReader): { entries: JournalEntry[]; error: string | null } {
  try {
    const source = storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
    const raw = source?.getItem(JOURNAL_KEY);
    if (!raw) return { entries: [], error: null };
    const data: unknown = JSON.parse(raw);
    if (!Array.isArray(data) || data.length > MAX_ENTRIES || !data.every(validEntry)) {
      return { entries: [], error: "Your saved journal could not be read. It has been kept safely in browser storage; saving is paused to avoid replacing it." };
    }
    const ids = new Set(data.map((entry) => entry.id));
    if (ids.size !== data.length) return { entries: [], error: "Your saved journal contains a duplicate entry. Saving is paused to protect your existing entries." };
    return { entries: [...data].sort((a, b) => b.createdAt.localeCompare(a.createdAt)), error: null };
  } catch {
    return { entries: [], error: "Journal storage is unavailable. Allow local browser storage to keep your moments on this device." };
  }
}

export function readJournalEntries(storage?: StorageReader): JournalEntry[] {
  return loadJournal(storage).entries;
}
export function getJournalCount(): number { return readJournalEntries().length; }

export function saveJournal(entries: JournalEntry[], storage?: StorageWriter): string | null {
  if (entries.length > MAX_ENTRIES) return "Your journal has reached 200 entries. Remove an older entry to make room.";
  if (!entries.every(validEntry)) return "This moment could not be saved. Please check the details and try again.";
  try {
    const target = storage ?? window.localStorage;
    target.setItem(JOURNAL_KEY, JSON.stringify(entries));
    if (!storage) window.dispatchEvent(new Event(JOURNAL_EVENT));
    return null;
  } catch {
    return "Your browser has no space for this moment. Try removing the photo, or free some browser storage. Your draft is still here.";
  }
}
