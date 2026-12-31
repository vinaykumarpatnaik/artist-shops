import { useState } from 'react';
import { useSearchParams } from 'react-router';
import { Go, useLoad, useMoney, usePage } from '../shared/side.tsx';
import type { ParcelState, Step, StudioParcel } from '../shared/types.ts';
import { PARCEL_STATES } from '../shared/words.ts';
import { Ask, Button, Facts, Field, Load, Pick, Problem, Table } from '../ui/index.tsx';
import { useDates, useList, useMore } from './staff/hooks.tsx';
import { collected, History, left, Lines, Refund, State, useChange, Where } from './staff/parcel.tsx';

/** Cancelled and returned orders are rare, so they are only in the full list. */
const SHOWN = ['new', 'packed', 'sent', 'delivered'] satisfies ParcelState[];

export function Orders() {
  usePage('Orders');
  const [search, setSearch] = useSearchParams(), money = useMoney(), dates = useDates(), list = useList();
  const asked = search.get('state'), state = SHOWN.find(s => s === asked) ?? '';
  const parcels = useMore<StudioParcel>(`/api/studio/parcels${state && `?state=${state}`}`);
  return (
    <>
      <h1 tabIndex={-1}>Orders.</h1>
      <Pick label="Show" hideLabel value={[state]} onChange={([s]) => setSearch(s ? { state: s } : {})} options={[['', 'All'], ...SHOWN.map((s): [ParcelState, string] => [s, PARCEL_STATES[s]])]} />
      <Load from={parcels.first}>{() => (
        <>
          <Table label="Orders" rows={parcels.items} id={p => p.id} empty={state ? 'No orders here right now.' : 'No orders yet. The first one will show here.'} columns={[
            { name: 'Pieces', cell: p => <Go to={`/orders/${p.id}`}>{list(p.lines.map(l => l.title))}</Go> },
            { name: 'For', cell: p => p.customer.name || 'Details erased' },
            { name: 'Ordered', cell: p => dates.on(p.placedAt) },
            { name: 'State', cell: p => <State state={p.state} collect={collected(p)} /> },
            { name: 'You earn', number: true, cell: p => money(p.earns) },
          ]} />
          {parcels.problem && <Problem problem={parcels.problem} />}
          {parcels.next && <Button look="quiet" busy={parcels.busy} onClick={parcels.load}>Show more</Button>}
        </>
      )}</Load>
    </>
  );
}

export function Order({ id }: { id: string }) {
  const from = useLoad<{ parcel: StudioParcel }>(`/api/studio/parcels/${encodeURIComponent(id)}`);
  return <Load from={from}>{({ parcel }) => <Parcel parcel={parcel} done={p => from.set({ parcel: p })} reload={from.reload} />}</Load>;
}

/** The heading says where the order stands, in words an artist would use. */
function standing(p: StudioParcel) {
  const who = p.customer.name || 'the buyer', collect = collected(p);
  switch (p.state) {
    case 'waiting': return `Waiting for ${who} to pay.`;
    case 'new': return `Pack this for ${who}.`;
    case 'packed': return collect ? `Packed for ${who} to collect.` : `Ready to send to ${who}.`;
    case 'sent': return collect ? `Waiting for ${who} to collect.` : `On its way to ${who}.`;
    case 'delivered': return collect ? `Collected by ${who}.` : `Delivered to ${who}.`;
    case 'cancelled': return 'This order was cancelled.';
    case 'returned': return 'This order came back.';
  }
}

