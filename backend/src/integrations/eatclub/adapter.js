// EatClub adapter (EatClub Brands: own brands only). No public API found (2026-12-03).
import { PlatformAdapter } from '../base.js';

export class EatClubAdapter extends PlatformAdapter {
  constructor() {
    super({ platformId: 'eatclub', name: 'EatClub', notes: 'No public API; partnership required. Using curated / licensed data.' });
  }
}
