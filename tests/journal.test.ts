import test from "node:test";
import assert from "node:assert/strict";
import { loadJournal, saveJournal, type JournalEntry } from "../src/journal-store";

const entry: JournalEntry = { id: "one", createdAt: "2026-09-13T06:30:00.000Z", updatedAt: "2026-09-13T06:30:00.000Z", title: "Morning light", text: "A quiet walk before the city woke up.", mood: "Calm", location: "New Delhi", weather: "Clear", temperature: "24°", sceneImage: "/images/landscapes/spring.webp", photo: null };

test("journal round-trips a real entry with weather and photo", () => {
  let value = "";
  const moment = { ...entry, photo: "data:image/png;base64,YWJj" };
  assert.equal(saveJournal([moment], { setItem: (_key, text) => { value = text; } }), null);
  assert.deepEqual(loadJournal({ getItem: () => value }), { entries: [moment], error: null });
});
test("malformed or unsafe saved data is not treated as an empty writable journal", () => {
  for (const data of ["bad JSON", JSON.stringify([{ ...entry, sceneImage: "https://tracking.test/pixel" }]), JSON.stringify([{ ...entry, photo: "data:image/svg+xml;base64,abc" }]), JSON.stringify([{ ...entry, text: "  " }]), JSON.stringify([entry, entry])]) {
    const loaded = loadJournal({ getItem: () => data });
    assert.deepEqual(loaded.entries, []);
    assert.ok(loaded.error);
  }
});
test("storage quota failures are returned without losing the caller's draft", () => {
  const draft = { ...entry };
  const error = saveJournal([draft], { setItem: () => { throw new Error("QuotaExceededError"); } });
  assert.match(error!, /draft is still here/);
  assert.equal(draft.text, entry.text);
});
test("missing browser storage starts empty and saved entries sort newest first", () => {
  assert.deepEqual(loadJournal({ getItem: () => null }), { entries: [], error: null });
  const later = { ...entry, id: "two", createdAt: "2026-09-14T08:00:00.000Z" };
  assert.deepEqual(loadJournal({ getItem: () => JSON.stringify([entry, later]) }).entries.map((item) => item.id), ["two", "one"]);
});
