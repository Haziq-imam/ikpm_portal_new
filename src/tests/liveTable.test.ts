// The shared table store, with Supabase replaced by a stand-in.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { setTableUser, subscribeTable, subscriberFor, tableState } from '../data/liveTable';

const server = vi.hoisted(() => ({ rows: [] as { id: number }[], error: null as string | null }));

vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { onAuthStateChange: () => ({}) },
    channel: () => {
      const channel = { on: () => channel, subscribe: () => channel };
      return channel;
    },
    removeChannel: () => {},
    from: () => ({
      select: () => ({
        range: async (from: number, to: number) =>
          server.error ? { data: null, error: { message: server.error } } : { data: server.rows.slice(from, to + 1), error: null },
      }),
    }),
  },
}));

const saved = new Map<string, string>();
vi.stubGlobal(
  'localStorage',
  new Proxy(
    { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v), removeItem: (k: string) => void saved.delete(k) },
    { ownKeys: () => [...saved.keys()], getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }) }
  )
);

const settled = () => vi.waitFor(() => expect(tableState('leads').loading).toBe(false));

beforeEach(() => {
  setTableUser(null);
  saved.clear();
  server.error = null;
  server.rows = Array.from({ length: 1500 }, (_, id) => ({ id }));
});

describe('live table', () => {
  it('reads past the 1000-row limit of one request', async () => {
    setTableUser('one');
    const stop = subscribeTable('leads', () => {});
    await settled();
    expect(tableState('leads').rows).toHaveLength(1500);
    stop();
  });

  it('keeps the last copy when offline, and forgets it when someone else signs in', async () => {
    setTableUser('one');
    let stop = subscribeTable('leads', () => {});
    await settled();
    stop();

    server.error = 'Failed to fetch';
    stop = subscribeTable('leads', () => {});
    await vi.waitFor(() => expect(tableState('leads').error).toBe('Failed to fetch'));
    expect(tableState('leads').rows).toHaveLength(1500);

    setTableUser('two');
    expect(tableState('leads').rows).toEqual([]);
    expect([...saved.keys()]).toEqual([]);
    stop();
  });

  it('gives React the same subscribe function each render', () => {
    expect(subscriberFor('leads')).toBe(subscriberFor('leads'));
  });
});
