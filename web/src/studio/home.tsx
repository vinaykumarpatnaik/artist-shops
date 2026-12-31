import { Go, useLoad, useMoney, usePage } from '../shared/side.tsx';
import type { Me, Page, StudioParcel, StudioSales } from '../shared/types.ts';
import { Days, Load } from '../ui/index.tsx';
import { greeting, useDates, useList } from './staff/hooks.tsx';
import { collected } from './staff/parcel.tsx';

export function Home({ me }: { me: Me }) {
  usePage('');
  const sales = useLoad<StudioSales>('/api/studio/sales'), toPack = useLoad<Page<StudioParcel>>('/api/studio/parcels?state=new');
  const none = toPack.data?.items.length === 0;
  // With nothing left to pack, the next thing to do is to post what is packed.
  const packed = useLoad<Page<StudioParcel>>(none ? '/api/studio/parcels?state=packed' : null);
  return (
    <>
      <h1 tabIndex={-1}>{greeting()}, {me.name}.</h1>
      <section className="tile now" aria-label="What to do now">
        <Load from={toPack}>{page => none ? <Load from={packed}>{p => <Now page={p} state="packed" />}</Load> : <Now page={page} state="new" />}</Load>
      </section>
      <section aria-labelledby="earned">
        <Load from={sales}>{s => <Earned sales={s} />}</Load>
      </section>
    </>
  );
}

function Now({ page, state }: { page: Page<StudioParcel>; state: 'new' | 'packed' }) {
  const dates = useDates(), list = useList(), count = page.items.length;
  // Whoever has waited longest comes first.
  const next = [...page.items].sort((a, b) => a.placedAt - b.placedAt)[0];
  if (!next) return <><h2>Nothing to pack.</h2><p className="lede">When someone buys a piece, it shows here.</p></>;
  const many = `${count}${page.next ? ' or more' : ''}`, what = list(next.lines.map(l => l.title)), town = next.customer.address?.city;
  return (
    <>
      <p className="figure">{many}</p>
      <h2>{state === 'new' ? 'to pack.' : 'packed and ready to go.'}</h2>
      <p>Next: {what}{next.customer.name && ` for ${next.customer.name}`}{collected(next) ? ', who will collect it' : town && ` in ${town}`}. Ordered {dates.on(next.placedAt)}.</p>
      <div className="buttons"><Go className="button" to={`/orders/${next.id}`}>Open this order</Go>{count > 1 && <Go className="button quiet" to={`/orders?state=${state}`}>See all</Go>}</div>
    </>
  );
}

function Earned({ sales }: { sales: StudioSales }) {
  const money = useMoney(), dates = useDates(), best = [...sales.days].sort((a, b) => b.total - a.total)[0];
  const words = sales.orders30 === 0 || !best?.total
    ? 'No sales in the last 30 days.'
    : `You earned ${money(sales.earned30)} from ${sales.orders30} ${sales.orders30 === 1 ? 'order' : 'orders'} in the last 30 days. Your best day was ${dates.day(best.day)}, with ${money(best.total)}.`;
  return <><h2 id="earned">Earned in 30 days</h2><p className="figure">{money(sales.earned30)}</p><Days days={sales.days} words={words} /><p>{words}</p></>;
}
