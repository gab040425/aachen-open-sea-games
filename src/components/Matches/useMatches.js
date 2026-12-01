import { useSyncExternalStore } from 'react';
import { getMatchesSnapshot } from '../../data/matches';
import { createMatchesStore, INITIAL_MATCHES_STATE } from './matches-store';

const stores = new WeakMap();
const inactive = () => () => {};

// Custom providers can return an array or a snapshot with metadata.
export default function useMatches(provider = getMatchesSnapshot, enabled = true) {
  return useTournamentFeed(provider, enabled, 'matches', INITIAL_MATCHES_STATE);
}

export function useTournamentFeed(provider, enabled, dataKey, initialState) {
  if (!stores.has(provider)) stores.set(provider, createMatchesStore(provider, { dataKey, initialState }));
  const store = stores.get(provider);
  const state = useSyncExternalStore(enabled ? store.subscribe : inactive, store.getSnapshot, () => initialState);
  return { ...state, retry: store.refresh };
}
