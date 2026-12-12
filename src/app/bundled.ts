import bank from '../assets/wordbank.json';
import { upgradePairLibraries } from '../words/bank';
import type { WordBank } from '../words/types';

// The asset may predate multi-library pairs; upgrade on load.
export const bundledBank = { ...(bank as unknown as WordBank), pairs: (bank as unknown as WordBank).pairs.map(upgradePairLibraries) } as WordBank;
