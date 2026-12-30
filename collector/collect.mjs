// Fetches every source and builds the feed. Runs both in Node (cli.mjs) and in the Cloudflare Worker.
import {
  applySteamDetails,
  buildFeed,
  parseEpic,
  parseGamerPower,
  parseSteam,
  reuseSteamDetails,
} from './parse.mjs';

const EPIC_URL =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR';
const STEAM_URL =
  'https://store.steampowered.com/search/results/?query&start=0&count=50&maxprice=free&specials=1&cc=br&l=brazilian&infinite=1';
const STEAM_DETAILS_URL = 'https://store.steampowered.com/api/appdetails?cc=br&l=brazilian&appids=';
const GAMERPOWER_URL = 'https://www.gamerpower.com/api/giveaways?type=game';

// Cloudflare's free plan allows 50 subrequests per run.
const MAX_STEAM_DETAILS = 40;

async function getJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'free-games-aggregator/1.0' },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status} from ${new URL(url).host}`);
  // GamerPower answers 201 with an object when there are no active giveaways.
  if (response.status === 201) return [];
  return response.json();
}

async function fetchSteam(previous) {
  const games = [];
  let requests = 0;
  for (const game of parseSteam(await getJson(STEAM_URL))) {
    const known = reuseSteamDetails(game, previous);
    if (known) {
      games.push(known);
      continue;
    }
    let details = null;
    if (game.appId && requests < MAX_STEAM_DETAILS) {
      requests++;
      try {
        details = await getJson(STEAM_DETAILS_URL + game.appId);
      } catch (error) {
        console.warn(`steam: no details for "${game.title}": ${error.message}`);
      }
    }
    games.push(applySteamDetails(game, details));
  }
  return games;
}

/** Throws only when every source fails, so callers can keep the feed they already have. */
export async function collectFeed(previous, now = new Date()) {
  const [epic, steam, gamerpower] = await Promise.allSettled([
    getJson(EPIC_URL).then((payload) => parseEpic(payload, now)),
    fetchSteam(previous),
    getJson(GAMERPOWER_URL).then(parseGamerPower),
  ]);

  const settled = { epic, steam, gamerpower };
  for (const [name, result] of Object.entries(settled)) {
    if (result.status === 'rejected') console.error(`${name}: FAILED - ${result.reason.message}`);
  }
  if (Object.values(settled).every((result) => result.status === 'rejected')) {
    throw new Error('All sources failed');
  }

  return buildFeed({
    results: {
      epic: epic.value?.games ?? null,
      steam: steam.value ?? null,
      gamerpower: gamerpower.value ?? null,
    },
    upcoming: epic.value?.upcoming,
    previous,
    now,
  });
}
