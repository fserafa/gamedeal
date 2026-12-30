import { describeDeadline, isActive } from './deadlines';
import { FreeGame } from './services/free-games.service';

const game = (endsAt: string | null, endsOn: string | null = null) =>
  ({ endsAt, endsOn }) as FreeGame;

describe('deadlines', () => {
  // 22:30 on 30/12 in Brasília, already 31/12 in UTC.
  const now = new Date('2026-12-31T01:30:00Z');

  it('describes the deadline by the day in Brazil, not in UTC', () => {
    const cases: [FreeGame, string, boolean][] = [
      [game('2026-12-31T02:00:00Z'), 'Até hoje, 23:00', true],
      [game(null, '2026-12-30'), 'Até hoje', true],
      [game('2026-12-31T16:00:00Z'), 'Até amanhã, 13:00', true],
      [game(null, '2027-01-05'), 'Até 05/01', false],
      [game(null), 'Sem prazo informado', false],
    ];
    for (const [input, text, urgent] of cases) {
      expect(describeDeadline(input, now)).toEqual({ text, urgent });
    }
  });

  it('expires by exact time or at the end of the day in Brazil', () => {
    expect(isActive(game('2026-12-31T01:00:00Z'), now)).toBe(false);
    expect(isActive(game(null, '2026-12-30'), now)).toBe(true);
    expect(isActive(game(null, '2026-12-29'), now)).toBe(false);
  });
});
