import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { Session, SessionState } from '../net/session.ts';

/** Live state of every session in this tab (several during pass-and-play). */
export function useSessionStates(sessions: readonly Session[]): SessionState[] {
  const cache = useRef<SessionState[]>([]);
  const subscribe = useCallback(
    (onChange: () => void) => {
      const offs = sessions.map((s) => s.subscribe(onChange));
      return () => offs.forEach((off) => off());
    },
    [sessions],
  );
  const getSnapshot = useCallback(() => {
    const next = sessions.map((s) => s.getState());
    const prev = cache.current;
    if (prev.length === next.length && prev.every((state, i) => state === next[i])) return prev;
    cache.current = next;
    return next;
  }, [sessions]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** A message that disappears after `ms`. */
export function useFlash(ms = 3800): [string | null, (message: string | null) => void] {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback(
    (next: string | null) => {
      if (timer.current) clearTimeout(timer.current);
      setMessage(next);
      if (next) timer.current = setTimeout(() => setMessage(null), ms);
    },
    [ms],
  );
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);
  return [message, show];
}

/** Warn before closing the tab while it hosts a game other people depend on. */
export function useBeforeUnload(active: boolean, message = 'Leaving will end the game.'): void {
  useEffect(() => {
    if (!active) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = message;
      return message;
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [active, message]);
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    if (typeof matchMedia === 'undefined') return;
    const query = matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReduced(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return reduced;
}
