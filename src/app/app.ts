import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import {
  describeDeadline,
  describeMoment,
  describePlatforms,
  formatPrice,
  isActive,
} from './deadlines';
import { GameCard } from './game-card/game-card';
import { FreeGamesFeed, FreeGamesService } from './services/free-games.service';

const REFRESH_MS = 10 * 60 * 1000;

@Component({
  selector: 'app-root',
  imports: [GameCard],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App implements OnInit {
  private freeGamesService = inject(FreeGamesService);
  private destroyRef = inject(DestroyRef);

  loading = signal(true);
  failed = signal(false);
  feed = signal<FreeGamesFeed | null>(null);
  now = signal(new Date());
  store = signal<string | null>(null);

  // Recomputed as time passes, so expired games leave the page by themselves.
  games = computed(() => this.feed()?.games.filter((game) => isActive(game, this.now())) ?? []);

  /** Epic's own weekly giveaway always takes the showcase; the others only fill in for it. */
  showcase = computed(() => {
    const featured = this.games().filter((game) => game.featured);
    return featured.find((game) => game.sources.includes('epic')) ?? featured.at(0);
  });

  upcoming = computed(
    () =>
      this.feed()
        ?.upcoming.filter((game) => new Date(game.startsAt) > this.now())
        .map((game) => ({
          ...game,
          title: /^mystery game/i.test(game.title) ? 'Jogo surpresa' : game.title,
          starts: describeMoment(game.startsAt, this.now()),
        })) ?? [],
  );

  others = computed(() => {
    const games = this.games().filter((game) => game !== this.showcase());
    return [...games.filter((game) => game.featured), ...games.filter((game) => !game.featured)];
  });

  stores = computed(() => {
    const counts = new Map<string, number>();
    for (const { store } of this.others()) counts.set(store, (counts.get(store) ?? 0) + 1);
    return [...counts].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  });

  // A store whose last game expired no longer has a button, so its filter must not stick.
  selectedStore = computed(() =>
    this.stores().some(({ name }) => name === this.store()) ? this.store() : null,
  );

  visible = computed(() => {
    const selected = this.selectedStore();
    return this.others().filter((game) => !selected || game.store === selected);
  });

  updatedAt = computed(() => {
    const feed = this.feed();
    return feed ? describeMoment(feed.updatedAt, this.now()) : null;
  });
  showcaseDeadline = computed(() => {
    const game = this.showcase();
    return game ? describeDeadline(game, this.now()).text : '';
  });
  showcasePlatforms = computed(() => {
    const game = this.showcase();
    return game ? describePlatforms(game) : '';
  });
  showcasePrice = computed(() => formatPrice(this.showcase()?.originalPrice ?? null));

  ngOnInit() {
    this.fetchData();
    const clock = setInterval(() => this.now.set(new Date()), 30_000);
    const refresh = setInterval(() => this.fetchData(), REFRESH_MS);
    this.destroyRef.onDestroy(() => {
      clearInterval(clock);
      clearInterval(refresh);
    });
  }

  /** Once there is a feed on screen, refreshing is silent and a failure keeps that feed. */
  fetchData() {
    this.loading.set(!this.feed());
    this.failed.set(false);
    this.freeGamesService.getFeed().subscribe({
      next: (feed) => {
        this.feed.set(feed);
        this.failed.set(false);
        this.loading.set(false);
      },
      error: (err) => {
        console.error('Error fetching free games:', err);
        this.failed.set(!this.feed());
        this.loading.set(false);
      },
    });
  }
}
