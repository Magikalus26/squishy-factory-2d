import type {
  AbsorbingDrop,
  AutocraftJob,
  Particle,
  SpatialSnapshot,
  StorageNetworkSummary,
} from '../../types/game';
import {
  getBlock,
  getDiskFluidCapacity,
  getDiskItemCapacity,
} from '../../blocks/BlockRegistry';
import { findRecipe } from '../../blocks/Recipes';
import type { SquishyWorld } from '../../world/WorldGenerator';
import type { SquishyAudio } from '../../audio/SquishyAudio';
import type { CreateEngine } from '../create/CreateEngine';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

let dropUid = 1;

export class StorageEngine {
  public summary: StorageNetworkSummary = {
    online: false,
    controllerCount: 0,
    usedChannels: 0,
    maxChannels: 0,
    channelsMode: false,
    overloaded: false,
    usedItems: 0,
    capacityItems: 0,
    usedFluids: 0,
    capacityFluids: 0,
    items: {},
    fluids: {},
    patterns: [],
    wirelessAvailable: false,
    quantumLinked: false,
    nodeCoords: [],
    cableCoords: [],
  };

  public absorbingDrops: AbsorbingDrop[] = [];
  public encodedPatterns: string[] = [
    'iron_plate',
    'copper_plate',
    'andesite_alloy',
    'brass_ingot',
    'basic_circuit',
    'logic_processor',
    'storage_1k',
  ];
  public jobs: AutocraftJob[] = [];
  public spatialCells: Record<string, SpatialSnapshot> = {};

  private scanTimer = 0;
  private ioTimer = 0;

  // Backed storage pool for all ME Drives / RS Disk Drives in the unified network
  private driveNodes: Array<{ x: number; y: number }> = [];
  private externalNodes: Array<{ x: number; y: number }> = [];
  private crafterSpeedBonus = 1;

  public encodePattern(outputId: string): boolean {
    if (!this.encodedPatterns.includes(outputId)) {
      this.encodedPatterns.push(outputId);
      return true;
    }
    return false;
  }

  public insertItem(itemId: string, count: number, world: SquishyWorld): number {
    if (count <= 0) return 0;
    const free = Math.max(0, this.summary.capacityItems - this.summary.usedItems);
    const toStore = Math.min(count, free);
    if (toStore <= 0) return 0;

    // Store in first ME/RS Drive or External Storage chest
    for (const d of this.driveNodes) {
      const cell = world.getTile(d.x, d.y);
      if (!cell.meta) cell.meta = {};
      if (!cell.meta.inventory) cell.meta.inventory = {};
      cell.meta.inventory[itemId] = (cell.meta.inventory[itemId] ?? 0) + toStore;
      this.summary.items[itemId] = (this.summary.items[itemId] ?? 0) + toStore;
      this.summary.usedItems += toStore;
      return toStore;
    }
    for (const ext of this.externalNodes) {
      const cell = world.getTile(ext.x, ext.y);
      if (!cell.meta) cell.meta = {};
      if (!cell.meta.inventory) cell.meta.inventory = {};
      cell.meta.inventory[itemId] = (cell.meta.inventory[itemId] ?? 0) + toStore;
      this.summary.items[itemId] = (this.summary.items[itemId] ?? 0) + toStore;
      this.summary.usedItems += toStore;
      return toStore;
    }
    return 0;
  }

  public extractItem(itemId: string, count: number, world: SquishyWorld): number {
    if (count <= 0) return 0;
    let remaining = count;
    const sources = [...this.driveNodes, ...this.externalNodes];
    for (const n of sources) {
      if (remaining <= 0) break;
      const cell = world.getTile(n.x, n.y);
      const inv = cell.meta?.inventory;
      if (!inv || !inv[itemId]) continue;
      const take = Math.min(remaining, inv[itemId]);
      inv[itemId] -= take;
      if (inv[itemId] <= 0) delete inv[itemId];
      remaining -= take;
    }
    const extracted = count - remaining;
    if (extracted > 0) {
      this.summary.items[itemId] = Math.max(0, (this.summary.items[itemId] ?? 0) - extracted);
      this.summary.usedItems = Math.max(0, this.summary.usedItems - extracted);
    }
    return extracted;
  }

