import { useState, type FormEvent } from 'react';
import { ApiError } from '../shared/api.ts';
import { useLoad, usePage, useSide } from '../shared/side.tsx';
import type { Artist } from '../shared/types.ts';
import { Area, Button, Field, Load, Notice, Problem } from '../ui/index.tsx';
import { useAct, useLeaveGuard } from './staff/hooks.tsx';
import { Changed } from './staff/changed.tsx';

export function OwnPage() {
  const from = useLoad<{ artist: Artist }>('/api/studio/page');
  return <Load from={from}>{({ artist }) => <Words artist={artist} />}</Load>;
}

type Typed = Pick<Artist, 'name' | 'place' | 'line' | 'story'>;
const typed = ({ name, place, line, story }: Artist): Typed => ({ name, place, line, story });

function Words({ artist }: { artist: Artist }) {
  usePage('My page');
  const { api } = useSide(), act = useAct(), [saved, setSaved] = useState(artist), [form, setForm] = useState(() => typed(artist)), [said, setSaid] = useState(false);
  const dirty = (Object.keys(form) as (keyof Typed)[]).some(k => form[k] !== saved[k]), guard = useLeaveGuard(dirty);
  const wrong = act.problem?.fields ?? {}, stale = act.problem?.status === 409;
  const set = (name: keyof Typed) => ({ value: form[name], problem: wrong[name], onChange: (e: { target: { value: string } }) => { setSaid(false); setForm(f => ({ ...f, [name]: e.target.value })); } });
  const take = (a: Artist) => { setSaved(a); setForm(typed(a)); };
  const save = async (version = saved.version) => {
    const answer = await act.run(() => api.put<{ artist: Artist }>('/api/studio/page', { ...form, version }));
    if (answer) { take(answer.artist); setSaid(true); }
  };
  const latest = () => act.run(() => api.get<{ artist: Artist }>('/api/studio/page'));
  return (
    <>
      <header className="lead"><h1 tabIndex={-1}>My page.</h1><p className="lede">What buyers read above your work, in your own words.</p></header>
      {stale && <Changed busy={act.busy} onTheirs={async () => { const l = await latest(); if (l) take(l.artist); }} onMine={async () => { const l = await latest(); if (l) await save(l.artist.version); }} />}
      {act.problem && !stale && <Problem problem={act.problem as ApiError} />}
      <form className="form" noValidate onSubmit={(e: FormEvent) => { e.preventDefault(); if (!act.busy) void save(); }}>
        <Field label="Name" autoComplete="off" {...set('name')} />
        <Field label="Place" hint="A town or a region is enough." autoComplete="off" {...set('place')} />
        <Field label="One line" hint="A sentence that says what you make." autoComplete="off" {...set('line')} />
        <Area label="Your story" hint="An empty line starts a new paragraph." rows={10} {...set('story')} />
        <div className="buttons bar"><Button type="submit" busy={act.busy} disabled={!dirty}>Save my page</Button></div>
      </form>
      {said && <Notice title="Saved. Your page is up to date." />}
      {guard}
    </>
  );
}
