// Swiggy adapter.
// Official route verified 2026-12-03: Swiggy MCP "Food" server (mcp.swiggy.com/food) through the
// Swiggy Builders Club programme (application -> review -> staging -> production credentials).
// MealScout does NOT call it until approval is granted; no endpoints or tool schemas are assumed here.
// When credentials exist, implement getPartnerListings() using the documented MCP tools.
import { PlatformAdapter } from '../base.js';

export class SwiggyAdapter extends PlatformAdapter {
  constructor() {
    super({
      platformId: 'swiggy',
      name: 'Swiggy',
      partnerConfigured: false, // flip only after Builders Club approval + implementation
      notes: 'Partner access via Swiggy Builders Club (MCP) requires approval; using curated / licensed data.',
    });
  }
  async health() {
    return { ...(await super.health()), partnerProgram: 'Swiggy Builders Club (MCP)', partnerStatus: 'blocked: approval required' };
  }
}
