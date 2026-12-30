import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  applySteamDetails,
  buildFeed,
  parseEpic,
  parseGamerPower,
  parseSteam,
  reuseSteamDetails,
} from './parse.mjs';

const now = new Date('2026-12-30T12:00:00Z');

const offer = (startDate, endDate, discountPercentage = 0) => [
  { promotionalOffers: [{ startDate, endDate, discountSetting: { discountPercentage } }] },
];
const epicPayload = (...elements) => ({ data: { Catalog: { searchStore: { elements } } } });
const survivalists = {
  id: '1',
  title: 'The Survivalists',
  productSlug: 'the-survivalists-a43bfc',
  price: { totalPrice: { originalPrice: 0, currencyCode: 'BRL' } },
  promotions: {
    promotionalOffers: offer('2026-12-29T16:00:00.000Z', '2026-12-30T16:00:00.000Z'),
    upcomingPromotionalOffers: [],
  },
};
const mystery = {
  id: '2',
  title: 'Mystery Game 15',
  productSlug: '[]',
  promotions: {
    promotionalOffers: [],
    upcomingPromotionalOffers: offer('2026-12-30T16:00:00.000Z', '2026-12-31T16:00:00.000Z'),
  },
};
const giveaway = (overrides = {}) => ({
  id: 10,
  title: 'The Survivalists (Epic Games) Giveaway',
  worth: '$24.99',
  platforms: 'PC, Epic Games Store',
  end_date: '2026-12-30 23:59:00',
  status: 'Active',
  open_giveaway_url: 'https://www.gamerpower.com/open/x',
  gamerpower_url: 'https://www.gamerpower.com/x',
  ...overrides,
});
const steamRow = (id, title, final, discount) => `
  <a href="https://store.steampowered.com/app/${id}/X/?snr=1" data-ds-itemkey="App_${id}" class="search_result_row ds">
    <img src="https://img/x.jpg"><span class="title">${title}</span>
    <div class="discount_block" data-price-final="${final}" data-bundlediscount="0" data-discount="${discount}">
    <div class="discount_original_price">R$1.088,99</div></div></a>`;

test('Epic: separates current games from announced ones', () => {
  const { games, upcoming } = parseEpic(epicPayload(survivalists, mystery), now);
  assert.deepEqual(
    games.map((g) => g.title),
    ['The Survivalists'],
  );
  assert.equal(games[0].url, 'https://store.epicgames.com/pt-BR/p/the-survivalists-a43bfc');
  assert.deepEqual(
    upcoming.map((u) => u.title),
    ['Mystery Game 15'],
  );
  assert.equal(upcoming[0].url, 'https://store.epicgames.com/pt-BR/free-games');
});

test('Epic: ignores ordinary discounts', () => {
  const discounted = {
    ...survivalists,
    promotions: {
      promotionalOffers: offer('2026-12-29T16:00:00.000Z', '2026-12-31T16:00:00.000Z', 50),
    },
  };
  assert.equal(parseEpic(epicPayload(discounted), now).games.length, 0);
});

test('Steam: keeps only 100% off and reads the BRL price', () => {
  const games = parseSteam({
    success: 1,
    total_count: 2,
    results_html: steamRow(1, 'Paid', 1779, 80) + steamRow(2, 'Tom &amp; Co', 0, 100),
  });
  assert.equal(games.length, 1);
  assert.equal(games[0].title, 'Tom & Co');
  assert.deepEqual(games[0].originalPrice, { amount: 1088.99, currency: 'BRL' });
});

test('Steam: a layout change is an error, not an empty list', () => {
  assert.throws(() => parseSteam({ success: 1, total_count: 3, results_html: '<div></div>' }));
});

test('Steam: unreadable prices are an error, not an empty list', () => {
  const results_html = steamRow(1, 'Game', 0, 100).replace('data-price-final', 'data-final');
  assert.throws(() => parseSteam({ success: 1, total_count: 1, results_html }), /no prices/);
});

test('Steam: only what is confirmed as a game is featured', () => {
  const [game] = parseSteam({
    success: 1,
    total_count: 1,
    results_html: steamRow(2, 'Pack', 0, 100),
  });
  const featured = (details) =>
    buildFeed({ results: { steam: [applySteamDetails(game, details)] }, now }).games[0].featured;
  assert.equal(featured({ 2: { data: { type: 'game' } } }), true);
  assert.equal(featured({ 2: { data: { type: 'music' } } }), false);
  assert.equal(featured(null), false);
});

test('Steam: DLC is labelled and never featured', () => {
  const [game] = parseSteam({
    success: 1,
    total_count: 1,
    results_html: steamRow(2, 'Pack', 0, 100),
  });
  const dlc = applySteamDetails(game, { 2: { data: { type: 'dlc', fullgame: { name: 'Base' } } } });
  const feed = buildFeed({ results: { steam: [dlc] }, now });
  assert.equal(feed.games[0].baseGame, 'Base');
  assert.equal(feed.games[0].featured, false);
});