function Parcel({ parcel: p, done, reload }: { parcel: StudioParcel; done(p: StudioParcel): void; reload(): void }) {
  const who = p.customer.name || 'The buyer', number = p.orderId, collect = collected(p);
  usePage(`Order ${number}`);
  const money = useMoney(), dates = useDates(), change = useChange<StudioParcel>(done, reload);
  const [asking, setAsking] = useState<'cancel' | 'return' | 'refund' | null>(null), [tracking, setTracking] = useState(''), [again, setAgain] = useState<'yes' | 'no' | null>(null), [unanswered, setUnanswered] = useState(false);
  const back = left(p), pieces = p.lines.reduce((n, l) => n + l.qty, 0), path = `/api/studio/parcels/${encodeURIComponent(p.id)}`;
  const close = () => { setAsking(null); setAgain(null); setUnanswered(false); change.clear(); };
  /** The dialog closes on success and when the order turned out to have changed. A problem stays beside its button. */
  const step = async (s: Step, said: string, more: { tracking?: string; restock?: boolean } = {}) => { if (await change.send(`${path}/step`, { step: s, version: p.version, ...more }, said)) close(); };
  const next = (['pack', 'send', 'deliver'] as const).find(s => p.can.includes(s));
  const it = pieces > 1 ? 'the pieces' : 'the piece';

  return (
    <>
      <header className="lead">
        <h1 tabIndex={-1}>{standing(p)}</h1>
        <p className="lede">Order {number}, placed {dates.on(p.placedAt)}.</p>
      </header>
      {change.news}
      {change.problem && !asking && <Problem problem={change.problem} />}
      {next && (
        <form className="form" onSubmit={e => {
          e.preventDefault();
          if (change.busy) return;
          if (next === 'pack') void step('pack', 'Marked as packed.');
          else if (next === 'send') void step('send', collect ? 'Marked as ready to collect.' : 'Marked as sent.', tracking.trim() ? { tracking: tracking.trim() } : {});
          else void step('deliver', collect ? 'Marked as collected.' : 'Marked as delivered.');
        }}>
          {next === 'send' && !collect && <Field label="Tracking number" optional hint="The buyer sees it on their order page." autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={60} value={tracking} onChange={e => setTracking(e.target.value)} problem={change.problem?.fields.tracking} />}
          <div className="buttons"><Button type="submit" busy={change.busy}>{next === 'pack' ? 'Mark as packed' : next === 'send' ? (collect ? 'Mark as ready to collect' : 'Mark as sent') : collect ? 'Mark as collected' : 'Mark as delivered'}</Button></div>
        </form>
      )}
      <div className="halves">
        <section aria-labelledby="where">
          <h2 id="where">{collect ? 'Collected by' : 'Send to'}</h2>
          {p.forgotten ? <p>The buyer's name and address were erased.</p> : <Where name={p.customer.name} address={p.customer.address} />}
          <Facts rows={[['Delivery', p.deliveryName], ['Tracking', p.tracking], ['Their note', p.customer.note && <span className="said">{p.customer.note}</span>]]} />
        </section>
        <section aria-labelledby="earn">
          <h2 id="earn">You earn {money(p.earns)}</h2>
          <Facts rows={[['Goods', money(p.goods)], ['Delivery', money(p.delivery)], ['Gallery fee', p.fee > 0 && `−${money(p.fee)}`], ['Refunded', p.refunded > 0 && `−${money(p.refunded)}`]]} />
        </section>
      </div>
      <section aria-labelledby="pieces"><h2 id="pieces">In this order</h2><Lines lines={p.lines} /></section>
      <section aria-labelledby="history"><h2 id="history">What happened</h2><History events={p.events} /></section>
      {(p.can.includes('cancel') || p.can.includes('return') || back > 0) && (
        <section className="buttons quieter" aria-label="Other changes">
          {back > 0 && <Button look="plain" onClick={() => setAsking('refund')}>Refund part of it</Button>}
          {p.can.includes('return') && <Button look="plain" onClick={() => setAsking('return')}>It came back</Button>}
          {p.can.includes('cancel') && <Button look="plain" onClick={() => setAsking('cancel')}>Cancel this order</Button>}
        </section>
      )}

      <Refund key={p.version} open={asking === 'refund'} parcel={p} buyer={who} busy={change.busy} problem={change.problem} onClose={close}
        effect={amount => `You will earn ${money(Math.max(0, p.goods + p.delivery - p.fee - p.refunded - amount))} from this order.`}
        onSend={async amount => { if (await change.send(`${path}/refund`, { amount, version: p.version }, `Refunded ${money(amount)}.`)) close(); }} />
      <Ask open={asking === 'cancel'} title="Cancel this order?" onClose={close}>
        <p>{back > 0 ? `${who} gets ${money(back)} back` : 'Nothing was paid, so nothing is refunded'}, and {it} can be bought again. This can't be undone.</p>
        {change.problem && <Problem problem={change.problem} />}
        <div className="buttons"><Button busy={change.busy} onClick={() => step('cancel', 'The order was cancelled.')}>Cancel and refund</Button><Button look="quiet" onClick={close}>Keep the order</Button></div>
      </Ask>
      <Ask open={asking === 'return'} title="Take this order back?" onClose={close}>
        <p>{who} gets {money(back)} back. This can't be undone.</p>
        <Pick label={`Can ${it} be sold again?`} value={again ? [again] : []} onChange={([v]) => { setAgain(v ?? null); setUnanswered(false); }} options={[['yes', 'Yes, put it back on sale'], ['no', 'No, it is damaged or lost']]} />
        {unanswered && <p className="wrong" role="alert">Choose yes or no first.</p>}
        {change.problem && <Problem problem={change.problem} />}
        <div className="buttons"><Button busy={change.busy} onClick={() => again ? void step('return', 'Taken back and refunded.', { restock: again === 'yes' }) : setUnanswered(true)}>Take it back and refund</Button><Button look="quiet" onClick={close}>Not now</Button></div>
      </Ask>
    </>
  );
}
