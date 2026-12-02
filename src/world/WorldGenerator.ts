import type { BiomeId, ResourcePurity, SpringState, TileCell, TileMeta } from '../types/game';
import { getBlock } from '../blocks/BlockRegistry';

export const WORLD_HEIGHT = 72;
export const SURFACE_BASE_Y = 36;
export const CHUNK_WIDTH = 32;

export interface BiomePalette {
  id: BiomeId;
  name: string;
  skyTop: string;
  skyBottom: string;
  hillFar: string;
  hillNear: string;
  groundBlock: string;
  subBlock: string;
  accentColor: string;
  primaryOres: string[];
}

export const BIOMES: Record<BiomeId, BiomePalette> = {
  marshmallow_meadow: {
    id: 'marshmallow_meadow',
    name: 'Prairie Guimauve',
    skyTop: '#ffd9ec',
    skyBottom: '#fff7e8',
    hillFar: '#f5b8d9',
    hillNear: '#b9f0d8',
    groundBlock: 'marshmallow_grass',
    subBlock: 'caramel_stone',
    accentColor: '#ff9ec7',
    primaryOres: ['iron_ore', 'copper_ore', 'limestone'],
  },
  caramel_canyon: {
    id: 'caramel_canyon',
    name: 'Canyon Caramel',
    skyTop: '#ffcaa6',
    skyBottom: '#fff3d6',
    hillFar: '#f0a67a',
    hillNear: '#f7c899',
    groundBlock: 'caramel_stone',
    subBlock: 'caramel_stone',
    accentColor: '#ffb673',
    primaryOres: ['copper_ore', 'zinc_ore', 'tin_ore', 'limestone'],
  },
  mint_forest: {
    id: 'mint_forest',
    name: 'Forêt Menthe',
    skyTop: '#b8f2e6',
    skyBottom: '#effdf9',
    hillFar: '#8fdcc9',
    hillNear: '#6fd1b8',
    groundBlock: 'marshmallow_grass',
    subBlock: 'caramel_stone',
    accentColor: '#5de0b8',
    primaryOres: ['iron_ore', 'osmium_ore', 'tin_ore', 'limestone'],
  },
  crystal_mountains: {
    id: 'crystal_mountains',
    name: 'Montagnes Cristallines',
    skyTop: '#cbb8ff',
    skyBottom: '#eaf7ff',
    hillFar: '#b5a3f5',
    hillNear: '#9ec8ff',
    groundBlock: 'crystal_stone',
    subBlock: 'crystal_stone',
    accentColor: '#b392ff',
    primaryOres: ['certus_quartz', 'fluorite', 'osmium_ore', 'zinc_ore'],
  },
  bubble_swamp: {
    id: 'bubble_swamp',
    name: 'Marais Bulles',
    skyTop: '#d7f7a6',
    skyBottom: '#f2e8ff',
    hillFar: '#b5e68c',
    hillNear: '#9ce0a0',
    groundBlock: 'bubble_moss',
    subBlock: 'caramel_stone',
    accentColor: '#a3e67e',
    primaryOres: ['fluorite', 'zinc_ore', 'iron_ore', 'copper_ore'],
  },
  magma_gel_crater: {
    id: 'magma_gel_crater',
    name: 'Cratère Magma Gel',
    skyTop: '#ff94a8',
    skyBottom: '#ffe3b3',
    hillFar: '#eb758c',
    hillNear: '#ff9682',
    groundBlock: 'magma_gel',
    subBlock: 'magma_gel',
    accentColor: '#ff7788',
    primaryOres: ['uranium_ore', 'osmium_ore', 'fluorite', 'copper_ore'],
  },
};

const BIOME_ORDER: BiomeId[] = [
  'marshmallow_meadow',
  'caramel_canyon',
  'mint_forest',
  'crystal_mountains',
  'bubble_swamp',
  'magma_gel_crater',
];

