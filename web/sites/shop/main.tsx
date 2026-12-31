import '../../src/ui/tokens.css';
import '../../src/ui/ui.css';
import '../../src/shop/shop.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { ApiError, createApi } from '../../src/shared/api.ts';
import { browserKeep, SideProvider } from '../../src/shared/side.tsx';
import type { Settings } from '../../src/shared/types.ts';
import { ShopRoutes } from '../../src/shop/index.tsx';
import { Problem } from '../../src/ui/index.tsx';

const api = createApi(), keep = browserKeep('shop'), root = createRoot(document.getElementById('root')!);

async function start() {
  try {
    const settings = await api.get<Settings>('/api/settings');
    root.render(<StrictMode><BrowserRouter><SideProvider side={{ api, prefix: '', picture: i => '/' + i, keep, settings }}><ShopRoutes /></SideProvider></BrowserRouter></StrictMode>);
  } catch (e) {
    root.render(<main className="wrap shop"><Problem problem={e instanceof ApiError ? e : new ApiError(0, null)} again={() => void start()} /></main>);
  }
}
void start();
