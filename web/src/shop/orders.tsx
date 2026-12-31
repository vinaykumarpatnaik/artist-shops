import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError } from '../shared/api.ts';
import { Go, useGo, useLoad, useMoney, usePage, useSide } from '../shared/side.tsx';
import type { Order, Parcel, ParcelState } from '../shared/types.ts';
import { COLLECT_STATES } from '../shared/words.ts';
import { Ask, Button, Facts, Field, Load, Notice, Problem } from '../ui/index.tsx';
import { counted } from './search.ts';
import { useShop } from './state.tsx';

const useWhen = (time?: boolean) => {
  const { settings: s } = useSide(), format = new Intl.DateTimeFormat(s.locale, { timeZone: s.timeZone, dateStyle: 'long', ...(time ? { timeStyle: 'short' } : {}) });
  return (at: number) => format.format(at);
};

export function FindOrder({ number = '' }: { number?: string }) {
  const { api } = useSide(), go = useGo(), { keepOrder } = useShop();
  const [typed, setTyped] = useState({ number, email: '' }), [problem, setProblem] = useState<ApiError | null>(null), [busy, setBusy] = useState(false);
  async function find() {
    setBusy(true); setProblem(null);
    try {
      const { id, access } = await api.post<{ id: string; access: string }>('/api/orders/find', { number: typed.number.trim(), email: typed.email.trim() });
      keepOrder(id, access); go(`/orders/${id}`);
    } catch (e) { setProblem(e instanceof ApiError ? e : new ApiError(0, null)); }
    setBusy(false);
  }
  return (
    <form className="form" noValidate onSubmit={e => { e.preventDefault(); void find(); }}>
      <Field label="Order number" autoComplete="off" autoCapitalize="characters" spellCheck={false} maxLength={20} placeholder="7KQ2M-X9D4T" value={typed.number} problem={problem?.fields.number} onChange={e => setTyped({ ...typed, number: e.target.value })} />
      <Field label="Email" type="email" inputMode="email" autoComplete="email" maxLength={254} value={typed.email} problem={problem?.fields.email} onChange={e => setTyped({ ...typed, email: e.target.value })} />
      {problem && !problem.fields.number && !problem.fields.email && <Problem problem={problem} />}
      <div><Button type="submit" busy={busy}>Find it</Button></div>
    </form>
  );
}

export function Orders() {
  usePage('Your orders');
  const { orders, clearOrders } = useShop(), when = useWhen(), [asking, setAsking] = useState(false);
  return (
    <div className="wrap page">
      <h1 tabIndex={-1}>Your orders.</h1>
      {orders.length > 0 && (
        <section aria-labelledby="here">
          <h2 id="here">From this browser</h2>
          <ul className="rows">{orders.map(o => <li key={o.id} className="dated"><span className="soft">{when(o.at)}</span><Go to={`/orders/${o.id}`}>{o.id}</Go></li>)}</ul>
          <Button look="plain" onClick={() => setAsking(true)}>Clear this list</Button>
          <Ask open={asking} title="Clear this list?" onClose={() => setAsking(false)}>
            <p>Your orders stay as they are. To open one again, you need its number and your email.</p>
            <div className="buttons"><Button onClick={() => { clearOrders(); setAsking(false); }}>Clear the list</Button><Button look="quiet" onClick={() => setAsking(false)}>Keep it</Button></div>
          </Ask>
        </section>
      )}
      <section aria-labelledby="find"><h2 id="find">Find an order</h2><FindOrder /></section>
    </div>
  );
}

export function OrderRoute() {
  const { id = '' } = useParams(), { orders } = useShop(), access = orders.find(o => o.id === id)?.access;
  const page = useLoad<{ order: Order }>(access ? `/api/orders/${encodeURIComponent(id)}` : null, access);
  const { reload } = page;
  // Someone coming back to this tab wants to know where the parcel is now.
  useEffect(() => { const look = () => { if (!document.hidden) reload(); }; document.addEventListener('visibilitychange', look); return () => document.removeEventListener('visibilitychange', look); }, [reload]);
  if (!access || page.problem?.status === 404) return <Locked id={id} />;
  return <Load from={page}>{({ order }) => order.id === id ? <Shown key={id} order={order} access={access} onChange={o => page.set({ order: o })} onStale={reload} /> : <p className="wait" />}</Load>;
}

