import type {
  BeltItem,
  FrogParcel,
  Particle,
  TrainEntity,
} from '../../types/game';
import { getBlock } from '../../blocks/BlockRegistry';
import { findRecipe } from '../../blocks/Recipes';
import type { SquishyWorld } from '../../world/WorldGenerator';
import type { SquishyAudio } from '../../audio/SquishyAudio';

const DIRS = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
];

let uidCounter = 1;
function nextUid(prefix: string): string {
  return `${prefix}_${uidCounter++}`;
}

export class CreateEngine {
  public beltItems: BeltItem[] = [];
  public frogParcels: FrogParcel[] = [];
  public trains: TrainEntity[] = [];
  private networkTimer = 0;
  private fluidTimer = 0;
  private minerTimer = 0;
  private demoFeedTimer = 0;
  private splitterToggle = new Map<string, number>();

  public spawnBeltItem(
    itemId: string,
    x: number,
    y: number,
    isPackage = false,
    packageContents?: Record<string, number>
  ): void {
    if (this.beltItems.length > 90) return;
    this.beltItems.push({
      id: nextUid('bi'),
      itemId,
      x,
      y,
      vx: 0,
      vy: 0,
      bounce: 1,
      squish: 0,
      isPackage,
      packageContents,
    });
  }

  public spawnTrainAt(x: number, y: number): TrainEntity {
    const train: TrainEntity = {
      id: nextUid('trn'),
      x,
      y,
      vx: 0,
      dir: 1,
      color: '#ff96c0',
      cargo: {},
      autoMode: true,
      bounce: 0.4,
    };
    this.trains.push(train);
    return train;
  }

  public update(
    dt: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[],
    onDeliverToHub: (itemId: string, count: number) => void
  ): void {
    this.networkTimer += dt;
    if (this.networkTimer >= 0.35) {
      this.networkTimer = 0;
      this.solveKineticNetworks(world, particles);
    }

    this.fluidTimer += dt;
    if (this.fluidTimer >= 0.22) {
      this.fluidTimer = 0;
      this.stepFluids(world, audio, particles);
    }

    this.minerTimer += dt;
    if (this.minerTimer >= 1.1) {
      this.minerTimer = 0;
      this.stepMinersAndLogistics(world, audio, particles);
    }

    // Keep starter press demo happily fed if starter chest has ingots
    this.demoFeedTimer += dt;
    if (this.demoFeedTimer >= 3.2) {
      this.demoFeedTimer = 0;
      const demoBelt = world.getTile(9, 35);
      if (demoBelt.fg === 'mechanical_belt' && (demoBelt.meta?.rpm ?? 0) > 0) {
        const nearbyCount = this.beltItems.filter((b) => Math.abs(b.x - 10) < 3 && Math.abs(b.y - 35) < 2).length;
        if (nearbyCount < 2) {
          this.spawnBeltItem('iron_ingot', 9.2, 35.15);
        }
      }
    }

    this.stepBeltItems(dt, world, audio, particles, onDeliverToHub);
    this.stepFrogParcels(dt, world, audio, particles);
    this.stepTrains(dt, world, particles);
  }

