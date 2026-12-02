import { HUB_TIERS } from '../../blocks/Recipes';
import { getBlock } from '../../blocks/BlockRegistry';
import type { HubTierDef } from '../../types/game';

export class ProgressionManager {
  public currentTier = 1; // 1..5, 6 = All Complete!
  public delivered: Record<string, number> = {};

  public getActiveTierDef(): HubTierDef | undefined {
    return HUB_TIERS.find((t) => t.tier === this.currentTier);
  }

  public isBlockUnlocked(blockTier: number, sandboxCreative: boolean): boolean {
    if (sandboxCreative) return true;
    // Allow building current tier items so player can automate the current tier's deliverables!
    return blockTier <= this.currentTier;
  }

  /**
   * Accepts an item delivered manually or automatically via belts/funnels into HUB or Space Elevator.
   * Returns whether a tier was just completed.
   */
  public deliverItem(itemId: string, count: number): { accepted: boolean; tierUnlocked?: number } {
    const tierDef = this.getActiveTierDef();
    if (!tierDef) return { accepted: false };

    const req = tierDef.requirements.find((r) => r.id === itemId);
    if (!req) return { accepted: false };

    const key = `${this.currentTier}:${itemId}`;
    const cur = this.delivered[key] ?? 0;
    if (cur >= req.count) return { accepted: false };

    this.delivered[key] = Math.min(req.count, cur + count);

    // Check if all requirements of currentTier are met!
    const allMet = tierDef.requirements.every(
      (r) => (this.delivered[`${this.currentTier}:${r.id}`] ?? 0) >= r.count
    );
    if (allMet) {
      const completed = this.currentTier;
      this.currentTier = Math.min(6, this.currentTier + 1);
      return { accepted: true, tierUnlocked: completed };
    }

    return { accepted: true };
  }

  public getDeliveredCount(tier: number, itemId: string): number {
    return this.delivered[`${tier}:${itemId}`] ?? 0;
  }

  public canCraft(
    itemId: string,
    inventory: Record<string, number>,
    sandboxCreative: boolean
  ): boolean {
    if (sandboxCreative) return true;
    const def = getBlock(itemId);
    if (!def?.craftRecipe || def.craftRecipe.length === 0) return false;
    return def.craftRecipe.every((ing) => (inventory[ing.id] ?? 0) >= ing.count);
  }

  public craftItem(
    itemId: string,
    inventory: Record<string, number>,
    sandboxCreative: boolean
  ): number {
    const def = getBlock(itemId);
    if (!def) return 0;
    const outCount = def.craftOutputCount ?? 1;
    if (sandboxCreative) {
      inventory[itemId] = (inventory[itemId] ?? 0) + Math.max(outCount, def.placeable ? 8 : 4);
      return outCount;
    }
    if (!this.canCraft(itemId, inventory, false) || !def.craftRecipe) return 0;
    for (const ing of def.craftRecipe) {
      inventory[ing.id] = (inventory[ing.id] ?? 0) - ing.count;
      if (inventory[ing.id] <= 0) delete inventory[ing.id];
    }
    inventory[itemId] = (inventory[itemId] ?? 0) + outCount;
    return outCount;
  }
}
