import { useLayoutEffect, useRef } from 'react';
import { Route, Routes, useLocation, useNavigationType } from 'react-router';
import { Go, useSide } from '../shared/side.tsx';
import { Top } from '../ui/index.tsx';
import { About } from './about.tsx';
import { ArtistRoute, Artists } from './artists.tsx';
import { BasketPage } from './basket.tsx';
import { Checkout } from './checkout.tsx';
import { Home } from './home.tsx';
import { Missing } from './missing.tsx';
import { OrderRoute, Orders } from './orders.tsx';
import { ShopState, useShop } from './state.tsx';
import { WorkRoute } from './work.tsx';
import { Works } from './works.tsx';

export const ShopRoutes = () => <ShopState><Frame /></ShopState>;

function Frame() {
  useScroll();
  const { settings, prefix } = useSide(), { lines } = useShop(), { pathname } = useLocation(), count = lines.reduce((n, l) => n + l.qty, 0);
  return (
    <div className="shop">
      <Top name={<Go to="/">{settings.name}</Go>}>
        <Go to="/basket" aria-current={pathname === `${prefix}/basket` ? 'page' : undefined}>Basket{count > 0 ? <span className="many">{count}<span className="unseen"> inside</span></span> : <span className="unseen"> is empty</span>}</Go>
      </Top>
      <main id="main" tabIndex={-1}>
        <Routes>
          <Route index element={<Home />} />
          <Route path="works" element={<Works />} />
          <Route path="works/:id" element={<WorkRoute />} />
          <Route path="artists" element={<Artists />} />
          <Route path="artists/:id" element={<ArtistRoute />} />
          <Route path="basket" element={<BasketPage />} />
          <Route path="checkout" element={<Checkout />} />
          <Route path="orders" element={<Orders />} />
          <Route path="orders/:id" element={<OrderRoute />} />
          <Route path="about" element={<About />} />
          <Route path="*" element={<Missing />} />
        </Routes>
      </main>
      <footer className="wrap foot"><Go to="/artists">Artists</Go><Go to="/orders">Find an order</Go><Go to="/about">About</Go>{settings.credit && <p className="soft">{settings.credit}</p>}</footer>
    </div>
  );
}

/** A new page starts at the top. Back returns to where the visitor was, once the page is long enough again. */
function useScroll() {
  const { key, pathname } = useLocation(), how = useNavigationType(), places = useRef(new Map<string, number>()), last = useRef(pathname), waiting = useRef(false);
  useLayoutEffect(() => {
    const moved = last.current !== pathname, goal = places.current.get(key) ?? 0;
    last.current = pathname;
    if (!moved) return;
    if (how !== 'POP') { window.scrollTo(0, 0); return; }
    if (!goal) return;
    const until = performance.now() + 3000;
    waiting.current = true;
    let frame = 0;
    const stop = () => { waiting.current = false; cancelAnimationFrame(frame); };
    const look = () => {
      // A page's height is rounded and a place on it is not, so the very bottom can read a fraction more than there is.
      if (document.documentElement.scrollHeight - innerHeight >= Math.floor(goal)) { window.scrollTo(0, goal); stop(); }
      else if (performance.now() < until) frame = requestAnimationFrame(look); else stop();
    };
    look();
    // The visitor's own hand always wins.
    for (const e of ['wheel', 'touchstart', 'keydown'] as const) addEventListener(e, stop, { once: true, passive: true });
    return () => { stop(); for (const e of ['wheel', 'touchstart', 'keydown'] as const) removeEventListener(e, stop); };
  }, [key, pathname, how]);
  // Swapped in the same step as the page itself. Any later, and the jump to the top of the next page could be noted as this one's place.
  useLayoutEffect(() => {
    const note = () => { if (!waiting.current) places.current.set(key, scrollY); };
    addEventListener('scroll', note, { passive: true });
    return () => removeEventListener('scroll', note);
  }, [key]);
}
