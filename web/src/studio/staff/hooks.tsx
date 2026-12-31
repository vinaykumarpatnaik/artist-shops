import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError } from '../../shared/api.ts';
import { useLoad, useSide } from '../../shared/side.tsx';
import type { Page } from '../../shared/types.ts';
import { Ask, Button } from '../../ui/index.tsx';

/** Runs one change at a time and holds what went wrong with it. Gives null when it failed. */
export function useAct() {
  const [busy, setBusy] = useState(false), [problem, setProblem] = useState<ApiError | null>(null), running = useRef(false);
  const run = useCallback(async <T,>(work: () => Promise<T>): Promise<T | null> => {
    if (running.current) return null;
    running.current = true; setBusy(true); setProblem(null);
    try { return await work(); }
    catch (e) { setProblem(e instanceof ApiError ? e : new ApiError(0, null)); return null; }
    finally { running.current = false; setBusy(false); }
  }, []);
  return { busy, problem, run, clear: useCallback(() => setProblem(null), []) };
}

/** A list that comes in pages. More rows are added below the ones already there. */
export function useMore<T>(path: string) {
  const { api } = useSide(), first = useLoad<Page<T>>(path), act = useAct();
  const [more, setMore] = useState<{ after: Page<T>; items: T[]; next: string | null } | null>(null);
  // Rows added to an older list are dropped by themselves once the first page is a new one.
  const rest = more && more.after === first.data ? more : null, after = first.data, next = rest ? rest.next : after?.next ?? null;
  const load = async () => {
    if (!after || !next) return;
    const page = await act.run(() => api.get<Page<T>>(`${path}${path.includes('?') ? '&' : '?'}before=${encodeURIComponent(next)}`));
    if (page) setMore({ after, items: [...(rest?.items ?? []), ...page.items], next: page.next });
  };
  return { first, items: [...(after?.items ?? []), ...(rest?.items ?? [])], next, busy: act.busy, problem: act.problem, load };
}

/** Dates in the gallery's own time zone, so everyone who works on an order reads the same day. */
export function useDates() {
  const { settings: { locale, timeZone } } = useSide();
  return useMemo(() => {
    const day = (zone: string, more: Intl.DateTimeFormatOptions = {}) => new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', timeZone: zone, ...more });
    const short = day(timeZone), long = day(timeZone, { year: 'numeric' }), time = day(timeZone, { hour: 'numeric', minute: '2-digit' }), plain = day('UTC');
    const year = (at: number) => new Date(at).getUTCFullYear();
    return {
      on: (at: number) => (year(at) === year(Date.now()) ? short : long).format(at),
      at: (at: number) => time.format(at),
      /** A day such as 2026-03-04, which has no time zone of its own. */
      day: (iso: string) => plain.format(new Date(`${iso}T00:00:00Z`)),
    };
  }, [locale, timeZone]);
}

/** "Low tide, Paper moon, and Harbor" in the shop's language. */
export function useList() {
  const { settings } = useSide();
  return useCallback((words: string[]) => new Intl.ListFormat(settings.locale, { type: 'conjunction' }).format(words), [settings.locale]);
}

/** Ends a heading with a full stop, unless the title brought its own ending. */
export const ended = (title: string) => (/[.!?…]$/.test(title) ? title : `${title}.`);

export function greeting(hour = new Date().getHours()) { return hour < 5 ? 'Good evening' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'; }

/**
 * Asks before unsaved changes are lost: closing the page, following a link, or going back.
 * React Router only offers this with its data routers, so it is done here for the plain one.
 */
export function useLeaveGuard(dirty: boolean) {
  const [leave, setLeave] = useState<(() => void) | null>(null), letGo = useRef(false);
  useEffect(() => {
    if (!dirty) return;
    letGo.current = false;
    const place = Number(history.state?.idx ?? 0);
    let returning = false;
    const closing = (e: BeforeUnloadEvent) => { if (letGo.current) return; e.preventDefault(); e.returnValue = ''; };
    const pressed = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>('a[href]:not(.skip)') : null;
      if (letGo.current || !link || link.href === document.URL || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); e.stopPropagation();
      setLeave(() => () => link.click());
    };
    // The browser has already moved when it says so. Step back to where we were, unseen by the router, then ask.
    const moved = (e: PopStateEvent) => {
      if (letGo.current) return;
      e.stopImmediatePropagation();
      if (returning) { returning = false; return; }
      const by = Number(e.state?.idx ?? 0) - place;
      if (!by) return;
      returning = true; history.go(-by);
      setLeave(() => () => history.go(by));
    };
    addEventListener('beforeunload', closing); addEventListener('popstate', moved, true); document.addEventListener('click', pressed, true);
    return () => { removeEventListener('beforeunload', closing); removeEventListener('popstate', moved, true); document.removeEventListener('click', pressed, true); };
  }, [dirty]);
  return (
    <Ask open={leave !== null} title="Leave without saving?" onClose={() => setLeave(null)}>
      <p>Your changes on this page will be lost.</p>
      <div className="buttons">
        <Button onClick={() => setLeave(null)}>Stay here</Button>
        <Button look="quiet" onClick={() => { letGo.current = true; setLeave(null); leave?.(); }}>Leave without saving</Button>
      </div>
    </Ask>
  );
}
