import type {
  LaserBeamFX,
  MachineRecipe,
  MekanismTier,
  Particle,
  PlayerState,
} from '../../types/game';
import { getBlock } from '../../blocks/BlockRegistry';
import { findRecipe } from '../../blocks/Recipes';
import type { SquishyWorld } from '../../world/WorldGenerator';
import type { SquishyAudio } from '../../audio/SquishyAudio';
import type { CreateEngine } from '../create/CreateEngine';

const TIER_SPEED: Record<MekanismTier, number> = {
  basic: 1,
  advanced: 2.2,
  elite: 3.8,
  ultimate: 6.5,
};

const MACHINE_RECIPE_MAP: Record<string, MachineRecipe['machine']> = {
  metallurgic_infuser: 'infuser',
  enrichment_chamber: 'enrichment',
  mek_crusher: 'mek_crusher',
  energized_smelter: 'smelter',
  osmium_compressor: 'osmium_comp',
  purification_chamber: 'purification',
  injection_chamber: 'injection',
  dissolution_chamber: 'dissolution',
  chemical_washer: 'washer',
  chemical_crystallizer: 'crystallizer',
  electrolytic_separator: 'electrolytic',
  prc_machine: 'prc',
  sps_machine: 'sps',
};

export class MekanismEngine {
  public lasers: LaserBeamFX[] = [];
  public totalFeStored = 0;
  public totalFeCapacity = 0;
  public totalFeGen = 0;
  private tickAccum = 0;
  private minerAccum = 0;

  public upgradeTier(world: SquishyWorld, x: number, y: number): { ok: boolean; nextTier?: MekanismTier } {
    const cell = world.getTile(x, y);
    const def = getBlock(cell.fg);
    if (!def?.mekMachine) return { ok: false };
    if (!cell.meta) cell.meta = {};
    const cur = cell.meta.mekTier ?? 'basic';
    const order: MekanismTier[] = ['basic', 'advanced', 'elite', 'ultimate'];
    const idx = order.indexOf(cur);
    if (idx < 0 || idx >= order.length - 1) return { ok: false };
    const next = order[idx + 1];
    cell.meta.mekTier = next;
    world.impulseSpring(x, y, 1.34, 0.72);
    return { ok: true, nextTier: next };
  }

