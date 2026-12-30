// Writes .local-data/free-games.json, used by `ng serve` and to seed the Cloudflare KV.
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { collectFeed } from './collect.mjs';

const DIR = new URL('../.local-data/', import.meta.url);
const OUTPUT = new URL('free-games.json', DIR);
const TEMP = new URL('free-games.json.tmp', DIR);

const previous = await readFile(OUTPUT, 'utf8')
  .then(JSON.parse)
  .catch(() => null);

try {
  const feed = await collectFeed(previous);
  await mkdir(DIR, { recursive: true });
  await writeFile(TEMP, JSON.stringify(feed, null, 2));
  await rename(TEMP, OUTPUT);
  console.log(`${feed.games.length} free games saved (${feed.upcoming.length} upcoming).`);
} catch (error) {
  console.error(`${error.message}; the existing file was left untouched.`);
  process.exitCode = previous ? 0 : 1;
}
