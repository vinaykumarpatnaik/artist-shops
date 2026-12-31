import { useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '../shared/api.ts';
import { useSide } from '../shared/side.tsx';
import type { Color, Feeling, Kind, Work } from '../shared/types.ts';
import { COLORS, FEELINGS, KINDS } from '../shared/words.ts';
import { Area, Button, Field, Pick, Problem } from '../ui/index.tsx';
import { emptyChoice, type Form, type FormChoice } from './form.ts';
import { preparePhoto, type Photo } from './picture.ts';
import { Stock } from './works.tsx';

/** What the help said about each place in the form: the artist's words it used, or a question it could not answer. */
export interface Notes { from: Record<string, string>; asks: Record<string, string> }
interface Props {
  work: Work | null; form: Form; photo: Photo | null; notes: Notes; wrong: Record<string, string>;
  change(next: Partial<Form>, ...places: string[]): void; onPhoto(photo: Photo): void; onStock(work: Work): void;
}
const entries = <T extends string>(all: Record<T, string>) => Object.entries(all) as [T, string][];

export function Fields({ work, form, photo, notes, wrong, change, onPhoto, onStock }: Props) {
  const about = (place: string, otherwise?: string) => (notes.from[place] ? `From your words: “${notes.from[place]}”` : notes.asks[place] ?? otherwise);
  /** Everything a text field needs. */
  const bind = (place: 'title' | 'medium' | 'year' | 'words' | 'alt' | 'subjects', otherwise?: string) => {
    const hint = about(place, otherwise);
    return { value: form[place], ...(hint ? { hint } : {}), problem: wrong[place], onChange: (e: { target: { value: string } }) => change({ [place]: e.target.value }, place) };
  };
  /** The kit's chips take no hint of their own. */
  const note = (place: string, otherwise?: string) => <>{about(place, otherwise) && <p className="soft">{about(place, otherwise)}</p>}{wrong[place] && <p className="wrong">{wrong[place]}</p>}</>;
  const choice = (row: number, next: Partial<FormChoice>, part: string) => change({ choices: form.choices.map((c, i) => (i === row ? { ...c, ...next } : c)) }, `choices.${row}.${part}`, 'choices');

  return (
    <>
      <section className="form" aria-labelledby="f-picture">
        <h2 id="f-picture">Picture</h2>
        <Place at="image"><Picture image={form.image} photo={photo} onPhoto={onPhoto} />{note('image', 'Daylight and a plain wall work best.')}</Place>
        <Place at="alt"><Field label="Describe the picture" autoComplete="off" {...bind('alt', "For people who can't see it, such as: a blue bowl on a wooden table.")} /></Place>
      </section>
      <section className="form" aria-labelledby="f-piece">
        <h2 id="f-piece">The piece</h2>
        <Place at="title"><Field label="Title" autoComplete="off" {...bind('title')} /></Place>
        <Place at="kind"><Pick<Kind> label="Kind" value={form.kind ? [form.kind] : []} onChange={([k]) => k && change({ kind: k }, 'kind')} options={entries(KINDS)} />{note('kind')}</Place>
        <Place at="medium"><Field label="Made with" autoComplete="off" {...bind('medium', 'Such as: ink on cotton paper.')} /></Place>
        <Place at="size"><Size label="Size" wide={form.wide} tall={form.tall} hint={about('size')} problem={wrong.size} onChange={next => change(next, 'size')} /></Place>
        <Place at="year"><Field label="Year" inputMode="numeric" autoComplete="off" maxLength={4} {...bind('year', "Empty means this year.")} /></Place>
        <Place at="words"><Area label="Your words about it" rows={6} {...bind('words')} /></Place>
      </section>
      <section className="form" aria-labelledby="f-find">
        <h2 id="f-find">How people find it</h2>
        <Place at="feelings"><Pick<Feeling> several label="How it feels" value={form.feelings} onChange={feelings => change({ feelings }, 'feelings')} options={entries(FEELINGS)} />{note('feelings')}</Place>
        <Place at="colors"><Pick<Color> several label="Main colors" value={form.colors} onChange={colors => change({ colors }, 'colors')} options={entries(COLORS)} />{note('colors')}</Place>
        <Place at="subjects"><Field label="What is in it" autoComplete="off" {...bind('subjects', 'Separate with commas, such as: sea, boats, morning.')} /></Place>
      </section>
      <section className="form" aria-labelledby="f-buy" data-place="choices">
        <h2 id="f-buy">Ways to buy it</h2>
        {note('choices', 'The original, and prints if you make them.')}
        {form.choices.map((c, i) => {
          const at = (part: string) => `choices.${i}.${part}`, saved = work?.choices.find(x => x.sku === c.sku), name = c.label.trim() || `Choice ${i + 1}`;
          const field = (part: 'label' | 'price' | 'stock' | 'edition', otherwise?: string) => {
            const hint = about(at(part), otherwise);
            return { value: c[part], ...(hint ? { hint } : {}), problem: wrong[at(part)], autoComplete: 'off', onChange: (e: { target: { value: string } }) => choice(i, { [part]: e.target.value }, part) };
          };
          return (
            <div key={c.key} className="choice" role="group" aria-label={name}>
              <Place at={at('label')}><Field label="Name" {...field('label', 'Such as: Original, or Small print.')} /></Place>
              <div className="pair">
                <Place at={at('price')}><Field label="Price" inputMode="decimal" {...field('price')} /></Place>
                {saved
                  ? <Saved work={work!} choice={saved} onStock={onStock} />
                  : <Place at={at('stock')}><Field label="How many" inputMode="numeric" {...field('stock')} /></Place>}
              </div>
              <More open={Boolean(c.wide || c.tall || c.edition || wrong[at('size')] || wrong[at('edition')] || notes.from[at('edition')] || notes.from[at('size')])}>
                <div className="form">
                  <Place at={at('size')}><Size label="Size" optional wide={c.wide} tall={c.tall} hint={about(at('size'), 'Empty means the size of the piece.')} problem={wrong[at('size')]} onChange={next => choice(i, next, 'size')} /></Place>
                  <Place at={at('edition')}><Field label="Edition" optional inputMode="numeric" {...field('edition', 'How many will ever be made.')} /></Place>
                </div>
              </More>
              {form.choices.length > 1 && <Button look="plain" onClick={() => change({ choices: form.choices.filter(x => x !== c) }, ...['label', 'price', 'stock', 'size', 'edition'].flatMap(p => form.choices.map((_, n) => `choices.${n}.${p}`)))}>Remove {name}</Button>}
            </div>
          );
        })}
        <Button look="quiet" onClick={() => change({ choices: [...form.choices, emptyChoice()] }, 'choices')}>Add another size or print</Button>
      </section>
    </>
  );
}

/** Marks a spot that a question or a problem can jump to. */
const Place = ({ at, children }: { at: string; children: ReactNode }) => <div className="place" data-place={at}>{children}</div>;

function Size({ label, optional, wide, tall, hint, problem, onChange }: { label: string; optional?: boolean; wide: string; tall: string; hint: string | undefined; problem: string | undefined; onChange(next: { wide: string; tall: string }): void }) {
  const field = { inputMode: 'decimal', autoComplete: 'off', 'aria-invalid': problem ? true : undefined } as const;
  return (
    <div className="place" role="group" aria-label={label}>
      <div className="pair">
        <Field label="Width in inches" {...(optional ? { optional } : {})} value={wide} onChange={e => onChange({ wide: e.target.value, tall })} {...field} />
        <Field label="Height in inches" {...(optional ? { optional } : {})} value={tall} onChange={e => onChange({ wide, tall: e.target.value })} {...field} />
      </div>
      {hint && <p className="soft">{hint}</p>}
      {problem && <p className="wrong">{problem}</p>}
    </div>
  );
}

/** Once a choice is saved, its stock may also change by a sale, so it is only counted up or down, right away. */
function Saved({ work, choice, onStock }: { work: Work; choice: Work['choices'][number]; onStock(work: Work): void }) {
  const [problem, setProblem] = useState<ApiError | null>(null);
  return <div className="field"><strong>In stock</strong><Stock choice={choice} title={work.title} onChanged={w => { setProblem(null); onStock(w); }} onFailed={setProblem} />{problem ? <p className="wrong" role="alert">{problem.message}</p> : <p className="soft">Changes right away.</p>}</div>;
}

/** Opens by itself when there is something inside to see, and stays as the artist leaves it. */
function More({ open, children }: { open: boolean; children: ReactNode }) {
  const [shown, setShown] = useState(open);
  useEffect(() => { if (open) setShown(true); }, [open]);
  return <details open={shown} onToggle={e => setShown(e.currentTarget.open)}><summary>Another size, or a limited edition</summary>{children}</details>;
}

function Picture({ image, photo, onPhoto }: { image: string; photo: Photo | null; onPhoto(photo: Photo): void }) {
  const { picture } = useSide(), [busy, setBusy] = useState(false), [problem, setProblem] = useState(''), shown = photo?.url ?? (image && picture(image));
  const take = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    if (!file) return;
    setBusy(true); setProblem('');
    try { onPhoto(await preparePhoto(file)); } catch (e) { setProblem((e as Error).message); }
    setBusy(false); input.value = '';
  };
  const file = (text: string, camera: boolean) => (
    <label className={`button quiet ${camera ? 'camera' : ''}`}>{text}<input className="unseen" type="file" accept="image/*" {...(camera ? { capture: 'environment' } : {})} disabled={busy} onChange={e => void take(e.target)} /></label>
  );
  return (
    <>
      <div className="hung">{shown ? <img src={shown} alt="The picture buyers will see" /> : <p className="soft">No picture yet</p>}</div>
      <div className="buttons">{file(shown ? 'Choose another picture' : 'Choose a picture', false)}{file('Take a photo', true)}</div>
      <p className="soft" role="status">{busy ? 'Getting your picture ready' : photo ? 'Not saved yet.' : ''}</p>
      {problem && <Problem problem={new ApiError(0, { message: problem })} />}
    </>
  );
}