  public update(
    dt: number,
    world: SquishyWorld,
    player: PlayerState,
    createEngine: CreateEngine,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    // Decay laser beams
    this.lasers = this.lasers.filter((l) => {
      l.life -= dt;
      return l.life > 0;
    });

    this.tickAccum += dt;
    this.minerAccum += dt;
    if (this.tickAccum < 0.25) return;
    const stepDt = this.tickAccum;
    this.tickAccum = 0;

    let netGen = 0;
    let netStored = 0;
    let netCap = 0;

    const consumers: Array<{ x: number; y: number; need: number }> = [];
    const storages: Array<{ x: number; y: number; cap: number }> = [];

    for (const key of world.activeCoords) {
      const [x, y] = key.split(',').map(Number);
      const cell = world.getTile(x, y);
      const def = getBlock(cell.fg);
      if (!def?.mekMachine) continue;

      if (!cell.meta) cell.meta = {};
      const tier = cell.meta.mekTier ?? 'basic';
      const tierMult = TIER_SPEED[tier];
      const cap = Math.round((def.feCap ?? 20000) * (def.id === 'energy_cube' ? tierMult * 2 : 1));
      cell.meta.feCap = cap;
      cell.meta.fe = Math.min(cap, cell.meta.fe ?? 0);

      // Generators
      if (def.feGen) {
        let gen = def.feGen;
        if (def.id === 'heat_generator') {
          const nearMagma =
            world.getTile(x, y + 1).fg === 'magma_gel' ||
            world.getTile(x - 1, y).fg === 'magma_gel' ||
            world.getTile(x + 1, y).fg === 'magma_gel';
          if (nearMagma) gen *= 3;
        } else if (def.id === 'mek_wind_gen') {
          gen = Math.round(gen * Math.max(1, (45 - y) / 14));
        }
        const produced = gen * stepDt * 20;
        cell.meta.fe = Math.min(cap, cell.meta.fe + produced);
        netGen += gen;
      }

      netStored += cell.meta.fe;
      netCap += cap;

      if (def.id === 'energy_cube' || def.id === 'induction_matrix' || def.feGen) {
        storages.push({ x, y, cap });
      }
      if (def.feUse && cell.meta.fe < cap) {
        consumers.push({ x, y, need: cap - cell.meta.fe });
      }

      // Chargepad recharges player Jetpack & MekaSuit when standing on/near it!
      if (def.id === 'chargepad') {
        const dist = Math.hypot(player.x - (x + 0.5), player.y - y);
        if (dist < 1.8 && cell.meta.fe > 20) {
          const charge = Math.min(cell.meta.fe, 800 * stepDt);
          cell.meta.fe -= charge;
          player.jetpackFuel = Math.min(player.jetpackMaxFuel, player.jetpackFuel + charge * 0.25);
          player.energyFe = Math.min(player.energyMaxFe, player.energyFe + charge * 4);
          if (Math.random() < 0.3) {
            particles.push({
              x: player.x + (Math.random() - 0.5) * 0.6,
              y: player.y,
              vx: 0,
              vy: -1.8,
              radius: 0.1,
              color: '#6ef2d6',
              alpha: 0.9,
              life: 0,
              maxLife: 0.4,
              kind: 'spark',
            });
          }
        }
      }

      // Digital Miner laser scanning!
      if (def.id === 'digital_miner' && this.minerAccum >= 1.1 && cell.meta.fe >= 220) {
        const mined = this.runDigitalMiner(x, y, world, audio, particles);
        if (mined) {
          cell.meta.fe -= 220;
          cell.meta.active = true;
        }
      }

      // Processing Mekanism machines (Ore x2..x5, Infuser, Electrolytic, PRC, SPS)
      const recType = MACHINE_RECIPE_MAP[def.id];
      if (recType) {
        this.stepMekMachine(x, y, recType, tierMult, stepDt, world, createEngine, audio, particles);
      }
    }

    if (this.minerAccum >= 1.1) {
      this.minerAccum = 0;
    }

    // Wireless/local grid FE distribution across factory power network
    let availablePool = 0;
    for (const s of storages) {
      const t = world.getTile(s.x, s.y);
      availablePool += Math.max(0, (t.meta?.fe ?? 0) - 50);
    }

    if (availablePool > 0 && consumers.length > 0) {
      let totalNeeded = 0;
      for (const c of consumers) totalNeeded += Math.min(c.need, 2500 * stepDt);
      const ratio = Math.min(1, availablePool / Math.max(1, totalNeeded));
      let pulled = 0;
      for (const c of consumers) {
        const give = Math.min(c.need, 2500 * stepDt) * ratio;
        const ct = world.getTile(c.x, c.y);
        if (ct.meta) {
          ct.meta.fe = (ct.meta.fe ?? 0) + give;
          pulled += give;
        }
      }
      // Deduct proportionally from sources
      for (const s of storages) {
        if (pulled <= 0) break;
        const st = world.getTile(s.x, s.y);
        const avail = Math.max(0, (st.meta?.fe ?? 0) - 50);
        const take = Math.min(avail, pulled);
        if (st.meta) st.meta.fe = (st.meta.fe ?? 0) - take;
        pulled -= take;
      }
    }

    this.totalFeGen = netGen;
    this.totalFeStored = Math.round(netStored);
    this.totalFeCapacity = Math.round(netCap);
  }