  private solveKineticNetworks(world: SquishyWorld, particles: Particle[]): void {
    const visited = new Set<string>();
    const activeList = Array.from(world.activeCoords);

    for (const key of activeList) {
      if (visited.has(key)) continue;
      const [sx, sy] = key.split(',').map(Number);
      const cell = world.getTile(sx, sy);
      const def = getBlock(cell.fg);
      if (!def?.kinetic) continue;

      // Flood fill connected kinetic component
      const component: Array<{ x: number; y: number; gearScale: number; dirSign: number }> = [];
      const queue: Array<{ x: number; y: number; gearScale: number; dirSign: number }> = [
        { x: sx, y: sy, gearScale: 1, dirSign: 1 },
      ];
      visited.add(key);

      let totalSuGen = 0;
      let totalSuUse = 0;
      let baseRpm = 0;
      let speedOverride: number | null = null;

      while (queue.length > 0) {
        const cur = queue.shift()!;
        component.push(cur);
        const t = world.getTile(cur.x, cur.y);
        const d = getBlock(t.fg);
        if (!d) continue;

        if (d.id === 'speed_controller' && t.meta?.targetRpm) {
          speedOverride = t.meta.targetRpm;
        }

        // Generators
        if (d.suGen) {
          let gen = d.suGen;
          let rpm = d.baseRpm ?? 16;

          if (d.id === 'water_wheel' || d.id === 'large_water_wheel') {
            const hasWater = DIRS.some(([dx, dy]) => world.getTile(cur.x + dx, cur.y + dy).fg === 'water_gel');
            if (hasWater) {
              gen *= 2;
              rpm *= 2;
            }
          } else if (d.id === 'windmill_bearing') {
            let sails = 0;
            for (let dx = -3; dx <= 3; dx++) {
              for (let dy = -3; dy <= 3; dy++) {
                if (world.getTile(cur.x + dx, cur.y + dy).fg === 'windmill_sail') sails++;
              }
            }
            gen += sails * 256;
            rpm += Math.min(48, sails * 4);
          } else if (d.id === 'steam_engine') {
            const below = world.getTile(cur.x, cur.y + 1).fg;
            const below2 = world.getTile(cur.x, cur.y + 2).fg;
            if (below === 'fluid_boiler' && below2 === 'blaze_burner') {
              gen *= 2;
              rpm = 96;
            } else if (below !== 'fluid_boiler') {
              gen = Math.round(gen * 0.25);
              rpm = 16;
            }
          }

          totalSuGen += gen;
          baseRpm = Math.max(baseRpm, rpm);
        }

        if (d.suUse) {
          totalSuUse += d.suUse * Math.max(1, cur.gearScale);
        }

        // Clutch stops propagation when disengaged
        if (d.id === 'clutch' && t.meta?.clutchOff) continue;

        for (const [dx, dy] of DIRS) {
          const nx = cur.x + dx;
          const ny = cur.y + dy;
          const nk = `${nx},${ny}`;
          if (visited.has(nk)) continue;
          const nt = world.getTile(nx, ny);
          const nd = getBlock(nt.fg);
          if (!nd?.kinetic) continue;

          let nextScale = cur.gearScale;
          let nextDir = cur.dirSign;

          // Cogwheel 2:1 gearing!
          if (d.id === 'large_cog' && nd.id === 'small_cog') {
            nextScale = Math.min(4, cur.gearScale * 2);
            nextDir = -cur.dirSign;
          } else if (d.id === 'small_cog' && nd.id === 'large_cog') {
            nextScale = Math.max(0.25, cur.gearScale * 0.5);
            nextDir = -cur.dirSign;
          } else if (d.id === 'small_cog' && nd.id === 'small_cog') {
            nextDir = -cur.dirSign;
          } else if (d.id === 'gearshift' || nd.id === 'gearshift') {
            nextDir = -cur.dirSign;
          }

          visited.add(nk);
          queue.push({ x: nx, y: ny, gearScale: nextScale, dirSign: nextDir });
        }
      }

      const overstressed = totalSuGen > 0 && totalSuUse > totalSuGen;
      const effectiveBaseRpm = overstressed ? 0 : speedOverride ?? baseRpm;

      for (const node of component) {
        const t = world.getTile(node.x, node.y);
        if (!t.meta) t.meta = {};
        t.meta.rpm = totalSuGen > 0 ? Math.round(effectiveBaseRpm * node.gearScale) : 0;
        t.meta.dir = node.dirSign;
        t.meta.suLoad = Math.round(totalSuUse);
        t.meta.suCap = Math.round(totalSuGen);
        t.meta.overstressed = overstressed;

        if (overstressed && Math.random() < 0.25) {
          particles.push({
            x: node.x + 0.5 + (Math.random() - 0.5) * 0.4,
            y: node.y + 0.2,
            vx: (Math.random() - 0.5) * 0.8,
            vy: -1.4 - Math.random() * 0.8,
            radius: 0.14 + Math.random() * 0.1,
            color: '#ffd1e3',
            alpha: 0.9,
            life: 0,
            maxLife: 0.8,
            kind: 'bubble',
          });
        }
      }
    }
  }

