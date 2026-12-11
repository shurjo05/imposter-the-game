import { CompetitiveError } from './errors';
import type { CompetitiveData, ScoringConfig, Session } from './types';
import { DEFAULT_SCORING, withScoringDefaults } from './types';

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function defaultSessionName(now: string): string {
  const d = new Date(now);
  return `Game night – ${MONTHS[d.getMonth()] ?? '???'} ${d.getDate()}, ${d.getFullYear()}`;
}

export function validateScoring(scoring: ScoringConfig): void {
  for (const v of Object.values(withScoringDefaults(scoring))) {
    if (!Number.isInteger(v)) throw new CompetitiveError('Points must be whole numbers.');
  }
}

function getSession(data: CompetitiveData, id: string): Session {
  const s = data.sessions.find((x) => x.id === id);
  if (!s) throw new CompetitiveError('Unknown session.');
  return s;
}

function replaceSession(data: CompetitiveData, session: Session): CompetitiveData {
  return { ...data, sessions: data.sessions.map((s) => (s.id === session.id ? session : s)) };
}

export function startSession(
  data: CompetitiveData,
  input: { name?: string; scoring?: ScoringConfig; now: string; id: string },
): CompetitiveData {
  if (data.activeSessionId !== null) throw new CompetitiveError('A session is already active.');
  const scoring = input.scoring ?? DEFAULT_SCORING;
  validateScoring(scoring);
  const name = input.name?.trim() ? input.name.trim() : defaultSessionName(input.now);
  const session: Session = {
    id: input.id,
    name,
    startedAt: input.now,
    endedAt: null,
    scoring: withScoringDefaults(scoring),
    scoringLocked: false,
  };
  return { ...data, sessions: [...data.sessions, session], activeSessionId: session.id };
}

export function updateSessionScoring(data: CompetitiveData, sessionId: string, scoring: ScoringConfig): CompetitiveData {
  const s = getSession(data, sessionId);
  if (s.scoringLocked) throw new CompetitiveError('Scoring is locked once a game has started.');
  validateScoring(scoring);
  return replaceSession(data, { ...s, scoring: withScoringDefaults({ ...s.scoring, ...scoring }) });
}

export function lockScoringOnGameStart(data: CompetitiveData, sessionId: string): CompetitiveData {
  const s = getSession(data, sessionId);
  if (s.scoringLocked) return data;
  return replaceSession(data, { ...s, scoringLocked: true });
}

/** `inProgressGameSessionId`: session id of the game currently being played, or null. */
export function endSession(
  data: CompetitiveData,
  sessionId: string,
  now: string,
  inProgressGameSessionId: string | null = null,
): CompetitiveData {
  const s = getSession(data, sessionId);
  if (s.endedAt !== null) throw new CompetitiveError('Session already ended.');
  if (inProgressGameSessionId === s.id) throw new CompetitiveError('Finish or abandon the current game first.');
  return {
    ...replaceSession(data, { ...s, endedAt: now }),
    activeSessionId: data.activeSessionId === s.id ? null : data.activeSessionId,
  };
}

/** Only ended ("archived") sessions can be deleted. Removes their records; word history is untouched. */
export function deleteSession(data: CompetitiveData, sessionId: string): CompetitiveData {
  const s = getSession(data, sessionId);
  if (s.endedAt === null) throw new CompetitiveError('End the session before deleting it.');
  return {
    ...data,
    sessions: data.sessions.filter((x) => x.id !== sessionId),
    records: data.records.filter((r) => r.sessionId !== sessionId),
  };
}