  private stepMekMachine(
    x: number,
    y: number,
    recType: MachineRecipe['machine'],
    tierMult: number,
    dt: number,
    world: SquishyWorld,
    createEngine: CreateEngine,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    const cell = world.getTile(x, y);
    const def = getBlock(cell.fg);
    if (!cell.meta || !def) return;
    const inv = cell.meta.inventory ?? {};
    cell.meta.inventory = inv;

    // Electrolytic Separator can pull water directly from adjacent Water Gel or Fluid Tank
    if (recType === 'electrolytic' && (inv['water_gel'] ?? 0) < 2) {
      const nearWater =
        world.getTile(x, y + 1).fg === 'water_gel' ||
        world.getTile(x - 1, y).fg === 'water_gel' ||
        world.getTile(x + 1, y).fg === 'water_gel' ||
        (world.getTile(x - 1, y).meta?.fluidAmt ?? 0) >= 50 ||
        (world.getTile(x + 1, y).meta?.fluidAmt ?? 0) >= 50;
      if (nearWater) {
        inv['water_gel'] = (inv['water_gel'] ?? 0) + 1;
      }
    }

    const inputKey = Object.keys(inv).find((k) => (inv[k] ?? 0) > 0 && findRecipe(recType, k));
    if (!inputKey) {
      cell.meta.active = false;
      cell.meta.progress = 0;
      return;
    }

    const recipe = findRecipe(recType, inputKey)!;
    const feCost = (def.feUse ?? 40) * dt * 10;
    if ((cell.meta.fe ?? 0) < feCost) {
      cell.meta.active = false;
      return;
    }

    cell.meta.fe = (cell.meta.fe ?? 0) - feCost;
    cell.meta.active = true;
    cell.meta.progress = (cell.meta.progress ?? 0) + (dt * tierMult) / recipe.time;

    if (cell.meta.progress >= 1) {
      cell.meta.progress = 0;
      inv[inputKey] -= 1;

      const outDir = cell.rot === 2 ? -1 : 1;
      const outTile = world.getTile(x + outDir, y);

      if (outTile.fg === 'mechanical_belt') {
        for (let i = 0; i < recipe.outputCount; i++) {
          createEngine.spawnBeltItem(recipe.output, x + outDir + 0.5, y + 0.15);
        }
      } else {
        inv[recipe.output] = (inv[recipe.output] ?? 0) + recipe.outputCount;
      }

      if (recipe.secondaryOutput) {
        inv[recipe.secondaryOutput] = (inv[recipe.secondaryOutput] ?? 0) + 1;
      }

      world.impulseSpring(x, y, 1.18, 0.84);
      if (Math.random() < 0.3) audio.playZap();
      particles.push({
        x: x + 0.5,
        y: y + 0.25,
        vx: (Math.random() - 0.5) * 1.4,
        vy: -1.4,
        radius: 0.12,
        color: def.color,
        alpha: 0.9,
        life: 0,
        maxLife: 0.45,
        kind: 'spark',
      });
    }
  }

  private runDigitalMiner(
    mx: number,
    my: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[]
  ): boolean {
    const cell = world.getTile(mx, my);
    if (!cell.meta) cell.meta = {};
    if (!cell.meta.inventory) cell.meta.inventory = {};

    // Scan radius 12 around Digital Miner for Resource Nodes or underground ore veins
    const candidates: Array<{ x: number; y: number; ore: string }> = [];
    for (let dx = -12; dx <= 12; dx++) {
      for (let dy = -3; dy <= 14; dy++) {
        const tx = mx + dx;
        const ty = my + dy;
        const t = world.getTile(tx, ty);
        if (t.meta?.nodeResource) {
          candidates.push({ x: tx, y: ty, ore: t.meta.nodeResource });
        }
      }
    }
    if (candidates.length === 0) return false;
    const pick = candidates[Math.floor(Math.random() * candidates.length)];

    cell.meta.inventory[pick.ore] = (cell.meta.inventory[pick.ore] ?? 0) + 2;
    world.impulseSpring(mx, my, 1.18, 0.85);
    this.lasers.push({
      x1: mx + 0.5,
      y1: my + 0.5,
      x2: pick.x + 0.5,
      y2: pick.y + 0.5,
      color: '#ff8fd6',
      life: 0.45,
    });
    particles.push({
      x: pick.x + 0.5,
      y: pick.y + 0.5,
      vx: (mx - pick.x) * 0.4,
      vy: (my - pick.y) * 0.4,
      radius: 0.16,
      color: '#80e5ff',
      alpha: 0.95,
      life: 0,
      maxLife: 0.45,
      kind: 'ring',
    });
    audio.playZap();
    return true;
  }
}
