import { useState } from 'react';
import { Go, useGo, useLoad, usePage, useSide } from '../shared/side.tsx';
import type { Artist, OfficeArtist } from '../shared/types.ts';
import { Changed } from '../studio/staff/changed.tsx';
import { ended, useAct, useLeaveGuard } from '../studio/staff/hooks.tsx';
import { Area, Button, Field, Load, Notice, Pick, Pill, Problem, Table } from '../ui/index.tsx';

const LIST = '/api/office/artists';

export function Artists() {
  usePage('Artists');
  const from = useLoad<{ artists: OfficeArtist[] }>(LIST);
  return (
    <>
      <header className="lead across"><h1 tabIndex={-1}>Artists.</h1><Go className="button" to="/artists/new">Add an artist</Go></header>
      <Load from={from}>{({ artists }) => (
        <Table label="Artists" rows={artists} id={a => a.id} empty="No artists yet. Add the first one." columns={[
          { name: 'Artist', cell: a => <Go to={`/artists/${a.id}`}>{a.name}</Go> },
          { name: 'Place', cell: a => a.place },
          { name: 'State', cell: a => <Pill tone={a.active ? 'blue' : 'quiet'}>{a.active ? 'In the shop' : 'Hidden'}</Pill> },
          { name: 'On sale', number: true, cell: a => (a.live === 1 ? '1 work' : `${a.live} works`) },
        ]} />
      )}</Load>
    </>
  );
}

export function NewArtist() { usePage('Add an artist'); return <Editor artist={null} />; }

export function EditArtist({ id }: { id: string }) {
  const from = useLoad<{ artists: OfficeArtist[] }>(LIST);
  return <Load from={from}>{({ artists }) => { const a = artists.find(x => x.id === id); return a ? <Known artist={a} /> : <Notice tone="warn" title="This artist was not found."><Go to="/artists">See all artists</Go></Notice>; }}</Load>;
}
function Known({ artist }: { artist: OfficeArtist }) { usePage(artist.name); return <Editor artist={artist} />; }

const typed = (a: OfficeArtist | null) => ({ name: a?.name ?? '', place: a?.place ?? '', people: a?.people.join('\n') ?? '', active: a?.active ?? true });
/** One address on each line. Commas and spaces work too, because that is how people paste them. */
export const readPeople = (text: string) => [...new Set(text.split(/[\s,;]+/).map(p => p.toLowerCase()).filter(Boolean))];

function Editor({ artist: first }: { artist: OfficeArtist | null }) {
  const { api } = useSide(), go = useGo(), act = useAct();
  const [artist, setArtist] = useState(first), [form, setForm] = useState(() => typed(first)), [said, setSaid] = useState(false);
  const clean = typed(artist), dirty = JSON.stringify(form) !== JSON.stringify(clean), guard = useLeaveGuard(dirty), stale = act.problem?.code === 'changed', wrong = act.problem?.fields ?? {};
  // The service may point at one address of several. The whole list is one field here.
  const people = wrong.people ?? Object.entries(wrong).find(([f]) => f.startsWith('people'))?.[1];
  const change = (next: Partial<typeof form>) => { setForm(f => ({ ...f, ...next })); setSaid(false); };
  const take = (a: OfficeArtist) => { setArtist(a); setForm(typed(a)); };
  const save = async (version = artist?.version) => {
    const body = { name: form.name.trim(), place: form.place.trim(), people: readPeople(form.people) };
    const answer = await act.run(() => artist ? api.put<{ artist: Artist }>(`${LIST}/${encodeURIComponent(artist.id)}`, { ...body, active: form.active, version }) : api.post<{ artist: Artist }>(LIST, body));
    if (!answer) return;
    // The answer holds the artist alone, without who may sign in.
    if (artist) { take({ ...artist, ...answer.artist, people: body.people }); setSaid(true); } else go(`/artists/${answer.artist.id}`, { replace: true });
  };
  const latest = () => act.run(async () => (await api.get<{ artists: OfficeArtist[] }>(LIST)).artists.find(a => a.id === artist!.id) ?? null);
  return (
    <>
      <header className="lead"><h1 tabIndex={-1}>{artist ? ended(artist.name) : 'Add an artist.'}</h1>{!artist && <p className="lede">They write their own page and add their own works once they sign in.</p>}</header>
      {stale && <Changed busy={act.busy} onTheirs={async () => { const a = await latest(); if (a) take(a); }} onMine={async () => { const a = await latest(); if (a) await save(a.version); }} />}
      {act.problem && !stale && <Problem problem={act.problem} />}
      <form className="form" noValidate onSubmit={e => { e.preventDefault(); if (!act.busy) void save(); }}>
        <Field label="Name" autoComplete="off" value={form.name} onChange={e => change({ name: e.target.value })} problem={wrong.name} />
        <Field label="Place" hint="A town or a region is enough." autoComplete="off" value={form.place} onChange={e => change({ place: e.target.value })} problem={wrong.place} />
        <Area label="Who may sign in" hint="One email address on each line. They can change everything in this artist's studio." rows={3} inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck={false} value={form.people} onChange={e => change({ people: e.target.value })} problem={people} />
        {artist && <div className="place">
          <Pick label="In the shop" value={[form.active ? 'on' : 'off']} onChange={([v]) => change({ active: v === 'on' })} options={[['on', 'Shown'], ['off', 'Hidden']]} />
          <p className="soft">Hidden takes the artist and their works out of the shop. Orders already placed carry on.</p>
        </div>}
        <div className="buttons bar"><Button type="submit" busy={act.busy} disabled={!dirty}>{artist ? 'Save changes' : 'Add this artist'}</Button></div>
      </form>
      {said && <Notice title="Saved." />}
      {guard}
    </>
  );
}
