import { useRef, useState } from 'react';
import { ApiError } from '../shared/api.ts';
import { useGo, useLoad, usePage, useSide } from '../shared/side.tsx';
import type { Draft, Work, WorkState } from '../shared/types.ts';
import { Area, Button, Load, Notice, Pill, Problem } from '../ui/index.tsx';
import { fromForm, isEmpty, placeOf, toForm, type Form } from './form.ts';
import type { Photo } from './picture.ts';
import { Changed } from './staff/changed.tsx';
import { ended, useAct, useLeaveGuard } from './staff/hooks.tsx';
import { Fields, type Notes } from './work-fields.tsx';
import { Preview } from './work-preview.tsx';
import { WORK_STATES } from './works.tsx';

/** First the artist's own words, then a form filled from them. */
export function NewWork() {
  usePage('Add a work');
  const { api } = useSide(), act = useAct(), [words, setWords] = useState(''), [draft, setDraft] = useState<Draft | null>(null), [empty, setEmpty] = useState(false);
  const guard = useLeaveGuard(!draft && words.trim() !== '');
  if (draft) return <Editor key="draft" work={null} draft={draft} />;
  return (
    <>
      <header className="lead"><h1 tabIndex={-1}>Tell us about it.</h1><p className="lede">Write it the way you would tell a friend. We fill in the form from your words and ask about the rest. Nothing is saved yet.</p></header>
      {act.problem && !act.problem.fields.words && <Problem problem={act.problem} />}
      <form className="form" noValidate onSubmit={async e => {
        e.preventDefault();
        if (!words.trim()) return setEmpty(true);
        const answer = await act.run(() => api.post<Draft>('/api/studio/draft', { words }));
        if (answer) setDraft({ ...answer, work: { ...answer.work, words: answer.work.words ?? words.trim() } });
      }}>
        <Area label="Your words" hint="What it shows, how it was made, its size, its price and how it should make people feel." rows={8} value={words} onChange={e => { setWords(e.target.value); setEmpty(false); }} problem={empty ? 'Write a sentence or two first, or start with an empty form.' : act.problem?.fields.words} />
        <div className="buttons"><Button type="submit" busy={act.busy}>Fill in the form</Button><Button look="quiet" onClick={() => setDraft({ work: { words: words.trim() }, from: {}, missing: [] })}>Start with an empty form</Button></div>
      </form>
      {guard}
    </>
  );
}

export function EditWork({ id }: { id: string }) {
  const from = useLoad<{ work: Work }>(`/api/studio/works/${encodeURIComponent(id)}`);
  return <Load from={from}>{({ work }) => <Editor work={work} draft={null} />}</Load>;
}

const NO_NOTES: Notes = { from: {}, asks: {} };
function notesOf(draft: Draft | null): Notes {
  if (!draft) return NO_NOTES;
  return {
    from: Object.fromEntries(Object.entries(draft.from).map(([f, words]) => [placeOf(f), words])),
    asks: Object.fromEntries(draft.missing.map(m => [placeOf(m.field), m.question])),
  };
}

