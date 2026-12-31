import { Go, useMoney, useSide } from '../shared/side.tsx';
import type { Work } from '../shared/types.ts';
import { measure } from '../shared/words.ts';
import { SoldDot } from '../ui/index.tsx';
import { hang } from './hang.ts';
import { isSold, priceFrom } from './search.ts';

export function Price({ work }: { work: Work }) {
  const money = useMoney(), from = priceFrom(work);
  if (!from) return null;
  return <>{from.more && 'From '}{money(from.price)}</>;
}

/**
 * Works hung at their true size next to each other, centers on one line, a label under each.
 * On a phone true scale would make a small print a few millimeters wide, so there they hang two to a row and the label says the size.
 */
export function Wall({ works, why, heading: Heading = 'h2', by = true }: { works: Work[]; why?: Map<string, string>; heading?: 'h2' | 'h3'; by?: boolean }) {
  const { picture } = useSide();
  return (
    <ol className="wall">
      {hang(works).map(({ work: w, span, width }, i) => (
        <li key={w.id} className={`span-${span}`}>
          <div className="hung"><img className={`w-${width}`} src={picture(w.image)} alt={w.alt} width={w.width} height={w.height} loading={i < 4 ? 'eager' : 'lazy'} decoding="async" /></div>
          <div className="label">
            <Heading><Go to={`/works/${w.id}`}>{w.title}</Go></Heading>
            {by && <p><Go to={`/artists/${w.artistId}`}>{w.artistName}</Go></p>}
            <p>{measure(w.width, w.height)}</p>
            <p className="price">{isSold(w) ? <SoldDot /> : null}<span><Price work={w} /></span></p>
            {why?.get(w.id) && <p className="why">{why.get(w.id)}</p>}
          </div>
        </li>
      ))}
    </ol>
  );
}