function hash1D(n: number, seed: number): number {
  let x = (n * 374761393 + seed * 668265263) | 0;
  x = ((x ^ (x >> 13)) * 1274126177) | 0;
  return ((x ^ (x >> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, seed: number, scale: number): number {
  const sx = x / scale;
  const i = Math.floor(sx);
  const f = sx - i;
  const u = f * f * (3 - 2 * f);
  return hash1D(i, seed) * (1 - u) + hash1D(i + 1, seed) * u;
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
}

export class SquishyWorld {
  public seed: number;
  private chunks = new Map<number, TileCell[][]>(); // chunkX -> [lx][y]
  private modified = new Map<string, TileCell>();
  private springs = new Map<string, SpringState>();
  public activeCoords = new Set<string>();

  constructor(seed = 202604) {
    this.seed = seed;
    this.ensureChunk(-1);
    this.ensureChunk(0);
    this.ensureChunk(1);
    this.stampStarterSanctuary();
  }

  public getBiomeAt(wx: number): BiomePalette {
    // Keep starter zone (-28..28) in Prairie Guimauve for friendly launch
    if (wx >= -28 && wx <= 28) {
      return BIOMES.marshmallow_meadow;
    }
    const region = Math.floor((wx + 28) / 56);
    const idx = ((region % BIOME_ORDER.length) + BIOME_ORDER.length) % BIOME_ORDER.length;
    return BIOMES[BIOME_ORDER[idx]];
  }

  public getSurfaceY(wx: number): number {
    // Flat cozy starter valley around spawn
    if (wx >= -18 && wx <= 22) {
      return SURFACE_BASE_Y;
    }
    const biome = this.getBiomeAt(wx);
    const n1 = smoothNoise(wx, this.seed, 22);
    const n2 = smoothNoise(wx, this.seed + 77, 8);
    let amp = 6;
    if (biome.id === 'crystal_mountains') amp = 12;
    else if (biome.id === 'caramel_canyon') amp = 9;
    else if (biome.id === 'bubble_swamp') amp = 3;

    let h = SURFACE_BASE_Y + Math.round((n1 - 0.5) * amp + (n2 - 0.5) * 3);
    // Smooth blend near starter plateau edges
    const distStart = wx < -18 ? -18 - wx : wx > 22 ? wx - 22 : 0;
    if (distStart < 8) {
      const t = distStart / 8;
      h = Math.round(SURFACE_BASE_Y * (1 - t) + h * t);
    }
    return Math.max(16, Math.min(WORLD_HEIGHT - 16, h));
  }

  private ensureChunk(cx: number): TileCell[][] {
    const existing = this.chunks.get(cx);
    if (existing) return existing;

    const cols: TileCell[][] = new Array(CHUNK_WIDTH);
    for (let lx = 0; lx < CHUNK_WIDTH; lx++) {
      const wx = cx * CHUNK_WIDTH + lx;
      const biome = this.getBiomeAt(wx);
      const surfY = this.getSurfaceY(wx);
      const col: TileCell[] = new Array(WORLD_HEIGHT);

      for (let y = 0; y < WORLD_HEIGHT; y++) {
        let fg: string | null = null;
        let bg: string | null = null;
        let meta: TileMeta | undefined;

        if (y === surfY) {
          fg = biome.groundBlock;
          bg = biome.subBlock;
        } else if (y > surfY) {
          fg = y < surfY + 4 ? biome.groundBlock : biome.subBlock;
          bg = biome.subBlock;

          // Underground gel pockets / small caves
          const cave = hash1D(wx * 31 + y * 17, this.seed + 999);
          if (y > surfY + 6 && y < WORLD_HEIGHT - 4 && cave > 0.91) {
            fg = null;
          }
          // Underground ore veins
          if (fg && y > surfY + 3 && hash1D(wx * 19 + y * 53, this.seed + 303) > 0.92) {
            const oreList = biome.primaryOres;
            const ore = oreList[Math.floor(hash1D(wx + y * 7, this.seed + 44) * oreList.length)];
            meta = { nodeResource: ore, nodePurity: 'normal' };
          }
        }

        // Shallow water / oil pools in swamp, mint forest, magma crater
        if (
          y === surfY &&
          (biome.id === 'bubble_swamp' || biome.id === 'mint_forest' || biome.id === 'magma_gel_crater') &&
          hash1D(Math.floor(wx / 4), this.seed + 512) > 0.72
        ) {
          fg = biome.id === 'bubble_swamp' || biome.id === 'magma_gel_crater' ? 'oil_gel' : 'water_gel';
        }

        col[y] = { fg, bg, rot: 0, meta };
      }

      // Surface Mint Trees in Meadow / Mint Forest
      if (
        (biome.id === 'marshmallow_meadow' || biome.id === 'mint_forest') &&
        Math.abs(wx) > 16 &&
        hash1D(wx, this.seed + 88) > 0.88 &&
        col[surfY].fg === biome.groundBlock
      ) {
        const treeH = 3 + Math.floor(hash1D(wx, this.seed + 89) * 3);
        for (let ty = 1; ty <= treeH; ty++) {
          if (surfY - ty >= 2) {
            col[surfY - ty] = { fg: 'mint_wood', bg: null, rot: 0 };
          }
        }
      }

      // Infinite Satisfactory Resource Nodes every ~15 tiles outside starter
      if (Math.abs(wx) > 18 && ((wx % 15) + 15) % 15 === 0) {
        const ores = biome.primaryOres;
        const ore = ores[Math.floor(hash1D(wx, this.seed + 111) * ores.length)];
        const r = hash1D(wx, this.seed + 222);
        const purity: ResourcePurity = r > 0.65 ? 'pure' : r > 0.25 ? 'normal' : 'impure';
        col[surfY] = {
          fg: 'resource_node',
          bg: biome.subBlock,
          rot: 0,
          meta: { nodeResource: ore, nodePurity: purity },
        };
      }

      cols[lx] = col;
    }

    // Skystone Meteorite (1 per 3 chunks outside chunk 0)
    if (cx !== 0 && ((cx % 2) + 2) % 2 === 1) {
      const mLx = 14;
      const mWx = cx * CHUNK_WIDTH + mLx;
      const mSurf = this.getSurfaceY(mWx);
      for (let dx = -2; dx <= 2; dx++) {
        for (let dy = -2; dy <= 2; dy++) {
          const tx = mLx + dx;
          const ty = mSurf - 1 + dy;
          if (tx >= 0 && tx < CHUNK_WIDTH && ty > 2 && ty < WORLD_HEIGHT - 2) {
            const dist = Math.abs(dx) + Math.abs(dy);
            if (dist === 0) {
              cols[tx][ty] = {
                fg: 'meteor_chest',
                bg: 'skystone',
                rot: 0,
                meta: {
                  inventory: {
                    press_logic: 1,
                    press_calc: 1,
                    press_eng: 1,
                    press_silicon: 1,
                    certus_quartz: 12,
                  },
                },
              };
            } else if (dist <= 3) {
              cols[tx][ty] = { fg: 'skystone', bg: 'skystone', rot: 0 };
            }
          }
        }
      }
    }

    this.chunks.set(cx, cols);

    // Re-apply saved modifications falling inside this chunk
    const minX = cx * CHUNK_WIDTH;
    const maxX = minX + CHUNK_WIDTH - 1;
    for (const [k, cell] of this.modified.entries()) {
      const [sx, sy] = k.split(',').map(Number);
      if (sx >= minX && sx <= maxX && sy >= 0 && sy < WORLD_HEIGHT) {
        cols[sx - minX][sy] = cell;
        this.trackIfActive(sx, sy, cell);
      }
    }

    return cols;
  }

  /** Builds the welcoming Starter Sanctuary with HUB, Space Elevator, Pure Nodes, & Live Mini Create Press Demo! */
  private stampStarterSanctuary(): void {
    const sy = SURFACE_BASE_Y;
    // Clear air above starter plateau
    for (let x = -14; x <= 18; x++) {
      for (let y = sy - 8; y < sy; y++) {
        this.setTileRaw(x, y, { fg: null, bg: null, rot: 0 });
      }
      this.setTileRaw(x, sy, { fg: 'marshmallow_grass', bg: 'caramel_stone', rot: 0 });
    }

    // Foundation pad under HUB & Space Elevator
    for (let x = -5; x <= 5; x++) {
      this.setTileRaw(x, sy, { fg: 'foundation_gel', bg: 'caramel_stone', rot: 0 });
    }

    // HUB Terminal at (-2, sy - 1) and Space Elevator at (3, sy - 1)
    this.setTileRaw(-2, sy - 1, { fg: 'hub_terminal', bg: 'bg_wall_pastel', rot: 0 });
    this.setTileRaw(3, sy - 1, { fg: 'space_elevator', bg: 'bg_wall_pastel', rot: 0 });

    // Starter Pure Satisfactory Resource Nodes
    this.setTileRaw(-10, sy, {
      fg: 'resource_node',
      bg: 'caramel_stone',
      rot: 0,
      meta: { nodeResource: 'iron_ore', nodePurity: 'pure' },
    });
    this.setTileRaw(-13, sy, {
      fg: 'resource_node',
      bg: 'caramel_stone',
      rot: 0,
      meta: { nodeResource: 'copper_ore', nodePurity: 'pure' },
    });
    this.setTileRaw(15, sy, {
      fg: 'resource_node',
      bg: 'caramel_stone',
      rot: 0,
      meta: { nodeResource: 'limestone', nodePurity: 'pure' },
    });

    // Cozy Water Gel basin + Live Mini Create Demo (Water Wheel -> Belt -> Mechanical Press -> HUB!)
    this.setTileRaw(7, sy, { fg: 'water_gel', bg: 'caramel_stone', rot: 0 });
    this.setTileRaw(8, sy, { fg: 'water_gel', bg: 'caramel_stone', rot: 0 });
    this.setTileRaw(7, sy - 1, { fg: 'water_wheel', bg: null, rot: 0, meta: { rpm: 32, dir: 1 } });
    this.setTileRaw(8, sy - 1, { fg: 'shaft', bg: null, rot: 0 });
    this.setTileRaw(9, sy - 1, { fg: 'mechanical_belt', bg: null, rot: 0 });
    this.setTileRaw(10, sy - 1, { fg: 'mechanical_belt', bg: null, rot: 0 });
    this.setTileRaw(11, sy - 1, { fg: 'mechanical_belt', bg: null, rot: 0 });
    this.setTileRaw(10, sy - 2, { fg: 'mechanical_press', bg: null, rot: 0, meta: { pressSquish: 0 } });
    this.setTileRaw(12, sy - 1, {
      fg: 'storage_chest',
      bg: null,
      rot: 0,
      meta: { inventory: { iron_ingot: 12, copper_ingot: 8, limestone: 16 } },
    });
  }

  private setTileRaw(x: number, y: number, cell: TileCell): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const cx = Math.floor(x / CHUNK_WIDTH);
    const lx = ((x % CHUNK_WIDTH) + CHUNK_WIDTH) % CHUNK_WIDTH;
    const chunk = this.ensureChunk(cx);
    chunk[lx][y] = cell;
    this.trackIfActive(x, y, cell);
  }

  private trackIfActive(x: number, y: number, cell: TileCell): void {
    const key = tileKey(x, y);
    const def = getBlock(cell.fg);
    if (
      def &&
      (def.kinetic ||
        def.mekMachine ||
        def.storageNet ||
        def.isFluidPipe ||
        def.isFluidTank ||
        def.id === 'auto_miner' ||
        def.id === 'hub_terminal' ||
        def.id === 'space_elevator' ||
        def.id === 'funnel' ||
        def.id === 'belt_splitter' ||
        def.id === 'belt_merger' ||
        def.id === 'brass_tunnel' ||
        def.id === 'packager' ||
        def.id === 'frogport' ||
        def.id === 'blaze_burner' ||
        def.id === 'basin' ||
        def.id === 'train_station' ||
        def.id === 'storage_chest' ||
        def.id === 'item_vault')
    ) {
      this.activeCoords.add(key);
    } else {
      this.activeCoords.delete(key);
    }
  }

  public getTile(x: number, y: number): TileCell {
    if (y < 0 || y >= WORLD_HEIGHT) {
      return { fg: y >= WORLD_HEIGHT ? 'caramel_stone' : null, bg: null, rot: 0 };
    }
    const cx = Math.floor(x / CHUNK_WIDTH);
    const lx = ((x % CHUNK_WIDTH) + CHUNK_WIDTH) % CHUNK_WIDTH;
    const chunk = this.ensureChunk(cx);
    return chunk[lx][y];
  }

  public setTile(x: number, y: number, cell: TileCell, recordModified = true): void {
    if (y < 0 || y >= WORLD_HEIGHT) return;
    const cx = Math.floor(x / CHUNK_WIDTH);
    const lx = ((x % CHUNK_WIDTH) + CHUNK_WIDTH) % CHUNK_WIDTH;
    const chunk = this.ensureChunk(cx);
    chunk[lx][y] = cell;
    if (recordModified) {
      this.modified.set(tileKey(x, y), cell);
    }
    this.trackIfActive(x, y, cell);
  }

  public setFg(x: number, y: number, fg: string | null, rot = 0, meta?: TileMeta): void {
    const cur = this.getTile(x, y);
    const next: TileCell = {
      fg,
      bg: cur.bg,
      rot,
      meta: fg ? meta ?? {} : undefined,
    };
    this.setTile(x, y, next, true);
  }

  public setBg(x: number, y: number, bg: string | null): void {
    const cur = this.getTile(x, y);
    const next: TileCell = {
      fg: cur.fg,
      bg,
      rot: cur.rot,
      meta: cur.meta,
    };
    this.setTile(x, y, next, true);
  }

  public isSolidAt(x: number, y: number): boolean {
    const tile = this.getTile(x, y);
    if (!tile.fg) return false;
    const def = getBlock(tile.fg);
    return def ? def.solid : false;
  }

  // ---------- Soft-Body Spring Physics per Tile ----------
  public getSpring(x: number, y: number): SpringState | undefined {
    return this.springs.get(tileKey(x, y));
  }

  public impulseSpring(x: number, y: number, sx = 1.32, sy = 0.72): void {
    const k = tileKey(x, y);
    const cur = this.springs.get(k) ?? {
      sx: 1,
      sy: 1,
      vx: 0,
      vy: 0,
      sinkY: 0,
      sinkVy: 0,
      wobble: 0,
    };
    cur.sx = sx;
    cur.sy = sy;
    cur.vx = (1 - sx) * 6;
    cur.vy = (1 - sy) * 6;
    this.springs.set(k, cur);
  }

  public depressSpring(x: number, y: number, amount = 0.16): void {
    const k = tileKey(x, y);
    const cur = this.springs.get(k) ?? {
      sx: 1,
      sy: 1,
      vx: 0,
      vy: 0,
      sinkY: 0,
      sinkVy: 0,
      wobble: 0,
    };
    cur.sinkY = Math.min(0.24, Math.max(cur.sinkY, amount));
    cur.sy = Math.min(cur.sy, 1 - amount * 0.65);
    cur.sx = Math.max(cur.sx, 1 + amount * 0.45);
    this.springs.set(k, cur);
  }

  public updateSprings(dt: number): void {
    const stiffness = 190;
    const damping = 13.5;
    for (const [k, s] of this.springs.entries()) {
      const ax = (1 - s.sx) * stiffness - s.vx * damping;
      const ay = (1 - s.sy) * stiffness - s.vy * damping;
      const asink = -s.sinkY * stiffness - s.sinkVy * damping;

      s.vx += ax * dt;
      s.vy += ay * dt;
      s.sinkVy += asink * dt;

      s.sx += s.vx * dt;
      s.sy += s.vy * dt;
      s.sinkY += s.sinkVy * dt;

      if (
        Math.abs(1 - s.sx) < 0.002 &&
        Math.abs(1 - s.sy) < 0.002 &&
        Math.abs(s.vx) < 0.01 &&
        Math.abs(s.vy) < 0.01 &&
        Math.abs(s.sinkY) < 0.002 &&
        Math.abs(s.sinkVy) < 0.01
      ) {
        this.springs.delete(k);
      }
    }
  }

  public serializeModifiedTiles(): Array<[string, TileCell]> {
    return Array.from(this.modified.entries());
  }

  public loadModifiedTiles(entries: Array<[string, TileCell]>): void {
    this.chunks.clear();
    this.modified.clear();
    this.activeCoords.clear();
    this.ensureChunk(-1);
    this.ensureChunk(0);
    this.ensureChunk(1);
    this.stampStarterSanctuary();

    for (const [key, cell] of entries) {
      this.modified.set(key, cell);
      const [x, y] = key.split(',').map(Number);
      if (Number.isFinite(x) && Number.isFinite(y)) {
        this.setTile(x, y, cell, false);
      }
    }
  }
}
