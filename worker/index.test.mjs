import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import worker from './index.mjs';

const realFetch = globalThis.fetch;
afterEach(() => (globalThis.fetch = realFetch));

function fakeEnv(initial) {
  const store = new Map(initial ? [['free-games', JSON.stringify(initial)]] : []);
  return {
    store,
    FEED: {
      get: async (key, type) => {
        const value = store.get(key) ?? null;
        return type === 'json' && value ? JSON.parse(value) : value;
      },
      put: async (key, value) => void store.set(key, value),
    },
  };
}
const request = (path, init) => new Request(`https://site.test${path}`, init);

test('serves the stored feed', async () => {
  const response = await worker.fetch(request('/data/free-games.json'), fakeEnv({ games: [] }));
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { games: [] });
});

test('answers 503 before the first collection, 404 elsewhere and 405 on writes', async () => {
  const env = fakeEnv();
  assert.equal((await worker.fetch(request('/data/free-games.json'), env)).status, 503);
  assert.equal((await worker.fetch(request('/other'), env)).status, 404);
  const post = request('/data/free-games.json', { method: 'POST' });
  assert.equal((await worker.fetch(post, env)).status, 405);
});

test('one source is enough to save a feed, and failures are recorded', async () => {
  globalThis.fetch = async (url) =>
    url.includes('gamerpower')
      ? Response.json([
          {
            id: 1,
            title: 'Game (Itch.io) Giveaway',
            worth: 'N/A',
            platforms: 'PC, Itch.io',
            end_date: 'N/A',
            status: 'Active',
            open_giveaway_url: 'https://www.gamerpower.com/open/x',
          },
        ])
      : new Response('', { status: 403 });
  const env = fakeEnv();
  await worker.scheduled({}, env);
  const feed = JSON.parse(env.store.get('free-games'));
  assert.equal(feed.games[0].title, 'Game');
  assert.deepEqual(feed.failedSources, ['epic', 'steam']);
});

test('keeps the stored feed when every source fails', async () => {
  globalThis.fetch = async () => new Response('', { status: 500 });
  const env = fakeEnv({ games: [], marker: true });
  await assert.rejects(worker.scheduled({}, env), /All sources failed/);
  assert.equal(JSON.parse(env.store.get('free-games')).marker, true);
});