  public requestAutocraft(
    outputId: string,
    qty: number,
    world: SquishyWorld,
    audio: SquishyAudio
  ): { ok: boolean; message: string } {
    const def = getBlock(outputId);
    if (!def?.craftRecipe || def.craftRecipe.length === 0) {
      return { ok: false, message: 'Aucune recette encodable pour cet objet.' };
    }
    if (!this.summary.online) {
      return { ok: false, message: 'Place un ME Controller ou RS Controller pour activer le réseau !' };
    }
    // Check ingredients in network
    for (const ing of def.craftRecipe) {
      const have = this.summary.items[ing.id] ?? 0;
      if (have < ing.count * qty) {
        const ingName = getBlock(ing.id)?.name ?? ing.id;
        return {
          ok: false,
          message: `Manque ${ing.count * qty - have}× ${ingName} dans le réseau.`,
        };
      }
    }
    // Consume ingredients & enqueue autocraft job
    for (const ing of def.craftRecipe) {
      this.extractItem(ing.id, ing.count * qty, world);
    }
    this.jobs.push({
      id: `job_${dropUid++}`,
      outputId,
      remaining: qty * (def.craftOutputCount ?? 1),
      progress: 0,
      crafterX: this.summary.nodeCoords[0]?.x ?? 0,
      crafterY: this.summary.nodeCoords[0]?.y ?? 35,
    });
    audio.playCrystalChime(false);
    return { ok: true, message: `Autocraft lancé : ${qty}× ${def.name}` };
  }

