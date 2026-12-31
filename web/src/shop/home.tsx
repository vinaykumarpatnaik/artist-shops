import { Go, useLoad, usePage } from '../shared/side.tsx';
import type { Feeling, Found } from '../shared/types.ts';
import { FEELINGS } from '../shared/words.ts';
import { Load } from '../ui/index.tsx';
import { SearchBox } from './searchbox.tsx';
import { Wall } from './wall.tsx';

const FEW: Feeling[] = ['calm', 'cozy', 'playful', 'bold', 'dreamy', 'moody'];
export const Feelings = () => <ul className="buttons feelings" aria-label="Or start with a feeling">{FEW.map(f => <li key={f}><Go className="button quiet" to={`/works?q=${f}`}>{FEELINGS[f]}</Go></li>)}</ul>;

export function Home() {
  usePage('');
  const found = useLoad<Found>('/api/works');
  return (
    <>
      <div className="wrap">
        <section className="tile ask-tile">
          <h1 tabIndex={-1}>What should the room feel like?</h1>
          <SearchBox label="Say it in your own words" />
          <Feelings />
        </section>
      </div>
      <section className="band" aria-label="On the wall">
        <div className="wrap">
          <Load from={found}>{f => (
            <>
              <Wall works={f.results.slice(0, 11).map(r => r.work)} />
              {f.total > 11 && <p className="onward"><Go className="button quiet" to="/works">{`See all ${f.total} works`}</Go></p>}
            </>
          )}</Load>
        </div>
      </section>
    </>
  );
}
