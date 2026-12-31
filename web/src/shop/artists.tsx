import { useParams } from 'react-router';
import { Go, useLoad, usePage, useSide } from '../shared/side.tsx';
import type { Artist, Work } from '../shared/types.ts';
import { Load } from '../ui/index.tsx';
import { Missing } from './missing.tsx';
import { counted } from './search.ts';
import { Wall } from './wall.tsx';

type Row = Artist & { live: number; images: string[] };

export function Artists() {
  usePage('Artists');
  const { picture } = useSide(), found = useLoad<{ artists: Row[] }>('/api/artists');
  return (
    <div className="wrap page">
      <h1 tabIndex={-1}>The people who make it.</h1>
      <Load from={found}>{({ artists }) => artists.length ? (
        <ul className="rows people">
          {artists.map(a => (
            <li key={a.id}>
              <div><h2><Go to={`/artists/${a.id}`}>{a.name}</Go></h2><p>{a.line}</p><p className="soft">{[a.place, counted(a.live, 'work')].filter(Boolean).join(', ')}</p></div>
              <div className="peek">{a.images.slice(0, 3).map(i => <img key={i} src={picture(i)} alt="" width="96" height="96" loading="lazy" />)}</div>
            </li>
          ))}
        </ul>
      ) : <p className="empty">No artists yet. Come back soon.</p>}</Load>
    </div>
  );
}

export function ArtistRoute() {
  const { id = '' } = useParams(), page = useLoad<{ artist: Artist; works: Work[] }>(`/api/artists/${encodeURIComponent(id)}`);
  if (page.problem?.status === 404) return <Missing title="We don’t know this artist." words="They may have closed their page." />;
  return <Load from={page}>{data => data.artist.id === id ? <Told key={id} {...data} /> : <p className="wait" />}</Load>;
}

function Told({ artist, works }: { artist: Artist; works: Work[] }) {
  usePage(artist.name);
  return (
    <>
      <article className="wrap page story">
        <h1 tabIndex={-1}>{artist.name}</h1>
        <p className="lede">{artist.line}</p>
        <p className="soft">{artist.place}</p>
        {artist.story.split(/\n+/).filter(Boolean).map((p, i) => <p key={i} className="told">{p}</p>)}
      </article>
      <section className="band"><div className="wrap">{works.length ? <><h2 className="unseen">{`Work by ${artist.name}`}</h2><Wall works={works} heading="h3" by={false} /></> : <p className="empty">Nothing on the wall right now.</p>}</div></section>
    </>
  );
}
