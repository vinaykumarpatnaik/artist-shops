import { StrictMode, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ApiError, createApi } from '../../shared/api.ts';
import { browserKeep, SideProvider } from '../../shared/side.tsx';
import type { Settings } from '../../shared/types.ts';
import { Problem } from '../../ui/index.tsx';

/** Starts a real site: loads the shop's settings, then shows the pages. */
export function start(space: string, routes: ReactNode) {
  const root = createRoot(document.getElementById('root')!), api = createApi(), keep = browserKeep(space);
  const load = async () => {
    try {
      const settings = await api.get<Settings>('/api/settings');
      root.render(<StrictMode><BrowserRouter><SideProvider side={{ api, keep, settings, prefix: '', picture: image => `/${image}` }}>{routes}</SideProvider></BrowserRouter></StrictMode>);
    } catch (e) {
      root.render(<main className="wrap"><Problem problem={e instanceof ApiError ? e : new ApiError(0, null)} again={() => void load()} /></main>);
    }
  };
  void load();
}
