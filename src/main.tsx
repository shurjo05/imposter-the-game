import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/bricolage-grotesque/standard.css';
import './index.css';
import { App } from './ui/App';
import { AppService } from './app/appService';
import { createStore } from './app/platform';
import { cryptoRng } from './core/rng';

const root = document.getElementById('root');
if (!root) throw new Error('Root element missing');
const service = new AppService(createStore(), cryptoRng, () => new Date());
void service.init().catch(() => { /* The snapshot exposes the error and retry action. */ });
createRoot(root).render(<StrictMode><App service={service} /></StrictMode>);
