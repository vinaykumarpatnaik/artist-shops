import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { ApiError, type Api } from '../../shared/api.ts';
import { SideProvider, useLoad, useSide } from '../../shared/side.tsx';
import type { Me } from '../../shared/types.ts';
import { Ask, Button, Load, Notice, Problem } from '../../ui/index.tsx';
import { useAct } from './hooks.tsx';

type Role = Me['role'];
const PLACE: Record<Role, string> = { artist: 'the studio', owner: 'the office' };
const WHO: Record<Role, string> = { artist: 'an artist', owner: 'the gallery owner' };

async function signIn(api: Api, email: string) {
  try { await api.post('/sign-in', { email }); }
  // The answer that matters is the cookie. An empty body is fine.
  catch (e) { if (!(e instanceof ApiError) || e.status < 200 || e.status > 299) throw e; }
  return true;
}

/** Only the demo has people to pick from. A real gallery signs people in before this page is reached. */
export function People({ role, onDone }: { role: Role; onDone(): void }) {
  const { api, settings } = useSide(), people = useLoad<{ people: Me[] }>(settings.demo ? '/api/demo/people' : null), act = useAct();
  if (!settings.demo || people.problem?.status === 404) return <p className="lede">Sign in through the gallery's own sign-in, then open this page again.</p>;
  return (
    <>
      <p className="lede">This is a demo, so pick a person. No password is needed.</p>
      {act.problem && <Problem problem={act.problem} />}
      <Load from={people}>{data => (
        <ul className="rows people">{data.people.filter(p => p.role === role).map(p => (
          <li key={p.email}>
            <div><strong>{p.name}</strong><p className="soft">{p.email}</p></div>
            <Button look="quiet" busy={act.busy} aria-label={`Sign in as ${p.name}`} onClick={async () => { if (await act.run(() => signIn(api, p.email))) onDone(); }}>Sign in</Button>
          </li>
        ))}</ul>
      )}</Load>
    </>
  );
}

function Door({ title, children }: { title: string; children: ReactNode }) { return <div className="door"><h1 tabIndex={-1}>{title}</h1>{children}</div>; }

/** Tells its owner when an answer says that the sign-in has run out. */
function watched(api: Api, ended: () => void): Api {
  const see = <T,>(answer: Promise<T>) => answer.catch((e: unknown) => { if (e instanceof ApiError && e.status === 401) ended(); throw e; });
  return { get: (p, o) => see(api.get(p, o)), post: (p, b, o) => see(api.post(p, b, o)), put: (p, b, o) => see(api.put(p, b, o)) };
}

/**
 * Lets in the people this side is for. The services check every request themselves;
 * this only decides what to show. `frame` draws the page around either answer.
 */
export function Gate({ role, frame, children }: { role: Role; frame(inside: ReactNode, me: Me | null, change: () => void): ReactNode; children(me: Me): ReactNode }) {
  const outer = useSide(), me = useLoad<Me>(`/api/${role === 'artist' ? 'studio' : 'office'}/me`), [ended, setEnded] = useState(false), [changing, setChanging] = useState(false);
  const inner = useMemo(() => ({ ...outer, api: watched(outer.api, () => setEnded(true)) }), [outer]);
  const done = () => { setEnded(false); setChanging(false); me.reload(); };
  const people = <People role={role} onDone={done} />, alone = (inside: ReactNode) => frame(inside, null, () => {});

  if (me.problem?.status === 401) return alone(<Door title="Sign in.">{people}</Door>);
  if (me.problem?.status === 403) return alone(<Door title="This account can't come in."><p className="lede">You are signed in, but the gallery hasn't added this email address. Ask the gallery owner to add it.</p>{outer.settings.demo && people}</Door>);
  if (!me.data) return alone(<Load from={me}>{() => null}</Load>);
  if (me.data.role !== role) return alone(
    <Door title={`This is ${PLACE[role]}.`}>
      <Notice tone="warn" title={`You are signed in as ${me.data.name}, ${WHO[me.data.role]}.`}><p>Only {WHO[role]} can open {PLACE[role]}. Sign in with another account, or use {PLACE[me.data.role]} instead.</p></Notice>
      {outer.settings.demo && people}
    </Door>);
  const known = me.data;
  return (
    <SideProvider side={inner}>
      {frame(<Fragment key={known.email}>{children(known)}</Fragment>, known, () => setChanging(true))}
      <Ask open={ended || changing} title={ended ? 'Sign in again.' : 'Who is it now?'} onClose={() => { setEnded(false); setChanging(false); }}>
        <p>{ended ? 'Your sign-in ran out. What you typed is still on the page.' : 'Anything not saved on this page is lost when you change.'}</p>
        {people}
      </Ask>
    </SideProvider>
  );
}