  private stepFluids(world: SquishyWorld, audio: SquishyAudio, particles: Particle[]): void {
    let anyBloop = false;
    for (const key of world.activeCoords) {
      const [x, y] = key.split(',').map(Number);
      const cell = world.getTile(x, y);
      const def = getBlock(cell.fg);
      if (!def) continue;

      if (cell.meta?.bulge && cell.meta.bulge > 0) {
        cell.meta.bulge = Math.max(0, cell.meta.bulge - 0.28);
      }

      // Fluid pump draws adjacent Water/Oil/Tank fluid and pushes into adjacent pipe/tank
      if (def.id === 'fluid_pump' && (cell.meta?.rpm ?? 0) > 0) {
        let sourceFluid: string | null = null;
        for (const [dx, dy] of DIRS) {
          const nb = world.getTile(x + dx, y + dy);
          if (nb.fg === 'water_gel') sourceFluid = 'water';
          else if (nb.fg === 'oil_gel') sourceFluid = 'oil';
          else if ((nb.meta?.fluidAmt ?? 0) > 50 && nb.meta?.fluidType) {
            sourceFluid = nb.meta.fluidType;
          }
        }
        if (sourceFluid) {
          if (!cell.meta) cell.meta = {};
          cell.meta.fluidType = sourceFluid;
          cell.meta.fluidAmt = 200;
          cell.meta.bulge = 1;
          anyBloop = true;
        }
      }

      // Propagate fluids through copper pipes -> tanks -> boilers -> spouts
      if ((def.isFluidPipe || def.isFluidTank) && (cell.meta?.fluidAmt ?? 0) > 20) {
        const fType = cell.meta!.fluidType ?? 'water';
        for (const [dx, dy] of DIRS) {
          const nb = world.getTile(x + dx, y + dy);
          const nd = getBlock(nb.fg);
          if (!nd || (!nd.isFluidPipe && !nd.isFluidTank && nd.id !== 'electrolytic_separator')) continue;
          if (!nb.meta) nb.meta = {};
          const cap = nd.isFluidTank ? 4000 : 300;
          const curAmt = nb.meta.fluidAmt ?? 0;
          if (curAmt < cap - 20 && (curAmt + 30 < (cell.meta!.fluidAmt ?? 0) || nd.isFluidTank)) {
            const transfer = Math.min(80, (cell.meta!.fluidAmt ?? 0) - 10, cap - curAmt);
            if (transfer > 0) {
              nb.meta.fluidType = fType;
              nb.meta.fluidAmt = curAmt + transfer;
              nb.meta.fluidCap = cap;
              nb.meta.bulge = 1;
              if (def.id !== 'fluid_pump') {
                cell.meta!.fluidAmt = (cell.meta!.fluidAmt ?? 0) - transfer;
              }
              if (Math.random() < 0.08) {
                particles.push({
                  x: x + 0.5,
                  y: y + 0.5,
                  vx: dx * 1.2,
                  vy: dy * 1.2,
                  radius: 0.1,
                  color: fType === 'oil' ? '#8c72ad' : '#80e5ff',
                  alpha: 0.8,
                  life: 0,
                  maxLife: 0.35,
                  kind: 'droplet',
                });
              }
            }
          }
        }
      }
    }
    if (anyBloop && Math.random() < 0.25) {
      audio.playBloop(0.95 + Math.random() * 0.25);
    }
  }