function Editor({ work: first, draft }: { work: Work | null; draft: Draft | null }) {
  const { api, settings } = useSide(), go = useGo(), act = useAct(), page = useRef<HTMLFormElement>(null);
  const [work, setWork] = useState(first), [form, setForm] = useState<Form>(() => toForm(draft?.work ?? first ?? {}, settings)), [clean, setClean] = useState(form), [photo, setPhoto] = useState<Photo | null>(null);
  const [notes, setNotes] = useState(() => notesOf(draft)), [wrong, setWrong] = useState<Record<string, string>>({}), [said, setSaid] = useState(''), [seeing, setSeeing] = useState(false), [refused, setRefused] = useState(false);
  usePage(work?.title || 'Add a work');
  // A new work is unsaved from the start: its words are already on the page.
  const dirty = !work || JSON.stringify(form) !== JSON.stringify(clean) || photo !== null, guard = useLeaveGuard(dirty);
  const open = Object.entries(notes.asks).filter(([place]) => isEmpty(form, place, photo !== null));

  const jump = (place: string) => {
    const spot = page.current?.querySelector<HTMLElement>(`[data-place="${place}"]`) ?? page.current?.querySelector<HTMLElement>(`[data-place="${place.split('.')[0]}"]`);
    spot?.closest('details')?.setAttribute('open', '');
    spot?.querySelector<HTMLElement>('input, textarea, select, button')?.focus();
  };
  const show = (problems: Record<string, string>) => { setWrong(problems); const [at] = Object.keys(problems); if (at) setTimeout(() => jump(at)); };
  /** `places` changed, so what was said about them no longer holds. */
  const change = (next: Partial<Form>, ...places: string[]) => {
    setForm(f => ({ ...f, ...next })); setSaid('');
    const without = (all: Record<string, string>) => Object.fromEntries(Object.entries(all).filter(([p]) => !places.includes(p)));
    setWrong(without); setNotes(n => ({ ...n, from: without(n.from) }));
  };
  const take = (w: Work) => { const f = toForm(w, settings); setWork(w); setForm(f); setClean(f); setPhoto(null); setWrong({}); };

  /** Saves what is typed. Gives the saved work, or null when something still needs fixing. */
  async function save(version = work?.version): Promise<Work | null> {
    const { fields, problems, rows } = fromForm(form, settings);
    setSaid(''); setRefused(false);
    if (Object.keys(problems).length) { act.clear(); show(problems); return null; }
    let told: Record<string, string> = {};
    const saved = await act.run(async () => {
      if (photo) {
        const { image } = await api.post<{ image: string }>('/api/studio/pictures', { data: photo.data });
        // Kept right away, so trying again after a later problem doesn't send the picture twice.
        fields.image = image; setForm(f => ({ ...f, image })); setPhoto(null);
      }
      try {
        return (await (work ? api.put<{ work: Work }>(`/api/studio/works/${encodeURIComponent(work.id)}`, { ...fields, version }) : api.post<{ work: Work }>('/api/studio/works', fields))).work;
      } catch (e) {
        if (e instanceof ApiError) {
          told = Object.fromEntries(Object.entries(e.fields).map(([f, m]) => [placeOf(f, rows), m]));
          // A choice someone has bought stays. Put back what was taken off the page.
          if (e.code === 'ordered') setForm(f => ({ ...f, choices: [...f.choices, ...clean.choices.filter(c => c.sku && !f.choices.some(x => x.sku === c.sku))] }));
        }
        throw e;
      }
    });
    if (!saved) { show(told); return null; }
    take(saved);
    return saved;
  }
  async function saveOnly(version?: number) {
    const saved = await save(version);
    if (!saved) return;
    if (work) setSaid('Saved.'); else go(`/works/${saved.id}`, { replace: true });
  }
  /** Only offered when nothing is unsaved, so it never saves anything on the side. */
  async function move(to: Work, state: WorkState) {
    setRefused(false); setSaid('');
    let told: Record<string, string> = {}, code = '';
    const answer = await act.run(async () => {
      try { return (await api.post<{ work: Work }>(`/api/studio/works/${encodeURIComponent(to.id)}/state`, { state, version: to.version })).work; }
      catch (e) { if (e instanceof ApiError) { code = e.code; told = Object.fromEntries(Object.entries(e.fields).map(([f, m]) => [placeOf(f), m])); } throw e; }
    });
    if (answer) { take(answer); setSaid(state === 'live' ? 'It is on sale now. Buyers can find it in the shop.' : 'It is no longer in the shop. You can put it back any time.'); }
    else if (code === 'changed') { const now = await latest(); if (now) { take(now); setSaid('This work was changed somewhere else. Here is the latest, so check it first.'); } }
    else { setRefused(state === 'live'); setWrong(told); }
  }
  const latest = () => act.run(async () => (await api.get<{ work: Work }>(`/api/studio/works/${encodeURIComponent(work!.id)}`)).work);
  const stale = act.problem?.code === 'changed', reasons = Object.entries(wrong);

  return (
    <>
      <header className="lead">
        <h1 tabIndex={-1}>{work ? ended(work.title) : 'Check the details.'}</h1>
        {work ? <p><Pill tone={work.state === 'live' ? 'blue' : 'quiet'}>{WORK_STATES[work.state]}</Pill></p> : <p className="lede">Change anything that isn't right. Nothing is saved until you press Save draft.</p>}
      </header>
      {open.length > 0 && (
        <Notice title={open.length === 1 ? 'One question left.' : `${open.length} questions left.`}>
          <ul className="asks">{open.map(([place, question]) => <li key={place}><Button look="plain" onClick={() => jump(place)}>{question}</Button></li>)}</ul>
        </Notice>
      )}
      <form ref={page} noValidate onSubmit={e => { e.preventDefault(); if (!act.busy) void saveOnly(); }}>
        <Fields form={form} photo={photo} notes={notes} wrong={wrong} change={change}
          onPhoto={p => { if (photo) URL.revokeObjectURL(photo.url); setPhoto(p); setSaid(''); setWrong(({ image: _, ...rest }) => rest); }}
          onStock={w => {
            // Only the numbers: a stock change must not touch anything still being typed.
            const update = (f: Form): Form => ({ ...f, choices: f.choices.map(c => ({ ...c, stock: String(w.choices.find(x => x.sku === c.sku)?.stock ?? c.stock) })) });
            setForm(update); setClean(update); setWork(w);
          }}
          work={work} />
        <div className="bar">
          <div aria-live="polite">
            {stale ? <Changed busy={act.busy} onTheirs={async () => { const w = await latest(); if (w) take(w); }} onMine={async () => { const w = await latest(); if (w) await saveOnly(w.version); }} />
              : refused && reasons.length ? <Notice tone="warn" title="It can't go on sale yet."><ul className="asks">{reasons.map(([place, why]) => <li key={place}><Button look="plain" onClick={() => jump(place)}>{why}</Button></li>)}</ul></Notice>
              : act.problem ? <Problem problem={act.problem} />
              : reasons.length ? <p className="wrong">Some details need fixing. Each one says how.</p>
              : said && <p>{said}</p>}
          </div>
          <div className="buttons">
            {!work || dirty ? <Button type="submit" busy={act.busy}>{work && work.state !== 'draft' ? 'Save changes' : 'Save draft'}</Button>
              : work.state === 'live' ? <Button look="quiet" busy={act.busy} onClick={() => move(work, 'hidden')}>Take down</Button>
              : <Button busy={act.busy} onClick={() => move(work, 'live')}>Put on sale</Button>}
            <Button look="plain" onClick={() => setSeeing(true)}>Preview</Button>
          </div>
        </div>
      </form>
      <Preview open={seeing} onClose={() => setSeeing(false)} form={form} photo={photo} />
      {guard}
    </>
  );
}