function Locked({ id }: { id: string }) {
  usePage('Find your order');
  return <div className="wrap page"><h1 tabIndex={-1}>Find your order.</h1><p className="lede">This browser can’t open it yet. The email you ordered with will.</p><FindOrder number={/^[0-9A-Za-z-]{1,20}$/.test(id) ? id : ''} /></div>;
}

function headline(o: Order): [string, string] {
  const states = new Set(o.parcels.map(p => p.state)), all = (s: ParcelState) => states.size === 1 && states.has(s);
  if (o.state === 'waiting') return ['One more step.', 'The bank wants you to confirm this payment. The work is held for you for 30 minutes.'];
  if (o.state === 'cancelled' || all('cancelled')) return ['This order is cancelled.', o.refunded ? 'Everything you paid went back to you.' : 'Nothing was paid.'];
  if (all('returned')) return ['This order came back.', 'The work is with the artist again.'];
  return ['It’s yours.', all('delivered') ? 'Hang it where you’ll see it every day.' : 'The artist has your order and will pack it with care.'];
}

function Shown({ order, access, onChange, onStale }: { order: Order; access: string; onChange(o: Order): void; onStale(): void }) {
  usePage(`Order ${order.id}`);
  const { api, settings } = useSide(), money = useMoney(), when = useWhen(), { placed, say } = useShop();
  const [fresh, setFresh] = useState(() => placed.current === order.id), [asking, setAsking] = useState<'cancel' | 'forget' | null>(null), [problem, setProblem] = useState<ApiError | null>(null), [busy, setBusy] = useState(false), [acted, setActed] = useState(0);
  useEffect(() => { placed.current = null; }, [placed]);
  const [title, words] = headline(order), mine = title === 'It’s yours.', a = order.customer.address;
  // The way of delivery says it even after the address was erased.
  const way = settings.delivery.find(d => d.id === order.deliveryId), collect = way ? !way.address : !a && !order.forgotten;

  async function act(step: 'confirm' | 'cancel' | 'forget', said: string, body: object = {}) {
    if (busy) return;
    setBusy(true); setProblem(null);
    try {
      const { order: next } = await api.post<{ order: Order }>(`/api/orders/${order.id}/${step}`, body, { key: access });
      setFresh(step === 'confirm'); onChange(next); say(said);
    } catch (e) {
      const failed = e instanceof ApiError ? e : new ApiError(0, null);
      setProblem(failed);
      // The order moved on while this page was open, so show where it is now beside the reason.
      if (failed.status === 409) onStale();
    }
    setAsking(null); setBusy(false);
    setActed(n => n + 1);
  }
  // In an effect, because nothing outside an open question can take focus until the question has closed.
  useEffect(() => { if (acted) document.querySelector<HTMLElement>('main h1')?.focus(); }, [acted]);

  return (
    <div className="wrap page">
      <section className={`tile yours${mine && fresh ? ' fresh' : ''}`}>
        {mine && <i className="dot" aria-hidden="true" />}
        <div><h1 tabIndex={-1}>{title}</h1><p>{words}</p><p className="soft">{`Order ${order.id}, ${when(order.placedAt)}`}</p></div>
        {order.can.includes('confirm') && (
          <div className="buttons">
            <Button busy={busy} onClick={() => void act('confirm', 'Payment confirmed.', { accept: true })}>{`Confirm ${money(order.total)}`}</Button>
            <Button look="quiet" busy={busy} onClick={() => void act('confirm', 'Payment refused. The order is cancelled.', { accept: false })}>Don’t pay</Button>
          </div>
        )}
      </section>
      {problem && <Problem problem={problem} />}
      {order.parcels.map(p => <ParcelView key={p.id} parcel={p} many={order.parcels.length > 1} collect={collect} />)}
      <div className="pages-two">
        <section aria-labelledby="paid">
          <h2 id="paid">What you paid</h2>
          <Facts rows={[['Art', money(order.goods)], [order.deliveryName, order.delivery ? money(order.delivery) : 'Free'], [settings.taxName, money(order.tax)], ['Total', <strong>{money(order.total)}</strong>], ['Sent back', order.refunded > 0 && money(order.refunded)]]} />
        </section>
        <section aria-labelledby="to">
          <h2 id="to">Your details</h2>
          {order.forgotten ? <p>Your name, email, address and note have been erased.</p> : (
            <Facts rows={[['Name', order.customer.name], ['Email', order.customer.email], ['Address', a && [a.street, a.more, [a.city, a.region, a.postcode].filter(Boolean).join(' '), a.country].filter(Boolean).map((l, i) => <span key={i} className="part">{l}</span>)], ['Note', order.customer.note]]} />
          )}
        </section>
      </div>
      {(order.can.includes('cancel') || order.can.includes('forget')) && (
        <div className="buttons">
          {order.can.includes('cancel') && <Button look="quiet" onClick={() => setAsking('cancel')}>Cancel this order</Button>}
          {order.can.includes('forget') && <Button look="quiet" onClick={() => setAsking('forget')}>Forget my details</Button>}
        </div>
      )}
      <Ask open={asking === 'cancel'} title="Cancel this order?" onClose={() => setAsking(null)}>
        <p>{order.state === 'waiting' ? 'Nothing has been paid yet. The work goes back on the wall for someone else.' : `You get ${money(order.total - order.refunded)} back, and the work goes back on the wall for someone else.`}</p>
        <div className="buttons"><Button busy={busy} onClick={() => void act('cancel', 'The order is cancelled.')}>Cancel the order</Button><Button look="quiet" onClick={() => setAsking(null)}>Keep it</Button></div>
      </Ask>
      <Ask open={asking === 'forget'} title="Forget your details?" onClose={() => setAsking(null)}>
        <p>Your name, email, address and note are erased for good. After that, only this browser can open the order.</p>
        <div className="buttons"><Button busy={busy} onClick={() => void act('forget', 'Your details are erased.')}>Erase them</Button><Button look="quiet" onClick={() => setAsking(null)}>Keep them</Button></div>
      </Ask>
    </div>
  );
}

