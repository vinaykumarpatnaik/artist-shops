import { useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router';
import { Go, useGo, useLoad, useMoney, usePage } from '../shared/side.tsx';
import type { Found, Part, Size } from '../shared/types.ts';
import { SIZES } from '../shared/words.ts';
import { Load, Notice, Pick, Select } from '../ui/index.tsx';
import { Feelings } from './home.tsx';
import { foundTitle, readAsk, SORTS, without, writeAsk, type Ask } from './search.ts';
import { SearchBox } from './searchbox.tsx';
import { Wall } from './wall.tsx';

/** In cents. */
const PRICES = [5000, 10000, 25000, 50000, 100000];
const Close = () => <svg viewBox="0 0 16 16" aria-hidden="true"><path d="m4.5 4.5 7 7m0-7-7 7" /></svg>;

export function Works() {
  const [address] = useSearchParams(), ask = readAsk(address), go = useGo(), money = useMoney(), title = useRef<HTMLHeadingElement>(null);
  const found = useLoad<Found>('/api/works' + writeAsk(ask)), data = found.data;
  const narrowed = Boolean(ask.size || ask.max || ask.available), asked = Boolean(ask.q || narrowed);
  usePage(ask.q || 'All works');

  // The next page starts at its top, as it would on paper.
  const page = useRef(ask.page);
  useEffect(() => { if (page.current !== ask.page) { page.current = ask.page; title.current?.focus(); } }, [ask.page]);

  const change = (next: Partial<Ask>) => go('/works' + writeAsk({ ...ask, page: 1, ...next }));
  const to = (next: Partial<Ask>) => '/works' + writeAsk({ ...ask, page: 1, ...next });
  // The pressed chip is about to disappear, so focus moves somewhere that stays.
  const drop = (part: Part) => { change({ q: without(ask.q, part, data?.understood ?? []) }); title.current?.focus({ preventScroll: true }); };
  const prices = [...new Set([...PRICES, ...(ask.max ? [Number(ask.max)] : [])])].sort((a, b) => a - b);

  return (
    <>
      <div className="wrap">
        <div className="tile ask-tile small"><SearchBox ask={ask} label="What should the room feel like?" /></div>
        {data && data.understood.length > 0 && (
          <ul className="chips" aria-label="What we understood">
            {data.understood.map(p => (
              <li key={`${p.type} ${p.value}`}>
                <button type="button" className="button quiet" aria-label={`Remove ${p.label}`} onClick={() => drop(p)}>
                  {p.label}{p.from.toLowerCase() !== p.label.toLowerCase() && <span className="soft">{`from “${p.from}”`}</span>}<Close />
                </button>
              </li>
            ))}
          </ul>
        )}
        {data && data.ignored.length > 0 && <p className="ignored">{`We left out ${data.ignored.map(w => `“${w}”`).join(', ')}. Nothing here matches ${data.ignored.length === 1 ? 'that word' : 'those words'} yet.`}</p>}
        <div className="narrow">
          <Select label="Size" value={ask.size} onChange={e => change({ size: e.target.value })} options={[['', 'Any size'], ...(Object.entries(SIZES) as [Size, string][])]} />
          <Select label="Highest price" value={ask.max} onChange={e => change({ max: e.target.value })} options={[['', 'Any price'], ...prices.map(p => [String(p), money(p)] as [string, string])]} />
          <Select label="Sort by" value={ask.sort} onChange={e => change({ sort: e.target.value as Ask['sort'] })} options={SORTS} />
          <Pick label="Show" hideLabel several options={[['1', 'Still available']]} value={ask.available ? ['1'] : []} onChange={v => change({ available: v.length > 0 })} />
        </div>
        <h1 ref={title} tabIndex={-1} className="found">{data ? foundTitle(data, asked) : 'Works.'}</h1>
        <p className="unseen" role="status">{found.loading || !data ? '' : data.total ? `${foundTitle(data, asked)} Page ${data.page} of ${data.pages}.` : foundTitle(data, asked)}</p>
      </div>
      <section className={`band${found.loading ? ' busy' : ''}`} aria-label="Results">
        <div className="wrap">
          <Load from={found}>{f => f.results.length ? (
            <>
              {ask.q && !f.understood.length && <div className="nudge"><p>None of those words match anything here, so this is everything. Try a feeling.</p><Feelings /></div>}
              <Wall works={f.results.map(r => r.work)} why={new Map(f.results.map(r => [r.work.id, r.why]))} />
              {f.pages > 1 && (
                <nav className="pages" aria-label="Pages">
                  {f.page > 1 && <Go className="button quiet" to={to({ page: f.page - 1 })}>Previous</Go>}
                  <span>{`Page ${f.page} of ${f.pages}`}</span>
                  {f.page < f.pages && <Go className="button quiet" to={to({ page: f.page + 1 })}>Next</Go>}
                </nav>
              )}
            </>
          ) : f.total ? <Notice title="There is no such page of results."><Go to={to({})}>Go to the first page</Go></Notice> : (
            <div className="nudge">
              <p>{ask.q && !f.understood.length ? 'We don’t know those words yet. Try a feeling.' : 'Let go of one thing and look again.'}</p>
              {ask.q && !f.understood.length && <Feelings />}
              <ul className="buttons" onClick={() => title.current?.focus({ preventScroll: true })}>
                {f.understood.map(p => <li key={`${p.type} ${p.value}`}><Go className="button quiet" to={to({ q: without(ask.q, p, f.understood) })}>{`Without “${p.from}”`}</Go></li>)}
                {ask.size && <li><Go className="button quiet" to={to({ size: '' })}>Any size</Go></li>}
                {ask.max && <li><Go className="button quiet" to={to({ max: '' })}>Any price</Go></li>}
                {ask.available && <li><Go className="button quiet" to={to({ available: false })}>Show sold works too</Go></li>}
                <li><Go className="button quiet" to="/works">See everything</Go></li>
              </ul>
            </div>
          )}</Load>
        </div>
      </section>
    </>
  );
}