  private stepMinersAndLogistics(world: SquishyWorld, audio: SquishyAudio, particles: Particle[]): void {
    const frogports: Array<{ x: number; y: number }> = [];

    for (const key of world.activeCoords) {
      const [x, y] = key.split(',').map(Number);
      const cell = world.getTile(x, y);
      const fg = cell.fg;
      if (!fg) continue;

      if (fg === 'frogport') {
        frogports.push({ x, y });
      }

      // Satisfactory Auto-Miner & Create Mechanical Drill on Resource Nodes!
      if (fg === 'auto_miner' || (fg === 'mechanical_drill' && (cell.meta?.rpm ?? 0) > 0)) {
        const below = world.getTile(x, y + 1);
        const frontDx = cell.rot === 2 ? -1 : 1;
        const front = world.getTile(x + frontDx, y);
        const nodeTile =
          below.fg === 'resource_node' ? below : front.fg === 'resource_node' ? front : null;

        if (nodeTile?.meta?.nodeResource) {
          const purity = nodeTile.meta.nodePurity ?? 'normal';
          const yieldCount = purity === 'pure' ? 2 : purity === 'normal' ? 1 : Math.random() < 0.5 ? 1 : 0;
          if (yieldCount > 0) {
            const res = nodeTile.meta.nodeResource;
            world.impulseSpring(x, y, 1.16, 0.86);
            // Output to adjacent belt or chest, else store in own inventory
            const outDir = cell.rot === 2 ? -1 : 1;
            const outTile = world.getTile(x + outDir, y);
            if (outTile.fg === 'mechanical_belt') {
              this.spawnBeltItem(res, x + outDir + 0.5, y + 0.15);
            } else if (outTile.fg === 'storage_chest' || outTile.fg === 'item_vault') {
              if (!outTile.meta) outTile.meta = {};
              if (!outTile.meta.inventory) outTile.meta.inventory = {};
              outTile.meta.inventory[res] = (outTile.meta.inventory[res] ?? 0) + yieldCount;
            } else {
              if (!cell.meta) cell.meta = {};
              if (!cell.meta.inventory) cell.meta.inventory = {};
              cell.meta.inventory[res] = (cell.meta.inventory[res] ?? 0) + yieldCount;
            }
          }
        }
      }

      // Funnels extract from adjacent Chest / Vault / Auto-Miner onto adjacent Belt
      if (fg === 'funnel') {
        const dir = cell.rot === 2 ? -1 : 1;
        const src = world.getTile(x - dir, y);
        const dst = world.getTile(x + dir, y);
        if (src.meta?.inventory) {
          const firstKey = Object.keys(src.meta.inventory).find((k) => (src.meta!.inventory![k] ?? 0) > 0);
          if (firstKey) {
            if (dst.fg === 'mechanical_belt') {
              src.meta.inventory[firstKey] -= 1;
              this.spawnBeltItem(firstKey, x + dir + 0.5, y + 0.15);
              world.impulseSpring(x, y, 1.18, 0.85);
            }
          }
        }
      }

      // Packager wraps chest items into bouncy package boxes onto adjacent belt
      if (fg === 'packager') {
        for (const [dx, dy] of DIRS) {
          const src = world.getTile(x + dx, y + dy);
          if ((src.fg === 'storage_chest' || src.fg === 'item_vault') && src.meta?.inventory) {
            const firstKey = Object.keys(src.meta.inventory).find((k) => (src.meta!.inventory![k] ?? 0) >= 4);
            if (firstKey) {
              const out = world.getTile(x - dx, y - dy);
              if (out.fg === 'mechanical_belt') {
                src.meta.inventory[firstKey] -= 4;
                this.spawnBeltItem('package_box', x - dx + 0.5, y - dy + 0.15, true, { [firstKey]: 4 });
                world.impulseSpring(x, y, 1.24, 0.8);
                break;
              }
            }
          }
        }
      }

      // Mechanical Arm swings items from nearby belts into nearby machines/chests
      if (fg === 'mechanical_arm' && (cell.meta?.rpm ?? 0) > 0) {
        const nearItem = this.beltItems.find(
          (b) => Math.hypot(b.x - (x + 0.5), b.y - (y + 0.5)) < 2.2
        );
        if (nearItem) {
          for (const [dx, dy] of DIRS) {
            const target = world.getTile(x + dx, y + dy);
            if (target.fg === 'storage_chest' || target.fg === 'item_vault' || target.fg === 'basin') {
              if (!target.meta) target.meta = {};
              if (!target.meta.inventory) target.meta.inventory = {};
              target.meta.inventory[nearItem.itemId] = (target.meta.inventory[nearItem.itemId] ?? 0) + 1;
              this.beltItems = this.beltItems.filter((b) => b.id !== nearItem.id);
              world.impulseSpring(x, y, 1.2, 0.82);
              break;
            }
          }
        }
      }
    }

    // Frogports launch bouncy parcels across the air to another Frogport!
    if (frogports.length >= 2) {
      for (const fp of frogports) {
        const below = world.getTile(fp.x, fp.y + 1);
        const inv = below.meta?.inventory;
        if (!inv) continue;
        const itemId = Object.keys(inv).find((k) => (inv[k] ?? 0) >= 1);
        if (!itemId) continue;
        const target = frogports.find((o) => o.x !== fp.x || o.y !== fp.y);
        if (!target) continue;

        const qty = Math.min(4, inv[itemId]);
        inv[itemId] -= qty;
        this.frogParcels.push({
          id: nextUid('frog'),
          fromX: fp.x + 0.5,
          fromY: fp.y + 0.2,
          toX: target.x + 0.5,
          toY: target.y + 0.2,
          t: 0,
          itemId,
          count: qty,
        });
        world.impulseSpring(fp.x, fp.y, 1.32, 0.72);
        audio.playBoing(1.1);
        particles.push({
          x: fp.x + 0.5,
          y: fp.y + 0.2,
          vx: 0,
          vy: -1.6,
          radius: 0.16,
          color: '#73e6a8',
          alpha: 0.9,
          life: 0,
          maxLife: 0.45,
          kind: 'ring',
        });
        break;
      }
    }
  }

