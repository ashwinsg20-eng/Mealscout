// Toing adapter. Toing is Swiggy's budget food-delivery app (launched Sept 2025, Mumbai from Mar 2026).
// Public claim: no platform fee and no packaging charges. Not part of the Swiggy MCP servers listed
// in Swiggy's docs (2026-12-03). Using curated / licensed data.
import { PlatformAdapter } from '../base.js';

export class ToingAdapter extends PlatformAdapter {
  constructor() {
    super({ platformId: 'toing', name: 'Toing', notes: "Swiggy's budget app; no public API. Using curated / licensed data." });
  }
}
