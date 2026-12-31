import { useState } from 'react';
import { Go, useLoad, useMoney, usePage } from '../shared/side.tsx';
import type { Order, Parcel } from '../shared/types.ts';
import { useDates, useMore } from '../studio/staff/hooks.tsx';
import { History, left, Lines, Refund, State, stateName, useChange, Where } from '../studio/staff/parcel.tsx';
import { Button, Facts, Field, Load, Problem, Table } from '../ui/index.tsx';

export function Orders({ search, onSearch }: { search: string; onSearch(text: string): void }) {
  usePage('Orders');
  const [text, setText] = useState(search), money = useMoney(), dates = useDates();
  const orders = useMore<Order>(`/api/office/orders${search && `?q=${encodeURIComponent(search)}`}`);
  return (
    <>
      <h1 tabIndex={-1}>Orders.</h1>
      <form className="search" role="search" onSubmit={e => { e.preventDefault(); onSearch(text.trim()); }}>
        <Field label="Find an order" hint="By order number, name or email." type="search" enterKeyHint="search" autoComplete="off" value={text} onChange={e => { setText(e.target.value); if (!e.target.value) onSearch(''); }} />
        <Button type="submit" look="quiet">Find</Button>
      </form>
      <Load from={orders.first}>{() => (
        <>
          <Table label="Orders" rows={orders.items} id={o => o.id} empty={search ? `Nothing matches “${search}”. Check the spelling, or clear the search to see every order.` : 'No orders yet. The first one will show here.'} columns={[
            { name: 'Order', cell: o => <Go to={`/orders/${o.id}`}>{o.id}</Go> },
            { name: 'Buyer', cell: o => o.customer.name || 'Details erased' },
            { name: 'Placed', cell: o => dates.on(o.placedAt) },
            { name: 'State', cell: o => <ul>{o.parcels.map(p => <li key={p.id}>{stateName(p.state, o.deliveryId === 'collect')}{o.parcels.length > 1 && <span className="soft">, {p.artistName}</span>}</li>)}</ul> },
            { name: 'Total', number: true, cell: o => money(o.total) },
          ]} />
          {orders.problem && <Problem problem={orders.problem} />}
          {orders.next && <Button look="quiet" busy={orders.busy} onClick={orders.load}>Show more</Button>}
        </>
      )}</Load>
    </>
  );
}

export function OfficeOrder({ id }: { id: string }) {
  const from = useLoad<{ order: Order }>(`/api/office/orders/${encodeURIComponent(id)}`);
  return <Load from={from}>{({ order }) => <Whole order={order} reload={from.reload} />}</Load>;
}

function Whole({ order: o, reload }: { order: Order; reload(): void }) {
  usePage(`Order ${o.id}`);
  const money = useMoney(), dates = useDates(), c = o.customer;
  return (
    <>
      <header className="lead"><h1 tabIndex={-1}>Order {o.id}.</h1><p className="lede">{o.forgotten ? 'Placed' : `Placed by ${c.name}`} on {dates.at(o.placedAt)}.</p></header>
      <div className="halves">
        <section aria-labelledby="buyer">
          <h2 id="buyer">Buyer</h2>
          {o.forgotten ? <p>The buyer's name and address were erased.</p> : <Where name={c.name} address={c.address} />}
          <Facts rows={[['Email', c.email && <a href={`mailto:${c.email}`}>{c.email}</a>], ['Delivery', o.deliveryName], ['Their note', c.note && <span className="said">{c.note}</span>]]} />
        </section>
        <section aria-labelledby="money">
          <h2 id="money">Total {money(o.total)}</h2>
          <Facts rows={[['Goods', money(o.goods)], ['Delivery', money(o.delivery)], ['Tax', money(o.tax)], ['Refunded', o.refunded > 0 && `−${money(o.refunded)}`]]} />
        </section>
      </div>
      {o.parcels.map(p => <Part key={p.id} parcel={p} collect={o.deliveryId === 'collect'} buyer={c.name || 'The buyer'} reload={reload} />)}
    </>
  );
}

function Part({ parcel: p, collect, buyer, reload }: { parcel: Parcel; collect: boolean; buyer: string; reload(): void }) {
  // The order's own sums change with the parcel, so the whole order is loaded again.
  const money = useMoney(), change = useChange<Parcel>(reload, reload), [asking, setAsking] = useState(false), close = () => { setAsking(false); change.clear(); };
  return (
    <section aria-label={`From ${p.artistName}`}>
      <header className="across"><h2>From {p.artistName}</h2><State state={p.state} collect={collect} /></header>
      {change.news}
      <Lines lines={p.lines} />
      <Facts rows={[['Parcel total', money(p.total)], ['Refunded', p.refunded > 0 && `−${money(p.refunded)}`], ['Tracking', p.tracking]]} />
      <History events={p.events} />
      {left(p) > 0 && <div className="buttons quieter"><Button look="plain" onClick={() => setAsking(true)}>Refund part of this parcel</Button></div>}
      <Refund key={p.version} open={asking} parcel={p} buyer={buyer} busy={change.busy} problem={change.problem} onClose={close}
        effect={() => `It comes out of what ${p.artistName} earns.`}
        onSend={async amount => { if (await change.send(`/api/office/parcels/${encodeURIComponent(p.id)}/refund`, { amount, version: p.version }, `Refunded ${money(amount)}.`)) close(); }} />
    </section>
  );
}
