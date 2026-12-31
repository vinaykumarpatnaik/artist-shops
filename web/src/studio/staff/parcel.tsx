import { useState, type ReactNode } from 'react';
import { ApiError } from '../../shared/api.ts';
import { useMoney, useSide } from '../../shared/side.tsx';
import type { Address, Line, Parcel, ParcelEvent, ParcelState, StudioParcel } from '../../shared/types.ts';
import { PARCEL_STATES } from '../../shared/words.ts';
import { Ask, Button, Field, Notice, Pill, Problem } from '../../ui/index.tsx';
import { useAct, useDates } from './hooks.tsx';
import { readPrice } from './read.ts';

/** No address, and not because it was erased: the buyer comes to collect it. */
export const collected = (p: StudioParcel) => !p.customer.address && !p.forgotten;
export const stateName = (state: ParcelState, collect = false) => collect && state === 'sent' ? 'Ready to collect' : collect && state === 'delivered' ? 'Collected' : PARCEL_STATES[state];
export const State = ({ state, collect }: { state: ParcelState; collect?: boolean }) => <Pill tone={state === 'new' || state === 'packed' ? 'blue' : 'quiet'}>{stateName(state, collect)}</Pill>;

export function Lines({ lines }: { lines: Line[] }) {
  const { picture } = useSide(), money = useMoney();
  return (
    <ul className="rows lines">{lines.map(l => (
      <li key={l.sku}>
        {l.image ? <img src={picture(l.image)} alt="" width={64} height={64} /> : <span className="blank" />}
        <div><strong>{l.title}</strong><p className="soft">{l.label}{l.qty > 1 && `, ${l.qty} pieces`}</p></div>
        <span>{money(l.total)}</span>
      </li>
    ))}</ul>
  );
}

export function Where({ name, address }: { name: string; address: Address | null }) {
  const { settings } = useSide();
  if (!address) return <>{name}</>;
  const country = new Intl.DisplayNames(settings.locale, { type: 'region', fallback: 'code' });
  const lines = [name, address.street, address.more, [address.city, [address.region, address.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', '), address.country && country.of(address.country)];
  return <address>{lines.filter(Boolean).map((l, i) => <span key={i}>{l}</span>)}</address>;
}

export function History({ events }: { events: ParcelEvent[] }) {
  const dates = useDates();
  return <ol className="rows history">{[...events].reverse().map((e, i) => <li key={i}><time className="soft" dateTime={new Date(e.at).toISOString()}>{dates.at(e.at)}</time><div>{e.what}{e.note && <p className="soft">{e.note}</p>}</div></li>)}</ol>;
}

/** Changes a parcel. When someone else was first, it loads the latest and says so instead of guessing. */
export function useChange<P extends Parcel>(done: (parcel: P) => void, reload: () => void) {
  const { api } = useSide(), act = useAct(), [news, setNews] = useState<{ title: string; stale: boolean } | null>(null);
  const send = async (path: string, body: object, said: string) => {
    setNews(null);
    const answer = await act.run(async () => {
      try { return await api.post<{ parcel: P }>(path, body); }
      catch (e) { if (e instanceof ApiError && e.status === 409) return 'stale' as const; throw e; }
    });
    if (answer === 'stale') { setNews({ title: 'This order changed while you had it open.', stale: true }); reload(); }
    else if (answer) { setNews({ title: said, stale: false }); done(answer.parcel); }
    return answer !== null;
  };
  return { send, busy: act.busy, problem: act.problem, clear: act.clear, news: news && <Notice title={news.title} tone={news.stale ? 'warn' : 'quiet'}>{news.stale && <p>Nothing you pressed was done. This is the latest, so check it and go on from here.</p>}</Notice> };
}

/** What can still go back to the buyer. */
export const left = (p: Parcel) => ['waiting', 'cancelled', 'returned'].includes(p.state) ? 0 : Math.max(0, p.total - p.refunded);

export function Refund({ open, parcel, buyer, busy, problem, effect, onSend, onClose }: {
  open: boolean; parcel: Parcel; buyer: string; busy: boolean; problem: ApiError | null; effect(amount: number): ReactNode; onSend(amount: number): void; onClose(): void;
}) {
  const { settings } = useSide(), money = useMoney(), [text, setText] = useState(''), [wrong, setWrong] = useState<string>(), most = left(parcel);
  const amount = readPrice(text, settings.currency, settings.locale), good = amount !== null && amount > 0 && amount <= most;
  const check = () => {
    if (good) onSend(amount);
    else setWrong(amount === null || amount === 0 ? 'Type an amount, such as 20 or 12.50.' : `The most you can refund is ${money(most)}.`);
  };
  return (
    <Ask open={open} title="Refund part of this order" onClose={onClose}>
      <form className="form" noValidate onSubmit={e => { e.preventDefault(); if (!busy) check(); }}>
        <Field label="Amount to refund" inputMode="decimal" autoComplete="off" value={text} onChange={e => { setText(e.target.value); setWrong(undefined); }} problem={wrong ?? problem?.fields.amount} hint={`Up to ${money(most)}. The order itself carries on.`} />
        {good && <p>{buyer} gets {money(amount)} back. {effect(amount)}</p>}
        {problem && !problem.fields.amount && <Problem problem={problem} />}
        <div className="buttons"><Button type="submit" busy={busy}>{good ? `Refund ${money(amount)}` : 'Refund'}</Button><Button look="quiet" onClick={onClose}>Don't refund</Button></div>
      </form>
    </Ask>
  );
}
