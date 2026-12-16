// EatSure adapter (Rebel Foods brands). No public API found (2026-12-03).
import { PlatformAdapter } from '../base.js';

export class EatSureAdapter extends PlatformAdapter {
  constructor() {
    super({ platformId: 'eatsure', name: 'EatSure', notes: 'No public API; partnership required. Using curated / licensed data.' });
  }
}
