// Static files are served by Cloudflare before this runs; the Worker only handles the feed.
import { collectFeed } from '../collector/collect.mjs';

const FEED_PATH = '/data/free-games.json';
const FEED_KEY = 'free-games';

export default {
  async fetch(request, env) {
    if (new URL(request.url).pathname !== FEED_PATH) {
      return new Response('Not found', { status: 404 });
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } });
    }

    const feed = await env.FEED.get(FEED_KEY);
    if (!feed) {
      return Response.json({ error: 'Feed not collected yet' }, { status: 503 });
    }
    return new Response(feed, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=300',
      },
    });
  },

  // If every source fails this throws: the run shows up as failed and the stored feed is kept.
  async scheduled(_controller, env) {
    const feed = await collectFeed(await env.FEED.get(FEED_KEY, 'json'));
    await env.FEED.put(FEED_KEY, JSON.stringify(feed));
    console.log(`${feed.games.length} free games saved`, { failedSources: feed.failedSources });
  },
};
