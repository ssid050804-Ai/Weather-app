import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Bookmark, Check, ChevronRight, Clock3, LocateFixed, MapPin, Search, Trash2, X } from 'lucide-react';
import type { Location } from './weather';
import { locationLabel } from './locationLabel';
import './location-search.css';

export type LocationSearchProps = {
  place: Location;
  saved: Location[];
  recent: Location[];
  onRemove: (place: Location) => boolean;
  onChoose: (place: Location) => void;
  onClose: () => void;
};

function parsePlace(raw: unknown): Location | null {
  if (!raw || typeof raw !== 'object') return null;
  const candidate = raw as Record<string, unknown>;
  if (typeof candidate.name !== 'string' || !candidate.name.trim()
    || typeof candidate.latitude !== 'number' || !Number.isFinite(candidate.latitude) || Math.abs(candidate.latitude) > 90
    || typeof candidate.longitude !== 'number' || !Number.isFinite(candidate.longitude) || Math.abs(candidate.longitude) > 180) return null;
  return {
    name: candidate.name.trim(),
    latitude: candidate.latitude,
    longitude: candidate.longitude,
    region: typeof candidate.admin1 === 'string' ? candidate.admin1 : typeof candidate.region === 'string' ? candidate.region : undefined,
    country: typeof candidate.country === 'string' ? candidate.country : undefined,
    countryCode: typeof candidate.countryCode === 'string' ? candidate.countryCode.toUpperCase()
      : typeof candidate.country_code === 'string' ? candidate.country_code.toUpperCase()
        : candidate.country === 'India' ? 'IN' : undefined,
  };
}

function regionLabel(place: Location) {
  return [...new Set([place.region, place.country].filter(Boolean))].join(', ');
}

function samePlace(a: Location, b: Location) {
  return Math.abs(a.latitude - b.latitude) < .002 && Math.abs(a.longitude - b.longitude) < .002;
}

