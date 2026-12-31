import { useRef } from 'react';
import { Go, useMoney, usePage, useSide } from '../shared/side.tsx';
import type { Quote, QuoteParcel, QuoteProblem } from '../shared/types.ts';
import { Button, Count, Facts, Problem } from '../ui/index.tsx';
import { counted } from './search.ts';
import { useQuote, useShop } from './state.tsx';

export function BasketPage() {
  usePage('Basket');
  const { settings } = useSide(), { lines } = useShop();
  const priced = useQuote(lines, settings.delivery[0]?.id), { quote } = priced, title = useRef<HTMLHeadingElement>(null);
  const settle = () => title.current?.focus({ preventScroll: true });
  if (!lines.length) return <EmptyBasket />;
  return (
    <div className="wrap page">
      <h1 ref={title} tabIndex={-1}>Your basket.</h1>
      {priced.problem && <Problem problem={priced.problem} again={priced.again} />}
      {!quote ? !priced.problem && <p className="wait" /> : (
        <div className="split">
          <div className="stack">
            <Lost quote={quote} onDone={settle} />
            {quote.parcels.map(p => <FromArtist key={p.artistId} parcel={p} problems={quote.problems} onDone={settle} />)}
          </div>
          <section className={`tile sums${priced.loading ? ' busy' : ''}`} aria-label="Total">
            <Sums quote={quote} />
            {quote.problems.length ? <p>Fix what is marked first, then check out.</p> : quote.count > 0 && <Go className="button" to="/checkout">Check out</Go>}
          </section>
        </div>
      )}
    </div>
  );
}

export function EmptyBasket() {
  return <div className="wrap page"><h1 tabIndex={-1}>Your basket is empty.</h1><p className="lede">Start with how the room should feel.</p><p><Go className="button" to="/">Look at the art</Go></p></div>;
}

export function Sums({ quote, delivery }: { quote: Quote; delivery?: string }) {
  const money = useMoney(), { settings } = useSide();
  return (
    <>
      <div><p className="figure">{money(quote.total)}</p><p className="soft">{`for ${counted(quote.count, 'piece')}, everything included`}</p></div>
      <Facts rows={[
        ['Art', money(quote.goods)],
        [delivery ?? settings.delivery[0]?.name ?? 'Delivery', quote.delivery ? money(quote.delivery) : 'Free'],
        [settings.taxName, money(quote.tax)],
      ]} />
    </>
  );
}

/** What is wrong with one line, and the one press that puts it right. */
export function Fix({ problem, name, onDone }: { problem: QuoteProblem; name: string; onDone(): void }) {
  const { put, say } = useShop(), fewer = problem.code === 'fewer' && problem.most > 0;
  const fix = () => { put(problem.sku, fewer ? problem.most : 0); say(fewer ? `${name} changed to ${problem.most}.` : `${name} removed from your basket.`); onDone(); };
  return <div className="fix"><p className="wrong">{problem.message}</p><Button look="quiet" onClick={fix}>{fewer ? `Change to ${problem.most}` : 'Remove'}</Button></div>;
}

/** Problems with things that are no longer sold at all, so there is no line left to show them on. */
export function Lost({ quote, onDone }: { quote: Quote; onDone(): void }) {
  const { has } = useShop(), shown = new Set(quote.parcels.flatMap(p => p.lines.map(l => l.sku))), lost = quote.problems.filter(p => !shown.has(p.sku) && has(p.sku));
  return lost.length ? <div className="lost">{lost.map(p => <Fix key={p.sku} problem={p} name="A work" onDone={onDone} />)}</div> : null;
}

function FromArtist({ parcel, problems, onDone }: { parcel: QuoteParcel; problems: QuoteProblem[]; onDone(): void }) {
  const money = useMoney(), { picture, settings } = useSide(), { has, put, say } = useShop();
  // A line leaves the moment it is taken out. The sums follow when the new quote arrives.
  const lines = parcel.lines.filter(l => has(l.sku));
  if (!lines.length) return null;
  return (
    <section aria-label={`From ${parcel.artistName}`}>
      <h2><Go to={`/artists/${parcel.artistId}`}>{parcel.artistName}</Go></h2>
      <ul className="rows">
        {lines.map(l => {
          const problem = problems.find(p => p.sku === l.sku), name = `${l.title}, ${l.label}`;
          return (
            <li key={l.sku} className="line">
              <img src={picture(l.image)} alt="" width="96" height="96" />
              <div><h3><Go to={`/works/${l.workId}`}>{l.title}</Go></h3><p className="soft">{l.label}, {money(l.price)}</p></div>
              <p className="price">{money(l.total)}</p>
              {problem ? <Fix problem={problem} name={name} onDone={onDone} /> : (
                <div className="buttons">
                  <Count label={`How many of ${name}`} value={has(l.sku)} most={settings.maxEach} onChange={n => put(l.sku, n)} />
                  <Button look="plain" aria-label={`Remove ${name}`} onClick={() => { put(l.sku, 0); say(`${name} removed from your basket.`); onDone(); }}>Remove</Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      <p className="soft">{parcel.delivery ? `Delivery from ${parcel.artistName} is ${money(parcel.delivery)}.` : `Delivery from ${parcel.artistName} is free.`}{parcel.delivery > 0 && parcel.toFree ? ` Add ${money(parcel.toFree)} more of their work and it’s free.` : ''}</p>
    </section>
  );
}
