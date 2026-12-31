import { useMoney, useSide } from '../shared/side.tsx';
import { FEELINGS, KINDS, measure } from '../shared/words.ts';
import { Ask, Button, Facts } from '../ui/index.tsx';
import { fromForm, type Form } from './form.ts';
import type { Photo } from './picture.ts';

/** What buyers will see, made from what is typed now, saved or not. */
export function Preview({ open, onClose, form, photo }: { open: boolean; onClose(): void; form: Form; photo: Photo | null }) {
  const { picture, settings } = useSide(), money = useMoney(), { fields: w } = fromForm(form, settings), shown = photo?.url ?? (w.image && picture(w.image));
  return (
    <Ask open={open} title={w.title || 'No title yet'} onClose={onClose}>
      <div className="hung">{shown ? <img src={shown} alt={w.alt} /> : <p className="soft">No picture yet</p>}</div>
      {w.words ? w.words.split(/\n{2,}/).map((p, i) => <p key={i}>{p}</p>) : <p className="soft">No words yet</p>}
      <Facts rows={[
        ['Kind', form.kind && KINDS[form.kind]], ['Made with', w.medium], ['Size', w.width > 0 && w.height > 0 && measure(w.width, w.height)], ['Year', w.year || ''], ['Feels', w.feelings.map(f => FEELINGS[f]).join(', ')],
        ...w.choices.map((c, i): [string, React.ReactNode] => [c.label || `Choice ${i + 1}`, <>{c.price ? money(c.price) : 'No price yet'}{c.edition ? <span className="soft">, edition of {c.edition}</span> : null}{c.width !== w.width || c.height !== w.height ? <span className="soft">, {measure(c.width, c.height)}</span> : null}</>]),
      ]} />
      <div className="buttons"><Button onClick={onClose}>Close preview</Button></div>
    </Ask>
  );
}
