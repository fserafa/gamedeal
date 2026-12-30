import { FreeGame } from './services/free-games.service';

const TIME_ZONE = 'America/Sao_Paulo';
const DAY_MS = 24 * 60 * 60 * 1000;

const dayFormat = new Intl.DateTimeFormat('en-CA', { timeZone: TIME_ZONE });
const hourFormat = new Intl.DateTimeFormat('pt-BR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
});

/** Turns YYYY-MM-DD into "hoje", "amanhã" or DD/MM, always by the day in Brazil. */
function dayName(day: string, now: Date): string {
  if (day === dayFormat.format(now)) return 'hoje';
  if (day === dayFormat.format(new Date(now.getTime() + DAY_MS))) return 'amanhã';
  return day.slice(5).split('-').reverse().join('/');
}

export function isActive(game: FreeGame, now: Date): boolean {
  if (game.endsAt) return new Date(game.endsAt) > now;
  return !game.endsOn || game.endsOn >= dayFormat.format(now);
}

export function describeMoment(iso: string, now: Date): string {
  const date = new Date(iso);
  return `${dayName(dayFormat.format(date), now)}, ${hourFormat.format(date)}`;
}

export function describeDeadline(game: FreeGame, now: Date): { text: string; urgent: boolean } {
  if (!game.endsAt && !game.endsOn) return { text: 'Sem prazo informado', urgent: false };
  const text = game.endsAt ? describeMoment(game.endsAt, now) : dayName(game.endsOn!, now);
  return { text: `Até ${text}`, urgent: /^(hoje|amanhã)/.test(text) };
}

/** Empty for ordinary PC games, so only the exceptions are pointed out. */
export function describePlatforms(game: FreeGame): string {
  return game.platforms.join() === 'PC' ? '' : game.platforms.join(', ');
}

export function formatPrice(price: FreeGame['originalPrice']): string {
  if (!price) return '';
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: price.currency }).format(
    price.amount,
  );
}
