import { createGame, applyAction, validateRoles, validateSetup } from '../core/game';
import type { GameAction, GameState, GameSettings } from '../core/game';
import { newId } from '../core/rng';
import type { Rng } from '../core/rng';
import { exportCsv, exportJson } from '../io/exporter';
import { importPairs } from '../io/importer';
import { parseCsv } from '../io/csv';
import { parseJson } from '../io/json';
import { createEmptyHistory, historyStats, playedPairIds, recordPlayed, resetHistory, selectPair } from '../selection';
import type { PlayHistory, ResetScope, SelectionFilters, SelectionResult } from '../selection';
import * as sessions from '../sessions';
import type { AppSettings } from '../settings/types';
import type { DocumentStore } from '../storage/store';
import { StorageCorruptionError, type DocumentKey } from '../storage/types';
import { createEmptyBank, mergeBundled, removeLibrary } from '../words/bank';
import { normalizeCategory } from '../words/normalize';
import type { WordBank } from '../words/types';
import { bankSchema, competitiveSchema, defaultSettings, gameSchema, historySchema, migrate, settingsSchema } from './documents';
import { bundledBank } from './bundled';

export type Format = 'csv' | 'json';
export type SavedGame = GameState & {
  filters?: SelectionFilters; conceptTags?: string[]; startPending?: boolean;
  announcementOrder?: number; revengeTargetId?: string;
};
interface Documents {
  wordbank: WordBank;
  history: PlayHistory & { resetGameId?: string };
  competitive: sessions.CompetitiveData;
  currentGame: SavedGame | null;
  settings: AppSettings;
}
export interface Snapshot extends Documents {
  ready: boolean;
  corruptKeys: DocumentKey[];
  error: string | null;
}
export interface Setup {
  profileIds: string[];
  sessionId: string | null;
  settings: GameSettings;
  filters: SelectionFilters;
}
export type StartResult = { ok: true; game: SavedGame } | Extract<SelectionResult, { ok: false }>;
export function inProgress(game: SavedGame | null): boolean {
  return !!game && (game.announcementOrder !== undefined || (game.phase.kind !== 'finished' && game.phase.kind !== 'abandoned'));
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

export class AppService {
  private state: Snapshot = freeze({ ready: false, corruptKeys: [], error: null, wordbank: createEmptyBank(),
    history: createEmptyHistory(), competitive: sessions.emptyCompetitiveData(), currentGame: null, settings: defaultSettings() });
  private listeners = new Set<() => void>();
  private tail: Promise<unknown> = Promise.resolve();
  private rematching?: Promise<StartResult>;
  constructor(private readonly store: DocumentStore, private readonly rng: Rng, private readonly clock: () => string | Date) {}
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  private now() {
    const at = this.clock();
    return typeof at === 'string' ? at : at.toISOString();
  }
  private publish(patch: Partial<Snapshot>) {
    this.state = freeze({ ...this.state, ...patch });
    this.listeners.forEach(fn => fn());
  }
  private enqueue<T>(fn: () => Promise<T>, requireReady = true): Promise<T> {
    const next = this.tail.then(() => {
      if (requireReady && !this.state.ready) throw new Error('Open saved data before making changes.');
      return fn();
    });
    this.tail = next.catch(() => undefined);
    return next;
  }
  private async save<K extends DocumentKey>(key: K, value: Documents[K]) {
    try {
      await this.store.save(key, value);
    } catch (error) {
      this.publish({ ready: false, error: 'Could not save on this device. Free up storage and try again.' });
      throw error;
    }
    this.publish({ [key]: value });
  }
  init(bank = bundledBank) { return this.enqueue(() => this.load(bank), false); }
  private async load(bank: WordBank) {
    this.publish({ ready: false, error: null });
    const corruptKeys: DocumentKey[] = [];
    const read = async <K extends DocumentKey>(key: K, parse: (raw: unknown) => Documents[K], fallback: () => Documents[K]) => {
      try {
        return await this.store.load(key, { migrate: raw => migrate(raw, key === 'currentGame'), parse, fallback });
      } catch (e) {
        if (!(e instanceof StorageCorruptionError)) throw e;
        corruptKeys.push(key);
        return fallback();
      }
    };
    try {
      const wordbank = await read('wordbank', bankSchema.parse, createEmptyBank);
      const history = await read('history', historySchema.parse, createEmptyHistory);
      const competitive = await read('competitive', competitiveSchema.parse, sessions.emptyCompetitiveData);
      const currentGame = await read('currentGame', gameSchema.parse, () => null);
      const settings = await read('settings', settingsSchema.parse, defaultSettings);
      this.publish({ wordbank, history, competitive, currentGame, settings, corruptKeys });
      if (corruptKeys.length) return;
      const merged = mergeBundled(wordbank, bank);
      if (JSON.stringify(merged) !== JSON.stringify(wordbank)) await this.save('wordbank', merged);
      if (currentGame) {
        if (currentGame.startPending) await this.finishStart(currentGame);
        if (currentGame.pairConsumed && history.resetGameId !== currentGame.gameId) await this.consume(currentGame);
        if (currentGame.phase.kind === 'finished' || currentGame.phase.kind === 'abandoned') await this.finalize(currentGame);
      }
      this.publish({ ready: true });
    } catch (e) {
      this.publish({ error: e instanceof Error ? e.message : 'Could not open saved data.' });
      throw e;
    }
  }
  recover(key: DocumentKey, fresh: boolean) {
    return this.enqueue(async () => {
      if (!this.state.corruptKeys.includes(key)) return;
      if (fresh) await this.store.quarantine(key);
      await this.load(bundledBank);
      if (this.state.corruptKeys.includes(key)) throw new Error('The backup is missing or unreadable.');
    }, false);
  }
  private played(game: SavedGame) {
    const { pair } = game;
    return recordPlayed(this.state.history, { gameId: game.gameId, now: this.now(), pair: {
      id: pair.pairId, wordA: pair.civilianWord, wordB: pair.undercoverWord, difficulty: pair.difficulty,
      category: pair.category, conceptTags: game.conceptTags ?? this.state.wordbank.pairs.find(p => p.id === pair.pairId)?.conceptTags ?? [],
    } });
  }
  private async consume(game: SavedGame) {
    const result = this.played(game);
    if (!result.alreadyRecorded) await this.save('history', result.history);
  }
  private async finalize(game: SavedGame) {
    const result = sessions.finalizeGame(this.state.competitive, game, this.now());
    if (!result.alreadyFinalized) await this.save('competitive', result.data);
  }
  // The first game write is a durable intent. Recovery can replay both dependent writes.
  private async finishStart(game: SavedGame) {
    const data = this.state.competitive;
    const locked = game.sessionId ? sessions.lockScoringOnGameStart(data, game.sessionId) : data;
    await this.save('competitive', { ...locked, lastRoster: game.players.map(p => p.profileId) });
    await this.save('settings', { ...this.state.settings, game: game.settings, filters: game.filters ?? this.state.settings.filters });
    const complete = { ...game, startPending: false };
    await this.save('currentGame', complete);
    return complete;
  }
  startGame(input: Setup) { return this.enqueue(() => this.start(input)); }
  private async start(input: Setup, previous?: SavedGame): Promise<StartResult> {
    const { competitive, currentGame, wordbank, settings, history } = this.state;
    if (inProgress(currentGame)) throw new Error('Finish or abandon the current game first.');
    if (input.sessionId !== null && input.sessionId !== competitive.activeSessionId) throw new Error('Choose the active session or play standalone.');
    const errors = [...validateSetup(input.profileIds.length, input.settings),
      ...validateRoles(input.profileIds.length, input.settings.specialRoles)];
    if (errors.length) throw new Error(errors.join(' '));
    const players = input.profileIds.map(profileId => {
      const p = competitive.profiles.find(p => p.id === profileId && !p.archived);
      if (!p) throw new Error('Replace the archived or missing player in setup.');
      return { profileId, name: p.name };
    });
    const selected = selectPair({ bank: wordbank, history: previous ? this.played(previous).history : history,
      filters: input.filters, config: settings.selection, rng: this.rng });
    if (!selected.ok) return selected;
    const pair = wordbank.pairs.find(p => p.id === selected.pairId)!;
    const game = createGame({ gameId: newId('game'), sessionId: input.sessionId, players, settings: input.settings,
      pair: { ...pair, pairId: pair.id }, now: this.now(), rng: this.rng });
    const pending = { ...game, filters: structuredClone(input.filters), conceptTags: pair.conceptTags, startPending: true };
    await this.save('currentGame', pending);
    return { ok: true, game: await this.finishStart(pending) };
  }
  gameAction(action: GameAction) {
    return this.enqueue(async () => {
      const current = this.state.currentGame;
      if (!current) throw new Error('Start a game first.');
      if (current.announcementOrder !== undefined && action.type !== 'abandon') throw new Error('Continue past the elimination first.');
      const result = applyAction(current, action, { rng: this.rng, now: this.now() });
      const { effects } = result;
      const state: SavedGame = result.state;
      if (state !== current) {
        delete state.revengeTargetId;
        delete state.announcementOrder;
        const automatic = state.eliminations.slice(current.eliminations.length).find(e => e.cause !== 'vote');
        if (automatic) state.announcementOrder = automatic.order;
      }
      if (effects.some(e => e.type === 'consume_pair')) await this.consume(current);
      if (state !== current) await this.save('currentGame', state);
      if (effects.some(e => e.type === 'game_over')) await this.finalize(state);
      return state;
    });
  }
  acknowledgeElimination(gameId: string, order: number) {
    return this.enqueue(async () => {
      const current = this.state.currentGame;
      if (current?.gameId !== gameId || current.announcementOrder !== order) return;
      const next = current.eliminations.find(e => e.order > order && e.cause !== 'vote');
      await this.save('currentGame', { ...current, announcementOrder: next?.order });
    });
  }
  selectRevengeTarget(profileId: string, targetId: string | undefined) {
    return this.enqueue(async () => {
      const current = this.state.currentGame;
      const pending = current?.pending[0];
      if (!current || current.announcementOrder !== undefined || pending?.kind !== 'revenger_pick' || pending.profileId !== profileId) {
        throw new Error('No revenge pick is pending for this player.');
      }
      if (targetId !== undefined && !current.players.some(p => p.profileId === targetId && p.eliminatedAtOrder === null && p.profileId !== profileId)) {
        throw new Error('Choose a surviving player for revenge.');
      }
      await this.save('currentGame', { ...current, revengeTargetId: targetId });
    });
  }
  rematch(): Promise<StartResult> {
    if (!this.rematching) {
      this.rematching = this.enqueue(async (): Promise<StartResult> => {
        const game = this.state.currentGame;
        if (!game) throw new Error('Choose a roster in game setup.');
        if (inProgress(game)) return { ok: true, game };
        return this.start({ profileIds: game.players.map(p => p.profileId), sessionId: game.sessionId,
          // Special roles follow the latest choice (setup or the session screen); the rest repeats the last game.
          settings: { ...game.settings, specialRoles: this.state.settings.game.specialRoles }, filters: game.filters ?? this.state.settings.filters }, game);
      }).finally(() => { this.rematching = undefined; });
    }
    return this.rematching;
  }
  clearFinishedGame() {
    return this.enqueue(async () => {
      if (this.state.currentGame && !inProgress(this.state.currentGame)) await this.save('currentGame', null);
    });
  }
  addProfile(name: string) {
    return this.enqueue(async () => {
      const id = newId('player');
      await this.save('competitive', sessions.addProfile(this.state.competitive, { id, name, now: this.now() }));
      return id;
    });
  }
  renameProfile(id: string, name: string) {
    return this.enqueue(() => this.save('competitive', sessions.renameProfile(this.state.competitive, id, name)));
  }
  archiveProfile(id: string) {
    return this.enqueue(() => this.save('competitive', sessions.archiveProfile(this.state.competitive, id)));
  }
  startSession(name: string, scoring = sessions.DEFAULT_SCORING) {
    return this.enqueue(async () => {
      const id = newId('session');
      await this.save('competitive', sessions.startSession(this.state.competitive, { name, scoring, now: this.now(), id }));
      return id;
    });
  }
  updateSessionScoring(id: string, scoring: sessions.ScoringConfig) {
    return this.enqueue(() => this.save('competitive', sessions.updateSessionScoring(this.state.competitive, id, scoring)));
  }
  endSession(id: string) {
    return this.enqueue(() => {
      const g = this.state.currentGame;
      return this.save('competitive', sessions.endSession(this.state.competitive, id, this.now(), g && inProgress(g) ? g.sessionId : null));
    });
  }
  deleteSession(id: string) {
    return this.enqueue(async () => {
      const next = sessions.deleteSession(this.state.competitive, id);
      if (this.state.currentGame?.sessionId === id) await this.save('currentGame', null);
      await this.save('competitive', next);
    });
  }
  updateSettings(patch: Partial<Omit<AppSettings, 'schemaVersion'>>) {
    return this.enqueue(() => this.save('settings', settingsSchema.parse({ ...this.state.settings, ...patch })));
  }
  importFile(name: string, text: string, format: Format, libraryName?: string) {
    return this.enqueue(async () => {
      const { wordbank, history } = this.state;
      const { bank, report } = importPairs({ bank: wordbank, fileName: name, text, format, libraryName, now: this.now(),
        playedPairIds: playedPairIds(history, wordbank.idAliases), playedWordKeySets: history.events.map(e => e.wordKeys) });
      if (bank !== wordbank) await this.save('wordbank', bank);
      // A new library starts switched on so its words are in the next deal.
      const settings = this.state.settings;
      if (report.libraryId && !settings.filters.libraryIds.includes(report.libraryId)) {
        await this.save('settings', { ...settings, filters: { ...settings.filters, libraryIds: [...settings.filters.libraryIds, report.libraryId] } });
      }
      const rows = report.skipped.length ? (format === 'csv' ? parseCsv(text) : parseJson(text)) : [];
      return { ...report, skipped: report.skipped.map(entry => {
        const row = rows[entry.index - 1];
        const words = row?.ok ? [row.record.word_a, row.record.word_b].filter((w): w is string => typeof w === 'string') : [];
        return { ...entry, words };
      }) };
    });
  }
  exportBank(format: Format, libraryIds?: string[]) {
    const exporter = format === 'csv' ? exportCsv : exportJson;
    return { fileName: 'undercover-words.' + format, text: exporter(this.state.wordbank, { libraryIds }) };
  }
  setLibraryEnabled(id: string, enabled: boolean) {
    return this.enqueue(() => {
      if (!this.state.wordbank.libraries.some(l => l.id === id)) throw new Error('Unknown library.');
      const settings = this.state.settings;
      const ids = new Set(settings.filters.libraryIds);
      if (enabled) ids.add(id);
      else ids.delete(id);
      return this.save('settings', { ...settings, filters: { ...settings.filters, libraryIds: [...ids] } });
    });
  }
  setTopicEnabled(libraryId: string, categoryKey: string, enabled: boolean) {
    return this.enqueue(() => {
      const { settings, wordbank } = this.state;
      if (!wordbank.libraries.some(l => l.id === libraryId)) throw new Error('Unknown library.');
      const excludedTopics = { ...settings.filters.excludedTopics };
      const off = new Set(excludedTopics[libraryId]);
      const key = normalizeCategory(categoryKey);
      if (enabled) off.delete(key);
      else off.add(key);
      if (off.size) excludedTopics[libraryId] = [...off];
      else delete excludedTopics[libraryId];
      return this.save('settings', { ...settings, filters: { ...settings.filters, excludedTopics } });
    });
  }
  renameLibrary(id: string, name: string) {
    return this.enqueue(() => {
      const bank = this.state.wordbank;
      if (!name.trim()) throw new Error('Enter a library name.');
      if (!bank.libraries.some(l => l.id === id && !l.bundled)) throw new Error('Choose an imported library.');
      return this.save('wordbank', { ...bank, libraries: bank.libraries.map(l => l.id === id ? { ...l, name: name.trim() } : l) });
    });
  }
  removeImportedLibrary(id: string) {
    return this.enqueue(async () => {
      const next = removeLibrary(this.state.wordbank, id);
      const settings = this.state.settings;
      const excludedTopics = { ...settings.filters.excludedTopics };
      delete excludedTopics[id];
      await this.save('settings', { ...settings, filters: { ...settings.filters, excludedTopics, libraryIds: settings.filters.libraryIds.filter(l => l !== id) } });
      await this.save('wordbank', next);
    });
  }
  resetHistory(scope: ResetScope) {
    return this.enqueue(() => {
      const { history, currentGame } = this.state;
      const next = resetHistory(history, scope, this.now());
      const removedCurrent = currentGame && history.events.some(e => e.gameId === currentGame.gameId) &&
        !next.events.some(e => e.gameId === currentGame.gameId);
      return this.save('history', removedCurrent ? { ...next, resetGameId: currentGame.gameId } : next);
    });
  }
  stats() { return historyStats(this.state.wordbank, this.state.history); }
}