test('Steam: reuses known details but retries unknown ones', () => {
  const [game] = parseSteam({
    success: 1,
    total_count: 1,
    results_html: steamRow(2, 'Pack', 0, 100),
  });
  const dlc = applySteamDetails(game, { 2: { data: { type: 'dlc', fullgame: { name: 'Base' } } } });
  assert.deepEqual(reuseSteamDetails(game, { games: [dlc] }), dlc);
  assert.equal(reuseSteamDetails(game, { games: [applySteamDetails(game, null)] }), null);
  assert.equal(reuseSteamDetails(game, null), null);
});

test('GamerPower: cleans titles and detects store and key giveaways', () => {
  const [itch, key, stove] = parseGamerPower([
    giveaway({ title: 'Dire Echo (itchio) Giveaway', platforms: 'PC, Itch.io, DRM-Free' }),
    giveaway({
      title: 'Dwarven Realms (Steam) Key Giveaway',
      platforms: 'PC, Steam',
      end_date: 'N/A',
    }),
    giveaway({ title: 'GigaBash (Stove) Giveaway', platforms: 'PC' }),
  ]);
  assert.deepEqual([itch.title, itch.store, itch.platforms], ['Dire Echo', 'Itch.io', ['PC']]);
  assert.deepEqual([key.title, key.isKey, key.endsOn], ['Dwarven Realms', true, null]);
  assert.equal(stove.store, 'Stove');
});

test('merges duplicates: Epic deadline and link, GamerPower price and credit', () => {
  const epic = parseEpic(epicPayload(survivalists), now).games;
  const { games } = buildFeed({
    results: { epic, gamerpower: parseGamerPower([giveaway()]) },
    now,
  });
  assert.equal(games.length, 1);
  assert.equal(games[0].endsAt, '2026-12-30T16:00:00.000Z');
  assert.match(games[0].url, /store\.epicgames\.com/);
  assert.deepEqual(games[0].originalPrice, { amount: 24.99, currency: 'USD' });
  assert.equal(games[0].creditUrl, 'https://www.gamerpower.com/x');
});

test('merges titles that differ only by a trademark sign', () => {
  const gamerpower = parseGamerPower([
    giveaway({ title: 'Foo™ (Itch.io) Giveaway' }),
    giveaway({ id: 11, title: 'Foo (Itch.io) Giveaway' }),
  ]);
  assert.equal(buildFeed({ results: { gamerpower }, now }).games.length, 1);
});

test('does not merge the mobile version with the PC one', () => {
  const epic = parseEpic(epicPayload(survivalists), now).games;
  const gamerpower = parseGamerPower([
    giveaway({
      title: 'The Survivalists (Mobile) Giveaway',
      platforms: 'Epic Games Store, Android, iOS',
    }),
  ]);
  assert.equal(buildFeed({ results: { epic, gamerpower }, now }).games.length, 2);
});

test('a failed source keeps its previous games, minus the expired ones', () => {
  const previous = buildFeed({
    results: {
      gamerpower: parseGamerPower([
        giveaway({ title: 'Still On (Itch.io) Giveaway', end_date: '2027-01-05 23:59:00' }),
        giveaway({ title: 'Over (Itch.io) Giveaway', end_date: '2026-12-30 23:59:00' }),
      ]),
    },
    now,
  });
  const feed = buildFeed({
    results: { epic: [], gamerpower: null },
    previous,
    now: new Date('2027-01-01T12:00:00Z'),
  });
  assert.deepEqual(
    feed.games.map((g) => g.title),
    ['Still On'],
  );
  assert.deepEqual(feed.failedSources, ['gamerpower']);
});

test('a source failing for over a day loses its games without a deadline', () => {
  let feed = buildFeed({
    results: {
      gamerpower: parseGamerPower([
        giveaway({ title: 'Undated (Itch.io) Giveaway', end_date: 'N/A' }),
        giveaway({ id: 11, title: 'Dated (Itch.io) Giveaway', end_date: '2027-01-05 23:59:00' }),
      ]),
    },
    now,
  });
  const failAt = (date) => {
    feed = buildFeed({ results: { gamerpower: null }, previous: feed, now: new Date(date) });
    return feed.games.map((g) => g.title);
  };
  assert.deepEqual(failAt('2026-12-31T11:00:00Z'), ['Dated', 'Undated']);
  // The clock runs from the last success, not from the previous failed run.
  assert.deepEqual(failAt('2026-12-31T13:00:00Z'), ['Dated']);
});
