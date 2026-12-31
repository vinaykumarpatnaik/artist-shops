import '../../src/ui/tokens.css';
import '../../src/ui/ui.css';
import '../../src/shop/shop.css';
import '../../src/demo/demo.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Demo } from '../../src/demo/demo.tsx';
import { openTab } from '../../src/demo/tab.ts';

createRoot(document.getElementById('root')!).render(<StrictMode><Demo tab={openTab()} /></StrictMode>);
