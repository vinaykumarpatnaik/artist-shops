import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../shared/api.ts';
import { useGo, useMoney, usePage, useSide } from '../shared/side.tsx';
import type { Address, Customer, Order, OrderRequest, Pay, Quote } from '../shared/types.ts';
import { Area, Button, Field, Notice, Pick, Problem, Select } from '../ui/index.tsx';
import { EmptyBasket, Fix, Sums } from './basket.tsx';
import { newKey, useQuote, useShop, type Attempt } from './state.tsx';

interface Typed { name: string; email: string; note: string; address: Address; delivery: string; pay: Pay }
type Problems = Record<string, string>;
const FIELDS = ['name', 'email', 'note', 'street', 'more', 'city', 'region', 'postcode', 'country', 'delivery'];
const PAYS: [Pay, string][] = [['approve', 'Approve it'], ['decline', 'Decline it'], ['ask', 'Ask me to confirm']];

/** The request without its key: two presses with the same content are the same order. */
const same = (a: OrderRequest, b: OrderRequest) => JSON.stringify({ ...a, key: '' }) === JSON.stringify({ ...b, key: '' });

/** In words, what is different between the quote they agreed to and the one that holds now. */
export function changes(before: Quote, now: Quote, money: (n: number) => string): string[] {
  const lines = (q: Quote) => q.parcels.flatMap(p => p.lines), old = new Map(lines(before).map(l => [l.sku, l]));
  const out = lines(now).flatMap(l => { const o = old.get(l.sku); return o && o.price !== l.price ? [`${l.title} is now ${money(l.price)}. It was ${money(o.price)}.`] : []; });
  if (before.delivery !== now.delivery) out.push(`Delivery is now ${now.delivery ? money(now.delivery) : 'free'}. It was ${before.delivery ? money(before.delivery) : 'free'}.`);
  if (before.total !== now.total) out.push(`The total is now ${money(now.total)}. It was ${money(before.total)}.`);
  return out;
}

