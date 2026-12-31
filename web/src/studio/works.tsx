import { useRef, useState } from 'react';
import { ApiError } from '../shared/api.ts';
import { Go, useLoad, usePage, useSide } from '../shared/side.tsx';
import type { Choice, Work, WorkState } from '../shared/types.ts';
import { Count, Load, Pill, Problem, SoldDot, Table } from '../ui/index.tsx';

export const WORK_STATES: Record<WorkState, string> = { draft: 'Draft', live: 'On sale', hidden: 'Taken down' };
const soldOut = (w: Work) => w.state === 'live' && w.choices.every(c => c.stock === 0);

export function Works() {
  usePage('Works');
  const { picture } = useSide(), from = useLoad<{ works: Work[] }>('/api/studio/works'), [fresh, setFresh] = useState<Record<string, Work>>({}), [problem, setProblem] = useState<ApiError | null>(null);
  const changed = (w: Work) => { setProblem(null); setFresh(f => ({ ...f, [w.id]: w })); };
  const failed = (e: ApiError) => { setProblem(e); setFresh({}); from.reload(); };
  return (
    <>
      <header className="lead across"><h1 tabIndex={-1}>Works.</h1><Go className="button" to="/works/new">Add a work</Go></header>
      {problem && <Problem problem={problem} />}
      <Load from={from}>{({ works }) => (
        <Table label="Works" rows={works.map(w => fresh[w.id] ?? w)} id={w => w.id} empty="No works yet. Add the first one and describe it in your own words." columns={[
          { name: 'Work', cell: w => <Go className="piece" to={`/works/${w.id}`}>{w.image ? <img src={picture(w.image)} alt="" width={64} height={64} loading="lazy" /> : <span className="blank" />}{w.title || 'No title yet'}</Go> },
          { name: 'State', cell: w => soldOut(w) ? <SoldDot>Sold out</SoldDot> : <Pill tone={w.state === 'live' ? 'blue' : 'quiet'}>{WORK_STATES[w.state]}</Pill> },
          { name: 'In stock', cell: w => w.choices.length ? <ul className="stocks">{w.choices.map(c => <li key={c.sku}><span className="soft">{c.label}</span><Stock choice={c} title={w.title} onChanged={changed} onFailed={failed} /></li>)}</ul> : 'No price yet' },
        ]} />
      )}</Load>
    </>
  );
}

/**
 * Sends "one more" or "one fewer", never a total, so it can't undo a sale made in the meantime.
 * Quick presses are gathered while an answer is on its way, so answers can't arrive out of order.
 */
export function Stock({ choice, title, onChanged, onFailed }: { choice: Choice; title: string; onChanged(work: Work): void; onFailed(problem: ApiError): void }) {
  const { api } = useSide(), [ahead, setAhead] = useState(0), unsent = useRef(0), sending = useRef(false);
  const send = async () => {
    if (sending.current || !unsent.current) return;
    const change = unsent.current;
    sending.current = true; unsent.current = 0;
    try {
      const { work } = await api.post<{ work: Work }>('/api/studio/stock', { sku: choice.sku, change });
      onChanged(work); setAhead(n => n - change);
    } catch (e) {
      unsent.current = 0; setAhead(0); onFailed(e instanceof ApiError ? e : new ApiError(0, null));
    }
    sending.current = false;
    void send();
  };
  const shown = Math.max(0, choice.stock + ahead);
  return <Count label={`In stock: ${title}, ${choice.label}`} value={shown} min={0} most={choice.edition ?? 9999} onChange={n => { unsent.current += n - shown; setAhead(a => a + n - shown); void send(); }} />;
}
