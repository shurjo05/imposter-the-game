import type { GameSettings } from '../core/game/types';
import type { SelectionFilters, SelectionConfig } from '../selection/types';

export type Theme = 'dark' | 'light';

export interface AppSettings {
  schemaVersion: number;
  theme: Theme;
  game: GameSettings;
  filters: SelectionFilters;
  selection: SelectionConfig;
}
