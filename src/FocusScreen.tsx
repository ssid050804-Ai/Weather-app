import { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Pause, Play, RotateCcw, Volume2, VolumeX } from 'lucide-react';
import './focus-screen.css';

type SessionStatus = 'idle' | 'running' | 'paused' | 'complete';
type FocusSession = {
  id: string;
  durationMs: number;
  remainingMs: number;
  deadline: number | null;
  status: SessionStatus;
  intention: string;
};

const SESSION_KEY = 'astra.focus.session.v1';
const COMPLETED_KEY = 'astra.focus.completed.v1';
const DURATIONS = [5, 15, 25, 50];
const DEFAULT_INTENTION = 'Stay with this moment.';

function createSession(minutes = 25, intention = DEFAULT_INTENTION): FocusSession {
  return {
    id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`,
    durationMs: minutes * 60_000,
    remainingMs: minutes * 60_000,
    deadline: null,
    status: 'idle',
    intention,
  };
}

function readSession(): FocusSession {
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
    if (!raw || typeof raw.id !== 'string' || !DURATIONS.includes(raw.durationMs / 60_000)
      || !Number.isFinite(raw.remainingMs) || raw.remainingMs < 0 || raw.remainingMs > raw.durationMs
      || !['idle', 'running', 'paused', 'complete'].includes(raw.status)
      || (raw.status === 'running' && !Number.isFinite(raw.deadline))) return createSession();
    return {
      ...raw,
      intention: typeof raw.intention === 'string' ? raw.intention.slice(0, 100) : DEFAULT_INTENTION,
      deadline: raw.status === 'running' ? raw.deadline : null,
    };
  } catch {
    return createSession();
  }
}

function persistSession(session: FocusSession) {
  try { localStorage.setItem(SESSION_KEY, JSON.stringify(session)); } catch { /* A private session still works without storage. */ }
}

function readCompleted() {
  try {
    const saved = JSON.parse(localStorage.getItem(COMPLETED_KEY) || 'null');
    if (saved && Number.isSafeInteger(saved.count) && saved.count >= 0) return { count: saved.count as number, lastSessionId: saved.lastSessionId as string | null };
  } catch { /* Storage may be unavailable in private browsing. */ }
  return { count: 0, lastSessionId: null };
}

function finishSession(session: FocusSession): number {
  const completed = readCompleted();
  const count = completed.lastSessionId === session.id ? completed.count : completed.count + 1;
  try { localStorage.setItem(COMPLETED_KEY, JSON.stringify({ count, lastSessionId: session.id })); } catch { /* Completion is also kept in component state. */ }
  persistSession({ ...session, remainingMs: 0, deadline: null, status: 'complete' });
  if (completed.lastSessionId !== session.id) window.dispatchEvent(new CustomEvent('astra:focus-complete', { detail: { count } }));
  return count;
}

/** Reconciles a finished timer when another screen asks for the real session count. */
export function getFocusCompletedCount(): number {
  const session = readSession();
  if (session.status === 'running' && session.deadline !== null && session.deadline <= Date.now()) {
    return finishSession(session);
  }
  return readCompleted().count;
}

export type FocusScreenProps = {
  soundEnabled: boolean;
  onToggleSound: () => void;
  reducedMotion: boolean;
};

export function FocusScreen({ soundEnabled, onToggleSound, reducedMotion }: FocusScreenProps) {
  const [session, setSession] = useState<FocusSession>(readSession);
  const [remaining, setRemaining] = useState(() => session.deadline === null ? session.remainingMs : Math.max(0, session.deadline - Date.now()));
  const [completed, setCompleted] = useState(() => readCompleted().count);
  const completedId = useRef<string | null>(null);
  const sessionRef = useRef(session);
  sessionRef.current = session;

  const updateSession = useCallback((next: FocusSession) => {
    sessionRef.current = next;
    persistSession(next);
    setSession(next);
    setRemaining(next.deadline === null ? next.remainingMs : Math.max(0, next.deadline - Date.now()));
  }, []);

  useEffect(() => {
    if (session.status !== 'running' || session.deadline === null) return;
    const update = () => {
      const active = sessionRef.current;
      if (active.status !== 'running' || active.deadline === null) return;
      const timeLeft = Math.max(0, active.deadline - Date.now());
      setRemaining(previous => Math.ceil(previous / 1000) === Math.ceil(timeLeft / 1000) ? previous : timeLeft);
      if (timeLeft === 0 && completedId.current !== active.id) {
        completedId.current = active.id;
        setCompleted(finishSession(active));
        updateSession({ ...active, remainingMs: 0, deadline: null, status: 'complete' });
      }
    };
    update();
    const interval = window.setInterval(update, 250);
    document.addEventListener('visibilitychange', update);
    window.addEventListener('focus', update);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', update);
      window.removeEventListener('focus', update);
    };
  }, [session.status, session.deadline, updateSession]);

  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key === SESSION_KEY) {
        const saved = readSession();
        sessionRef.current = saved;
        setSession(saved);
        setRemaining(saved.deadline === null ? saved.remainingMs : Math.max(0, saved.deadline - Date.now()));
      }
      if (event.key === COMPLETED_KEY) setCompleted(readCompleted().count);
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggleTimer() {
    const current = sessionRef.current;
    if (current.status === 'running') {
      const left = Math.max(0, (current.deadline ?? Date.now()) - Date.now());
      if (left === 0) {
        if (completedId.current !== current.id) {
          completedId.current = current.id;
          setCompleted(finishSession(current));
        }
        updateSession({ ...current, remainingMs: 0, deadline: null, status: 'complete' });
      } else updateSession({ ...current, remainingMs: left, deadline: null, status: 'paused' });
      return;
    }
    const next = current.status === 'complete' ? createSession(current.durationMs / 60_000, current.intention) : current;
    updateSession({ ...next, deadline: Date.now() + next.remainingMs, status: 'running' });
  }

  const seconds = Math.ceil(remaining / 1000);
  const clock = `${Math.floor(seconds / 60).toString().padStart(2, '0')}:${(seconds % 60).toString().padStart(2, '0')}`;
  const progress = Math.max(0, Math.min(1, 1 - remaining / session.durationMs));
  const radius = 124;
  const circumference = 2 * Math.PI * radius;
  const running = session.status === 'running';
  const done = session.status === 'complete';
  const action = running ? 'Pause' : done ? 'Begin again' : session.status === 'paused' ? 'Resume' : 'Begin';

  return <section className={`focus-screen${reducedMotion ? ' focus-screen--still' : ''}`} aria-labelledby="focus-heading" data-focus-state={session.status}>
    <header className="focus-intro">
      <span className="focus-eyebrow">A LITTLE SPACE FOR YOU</span>
      <h1 id="focus-heading">Be here.<br /><em>Go beautifully.</em></h1>
      <p>Nothing to chase. Just this moment.</p>
    </header>

    <div className="focus-center">
      <div className="focus-orbit" style={{ '--focus-progress': progress } as React.CSSProperties}>
        <div className="focus-breath" aria-hidden="true" />
        <svg className="focus-ring" viewBox="0 0 276 276" aria-hidden="true">
          <circle className="focus-ring-track" cx="138" cy="138" r={radius} />
          <circle className="focus-ring-progress" cx="138" cy="138" r={radius} strokeDasharray={circumference} strokeDashoffset={circumference * (1 - progress)} />
        </svg>
        <div className="focus-clock-block">
          <span className="focus-clock" role="timer" aria-label={`${Math.floor(seconds / 60)} minutes ${seconds % 60} seconds remaining`}>{clock}</span>
          <span className="focus-clock-caption">{done ? 'A moment well spent' : running ? 'Stay with your breath' : session.status === 'paused' ? 'Take your time' : 'A quieter kind of focus'}</span>
          {done && <Check className="focus-finished-icon" size={18} aria-hidden="true" />}
        </div>
      </div>

      <label className="focus-intention">
        <span>Your intention</span>
        <input aria-label="Your focus intention" value={session.intention} maxLength={100} placeholder={DEFAULT_INTENTION} onChange={event => updateSession({ ...sessionRef.current, intention: event.target.value })} />
      </label>

      <div className="focus-durations" role="group" aria-label="Session duration">
        {DURATIONS.map(minutes => <button key={minutes} type="button" disabled={running || session.status === 'paused'} aria-pressed={session.durationMs === minutes * 60_000} onClick={() => updateSession(createSession(minutes, session.intention))}>
          {minutes}<span> min</span>
        </button>)}
      </div>

      <div className="focus-actions">
        <button className="focus-secondary-control" type="button" onClick={() => updateSession(createSession(session.durationMs / 60_000, session.intention))} aria-label="Reset focus timer" title="Reset timer">
          <RotateCcw size={18} strokeWidth={1.5} />
        </button>
        <button className="focus-main-control" type="button" onClick={toggleTimer} aria-label={`${action} focus session`}>
          {running ? <Pause size={19} strokeWidth={1.6} fill="currentColor" /> : <Play size={19} strokeWidth={1.4} fill="currentColor" />}
          <span>{action}</span>
        </button>
        <button className="focus-secondary-control" type="button" aria-pressed={soundEnabled} onClick={onToggleSound} aria-label={soundEnabled ? 'Turn off ambient sound' : 'Turn on ambient sound'} title={soundEnabled ? 'Ambient sound on' : 'Ambient sound off'}>
          {soundEnabled ? <Volume2 size={19} strokeWidth={1.5} /> : <VolumeX size={19} strokeWidth={1.5} />}
        </button>
      </div>
    </div>

    <footer className="focus-outro">
      <p aria-live="polite">{done ? 'You made room for yourself.' : session.status === 'paused' ? 'Your moment is waiting for you.' : running ? 'One breath. One thing. One moment.' : 'A calmer mind. A little more room.'}</p>
      {completed > 0 && <span>{completed} {completed === 1 ? 'moment' : 'moments'} completed</span>}
    </footer>
  </section>;
}