export function Checkout() {
  usePage('Check out');
  const { api, keep, settings } = useSide(), go = useGo(), money = useMoney(), shop = useShop(), { lines } = shop;
  /** Set while we don't know whether the last try reached the shop. */
  const attempt = useRef<Attempt | null | undefined>(undefined);
  if (attempt.current === undefined) { const kept = keep.get<Attempt>('attempt'); attempt.current = typeof kept?.key === 'string' && kept.customer ? kept : null; }
  /** The page was closed or reloaded before an answer came. Settled first, because our own order may be what sold the work out. */
  const [open, setOpen] = useState(() => attempt.current !== null);

  const [form, setForm] = useState<Typed>(() => {
    const blank: Typed = { name: '', email: '', note: '', address: { street: '', more: '', city: '', region: '', postcode: '', country: settings.countries[0] ?? '' }, delivery: settings.delivery[0]?.id ?? '', pay: 'approve' };
    const sent = attempt.current;
    if (shop.typed.current) return shop.typed.current as Typed;
    if (!sent) return blank;
    return { name: sent.customer.name, email: sent.customer.email, note: sent.customer.note, address: sent.customer.address ?? blank.address, delivery: sent.delivery, pay: sent.pay };
  });
  const way = settings.delivery.find(d => d.id === form.delivery) ?? settings.delivery[0], priced = useQuote(lines, way?.id), { quote } = priced;
  const [wrong, setWrong] = useState<Problems>({}), [problem, setProblem] = useState<ApiError | null>(null), [changed, setChanged] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false), sending = useRef(false), [done, setDone] = useState(false), page = useRef<HTMLFormElement>(null), help = useRef<HTMLDivElement>(null);

  useEffect(() => { shop.typed.current = done ? null : form; }, [form, done, shop.typed]);
  useEffect(() => { if (Object.keys(wrong).length) page.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus(); }, [wrong]);
  useEffect(() => { if (problem || changed) help.current?.scrollIntoView?.({ block: 'nearest' }); }, [problem, changed]);

  const set = (next: Partial<Typed>, field?: string) => {
    setForm(f => ({ ...f, ...next }));
    if (field && wrong[field]) setWrong(({ [field]: _, ...rest }) => rest);
  };
  const place = (name: keyof Address) => ({ value: form.address[name], problem: wrong[name], onChange: (e: { target: { value: string } }) => set({ address: { ...form.address, [name]: e.target.value } }, name) });

  const settle = (next: Attempt | null) => { attempt.current = next; keep.set('attempt', next); };
  const arrive = ({ order, access }: { order: Order; access: string }) => {
    settle(null);
    shop.keepOrder(order.id, access);
    shop.placed.current = order.id;
    setDone(true); shop.empty();
    go(`/orders/${order.id}`, { replace: true });
  };

  async function send() {
    // State arrives a moment late. The ref stops a second press in the same instant.
    if (sending.current || priced.loading || !quote || !way) return;
    if (quote.problems.length && !attempt.current) { help.current?.querySelector('button')?.focus(); return; }
    const customer: Customer = { name: form.name, email: form.email, note: form.note, address: way.address ? form.address : null };
    const earlier = attempt.current;
    // After an unanswered try the key stays the same, even if something was edited since: the shop then
    // either takes this as the first order, or tells us that the earlier one went through.
    const request: OrderRequest = earlier && quote.problems.length ? earlier : { key: earlier?.key ?? newKey(), lines, delivery: way.id, customer, total: quote.total, pay: form.pay };
    await deliver(request, earlier, quote);
  }

  async function deliver(request: Attempt, earlier: Attempt | null | undefined, agreed: Quote | null) {
    sending.current = true; setBusy(true); setProblem(null); setChanged(null); setWrong({});
    if (!earlier) settle(request);
    try {
      arrive(await api.post('/api/orders', request));
      return;
    } catch (e) {
      let failed = e instanceof ApiError ? e : new ApiError(0, null);
      if (failed.code === 'key_used' && earlier && !same(earlier, request)) {
        try { arrive(await api.post('/api/orders', earlier)); return; } catch (again) { failed = again instanceof ApiError ? again : new ApiError(0, null); }
      }
      // A clear no means nothing was bought, so the next press is a new try. Silence, a crash or "slow down" means we don't know.
      const unsure = failed.status === 0 || failed.status >= 500 || failed.status === 429 || failed.code === 'still_working';
      if (!unsure) { settle(null); setOpen(false); }
      const now = failed.code === 'changed' ? failed.body.quote as Quote | undefined : undefined;
      const mine: Problems = {}, other: string[] = [];
      for (const [field, message] of Object.entries(failed.fields)) { const last = field.split('.').at(-1)!; if (FIELDS.includes(last)) mine[last] = message; else other.push(message); }
      if (now) { setChanged(agreed ? changes(agreed, now, money) : []); priced.set(now); }
      else if (other.length || !Object.keys(mine).length || mine.delivery) setProblem(other.length ? new ApiError(failed.status, { message: other.join(' ') }) : mine.delivery ? new ApiError(failed.status, { message: mine.delivery }) : failed);
      setWrong(mine);
    }
    sending.current = false; setBusy(false);
  }

  if (done) return <p className="wait" />;
  if (open && attempt.current) {
    const last = attempt.current;
    return (
      <div className="wrap page">
        <h1 tabIndex={-1}>Did your order arrive?</h1>
        <p className="lede">{`The shop never answered your last try, an order for ${money(last.total)}. Send it again to be sure. If it did arrive, you get that same order, never a second one.`}</p>
        {problem && <Problem problem={problem} />}
        <div className="buttons">
          <Button busy={busy} onClick={() => void deliver(last, last, quote)}>Send it again</Button>
          <Button look="quiet" busy={busy} onClick={() => { settle(null); setOpen(false); }}>Forget that try</Button>
        </div>
      </div>
    );
  }
  if (!lines.length) return <EmptyBasket />;
  const names = new Map(quote?.parcels.flatMap(p => p.lines).map(l => [l.sku, l.title]));
  const country = (code: string) => { try { return new Intl.DisplayNames([settings.locale], { type: 'region' }).of(code) ?? code; } catch { return code; } };
  return (
    <div className="wrap page">
      <h1 tabIndex={-1}>Where should it go?</h1>
      <form ref={page} className="split" noValidate onSubmit={e => { e.preventDefault(); void send(); }}>
        <div className="form">
          <h2>You</h2>
          <Field label="Name" autoComplete="name" required maxLength={100} value={form.name} problem={wrong.name} onChange={e => set({ name: e.target.value }, 'name')} />
          <Field label="Email" type="email" inputMode="email" autoComplete="email" required maxLength={254} hint="To find your order again from another device." value={form.email} problem={wrong.email} onChange={e => set({ email: e.target.value }, 'email')} />
          <h2>Delivery</h2>
          <Pick label="How" hideLabel value={way ? [way.id] : []} onChange={([d]) => d && set({ delivery: d }, 'delivery')} options={settings.delivery.map(d => [d.id, <><span>{d.name}</span> <span className="soft">{d.price ? money(d.price) : 'Free'}</span></>])} />
          {way && <p className="soft">{way.note}{way.price > 0 && <span className="part">Each artist sends their own parcel.</span>}</p>}
          {way?.address && (
            <>
              <Field label="Street and number" autoComplete="address-line1" required maxLength={120} {...place('street')} />
              <Field label="Apartment or company" optional autoComplete="address-line2" maxLength={120} {...place('more')} />
              <Field label="City" autoComplete="address-level2" required maxLength={80} {...place('city')} />
              <div className="pair">
                <Field label="State or region" autoComplete="address-level1" maxLength={80} {...place('region')} />
                <Field label="Postal code" autoComplete="postal-code" maxLength={16} {...place('postcode')} />
              </div>
              <Select label="Country" autoComplete="country" options={settings.countries.map(c => [c, country(c)])} {...place('country')} />
            </>
          )}
          <Area label="A note to the artist" optional rows={3} maxLength={500} value={form.note} problem={wrong.note} onChange={e => set({ note: e.target.value }, 'note')} />
          <h2>Practice payment</h2>
          <p>No real money moves here, and there is no card to enter. Choose what the bank should say.</p>
          <Pick label="The bank should" options={PAYS} value={[form.pay]} onChange={([p]) => p && set({ pay: p })} />
        </div>
        <section className={`tile sums${priced.loading ? ' busy' : ''}`} aria-label="Your order">
          {quote && (
            <>
              <Sums quote={quote} {...(way ? { delivery: way.name } : {})} />
              <ul className="brief">{quote.parcels.flatMap(p => p.lines).map(l => <li key={l.sku}><span>{l.qty > 1 && `${l.qty} × `}{l.title}, {l.label}</span><span>{money(l.total)}</span></li>)}</ul>
            </>
          )}
          <div ref={help} className="help">
            {changed && <Notice tone="warn" title="Something changed, so nothing was ordered."><ul>{changed.map(c => <li key={c}>{c}</li>)}</ul>{!quote?.problems.length && <p>Place the order again if that’s fine.</p>}</Notice>}
            {quote?.problems.map(p => <Fix key={p.sku} problem={p} name={names.get(p.sku) ?? 'A work'} onDone={() => page.current?.querySelector<HTMLElement>('[type=submit]')?.focus()} />)}
            {problem && <Problem problem={problem} />}
            {problem && attempt.current && <p>Everything you typed is still here. Pressing again can’t order twice.</p>}
            {priced.problem && <Problem problem={priced.problem} again={priced.again} />}
          </div>
          {quote && <Button type="submit" busy={busy || priced.loading}>{busy ? 'Placing your order' : `Place the order for ${money(quote.total)}`}</Button>}
        </section>
      </form>
    </div>
  );
}
