import { useEffect, useRef, useState } from 'react';
import { useParams } from 'react-router';
import { Go, useLoad, useMoney, usePage, useSide } from '../shared/side.tsx';
import type { Artist, Work } from '../shared/types.ts';
import { FEELINGS, KINDS, measure } from '../shared/words.ts';
import { Button, Facts, Load, Pick, SoldDot } from '../ui/index.tsx';
import { Missing } from './missing.tsx';
import { Room } from './room.tsx';
import { isSold, stockWords } from './search.ts';
import { useShop } from './state.tsx';
import { Wall } from './wall.tsx';

interface WorkPage { work: Work; artist: Artist; more: Work[]; alike: Work[] }

export function WorkRoute() {
  const { id = '' } = useParams(), page = useLoad<WorkPage>(`/api/works/${encodeURIComponent(id)}`);
  if (page.problem?.status === 404) return <Missing title="This work isn’t on the wall." words="It may have been taken down by the artist." />;
  // Keyed by the address, so moving from one work to another starts a fresh page instead of keeping the last choice.
  return <Load from={page}>{data => data.work.id === id ? <Shown key={id} {...data} /> : <p className="wait" />}</Load>;
}

function Shown({ work, artist, more, alike }: WorkPage) {
  const { picture } = useSide();
  usePage(`${work.title} by ${artist.name}`);
  const [sku, setSku] = useState((work.choices.find(c => c.stock > 0) ?? work.choices[0])?.sku), choice = work.choices.find(c => c.sku === sku);
  return (
    <>
      <div className="band">
        <div className="wrap show"><img src={picture(work.image)} alt={work.alt} width={work.width} height={work.height} fetchPriority="high" /></div>
      </div>
      <div className="wrap stack">
        <div className="work">
          <div className="buy">
            <h1 tabIndex={-1}>{work.title}</h1>
            <p className="lede">by <Go to={`/artists/${artist.id}`}>{artist.name}</Go></p>
            {choice && <Buy work={work} choice={choice} onChoose={setSku} />}
          </div>
          <div>
            {work.words && <figure className="words"><blockquote>{work.words.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</blockquote><figcaption className="soft">{artist.name}, about this work</figcaption></figure>}
            <Facts rows={[
              ['Made with', work.medium], ['Kind', KINDS[work.kind]], ['Year', work.year], ['Size', measure(work.width, work.height)],
              ['Feels', work.feelings.length > 0 && <ul className="inline">{work.feelings.map(f => <li key={f}><Go to={`/works?q=${f}`}>{FEELINGS[f]}</Go></li>)}</ul>],
              ['From', artist.place],
            ]} />
          </div>
        </div>
        {choice && <Room work={work} choice={choice} />}
      </div>
      {more.length > 0 && <section className="band"><div className="wrap"><h2>{`More by ${artist.name}`}</h2><Wall works={more} heading="h3" by={false} /></div></section>}
      {alike.length > 0 && <section className="band"><div className="wrap"><h2>In the same mood</h2><Wall works={alike} heading="h3" /></div></section>}
    </>
  );
}

function Buy({ work, choice, onChoose }: { work: Work; choice: Work['choices'][number]; onChoose(sku: string): void }) {
  const money = useMoney(), { settings } = useSide(), shop = useShop();
  const mine = shop.has(choice.sku), most = Math.min(choice.stock, settings.maxEach), full = !mine && shop.lines.length >= settings.maxLines;
  const add = () => { shop.put(choice.sku, mine + 1); shop.say(`${work.title}, ${choice.label}, is in your basket.`); };
  // Adding the last one takes the pressed button away. Focus moves on to the basket link in its place.
  const box = useRef<HTMLDivElement>(null), before = useRef(mine);
  useEffect(() => { if (mine > before.current && mine >= most) box.current?.querySelector('a')?.focus(); before.current = mine; }, [mine, most]);
  return (
    <>
      {work.choices.length > 1 && <Pick label="Choose" options={work.choices.map(c => [c.sku, <><span>{c.label}</span> <span className="soft">{c.stock ? money(c.price) : 'Sold'}</span></>])} value={[choice.sku]} onChange={([s]) => s && onChoose(s)} />}
      <div>
        <p className="figure">{money(choice.price)}</p>
        <p>{choice.label}, {measure(choice.width, choice.height)}</p>
        {choice.stock ? <p className="soft">{stockWords(choice)}</p> : <SoldDot>{isSold(work) ? 'Sold' : 'This one is sold'}</SoldDot>}
      </div>
      {choice.stock > 0 && (
        <div className="buttons" ref={box}>
          {mine < most && !full && <Button onClick={add}>{mine ? 'Add one more' : 'Add to basket'}</Button>}
          {mine > 0 && <Go className={`button${mine < most ? ' quiet' : ''}`} to="/basket">{`Go to basket, ${mine} of this inside`}</Go>}
        </div>
      )}
      {choice.stock > 0 && mine >= most && <p className="soft">{mine >= choice.stock ? 'That is all there is.' : `One order can hold ${settings.maxEach} of the same.`}</p>}
      {choice.stock > 0 && full && <p className="soft">Your basket is full. <Go to="/basket">Take something out</Go> to add this.</p>}
    </>
  );
}
