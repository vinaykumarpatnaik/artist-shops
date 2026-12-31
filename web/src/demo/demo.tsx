import { useEffect, useState, type ComponentType } from 'react';
import { HashRouter, Link, Route, Routes, useLocation, useNavigate } from 'react-router';
import { ApiError } from '../shared/api.ts';
import { SideProvider } from '../shared/side.tsx';
import { ShopRoutes } from '../shop/index.tsx';
import { Ask, Button, Problem } from '../ui/index.tsx';
import { openDemo, PREFIX } from './backend.ts';
import type { SideName } from './state.ts';
import type { Tab } from './tab.ts';

const NAMES: [SideName, string][] = [['shop', 'Shop'], ['studio', "Artist's studio"], ['office', "Owner's office"]];
// Most visitors only look at the shop, so the other two are fetched when they are opened.
const studio = async () => (await import('./studio.ts')).StudioRoutes, office = async () => (await import('./office.ts')).OfficeRoutes;

/** All three sides on one page. The address after the # says which one, so any folder on any host can serve it. */
export const Demo = ({ tab }: { tab: Tab }) => <HashRouter><Sides tab={tab} /></HashRouter>;

function Sides({ tab }: { tab: Tab }) {
  const [{ round, sides }, setDemo] = useState(() => ({ round: 0, sides: openDemo(tab) })), { pathname } = useLocation(), navigate = useNavigate(), [asking, setAsking] = useState(false);
  const [first = ''] = pathname.toLowerCase().split('/').slice(1), here: SideName = first === 'studio' || first === 'office' ? first : 'shop';
  const restart = () => { tab.clear(); setAsking(false); setDemo({ round: round + 1, sides: openDemo(tab) }); void navigate(PREFIX[here] || '/'); };
  return (
    <>
      <aside className="demo-line" aria-label="About this demo">
        <div className="wrap">
          <p>A demo. Nothing leaves your browser.</p>
          <nav aria-label="Sides of the demo">{NAMES.map(([side, name]) => <Link key={side} to={PREFIX[side] || '/'} aria-current={side === here ? 'true' : undefined}>{name}</Link>)}</nav>
        </div>
      </aside>
      <Routes key={round}>
        <Route path="/studio/*" element={<SideProvider key="studio" side={sides.studio}><Later load={studio} /></SideProvider>} />
        <Route path="/office/*" element={<SideProvider key="office" side={sides.office}><Later load={office} /></SideProvider>} />
        <Route path="/*" element={<SideProvider key="shop" side={sides.shop}><ShopRoutes /></SideProvider>} />
      </Routes>
      <section className="demo-end wrap" aria-label="Start over"><Button look="plain" onClick={() => setAsking(true)}>Start the demo over</Button></section>
      <Ask open={asking} title="Start the demo over?" onClose={() => setAsking(false)}>
        <p>Orders, works and everything else you changed go back to how you found them.</p>
        <div className="buttons"><Button onClick={restart}>Start over</Button><Button look="quiet" onClick={() => setAsking(false)}>Keep it as it is</Button></div>
      </Ask>
    </>
  );
}

/** Shows a side once its code is here. */
function Later({ load }: { load(): Promise<ComponentType> }) {
  const [Page, setPage] = useState<ComponentType | null>(null), [failed, setFailed] = useState(false), [turn, setTurn] = useState(0);
  useEffect(() => {
    let gone = false;
    load().then(page => { if (!gone) { setPage(() => page); setFailed(false); } }, () => { if (!gone) setFailed(true); });
    return () => { gone = true; };
  }, [load, turn]);
  if (Page) return <Page />;
  return <main className="wrap wait">{failed && <Problem problem={new ApiError(0, { message: 'This part of the demo did not load. Check your internet and try again.' })} again={() => setTurn(t => t + 1)} />}</main>;
}