  private stepBeltItems(
    dt: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[],
    onDeliverToHub: (itemId: string, count: number) => void
  ): void {
    const keep: BeltItem[] = [];

    for (const item of this.beltItems) {
      const tx = Math.floor(item.x);
      const ty = Math.floor(item.y);
      const tile = world.getTile(tx, ty);
      const above = world.getTile(tx, ty - 1);

      // Decay bounce
      item.bounce = Math.max(0, item.bounce - dt * 3.8);

      // Check Mechanical Press right above the belt -> Real Squishy Dough Flattening!
      if (above.fg === 'mechanical_press' && (above.meta?.rpm ?? 0) > 0) {
        const rec = findRecipe('press', item.itemId);
        if (rec) {
          const speed = Math.max(0.7, (above.meta!.rpm ?? 16) / 24);
          item.squish = Math.min(1, item.squish + dt * speed * 1.45);
          if (!above.meta) above.meta = {};
          above.meta.pressSquish = item.squish;

          if (item.squish >= 1) {
            item.itemId = rec.output;
            item.squish = 0;
            item.bounce = 1;
            above.meta.pressSquish = 0;
            world.impulseSpring(tx, ty - 1, 1.28, 0.74);
            world.impulseSpring(tx, ty, 1.22, 0.78);
            audio.playSquish(1.15);
            for (let i = 0; i < 6; i++) {
              particles.push({
                x: item.x,
                y: item.y,
                vx: (Math.random() - 0.5) * 3.2,
                vy: -Math.random() * 2.2,
                radius: 0.08 + Math.random() * 0.07,
                color: '#ffe0f0',
                alpha: 0.95,
                life: 0,
                maxLife: 0.45,
                kind: 'gel',
              });
            }
          }
          keep.push(item);
          continue;
        }
      }

      // Check Mixer, Millstone, Crushing Wheel, Saw, Encased Fan adjacent/above
      if (above.fg && (above.meta?.rpm ?? 0) > 0) {
        const machineKind =
          above.fg === 'mechanical_mixer'
            ? 'mixer'
            : above.fg === 'millstone'
              ? 'mill'
              : above.fg === 'crushing_wheel'
                ? 'crush'
                : above.fg === 'mechanical_saw'
                  ? 'saw'
                  : above.fg === 'encased_fan'
                    ? 'fan_smelt'
                    : null;
        if (machineKind) {
          const rec = findRecipe(machineKind, item.itemId);
          if (rec) {
            item.squish = Math.min(1, item.squish + dt * 1.2);
            if (item.squish >= 1) {
              item.itemId = rec.output;
              item.squish = 0;
              item.bounce = 1;
              audio.playSquish(0.95);
              world.impulseSpring(tx, ty - 1, 1.2, 0.82);
              for (let extra = 1; extra < rec.outputCount; extra++) {
                this.spawnBeltItem(rec.output, item.x + 0.18 * extra, item.y);
              }
            }
            keep.push(item);
            continue;
          }
        }
      }

      // Move on belt
      if (tile.fg === 'mechanical_belt') {
        const rpm = Math.max(8, tile.meta?.rpm ?? 16);
        const dir = tile.rot === 2 ? -1 : 1;
        const speed = Math.min(4.2, (rpm / 18) * 1.15);
        const prevTx = Math.floor(item.x);
        item.x += dir * speed * dt;
        item.y = ty + 0.15;
        if (Math.floor(item.x) !== prevTx) {
          item.bounce = 0.85; // Cute squishy bounce at every belt junction!
        }

        // Check destination tile ahead
        const nextX = Math.floor(item.x + dir * 0.45);
        const nextTile = world.getTile(nextX, ty);

        // Auto-deliver to HUB or Space Elevator!
        if (nextTile.fg === 'hub_terminal' || nextTile.fg === 'space_elevator') {
          if (item.isPackage && item.packageContents) {
            for (const [k, v] of Object.entries(item.packageContents)) {
              onDeliverToHub(k, v);
            }
          } else {
            onDeliverToHub(item.itemId, 1);
          }
          world.impulseSpring(nextX, ty, 1.26, 0.76);
          audio.playCrystalChime(false);
          continue;
        }

        // Insert into Chest / Item Vault / Mekanism machine / Basin / Inscriber
        const nextDef = getBlock(nextTile.fg);
        if (
          nextTile.fg === 'storage_chest' ||
          nextTile.fg === 'item_vault' ||
          nextTile.fg === 'basin' ||
          nextTile.fg === 'inscriber' ||
          nextDef?.mekMachine
        ) {
          if (!nextTile.meta) nextTile.meta = {};
          if (!nextTile.meta.inventory) nextTile.meta.inventory = {};
          if (item.isPackage && item.packageContents) {
            for (const [k, v] of Object.entries(item.packageContents)) {
              nextTile.meta.inventory[k] = (nextTile.meta.inventory[k] ?? 0) + v;
            }
          } else {
            nextTile.meta.inventory[item.itemId] = (nextTile.meta.inventory[item.itemId] ?? 0) + 1;
          }
          world.impulseSpring(nextX, ty, 1.16, 0.86);
          continue;
        }

        // Splitter alternates output direction
        if (nextTile.fg === 'belt_splitter') {
          const sk = `${nextX},${ty}`;
          const toggle = (this.splitterToggle.get(sk) ?? 0) + 1;
          this.splitterToggle.set(sk, toggle);
          item.x = nextX + (toggle % 2 === 0 ? 1.15 : -0.15);
          item.bounce = 1;
        }

        keep.push(item);
      } else {
        // Gentle gravity settle if off belt
        if (!world.isSolidAt(tx, Math.floor(item.y + 0.4))) {
          item.y += dt * 4;
        }
        keep.push(item);
      }
    }

    this.beltItems = keep;
  }

