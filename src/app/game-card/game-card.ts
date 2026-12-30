import { Component, computed, input } from '@angular/core';
import { describeDeadline, describePlatforms, formatPrice } from '../deadlines';
import { FreeGame } from '../services/free-games.service';

@Component({
  selector: 'app-game-card',
  templateUrl: './game-card.html',
  styleUrl: './game-card.css',
})
export class GameCard {
  game = input.required<FreeGame>();
  now = input.required<Date>();

  deadline = computed(() => describeDeadline(this.game(), this.now()));
  platforms = computed(() => describePlatforms(this.game()));
  price = computed(() => formatPrice(this.game().originalPrice));
}
