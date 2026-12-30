// Pure parsing/merging logic for the free games feed. The network calls live in collect.mjs.

const FEATURED_STORES = ['Epic Games', 'Steam', 'GOG'];
const FEATURED_MIN_USD = 9.99;

// How long a game without a deadline survives while its source is failing.
const MAX_UNCONFIRMED_MS = 24 * 60 * 60 * 1000;

const STORES = [
  [/epic/i, 'Epic Games'],
  [/steam/i, 'Steam'],
  [/gog/i, 'GOG'],
  [/itch/i, 'Itch.io'],
  [/indiegala/i, 'IndieGala'],
  [/ubisoft|uplay/i, 'Ubisoft'],
  [/stove/i, 'Stove'],
];

const matchStore = (text) => STORES.find(([pattern]) => pattern.test(text))?.[1];

const httpsUrl = (url) => (typeof url === 'string' && url.startsWith('https://') ? url : null);

// Epic's originals are several MB; its CDN resizes on request.
function epicImage(url) {
  if (!httpsUrl(url)) return null;
  const resized = new URL(url);
  resized.search = 'w=1200&h=675&quality=medium&resize=1';
  return resized.href;
}

function decodeEntities(text) {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** Returns the games free right now and the ones already announced. */
export function parseEpic(payload, now) {
  const elements = payload?.data?.Catalog?.searchStore?.elements;
  if (!Array.isArray(elements)) throw new Error('Epic: unexpected response format');

  const games = [];
  const upcoming = [];

  for (const el of elements) {
    // In this feed a discountPercentage of 0 means "pay 0%", i.e. free.
    const freeOffers = (groups) =>
      (groups ?? [])
        .flatMap((group) => group.promotionalOffers ?? [])
        .filter((offer) => offer.discountSetting?.discountPercentage === 0);

    const current = freeOffers(el.promotions?.promotionalOffers).find(
      (o) => new Date(o.startDate) <= now && now < new Date(o.endDate),
    );
    const next = freeOffers(el.promotions?.upcomingPromotionalOffers).find(
      (o) => new Date(o.startDate) > now,
    );
    if (!current && !next) continue;

    const slug = [
      el.catalogNs?.mappings?.[0]?.pageSlug,
      el.offerMappings?.[0]?.pageSlug,
      el.productSlug?.replace(/\/home$/, ''),
    ].find((s) => s && s !== '[]');
    const isBundle = el.categories?.some((c) => c.path === 'bundles');
    const url = slug
      ? `https://store.epicgames.com/pt-BR/${isBundle ? 'bundles' : 'p'}/${slug}`
      : 'https://store.epicgames.com/pt-BR/free-games';

    if (!current) {
      upcoming.push({ title: el.title, store: 'Epic Games', startsAt: next.startDate, url });
      continue;
    }

    const total = el.price?.totalPrice;
    const image =
      el.keyImages?.find((i) => i.type === 'OfferImageWide') ??
      el.keyImages?.find((i) => i.type === 'DieselStoreFrontWide');
    games.push({
      id: `epic-${el.id}`,
      title: el.title,
      store: 'Epic Games',
      platforms: ['PC'],
      url,
      image: epicImage(image?.url),
      originalPrice: total?.originalPrice
        ? {
            amount: total.originalPrice / 10 ** (total.currencyInfo?.decimals ?? 2),
            currency: total.currencyCode,
          }
        : null,
      endsAt: current.endDate,
      endsOn: null,
      isDlc: false,
      baseGame: null,
      isKey: false,
      creditUrl: null,
      sources: ['epic'],
    });
  }

  return { games, upcoming };
}

/** Steam's "free" filter also returns merely discounted items, so only 100% off is kept. */
export function parseSteam(payload) {
  if (payload?.success !== 1 || typeof payload.results_html !== 'string') {
    throw new Error('Steam: unexpected response format');
  }
  const rows = payload.results_html.match(/<a\s[^>]*search_result_row[\s\S]*?<\/a>/g) ?? [];
  if (payload.total_count > 0 && rows.length === 0) {
    throw new Error('Steam: results present but none could be read (layout changed?)');
  }

  const games = [];
  let priced = 0;
  for (const row of rows) {
    const block = row.match(/data-price-final="(\d+)"[^>]*data-discount="(\d+)"/);
    if (block) priced++;
    if (!block || block[1] !== '0' || block[2] !== '100') continue;

    const title = row.match(/<span class="title">([^<]*)</)?.[1];
    const url = httpsUrl(row.match(/href="([^"?]+)/)?.[1]);
    const key = row.match(/data-ds-itemkey="([^"]+)"/)?.[1];
    if (!title || !url || !key) continue;

    const price = row.match(/discount_original_price">\s*R\$\s*([\d.,]+)/)?.[1];
    games.push({
      id: `steam-${key}`,
      appId: key.match(/^App_(\d+)$/)?.[1] ?? null,
      title: decodeEntities(title).trim(),
      store: 'Steam',
      platforms: ['PC'],
      url,
      image: httpsUrl(row.match(/<img src="([^"]+)"/)?.[1]),
      originalPrice: price
        ? { amount: Number(price.replace(/\./g, '').replace(',', '.')), currency: 'BRL' }
        : null,
      endsAt: null,
      endsOn: null,
      isDlc: false,
      baseGame: null,
      isKey: false,
      creditUrl: null,
      sources: ['steam'],
    });
  }
  if (rows.length > 0 && priced === 0) {
    throw new Error('Steam: no prices could be read (layout changed?)');
  }
  return games;
}

