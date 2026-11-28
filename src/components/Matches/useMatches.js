import { useSyncExternalStore } from 'react';
import { getMatchesSnapshot } from '../../data/matches';
import { createMatchesStore, INITIAL_MATCHES_STATE } from './matches-store';

const stores = new WeakMap();
const getServerSnapshot = () => INITIAL_MATCHES_STATE;

// Custom providers can return an array or a snapshot with metadata.
export default function useMatches(provider = getMatchesSnapshot) {
  if (!stores.has(provider)) stores.set(provider, createMatchesStore(provider));
  const store = stores.get(provider);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, getServerSnapshot);
  return { ...state, retry: store.refresh };
}