export function LocationSearch({ place, saved, recent, onChoose, onClose, onRemove }: LocationSearchProps) {
  const [removalMessage, setRemovalMessage] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const alive = useRef(true);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  const chooseRef = useRef(onChoose);
  chooseRef.current = onChoose;
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Location[]>([]);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [searching, setSearching] = useState(false);
  const [searchMessage, setSearchMessage] = useState('');
  const [locationMessage, setLocationMessage] = useState('');
  const [locating, setLocating] = useState(false);
  const [retry, setRetry] = useState(0);
  const [searchFailed, setSearchFailed] = useState(false);
  const id = useId();
  const listId = `location-results-${id}`;
  const headingId = `location-heading-${id}`;
  const trimmed = query.trim();

  useEffect(() => {
    alive.current = true;
    const currentDialog = dialog.current;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (currentDialog && !currentDialog.open) currentDialog.show();
    input.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); closeRef.current(); } };
    window.addEventListener('keydown', onKey);
    return () => {
      alive.current = false;
      currentDialog?.close();
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  useEffect(() => {
    setResults([]);
    setActiveIndex(-1);
    setSearchFailed(false);
    setLocationMessage('');
    if (trimmed.length < 2) {
      setSearching(false);
      setSearchMessage(trimmed ? 'A little more — enter at least two letters.' : '');
      return;
    }
    const controller = new AbortController();
    let timeout: number | undefined;
    setSearching(true);
    setSearchMessage('Looking around the world…');
    const debounce = window.setTimeout(async () => {
      timeout = window.setTimeout(() => {
        controller.abort();
        setSearching(false);
        setSearchFailed(true);
        setSearchMessage('This is taking a little longer. Please try again.');
      }, 12_000);
      try {
        const request = location.protocol === 'weather:'
          ? (() => {
              const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
              url.searchParams.set('name', trimmed);
              url.searchParams.set('count', '15');
              url.searchParams.set('language', 'en');
              url.searchParams.set('format', 'json');
              return url;
            })()
          : `/api/search?q=${encodeURIComponent(trimmed)}`;
        const response = await fetch(request, { signal: controller.signal, headers: { Accept: 'application/json' } });
        const payload: unknown = await response.json();
        if (!response.ok) throw new Error('Search unavailable');
        if (controller.signal.aborted) return;
        const raw = payload && typeof payload === 'object' ? (payload as { results?: unknown }).results : null;
        if (!Array.isArray(raw)) throw new Error('Search unavailable');
        const places = raw.map(parsePlace).filter((entry): entry is Location => entry !== null);
        const seen = new Set<string>();
        const unique = places.filter(entry => {
          const key = `${entry.latitude},${entry.longitude}`;
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        }).slice(0, 15);
        setResults(unique);
        setSearchMessage(unique.length ? `${unique.length} ${unique.length === 1 ? 'place' : 'places'} found.` : 'No places found. Try a nearby city or another spelling.');
        setSearching(false);
      } catch {
        if (!controller.signal.aborted) {
          setSearching(false);
          setSearchFailed(true);
          setSearchMessage('The world is a little out of reach. Try searching again.');
        }
      } finally {
        window.clearTimeout(timeout);
      }
    }, 280);
    return () => {
      window.clearTimeout(debounce);
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [trimmed, retry]);

  useEffect(() => {
    if (activeIndex < 0) return;
    document.getElementById(`${listId}-${activeIndex}`)?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex, listId]);

  function choose(next: Location) {
    if (!alive.current) return;
    chooseRef.current(next);
    closeRef.current();
  }

  function useCurrentLocation() {
    if (locating) return;
    setLocationMessage('');
    if (!navigator.geolocation) {
      setLocationMessage('Location is unavailable here. You can still search for your city.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      if (!alive.current) return;
      setLocating(false);
      const next = parsePlace({ name: 'Current location', latitude: position.coords.latitude, longitude: position.coords.longitude });
      if (next) choose(next);
      else setLocationMessage('Your location could not be read. Try searching for your city.');
    }, error => {
      if (!alive.current) return;
      setLocating(false);
      setLocationMessage(error.code === 1
        ? 'Location access is off. Allow it in your browser settings, or search for your city.'
        : error.code === 3
          ? 'Your location took too long to arrive. Try again or search for your city.'
          : 'Your location is unavailable right now. Try searching for your city.');
    }, { timeout: 10_000, maximumAge: 300_000, enableHighAccuracy: false });
  }

  const safeSaved = saved.map(parsePlace).filter((entry): entry is Location => entry !== null);
  const safeRecent = recent.map(parsePlace).filter((entry): entry is Location => entry !== null).slice(0, 3);

  function remove(entry: Location, index: number) {
    if (!onRemove(entry)) {
      setRemovalMessage('Could not delete this location. Please try again.');
      return;
    }
    setRemovalMessage(`${entry.name} deleted from saved locations.${samePlace(entry, place) ? ' Your current forecast is unchanged.' : ''}`);
    // Keep keyboard focus in the list when the focused delete button disappears.
    const buttons = dialog.current?.querySelectorAll<HTMLButtonElement>('.location-remove');
    const nextButton = buttons?.[index + 1] ?? buttons?.[index - 1];
    if (nextButton) nextButton.focus();
    else input.current?.focus({ preventScroll: true });
  }

  return <dialog ref={dialog} className="location-search-dialog" aria-labelledby={headingId} onClick={event => {
    if (event.target !== event.currentTarget) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) closeRef.current();
  }}>
    <div className="location-search-inner">
      <header className="location-search-heading">
        <div>
          <span className="location-search-eyebrow">WEATHER, WHERE YOU ARE</span>
          <h2 id={headingId}>Your locations</h2>
        </div>
        <button type="button" className="location-search-close" aria-label="Close location search" onClick={() => closeRef.current()}><X size={20} strokeWidth={1.5} /></button>
      </header>

      <div className={`location-search-field${searching ? ' is-searching' : ''}`}>
        <Search size={18} strokeWidth={1.5} aria-hidden="true" />
        <input ref={input} type="search" role="combobox" aria-label="Search city or place" aria-autocomplete="list" aria-controls={listId} aria-expanded={results.length > 0} aria-activedescendant={activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined} autoComplete="off" autoCorrect="off" autoCapitalize="words" spellCheck={false} enterKeyHint="search" placeholder="Search a city, a place…" value={query} onChange={event => setQuery(event.target.value)} onKeyDown={event => {
          if (!results.length) return;
          if (event.key === 'ArrowDown') {
            event.preventDefault();
            setActiveIndex(index => index < results.length - 1 ? index + 1 : 0);
          } else if (event.key === 'ArrowUp') {
            event.preventDefault();
            setActiveIndex(index => index <= 0 ? results.length - 1 : index - 1);
          } else if (event.key === 'Enter') {
            event.preventDefault();
            choose(results[Math.max(0, activeIndex)]);
          }
        }} />
        {query && <button type="button" aria-label="Clear location search" onClick={() => { setQuery(''); input.current?.focus(); }}><X size={17} strokeWidth={1.5} /></button>}
      </div>

      <button type="button" className="location-current-button" disabled={locating} onClick={useCurrentLocation}>
        <LocateFixed size={18} strokeWidth={1.5} />
        <span>{locating ? 'Finding your corner of the world…' : 'Use my current location'}</span>
        {!locating && <ArrowUpRight size={16} strokeWidth={1.5} />}
      </button>
      {locationMessage && <p className="location-search-status" role="status">{locationMessage}</p>}

      <div className="location-search-scroll">
        <div id={listId} role="listbox" aria-label="Location search results" className="location-results" aria-busy={searching}>
          {results.map((entry, index) => <button key={`${entry.latitude},${entry.longitude}`} type="button" id={`${listId}-${index}`} role="option" aria-selected={activeIndex === index} tabIndex={-1} onPointerDown={event => event.preventDefault()} onClick={() => choose(entry)}>
            <MapPin size={17} strokeWidth={1.5} aria-hidden="true" />
            <span><strong>{locationLabel(entry.name)}</strong><small>{regionLabel(entry) || `${entry.latitude.toFixed(2)}°, ${entry.longitude.toFixed(2)}°`}</small></span>
            <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>)}
        </div>
        {searchMessage && <p className={`location-search-status${searching ? ' searching-message' : ''}`} role="status">{searchMessage}</p>}
        {searchFailed && <button className="location-search-retry" type="button" onClick={() => setRetry(value => value + 1)}>Try again <ArrowUpRight size={14} /></button>}

        {!trimmed && <div className="location-saved-section">
          {safeRecent.length > 0 && <section className="location-recent-section" aria-label="Recent searches">
            <span className="location-search-eyebrow">RECENT SEARCHES</span>
            <div className="location-recent-list">
              {safeRecent.map((entry, index) => <button className="location-recent-place" type="button" key={`${entry.latitude},${entry.longitude}-${index}`} onClick={() => choose(entry)}>
                <Clock3 size={16} strokeWidth={1.6} aria-hidden="true" />
                <span><strong>{locationLabel(entry.name)}</strong><small>{regionLabel(entry) || `${entry.latitude.toFixed(2)}°, ${entry.longitude.toFixed(2)}°`}</small></span>
                <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />
              </button>)}
            </div>
          </section>}
          <span className="location-search-eyebrow">SELECTED LOCATION</span>
          <button className="location-saved-place current" type="button" onClick={() => choose(place)}>
            <MapPin size={17} strokeWidth={1.5} aria-hidden="true" />
            <span><strong>{locationLabel(place.name)}</strong><small>{regionLabel(place) || 'Your selected location'}</small></span>
            <Check size={16} strokeWidth={1.5} aria-hidden="true" />
          </button>
          <span className="location-search-eyebrow location-saved-label">SAVED LOCATIONS · {safeSaved.length}</span>
          {safeSaved.length > 0 ? <>
            {safeSaved.map((entry, index) => <div className="location-saved-row" key={`${entry.latitude},${entry.longitude}`}>
              <button className="location-saved-place" type="button" onClick={() => choose(entry)}>
              <Bookmark size={17} strokeWidth={1.5} aria-hidden="true" />
              <span><strong>{locationLabel(entry.name)}</strong><small>{regionLabel(entry)}</small></span>
              {samePlace(entry, place) ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : <ChevronRight size={16} strokeWidth={1.5} aria-hidden="true" />}
              </button>
              <button className="location-remove" type="button" aria-label={`Delete ${entry.name} from saved locations`} title="Delete saved location" onClick={() => remove(entry, index)}>
                <Trash2 size={16} aria-hidden="true" /><span>Delete</span>
              </button>
            </div>)}
          </> : <p className="location-search-status">No saved locations yet. Open the You tab and tap “Save this place” to add one.</p>}
          <p className="location-search-status" role="status" aria-atomic="true">{removalMessage}</p>
          <p className="location-search-footnote">Forecasts for the places you care about.</p>
        </div>}
      </div>
    </div>
  </dialog>;
}
