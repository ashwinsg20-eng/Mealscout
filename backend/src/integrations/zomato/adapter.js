// Zomato adapter.
// Verified 2026-12-03: the legacy public Zomato REST API is no longer available. Zomato offers an
// MCP server (mcp-server.zomato.com/mcp) authenticated with the END USER's own Zomato login (OAuth),
// designed for personal AI assistants - not for bulk price aggregation. MealScout never asks for
// Zomato credentials/OTPs, so this adapter uses curated / licensed data only.
import { PlatformAdapter } from '../base.js';

export class ZomatoAdapter extends PlatformAdapter {
  constructor() {
    super({ platformId: 'zomato', name: 'Zomato', notes: 'Zomato MCP is user-delegated OAuth; no aggregation feed. Using curated / licensed data.' });
  }
  async health() {
    return { ...(await super.health()), partnerProgram: 'Zomato MCP (user OAuth)', partnerStatus: 'not applicable for aggregation' };
  }
}
