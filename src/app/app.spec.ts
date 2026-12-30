import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { App } from './app';
import { FreeGame } from './services/free-games.service';

const game = (overrides: Partial<FreeGame>): FreeGame => ({
  id: '1',
  title: 'Game',
  store: 'Steam',
  platforms: ['PC'],
  url: 'https://example.com',
  image: null,
  originalPrice: null,
  endsAt: null,
  endsOn: null,
  isDlc: false,
  baseGame: null,
  isKey: false,
  creditUrl: null,
  sources: [],
  featured: false,
  ...overrides,
});

describe('App', () => {
  let http: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    http = TestBed.inject(HttpTestingController);
  });

  async function render() {
    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();
    return { fixture, element: fixture.nativeElement as HTMLElement };
  }

  it('puts the Epic giveaway in the showcase and hides expired games', async () => {
    const { fixture, element } = await render();
    http.expectOne('data/free-games.json').flush({
      updatedAt: '2026-12-30T12:00:00Z',
      upcoming: [
        {
          title: 'Mystery Game 15',
          store: 'Epic Games',
          startsAt: '2999-01-01T16:00:00Z',
          url: 'x',
        },
      ],
      games: [
        game({ id: '1', title: 'Encerrado', endsAt: '2020-01-01T00:00:00Z' }),
        game({ id: '2', title: 'Outro destaque', featured: true, endsOn: '2998-01-01' }),
        game({
          id: '3',
          title: 'Da Epic',
          featured: true,
          sources: ['epic'],
          endsAt: '2999-01-01T16:00:00Z',
        }),
        game({
          id: '4',
          title: 'Comum',
          creditUrl: 'https://credit.test/',
          originalPrice: { amount: 13.99, currency: 'BRL' },
        }),
      ],
    });
    await fixture.whenStable();

    const showcase = element.querySelector('.showcase')?.textContent;
    expect(showcase).toContain('Da Epic');
    expect(showcase).toContain('Até 01/01, 13:00');
    expect(showcase).toContain('Jogo surpresa');
    const titles = [...element.querySelectorAll('.mural h3')].map((h) => h.textContent?.trim());
    expect(titles).toEqual(['Outro destaque', 'Comum']);
    expect(element.querySelector('.mural .credit')?.getAttribute('href')).toBe(
      'https://credit.test/',
    );
    expect(element.querySelector('.mural')?.textContent).toMatch(/R\$\s13,99/);
  });

  it('shows upcoming games even without a showcase, and platforms other than PC', async () => {
    const { fixture, element } = await render();
    http.expectOne('data/free-games.json').flush({
      updatedAt: '2026-12-30T12:00:00Z',
      upcoming: [
        { title: 'Próximo', store: 'Epic Games', startsAt: '2999-01-01T16:00:00Z', url: 'x' },
      ],
      games: [
        game({ id: '1', title: 'De PC' }),
        game({ id: '2', title: 'De celular', platforms: ['Android', 'iOS'] }),
      ],
    });
    await fixture.whenStable();

    expect(element.querySelector('.showcase')).toBeNull();
    expect(element.querySelector('.soon')?.textContent).toContain('Próximo');
    const [pc, mobile] = element.querySelectorAll('.mural app-game-card');
    expect(pc.textContent).not.toContain('PC,');
    expect(mobile.textContent).toContain('Android, iOS');
  });

  it('refreshes silently and keeps the games when the refresh fails', async () => {
    const { fixture, element } = await render();
    const feed = (title: string) => ({
      updatedAt: '2026-12-30T12:00:00Z',
      upcoming: [],
      games: [game({ title })],
    });
    http.expectOne('data/free-games.json').flush(feed('Antigo'));

    fixture.componentInstance.fetchData();
    http.expectOne('data/free-games.json').flush('', { status: 503, statusText: 'Error' });
    await fixture.whenStable();
    expect(element.querySelector('.status')).toBeNull();
    expect(element.querySelector('.mural')?.textContent).toContain('Antigo');

    fixture.componentInstance.fetchData();
    http.expectOne('data/free-games.json').flush(feed('Novo'));
    await fixture.whenStable();
    expect(element.querySelector('.mural')?.textContent).toContain('Novo');
  });

  it('filters by store', async () => {
    const { fixture, element } = await render();
    http.expectOne('data/free-games.json').flush({
      updatedAt: '2026-12-30T12:00:00Z',
      upcoming: [],
      games: [game({ id: '1', title: 'Um' }), game({ id: '2', title: 'Dois', store: 'Itch.io' })],
    });
    await fixture.whenStable();

    const button = [...element.querySelectorAll<HTMLButtonElement>('.filters button')].find((b) =>
      b.textContent?.includes('Itch.io'),
    );
    button?.click();
    await fixture.whenStable();

    expect(button?.getAttribute('aria-pressed')).toBe('true');
    const titles = [...element.querySelectorAll('.mural h3')].map((h) => h.textContent?.trim());
    expect(titles).toEqual(['Dois']);
  });

  it('shows an error and retries', async () => {
    const { fixture, element } = await render();
    http.expectOne('data/free-games.json').flush('', { status: 503, statusText: 'Error' });
    await fixture.whenStable();

    const alert = element.querySelector('[role="alert"]');
    expect(alert?.textContent).toContain('Não conseguimos carregar');
    alert?.querySelector('button')?.click();
    http.expectOne('data/free-games.json');
  });
});
