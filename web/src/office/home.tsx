import { Go, useLoad, useMoney, usePage } from '../shared/side.tsx';
import type { Me, OfficeSales } from '../shared/types.ts';
import { Days, Facts, Load } from '../ui/index.tsx';
import { greeting, useDates, useList } from '../studio/staff/hooks.tsx';

export function Home({ me }: { me: Me }) {
  usePage('');
  const sales = useLoad<OfficeSales>('/api/office/sales');
  return <><h1 tabIndex={-1}>{greeting()}, {me.name}.</h1><Load from={sales}>{s => <Sales sales={s} />}</Load></>;
}

function Sales({ sales: s }: { sales: OfficeSales }) {
  const money = useMoney(), dates = useDates(), list = useList(), best = [...s.days].sort((a, b) => b.total - a.total)[0];
  const words = s.orders30 === 0 || !best?.total
    ? 'No sales in the last 30 days.'
    : `The gallery sold ${money(s.sold30)} in ${s.orders30} ${s.orders30 === 1 ? 'order' : 'orders'} in the last 30 days. The best day was ${dates.day(best.day)}, with ${money(best.total)}.`;
  return (
    <>
      <section className="tile" aria-labelledby="sold">
        <h2 id="sold">Sold in 30 days</h2>
        <p className="figure">{money(s.sold30)}</p>
        <Days days={s.days} words={words} />
        <p>{words}</p>
        <Facts rows={[['Today', money(s.today)], ['Fees', `${money(s.fees30)} for the gallery in 30 days`], ['To send', s.toSend === 1 ? '1 parcel' : `${s.toSend} parcels`]]} />
      </section>
      <section aria-labelledby="late">
        <h2 id="late">{s.late.length === 0 ? 'Nothing is late.' : s.late.length === 1 ? '1 parcel is late.' : `${s.late.length} parcels are late.`}</h2>
        {s.late.length > 0 && <ul className="rows">{s.late.map(p => (
          <li key={p.id}><span className="soft">{dates.on(p.placedAt)}</span><div><Go to={`/orders/${p.orderId}`}>{list(p.lines.map(l => l.title))}</Go><p className="soft">{p.artistName} has not sent it yet.</p></div></li>
        ))}</ul>}
      </section>
    </>
  );
}