  private stepFrogParcels(
    dt: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    const keep: FrogParcel[] = [];
    for (const p of this.frogParcels) {
      p.t += dt * 0.95;
      if (p.t >= 1) {
        const tx = Math.floor(p.toX);
        const ty = Math.floor(p.toY);
        const below = world.getTile(tx, ty + 1);
        if (!below.meta) below.meta = {};
        if (!below.meta.inventory) below.meta.inventory = {};
        below.meta.inventory[p.itemId] = (below.meta.inventory[p.itemId] ?? 0) + p.count;
        world.impulseSpring(tx, ty, 1.3, 0.74);
        audio.playPop(1.25);
        particles.push({
          x: p.toX,
          y: p.toY,
          vx: 0,
          vy: -1,
          radius: 0.2,
          color: '#ff99c8',
          alpha: 0.9,
          life: 0,
          maxLife: 0.4,
          kind: 'ring',
        });
      } else {
        keep.push(p);
      }
    }
    this.frogParcels = keep;
  }

  private stepTrains(dt: number, world: SquishyWorld, particles: Particle[]): void {
    for (const tr of this.trains) {
      tr.bounce = Math.sin(performance.now() * 0.01) * 0.05;
      const aheadX = Math.floor(tr.x + tr.dir * 0.8);
      const trackY = Math.floor(tr.y);
      const hasTrackAhead =
        world.getTile(aheadX, trackY).fg === 'train_track' ||
        world.getTile(aheadX, trackY).fg === 'train_station';

      if (tr.autoMode) {
        if (hasTrackAhead) {
          tr.vx = tr.dir * 4.6;
        } else {
          tr.dir *= -1;
          tr.vx = 0;
        }
      }

      tr.x += tr.vx * dt;
      tr.vx *= 0.96;

      if (Math.abs(tr.vx) > 0.8 && Math.random() < 0.18) {
        particles.push({
          x: tr.x - tr.dir * 0.6,
          y: tr.y - 0.55,
          vx: -tr.dir * 0.6,
          vy: -1.1,
          radius: 0.14,
          color: '#fff2fa',
          alpha: 0.75,
          life: 0,
          maxLife: 0.55,
          kind: 'bubble',
        });
      }
    }
  }
}
