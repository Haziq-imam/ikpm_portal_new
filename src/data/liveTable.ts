// One shared, live copy of each table the current screen uses. Row Level Security decides which rows
// arrive. The last copy is kept in the browser so lists can still be read without internet.
import { useSyncExternalStore } from 'react';
import { supabase } from '../lib/supabase';
import type { TableName, Tables } from './types';

export interface TableState<T> {
  rows: T[];
  loading: boolean;
  error: string | null;
}

const PREFIX = 'ikpm:table:';
const PAGE = 1000; // the Data API returns at most this many rows per request

const empty: TableState<never> = { rows: [], loading: true, error: null };
let userId: string | null = null;
let channelSeq = 0;

interface Store {
  state: TableState<any>;
  listeners: Set<() => void>;
  stop?: () => void;
  load: () => Promise<void>;
  reset: () => void;
}
const stores = new Map<TableName, Store>();

const storage = () => (typeof localStorage === 'undefined' ? null : localStorage);

function createStore(table: TableName): Store {
  let request = 0;
  const store: Store = {
    state: empty,
    listeners: new Set(),
    reset() {
      request++;
      set(empty);
    },
    async load() {
      const uid = userId;
      if (!uid) return;
      const mine = ++request;
      const key = `${PREFIX}${uid}:${table}`;
      if (store.state.loading) {
        const cached = storage()?.getItem(key);
        if (cached) set({ rows: JSON.parse(cached), loading: true, error: null });
      }
      const rows: unknown[] = [];
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await supabase.from(table).select('*').range(from, from + PAGE - 1);
        if (mine !== request) return; // a newer load, or another user, took over
        if (error) return set({ rows: store.state.rows, loading: false, error: error.message });
        rows.push(...data);
        if (data.length < PAGE) break;
      }
      set({ rows, loading: false, error: null });
      try {
        storage()?.setItem(key, JSON.stringify(rows));
      } catch {
        // Browser storage is full: live data still works
      }
    },
  };
  function set(next: TableState<any>) {
    store.state = next;
    store.listeners.forEach((l) => l());
  }
  return store;
}

const storeFor = (table: TableName) => {
  let store = stores.get(table);
  if (!store) stores.set(table, (store = createStore(table)));
  return store;
};

export function subscribeTable(table: TableName, listener: () => void): () => void {
  const store = storeFor(table);
  store.listeners.add(listener);
  if (!store.stop) {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`table-${table}-${++channelSeq}`)
      .on('postgres_changes', { event: '*', schema: 'public', table }, () => {
        clearTimeout(timer);
        timer = setTimeout(() => void store.load(), 250); // one reload for a burst of changes
      })
      .subscribe();
    const online = () => void store.load();
    globalThis.addEventListener?.('online', online);
    store.stop = () => {
      clearTimeout(timer);
      globalThis.removeEventListener?.('online', online);
      void supabase.removeChannel(channel);
    };
    void store.load();
  }
  return () => {
    store.listeners.delete(listener);
    if (!store.listeners.size) {
      store.stop?.();
      store.stop = undefined;
    }
  };
}

/**
 * The same function every time for a table. React resubscribes whenever it changes, and a new
 * one on each render restarts the load over and over.
 */
const subscribers = new Map<TableName, (listener: () => void) => () => void>();
export function subscriberFor(table: TableName) {
  let subscribe = subscribers.get(table);
  if (!subscribe) subscribers.set(table, (subscribe = (listener) => subscribeTable(table, listener)));
  return subscribe;
}

export const tableState = <N extends TableName>(table: N): TableState<Tables[N]> => storeFor(table).state;

/** Reload after a write, for screens that are showing the table. */
export async function refreshTables(...tables: TableName[]) {
  await Promise.all(tables.map((t) => stores.get(t)).filter((s) => s?.stop).map((s) => s!.load()));
}

/** Called on sign-in and sign-out: one person's rows must never be shown to the next. */
export function setTableUser(next: string | null) {
  if (next === userId) return;
  userId = next;
  const s = storage();
  if (s) Object.keys(s).filter((k) => k.startsWith(PREFIX) && !(next && k.startsWith(`${PREFIX}${next}:`))).forEach((k) => s.removeItem(k));
  stores.forEach((store) => {
    store.reset();
    if (store.stop) void store.load();
  });
}

supabase.auth.onAuthStateChange((_event, session) => {
  // Deferred: Supabase calls must not run inside this callback
  setTimeout(() => setTableUser(session?.user.id ?? null), 0);
});

export function useTable<N extends TableName>(table: N): TableState<Tables[N]> {
  return useSyncExternalStore(
    subscriberFor(table),
    () => tableState(table)
  );
}