const WAY: [ParcelState, string][] = [['new', 'Ordered'], ['packed', 'Packed'], ['sent', 'On its way'], ['delivered', 'Delivered']];
const ENDED: Partial<Record<ParcelState, string>> = { waiting: 'Waiting for your payment', cancelled: 'Cancelled', returned: 'Sent back' };

function ParcelView({ parcel: p, many, collect }: { parcel: Parcel; many: boolean; collect: boolean }) {
  const { picture } = useSide(), money = useMoney(), when = useWhen(true), at = WAY.findIndex(([s]) => s === p.state);
  return (
    <section className="parcel" aria-label={`Parcel from ${p.artistName}`}>
      <h2>From <Go to={`/artists/${p.artistId}`}>{p.artistName}</Go></h2>
      {at < 0 ? <p>{ENDED[p.state]}</p> : <ol className="way">{WAY.map(([s, name], i) => <li key={s} className={i <= at ? 'done' : undefined} aria-current={i === at ? 'step' : undefined}>{(collect && COLLECT_STATES[s]) || name}{i < at && <span className="unseen">, done</span>}</li>)}</ol>}
      {p.tracking && <Notice title="Tracking">{p.tracking}</Notice>}
      <ul className="rows">
        {p.lines.map(l => (
          <li key={l.sku} className="line">
            <img src={picture(l.image)} alt="" width="96" height="96" />
            <div><h3><Go to={`/works/${l.workId}`}>{l.title}</Go></h3><p className="soft">{l.label}{l.qty > 1 && `, ${counted(l.qty, 'piece')}`}</p></div>
            <p className="price">{money(l.total)}</p>
          </li>
        ))}
      </ul>
      {many && <p className="soft">{`This parcel comes to ${money(p.total)}${p.refunded ? `, with ${money(p.refunded)} sent back` : ''}.`}</p>}
      {p.events.length > 0 && <details><summary>Everything so far</summary><ol className="rows">{[...p.events].reverse().map((e, i) => <li key={i} className="dated"><span className="soft">{when(e.at)}</span><span>{e.what}{e.note && <span className="soft part">{e.note}</span>}</span></li>)}</ol></details>}
    </section>
  );
}
