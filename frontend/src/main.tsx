import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerPwaServiceWorker } from '@/lib/pwa';
import { App } from './App';
import './index.css';

registerPwaServiceWorker();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