  /** Spatial Storage: Captures rectangular factory region bounded by Spatial Pylons into a Spatial Cell! */
  public captureSpatial(
    ioX: number,
    ioY: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[]
  ): { ok: boolean; message: string; cellKey?: string } {
    // Find nearby Spatial Pylons within 16 tiles
    const pylons: Array<{ x: number; y: number }> = [];
    for (let dx = -16; dx <= 16; dx++) {
      for (let dy = -12; dy <= 12; dy++) {
        if (world.getTile(ioX + dx, ioY + dy).fg === 'spatial_pylon') {
          pylons.push({ x: ioX + dx, y: ioY + dy });
        }
      }
    }

    let minX = ioX + 1;
    let maxX = ioX + 6;
    let minY = ioY - 4;
    let maxY = ioY;
    if (pylons.length >= 2) {
      minX = Math.min(...pylons.map((p) => p.x)) + 1;
      maxX = Math.max(...pylons.map((p) => p.x)) - 1;
      minY = Math.min(...pylons.map((p) => p.y));
      maxY = Math.max(...pylons.map((p) => p.y));
      if (maxX < minX) {
        minX = ioX + 1;
        maxX = ioX + 6;
      }
    }

    const cells: SpatialSnapshot['cells'] = [];
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const c = world.getTile(x, y);
        if (!c.fg || c.fg === 'spatial_io_port' || c.fg === 'spatial_pylon' || c.fg === 'resource_node') {
          continue;
        }
        cells.push({
          rx: x - minX,
          ry: y - minY,
          cell: JSON.parse(JSON.stringify(c)),
        });
        world.setFg(x, y, null);
        particles.push({
          x: x + 0.5,
          y: y + 0.5,
          vx: (ioX - x) * 0.6,
          vy: (ioY - y) * 0.6,
          radius: 0.16,
          color: '#c09eff',
          alpha: 0.95,
          life: 0,
          maxLife: 0.55,
          kind: 'ring',
        });
      }
    }

    if (cells.length === 0) {
      return { ok: false, message: 'Aucun bloc d’usine trouvé dans la zone des Pylônes Spatiaux !' };
    }

    const key = `cell_${Object.keys(this.spatialCells).length + 1}`;
    this.spatialCells[key] = {
      width: maxX - minX + 1,
      height: maxY - minY + 1,
      cells,
      name: `Usine Spatiale #${Object.keys(this.spatialCells).length + 1} (${cells.length} blocs)`,
    };
    audio.playCrystalChime(true);
    return {
      ok: true,
      message: `${cells.length} blocs capturés dans la Cellule Spatiale !`,
      cellKey: key,
    };
  }

  public deploySpatial(
    ioX: number,
    ioY: number,
    cellKey: string,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[]
  ): { ok: boolean; message: string } {
    const snap = this.spatialCells[cellKey];
    if (!snap) return { ok: false, message: 'Cellule Spatiale vide.' };

    const startX = ioX + 2;
    const startY = ioY - snap.height + 1;
    for (const item of snap.cells) {
      const wx = startX + item.rx;
      const wy = startY + item.ry;
      world.setTile(wx, wy, JSON.parse(JSON.stringify(item.cell)), true);
      world.impulseSpring(wx, wy, 1.32, 0.72);
      particles.push({
        x: wx + 0.5,
        y: wy + 0.5,
        vx: (Math.random() - 0.5) * 2,
        vy: -1.6,
        radius: 0.14,
        color: '#82f5ff',
        alpha: 0.95,
        life: 0,
        maxLife: 0.5,
        kind: 'spark',
      });
    }
    delete this.spatialCells[cellKey];
    audio.playCrystalChime(true);
    return { ok: true, message: `Usine redéployée (${snap.cells.length} blocs) !` };
  }

  public update(
    dt: number,
    world: SquishyWorld,
    ae2ChannelsMode: boolean,
    createEngine: CreateEngine,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    // Animate elastic absorbing droplets
    this.absorbingDrops = this.absorbingDrops.filter((d) => {
      d.t += dt * 3.2;
      return d.t < 1;
    });

    // Step Autocrafting Jobs
    if (this.jobs.length > 0 && this.summary.online) {
      const nextJobs: AutocraftJob[] = [];
      for (const job of this.jobs) {
        job.progress += dt * (0.9 * this.crafterSpeedBonus);
        if (job.progress >= 1) {
          job.progress = 0;
          this.insertItem(job.outputId, 1, world);
          job.remaining -= 1;
          if (job.remaining > 0) {
            nextJobs.push(job);
          } else {
            audio.playCrystalChime(false);
          }
        } else {
          nextJobs.push(job);
        }
      }
      this.jobs = nextJobs;
    }

    this.scanTimer += dt;
    if (this.scanTimer >= 0.45) {
      this.scanTimer = 0;
      this.scanNetwork(world, ae2ChannelsMode);
    }

    this.ioTimer += dt;
    if (this.ioTimer >= 0.75) {
      this.ioTimer = 0;
      this.stepAutomationNodes(world, createEngine, audio, particles);
    }
  }

  private scanNetwork(world: SquishyWorld, channelsMode: boolean): void {
    let controllerCount = 0;
    let hasRsController = false;
    let usedChannels = 0;
    let maxChannels = 0;
    let capacityItems = 0;
    let capacityFluids = 0;
    let usedItems = 0;
    let usedFluids = 0;
    let wirelessAvailable = false;
    let quantumCount = 0;
    let crafterSpeed = 1;

    const items: Record<string, number> = {};
    const fluids: Record<string, number> = {};
    const drives: Array<{ x: number; y: number }> = [];
    const externals: Array<{ x: number; y: number }> = [];
    const nodeCoords: Array<{ x: number; y: number }> = [];
    const cableCoords: Array<{ x: number; y: number }> = [];

    for (const key of world.activeCoords) {
      const [x, y] = key.split(',').map(Number);
      const cell = world.getTile(x, y);
      const def = getBlock(cell.fg);
      if (!def?.storageNet) continue;

      nodeCoords.push({ x, y });
      if (def.shape === 'cable') {
        cableCoords.push({ x, y });
      }

      if (def.id === 'me_controller') {
        controllerCount++;
        maxChannels += 32;
      } else if (def.id === 'rs_controller') {
        controllerCount++;
        hasRsController = true;
        maxChannels += 999;
      } else if (def.id === 'dense_cable') {
        maxChannels = Math.max(maxChannels, 32);
      } else if (def.id === 'fluix_cable' || def.id === 'smart_cable') {
        maxChannels = Math.max(maxChannels, 8);
      }

      if (def.channelCost) {
        usedChannels += def.channelCost;
      }

      if (def.id === 'me_wireless_ap' || def.id === 'rs_wireless_tx') {
        wirelessAvailable = true;
      }
      if (def.id === 'quantum_bridge') {
        quantumCount++;
      }
      if (def.id === 'crafting_cpu') crafterSpeed += 1.5;
      if (def.id === 'molecular_assembler') crafterSpeed += 1.2;
      if (def.id === 'rs_crafter_iron') crafterSpeed += 2;
      if (def.id === 'rs_crafter_gold') crafterSpeed += 4;
      if (def.id === 'rs_crafter_diamond') crafterSpeed += 8;
      if (def.id === 'rs_crafter_netherite') crafterSpeed += 16;

      // Drives (auto-provision 1x 4k starter cell if empty so placing a Drive works immediately!)
      if (def.id === 'me_drive' || def.id === 'rs_disk_drive') {
        if (!cell.meta) cell.meta = {};
        if (!cell.meta.disks || cell.meta.disks.length === 0) {
          cell.meta.disks = ['storage_4k', 'fluid_cell_64k'];
        }
        drives.push({ x, y });
        for (const dId of cell.meta.disks) {
          capacityItems += getDiskItemCapacity(dId);
          capacityFluids += getDiskFluidCapacity(dId);
        }
        if (cell.meta.inventory) {
          for (const [k, v] of Object.entries(cell.meta.inventory)) {
            if (v > 0) {
              items[k] = (items[k] ?? 0) + v;
              usedItems += v;
            }
          }
        }
      }

      // Storage Bus / External Storage indexes adjacent Chests & Item Vaults!
      if (def.id === 'me_storage_bus' || def.id === 'rs_external_storage') {
        for (const [dx, dy] of DIRS) {
          const nb = world.getTile(x + dx, y + dy);
          if (nb.fg === 'storage_chest' || nb.fg === 'item_vault') {
            externals.push({ x: x + dx, y: y + dy });
            capacityItems += nb.fg === 'item_vault' ? 16384 : 2048;
            if (nb.meta?.inventory) {
              for (const [k, v] of Object.entries(nb.meta.inventory)) {
                if (v > 0) {
                  items[k] = (items[k] ?? 0) + v;
                  usedItems += v;
                }
              }
            }
          } else if (nb.fg === 'fluid_tank' || nb.fg === 'gas_tank') {
            capacityFluids += 4000;
            if (nb.meta?.fluidType && nb.meta.fluidAmt) {
              fluids[nb.meta.fluidType] = (fluids[nb.meta.fluidType] ?? 0) + Math.round(nb.meta.fluidAmt);
              usedFluids += Math.round(nb.meta.fluidAmt);
            }
          }
        }
      }
    }

    const effectiveChannelsMode = channelsMode && !hasRsController;
    const overloaded = effectiveChannelsMode && maxChannels > 0 && usedChannels > maxChannels;

    this.driveNodes = drives;
    this.externalNodes = externals;
    this.crafterSpeedBonus = crafterSpeed;

    this.summary = {
      online: controllerCount > 0 && !overloaded,
      controllerCount,
      usedChannels,
      maxChannels: maxChannels || 8,
      channelsMode: effectiveChannelsMode,
      overloaded,
      usedItems,
      capacityItems,
      usedFluids,
      capacityFluids,
      items,
      fluids,
      patterns: this.encodedPatterns,
      wirelessAvailable: wirelessAvailable || quantumCount >= 2,
      quantumLinked: quantumCount >= 2,
      nodeCoords,
      cableCoords,
    };
  }

  private stepAutomationNodes(
    world: SquishyWorld,
    createEngine: CreateEngine,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    for (const key of world.activeCoords) {
      const [x, y] = key.split(',').map(Number);
      const cell = world.getTile(x, y);
      const fg = cell.fg;
      if (!fg) continue;

      // Crystal Growth Accelerator grows Certus Quartz steadily
      if (fg === 'crystal_accelerator') {
        if (!cell.meta) cell.meta = {};
        if (!cell.meta.inventory) cell.meta.inventory = {};
        cell.meta.progress = (cell.meta.progress ?? 0) + 0.25;
        if (cell.meta.progress >= 1) {
          cell.meta.progress = 0;
          if (this.summary.online && this.insertItem('certus_quartz', 1, world) > 0) {
            this.spawnDrop(x + 0.5, y + 0.2, x + 0.5, y + 0.5, '#8ce3ff', 'certus_quartz');
          } else {
            cell.meta.inventory['certus_quartz'] = (cell.meta.inventory['certus_quartz'] ?? 0) + 1;
          }
          world.impulseSpring(x, y, 1.15, 0.86);
        }
      }

      // Inscriber processes AE2 processors automatically
      if (fg === 'inscriber' && cell.meta?.inventory) {
        const inv = cell.meta.inventory;
        const inputKey = Object.keys(inv).find((k) => (inv[k] ?? 0) > 0 && findRecipe('inscriber', k));
        if (inputKey) {
          const rec = findRecipe('inscriber', inputKey)!;
          cell.meta.progress = (cell.meta.progress ?? 0) + 0.5;
          if (cell.meta.progress >= 1) {
            cell.meta.progress = 0;
            inv[inputKey] -= 1;
            inv[rec.output] = (inv[rec.output] ?? 0) + rec.outputCount;
            world.impulseSpring(x, y, 1.24, 0.78);
            audio.playSquish(0.85);
          }
        }
      }

      if (!this.summary.online) continue;

      // Import Bus / RS Importer / Annihilation Plane -> Sucks items in liquid droplet stretch!
      if (fg === 'me_import_bus' || fg === 'rs_importer' || fg === 'annihilation_plane') {
        // Check nearby belt items first
        const nearBelt = createEngine.beltItems.find(
          (b) => Math.hypot(b.x - (x + 0.5), b.y - (y + 0.5)) < 1.7
        );
        if (nearBelt) {
          const stored = this.insertItem(nearBelt.itemId, 1, world);
          if (stored > 0) {
            const def = getBlock(nearBelt.itemId);
            this.spawnDrop(nearBelt.x, nearBelt.y, x + 0.5, y + 0.5, def?.color ?? '#8ce3ff', nearBelt.itemId);
            createEngine.beltItems = createEngine.beltItems.filter((b) => b.id !== nearBelt.id);
            audio.playSuck();
            world.impulseSpring(x, y, 1.22, 0.8);
          }
        } else {
          // Suck from adjacent chest/vault/machine
          for (const [dx, dy] of DIRS) {
            const nb = world.getTile(x + dx, y + dy);
            if (!nb.meta?.inventory) continue;
            const k = Object.keys(nb.meta.inventory).find((id) => (nb.meta!.inventory![id] ?? 0) > 0);
            if (k) {
              const stored = this.insertItem(k, Math.min(4, nb.meta.inventory[k]), world);
              if (stored > 0) {
                nb.meta.inventory[k] -= stored;
                const def = getBlock(k);
                this.spawnDrop(x + dx + 0.5, y + dy + 0.5, x + 0.5, y + 0.5, def?.color ?? '#c299ff', k);
                audio.playSuck();
                break;
              }
            }
          }
        }
      }

      // Export Bus / RS Exporter -> Pushes filtered item onto adjacent belt / machine / HUB
      if ((fg === 'me_export_bus' || fg === 'rs_exporter') && cell.meta?.filterItem) {
        const filterId = cell.meta.filterItem;
        if ((this.summary.items[filterId] ?? 0) > 0) {
          for (const [dx, dy] of DIRS) {
            const nb = world.getTile(x + dx, y + dy);
            if (nb.fg === 'mechanical_belt') {
              if (this.extractItem(filterId, 1, world) > 0) {
                createEngine.spawnBeltItem(filterId, x + dx + 0.5, y + dy + 0.15);
                world.impulseSpring(x, y, 1.18, 0.84);
                break;
              }
            } else if (nb.fg === 'storage_chest' || nb.fg === 'item_vault' || getBlock(nb.fg)?.mekMachine) {
              if (this.extractItem(filterId, 1, world) > 0) {
                if (!nb.meta) nb.meta = {};
                if (!nb.meta.inventory) nb.meta.inventory = {};
                nb.meta.inventory[filterId] = (nb.meta.inventory[filterId] ?? 0) + 1;
                break;
              }
            }
          }
        }
      }

      // Formation Plane / RS Constructor -> Places filtered block in front if empty
      if ((fg === 'formation_plane' || fg === 'rs_constructor') && cell.meta?.filterItem) {
        const fDef = getBlock(cell.meta.filterItem);
        const dirX = cell.rot === 2 ? -1 : 1;
        const target = world.getTile(x + dirX, y);
        if (fDef?.placeable && !target.fg && this.extractItem(fDef.id, 1, world) > 0) {
          world.setFg(x + dirX, y, fDef.id, 0);
          world.impulseSpring(x + dirX, y, 1.28, 0.74);
          particles.push({
            x: x + dirX + 0.5,
            y: y + 0.5,
            vx: 0,
            vy: -1,
            radius: 0.16,
            color: '#80e5ff',
            alpha: 0.9,
            life: 0,
            maxLife: 0.4,
            kind: 'ring',
          });
        }
      }
    }
  }

  private spawnDrop(x: number, y: number, tx: number, ty: number, color: string, itemId: string): void {
    this.absorbingDrops.push({
      id: `drp_${dropUid++}`,
      x,
      y,
      tx,
      ty,
      t: 0,
      color,
      itemId,
    });
  }
}