export function applySteamDetails(game, details) {
  const { appId, ...rest } = game;
  const data = details?.[appId]?.data;
  return {
    ...rest,
    steamType: data?.type ?? null,
    isDlc: data?.type === 'dlc',
    baseGame: data?.fullgame?.name ?? null,
    image: httpsUrl(data?.header_image) ?? rest.image,
  };
}

/** Reuses what an earlier run learned, sparing a request and a large JSON.parse per game. */
export function reuseSteamDetails(game, previous) {
  const known = previous?.games?.find((g) => g.id === game.id && g.steamType);
  if (!known) return null;
  const { appId, ...rest } = game;
  const { steamType, isDlc, baseGame, image } = known;
  return { ...rest, steamType, isDlc, baseGame, image };
}

export function parseGamerPower(payload) {
  if (!Array.isArray(payload)) throw new Error('GamerPower: unexpected response format');

  return payload
    .filter((item) => item.status === 'Active' && httpsUrl(item.open_giveaway_url))
    .map((item) => {
      const name = item.title.replace(/\s*(Key\s+)?Giveaway\s*$/i, '');
      const tag = name.match(/\(([^()]*)\)\s*$/)?.[1] ?? '';
      const platforms = item.platforms.split(',').map((p) => p.trim());
      const worth = Number(item.worth?.replace(/[$,]/g, ''));

      return {
        id: `gamerpower-${item.id}`,
        title: name.replace(/\s*\([^()]*\)\s*$/, '').trim(),
        store: matchStore(tag) ?? matchStore(item.platforms) ?? 'Outra loja',
        platforms: platforms.filter((p) => p !== 'DRM-Free' && !matchStore(p)),
        url: item.open_giveaway_url,
        image: httpsUrl(item.image) ?? httpsUrl(item.thumbnail),
        originalPrice: worth > 0 ? { amount: worth, currency: 'USD' } : null,
        endsAt: null,
        // The time is a 23:59 placeholder with no timezone, so only the day is trustworthy.
        endsOn: item.end_date?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null,
        isDlc: false,
        baseGame: null,
        isKey: /key\s+giveaway\s*$/i.test(item.title),
        creditUrl: httpsUrl(item.gamerpower_url),
        sources: ['gamerpower'],
      };
    });
}

const isMobile = (game) =>
  !game.platforms.includes('PC') && /android|ios/i.test(game.platforms.join());

const dedupeKey = (game) =>
  [
    game.store,
    isMobile(game) ? 'mobile' : 'desktop',
    game.title
      // NFKD would turn "™" into the letters "TM".
      .replace(/[™℠]/g, '')
      .normalize('NFKD')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}]/gu, ''),
  ].join('|');

/** Merges duplicates; earlier entries win and later ones only fill what is missing. */
export function mergeGames(games) {
  const merged = new Map();
  for (const game of games) {
    const key = dedupeKey(game);
    const existing = merged.get(key);
    if (!existing) {
      merged.set(key, game);
      continue;
    }
    merged.set(key, {
      ...existing,
      image: existing.image ?? game.image,
      originalPrice: existing.originalPrice ?? game.originalPrice,
      endsAt: existing.endsAt ?? game.endsAt,
      endsOn: existing.endsAt ? null : (existing.endsOn ?? game.endsOn),
      creditUrl: existing.creditUrl ?? game.creditUrl,
      sources: [...new Set([...existing.sources, ...game.sources])],
    });
  }
  return [...merged.values()];
}

export function isFeatured(game) {
  if (game.isDlc || !FEATURED_STORES.includes(game.store)) return false;
  if (game.sources.includes('epic')) return true;
  // Without Steam's details it could be a DLC or a soundtrack.
  if (game.sources.includes('steam')) return game.steamType === 'game';
  return game.originalPrice?.currency === 'USD' && game.originalPrice.amount >= FEATURED_MIN_USD;
}

/** Date-only deadlines stay valid through the whole day in Brazil. */
export function isExpired(game, now) {
  if (game.endsAt) return new Date(game.endsAt) <= now;
  if (game.endsOn) return new Date(`${game.endsOn}T23:59:59-03:00`) < now;
  return false;
}

const deadline = (game) =>
  game.endsAt ?? (game.endsOn ? new Date(`${game.endsOn}T23:59:59-03:00`).toISOString() : '9999');

/**
 * results: { epic, steam, gamerpower }, each an array of games or null when that source failed.
 * A failed source keeps its games from the previous feed instead of vanishing from the site, but
 * those without a deadline only for a while, as they may no longer be free.
 */
export function buildFeed({ results, upcoming, previous, now }) {
  // Feeds stored before sourceUpdatedAt existed fall back to their own date.
  const sourceUpdatedAt = Object.fromEntries(
    Object.entries(results).map(([source, games]) => [
      source,
      games
        ? now.toISOString()
        : (previous?.sourceUpdatedAt?.[source] ?? previous?.updatedAt ?? null),
    ]),
  );
  const all = Object.entries(results).flatMap(([source, games]) => {
    if (games) return games;
    const stale = now - new Date(sourceUpdatedAt[source]) > MAX_UNCONFIRMED_MS;
    return (previous?.games ?? []).filter(
      (game) => game.sources.includes(source) && (!stale || game.endsAt || game.endsOn),
    );
  });
  const games = mergeGames(all)
    .filter((game) => !isExpired(game, now))
    .map((game) => ({ ...game, featured: isFeatured(game) }))
    .sort((a, b) => deadline(a).localeCompare(deadline(b)) || a.title.localeCompare(b.title));

  return {
    updatedAt: now.toISOString(),
    sourceUpdatedAt,
    failedSources: Object.keys(results).filter((source) => results[source] === null),
    games,
    upcoming: (upcoming ?? previous?.upcoming ?? []).filter((u) => new Date(u.startsAt) > now),
  };
}
