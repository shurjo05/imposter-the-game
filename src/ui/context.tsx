import { createContext, useContext, useSyncExternalStore } from 'react';
import type { AppService } from '../app/appService';
import type { SelectionResult } from '../selection';
export type Failure = Extract<SelectionResult, { ok: false }>['reason'];
export type Route = { page: 'home' | 'players' | 'past' | 'newSession' | 'bank' | 'settings' | 'game' }
  | { page: 'setup'; failure?: Failure; sessionId?: string | null }
  | { page: 'session' | 'profile' | 'result'; id: string };
interface Controls {
  service: AppService;
  go: (route: Route) => void;
  home: () => void;
  back: () => void;
  busy: boolean;
  run: (work: () => Promise<unknown>) => void;
  notify: (message: string) => void;
}
export const AppContext = createContext<Controls | null>(null);
export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('App provider missing.');
  return { ...ctx, state: useSyncExternalStore(ctx.service.subscribe, ctx.service.getSnapshot, ctx.service.getSnapshot) };
}
