import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { ArrowLeft, ArrowUpRight, BookOpen, Check, ImagePlus, LockKeyhole, MapPin, Plus, Trash2, X } from "lucide-react";
import { JOURNAL_EVENT, JOURNAL_KEY, JOURNAL_MOODS, MAX_PHOTO_BYTES, loadJournal, saveJournal, type JournalEntry, type JournalMood } from "./journal-store";
import "./journal-screen.css";

export { readJournalEntries, getJournalCount } from "./journal-store";

type Props = { locationName: string; weatherLabel: string; temperature: string; sceneImage: string };
type Draft = { id: string | null; title: string; text: string; mood: JournalMood; photo: string | null };
const newDraft = (): Draft => ({ id: null, title: "", text: "", mood: "Calm", photo: null });
const moodMarks: Record<JournalMood, string> = { Calm: "◌", Grateful: "✧", Bright: "☀", Reflective: "☾", Low: "☁" };
const uniqueId = () => typeof crypto !== "undefined" && typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const entryDate = (date: string) => new Date(date).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" });

export function JournalScreen({ locationName, weatherLabel, temperature, sceneImage }: Props) {
  const [loaded, setLoaded] = useState(loadJournal);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<"all" | "photos">("all");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [readingPhoto, setReadingPhoto] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const photoRequest = useRef(0);
  const entries = loaded.entries;
  const existing = draft?.id ? entries.find((entry) => entry.id === draft.id) : undefined;
  const shown = filter === "photos" ? entries.filter((entry) => entry.photo) : entries;

  useEffect(() => {
    const refresh = (event: Event) => {
      if (event instanceof StorageEvent && event.key !== JOURNAL_KEY) return;
      setLoaded(loadJournal());
    };
    window.addEventListener("storage", refresh);
    window.addEventListener(JOURNAL_EVENT, refresh);
    return () => { window.removeEventListener("storage", refresh); window.removeEventListener(JOURNAL_EVENT, refresh); photoRequest.current++; };
  }, []);
  useEffect(() => { if (draft) titleRef.current?.focus({ preventScroll: true }); }, [draft?.id, !!draft]);

  function begin(entry?: JournalEntry) {
    setError(null); setNotice(""); setConfirmDelete(false); setConfirmDiscard(false);
    setDraft(entry ? { id: entry.id, title: entry.title, text: entry.text, mood: entry.mood, photo: entry.photo } : newDraft());
  }
  function closeEditor() {
    photoRequest.current++;
    setDraft(null); setError(null); setConfirmDelete(false); setConfirmDiscard(false); setReadingPhoto(false);
  }
  function back() {
    if (!draft) return;
    const initial = existing ?? newDraft();
    if (draft.title !== initial.title || draft.text !== initial.text || draft.mood !== initial.mood || draft.photo !== initial.photo) setConfirmDiscard(true);
    else closeEditor();
  }
  function persist(next: JournalEntry[], message: string) {
    const current = loadJournal();
    if (current.error) { setError(current.error); return false; }
    const failure = saveJournal(next);
    if (failure) { setError(failure); return false; }
    setLoaded({ entries: next.sort((a, b) => b.createdAt.localeCompare(a.createdAt)), error: null });
    closeEditor(); setNotice(message); return true;
  }
  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft || readingPhoto || loaded.error) return;
    if (!draft.text.trim()) { setError("Write a few words about your moment before saving."); return; }
    const current = loadJournal();
    if (current.error) { setError(current.error); return; }
    const old = current.entries.find((entry) => entry.id === draft.id);
    if (draft.id && !old) { setError("This entry was removed in another tab. Copy your words before closing this draft."); return; }
    const now = new Date().toISOString();
    const moment: JournalEntry = {
      id: old?.id ?? uniqueId(), createdAt: old?.createdAt ?? now, updatedAt: now,
      title: draft.title.trim() || "A moment to remember", text: draft.text.trim(), mood: draft.mood, photo: draft.photo,
      location: old?.location ?? locationName.slice(0, 200), weather: old?.weather ?? weatherLabel.slice(0, 120),
      temperature: old?.temperature ?? temperature.slice(0, 30), sceneImage: old?.sceneImage ?? sceneImage,
    };
    persist([moment, ...current.entries.filter((entry) => entry.id !== moment.id)], old ? "Your moment has been updated." : "A little piece of today, kept.");
  }
  async function pickPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file || !draft) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) { setError("Choose a JPG, PNG, or WebP photo."); return; }
    if (file.size > MAX_PHOTO_BYTES) { setError("Choose a photo smaller than 900 KB so your journal has room to grow."); return; }
    const request = ++photoRequest.current; setReadingPhoto(true); setError(null);
    try {
      const data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === "string" ? resolve(reader.result) : reject();
        reader.onerror = reject; reader.readAsDataURL(file);
      });
      await new Promise<void>((resolve, reject) => { const image = new Image(); image.onload = () => resolve(); image.onerror = reject; image.src = data; });
      if (request === photoRequest.current) setDraft((value) => value ? { ...value, photo: data } : value);
    } catch {
      if (request === photoRequest.current) setError("That photo could not be opened. Please choose another image.");
    } finally { if (request === photoRequest.current) setReadingPhoto(false); }
  }
  function removeEntry() {
    const current = loadJournal();
    if (current.error) { setError(current.error); return; }
    persist(current.entries.filter((entry) => entry.id !== draft?.id), "That moment has been removed from this device.");
  }

  return <section className="journal-screen" aria-label="Your journal">
    {draft ? <>
      <header className="journal-editor-heading">
        <button className="journal-icon-button" type="button" onClick={back} aria-label="Back to journal"><ArrowLeft size={21} /></button>
        <span>{draft.id ? "Your moment" : "Draft"}</span>
        <button className="journal-editor-save" type="submit" form="journal-form" disabled={readingPhoto || !!loaded.error}><Check size={15} />Save</button>
        <span className="journal-private-mark" title="Saved only on this device"><LockKeyhole size={15} /></span>
      </header>
      <form id="journal-form" className="journal-editor" onSubmit={submit}>
        <p className="journal-eyebrow">{entryDate(existing?.createdAt ?? new Date().toISOString())}</p>
        <label className="journal-sr-only" htmlFor="journal-title">Moment title</label>
        <input id="journal-title" className="journal-title-input" ref={titleRef} placeholder="Moment title…" value={draft.title} maxLength={100} onChange={(event) => setDraft({ ...draft, title: event.target.value })} />
        <div className="journal-weather-snapshot"><MapPin size={13} /><span>{existing?.location ?? locationName}</span><span>·</span><span>{existing?.temperature ?? temperature} {existing?.weather ?? weatherLabel}</span></div>
        <fieldset className="journal-mood-picker"><legend>How does this moment feel?</legend><div>{JOURNAL_MOODS.map((mood) => <button type="button" className={draft.mood === mood ? "journal-mood is-selected" : "journal-mood"} aria-pressed={draft.mood === mood} key={mood} onClick={() => setDraft({ ...draft, mood })}><span aria-hidden="true">{moodMarks[mood]}</span>{mood}</button>)}</div></fieldset>
        <label className="journal-field-label" htmlFor="journal-thought">A thought worth keeping</label>
        <textarea id="journal-thought" placeholder="What made you pause today? A small kindness, a feeling, the light through a window…" value={draft.text} maxLength={6000} rows={7} onChange={(event) => setDraft({ ...draft, text: event.target.value })} required />
        <div className="journal-word-count">{draft.text.length.toLocaleString()} / 6,000</div>
        {draft.photo ? <div className="journal-photo-preview"><img src={draft.photo} alt="Photo for this journal entry" /><button type="button" aria-label="Remove photo" className="journal-icon-button" onClick={() => setDraft({ ...draft, photo: null })}><X size={18} /></button></div> : <button className="journal-photo-button" type="button" onClick={() => fileRef.current?.click()} disabled={readingPhoto}><ImagePlus size={20} /><span>{readingPhoto ? "Opening your photo…" : "Add a little piece of today"}<small>A photo from your device · under 900 KB</small></span><Plus size={17} /></button>}
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" aria-label="Choose a journal photo" className="journal-sr-only" onChange={pickPhoto} />
        {error && <p className="journal-error" role="alert">{error}</p>}
        {confirmDiscard && <div className="journal-confirm" role="group" aria-label="Discard unsaved changes"><p>Leave without saving this moment?</p><div><button type="button" onClick={() => setConfirmDiscard(false)}>Keep writing</button><button type="button" className="journal-danger" onClick={closeEditor}>Discard changes</button></div></div>}
        <p className="journal-privacy"><LockKeyhole size={12} />Only on this device. Yours to keep.</p>
        {draft.id && (confirmDelete ? <div className="journal-confirm" role="group" aria-label="Confirm entry deletion"><p>Delete this entry and its photo? This cannot be undone.</p><div><button type="button" onClick={() => setConfirmDelete(false)}>Keep entry</button><button type="button" className="journal-danger" onClick={removeEntry}>Delete permanently</button></div></div> : <button type="button" className="journal-delete" onClick={() => setConfirmDelete(true)}><Trash2 size={15} />Delete this entry</button>)}
      </form>
    </> : <>
      <header className="journal-heading"><div><p className="journal-eyebrow">THE LITTLE THINGS</p><h1>Journal</h1><p>Your story matters.</p></div></header>
      {notice && <p className="journal-notice" role="status"><Check size={15} />{notice}</p>}
      {loaded.error && <p className="journal-error" role="alert">{loaded.error}</p>}
      {entries.length > 0 ? <>
        <div className="journal-filters" aria-label="Filter journal entries"><button type="button" className={filter === "all" ? "is-active" : ""} aria-pressed={filter === "all"} onClick={() => setFilter("all")}>All moments <span>{entries.length}</span></button><button type="button" className={filter === "photos" ? "is-active" : ""} aria-pressed={filter === "photos"} onClick={() => setFilter("photos")}>With photos</button></div>
        <div className="journal-entries">{shown.map((entry) => <button type="button" className="journal-entry" key={entry.id} onClick={() => begin(entry)} aria-label={`Read and edit ${entry.title}`}><div className="journal-entry-top"><span>{entryDate(entry.createdAt)}</span><ArrowUpRight size={17} /></div><h2>{entry.title}</h2><img className="journal-entry-photo" src={entry.photo ?? entry.sceneImage} alt={entry.photo ? `Photo for ${entry.title}` : "Landscape from the day this moment was saved"} loading="lazy" /><p className="journal-entry-thought">{entry.text}</p><div className="journal-entry-foot"><span className="journal-mood-tag">{moodMarks[entry.mood]} {entry.mood}</span><span className="journal-entry-place"><MapPin size={11} />{entry.location}</span></div></button>)}</div>
        {shown.length === 0 && <div className="journal-filter-empty"><ImagePlus size={25} /><p>No photos just yet.</p><span>Add one to any of your moments.</span></div>}
        <p className="journal-privacy"><LockKeyhole size={12} />Saved in this browser. Clearing site data removes entries.</p>
      </> : !loaded.error && <div className="journal-empty"><div className="journal-empty-emblem"><BookOpen size={29} strokeWidth={1} /></div><p className="journal-eyebrow">A SPACE, JUST FOR YOU</p><h2>Your story<br />starts here.</h2><p>A quiet thought. A beautiful sky.<br />A moment you want to remember.</p><button type="button" className="journal-first" onClick={() => begin()}>Write your first moment<ArrowUpRight size={17} /></button><p className="journal-privacy"><LockKeyhole size={12} />Private. Saved only on this device.</p></div>}
    </>}
  </section>;
}
