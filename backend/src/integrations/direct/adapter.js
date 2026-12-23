// Direct adapter: local restaurants that are on no delivery app. Customers order by phone, WhatsApp or walk-in, and
// the restaurant delivers itself over a short radius. There is no platform and no API, so the data is curated
// (hand-checked) or, in development, simulated. There is never an order link.
import { PlatformAdapter } from '../base.js';

export class DirectAdapter extends PlatformAdapter {
  constructor() {
    super({ platformId: 'direct', name: 'Direct from restaurant', notes: 'Local restaurants not on any delivery app. Curated data only; order by phone or walk-in.' });
  }
}
