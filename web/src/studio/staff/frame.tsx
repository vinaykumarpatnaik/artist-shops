import { useLayoutEffect, type ReactNode } from 'react';
import { useLocation, useNavigationType } from 'react-router';
import { Go, usePage, useSide } from '../../shared/side.tsx';
import type { Me } from '../../shared/types.ts';
import { Button, Top } from '../../ui/index.tsx';

/** The page around everything on the artist's and the owner's side. */
export function Frame({ side, name, links, me, change, children }: { side: 'studio' | 'office'; name: string; links: [to: string, name: string][]; me: Me | null; change(): void; children: ReactNode }) {
  const { prefix, settings } = useSide(), { pathname } = useLocation(), how = useNavigationType();
  const here = pathname.slice(prefix.length) || '/';
  // A followed link starts at the top. Back and Forward are left to the browser.
  useLayoutEffect(() => { if (how !== 'POP') window.scrollTo(0, 0); }, [pathname, how]);
  return (
    <div className={side}>
      <Top name={<Go to="/">{name}</Go>}>
        {me && <nav aria-label="Main">{links.map(([to, text]) => <Go key={to} to={to} aria-current={here === to || here.startsWith(`${to}/`) ? 'page' : undefined}>{text}</Go>)}</nav>}
      </Top>
      <main id="main" className="wrap" tabIndex={-1}>{children}</main>
      {me && <footer className="wrap foot soft"><span>Signed in as {me.name}</span>{settings.demo && <Button look="plain" onClick={change}>Change person</Button>}</footer>}
    </div>
  );
}

export function NotFound() {
  usePage('Page not found');
  return <div className="door"><h1 tabIndex={-1}>This page isn't here.</h1><p className="lede">The address may be old or mistyped.</p><Go className="button" to="/">Go to the first page</Go></div>;
}
