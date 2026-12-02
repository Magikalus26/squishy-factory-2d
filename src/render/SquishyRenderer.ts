import type {
  BeltItem,
  Contraption,
  Particle,
  PlayerState,
  TileCell,
} from '../types/game';
import { getBlock } from '../blocks/BlockRegistry';
import type { SquishyWorld } from '../world/WorldGenerator';
import type { CreateEngine } from '../mods/create/CreateEngine';
import type { AeronauticsEngine } from '../mods/aeronautics/AeronauticsEngine';
import type { MekanismEngine } from '../mods/mekanism/MekanismEngine';
import type { StorageEngine } from '../mods/storage/StorageEngine';

export const TILE_PX = 42;

export interface RenderContextState {
  world: SquishyWorld;
  player: PlayerState;
  createEngine: CreateEngine;
  aeroEngine: AeronauticsEngine;
  mekEngine: MekanismEngine;
  storageEngine: StorageEngine;
  particles: Particle[];
  camX: number;
  camY: number;
  aimTile: { x: number; y: number } | null;
  dragLine: Array<{ x: number; y: number }>;
  time: number;
}

export class SquishyRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  public width = 390;
  public height = 844;
  public dpr = 1;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    // Cap DPR at 2 for crisp iPhone 16e Retina at steady 60 FPS
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
  }

  public screenToWorld(sx: number, sy: number, camX: number, camY: number): { x: number; y: number } {
    const wx = (sx - this.width * 0.5) / TILE_PX + camX;
    const wy = (sy - this.height * 0.52) / TILE_PX + camY;
    return { x: Math.floor(wx), y: Math.floor(wy) };
  }

  public render(state: RenderContextState): void {
    const { ctx } = this;
    const {
      world,
      player,
      createEngine,
      aeroEngine,
      mekEngine,
      storageEngine,
      particles,
      camX,
      camY,
      aimTile,
      dragLine,
      time,
    } = state;

    const biome = world.getBiomeAt(Math.floor(player.x));

    // 1. Pastel Parallax Sky & Soft Squishy Hills
    this.drawSkyAndParallax(biome, camX, camY, time);

    const halfW = this.width * 0.5;
    const halfH = this.height * 0.52;
    const worldToScreenX = (wx: number) => (wx - camX) * TILE_PX + halfW;
    const worldToScreenY = (wy: number) => (wy - camY) * TILE_PX + halfH;

    const minX = Math.floor(camX - halfW / TILE_PX) - 2;
    const maxX = Math.ceil(camX + halfW / TILE_PX) + 2;
    const minY = Math.max(0, Math.floor(camY - halfH / TILE_PX) - 2);
    const maxY = Math.min(71, Math.ceil(camY + (this.height - halfH) / TILE_PX) + 2);

    // 2. Background Walls Layer
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const tile = world.getTile(x, y);
        if (!tile.bg) continue;
        const bDef = getBlock(tile.bg);
        if (!bDef) continue;
        const sx = worldToScreenX(x);
        const sy = worldToScreenY(y);
        ctx.fillStyle = bDef.color;
        ctx.globalAlpha = 0.34;
        this.roundRect(sx + 1, sy + 1, TILE_PX - 2, TILE_PX - 2, 7);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }

    // 3. Space Elevator Orbital Beam (behind foreground)
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        if (world.getTile(x, y).fg === 'space_elevator') {
          const ex = worldToScreenX(x + 0.5);
          const ey = worldToScreenY(y);
          const grad = ctx.createLinearGradient(ex - 16, 0, ex + 16, 0);
          grad.addColorStop(0, 'rgba(130, 212, 255, 0)');
          grad.addColorStop(0.5, 'rgba(130, 212, 255, 0.55)');
          grad.addColorStop(1, 'rgba(130, 212, 255, 0)');
          ctx.fillStyle = grad;
          ctx.fillRect(ex - 16, 0, 32, ey);

          // Rising glowing orbital rings
          for (let r = 0; r < 4; r++) {
            const ry = ey - (((time * 90 + r * 140) % Math.max(200, ey)));
            ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
            ctx.lineWidth = 2.5;
            ctx.beginPath();
            ctx.ellipse(ex, ry, 14, 4, 0, 0, Math.PI * 2);
            ctx.stroke();
          }
        }
      }
    }

    // 4. Foreground Squishy Blocks & Machines
    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const tile = world.getTile(x, y);
        if (!tile.fg) continue;
        this.drawForegroundTile(tile, x, y, worldToScreenX(x), worldToScreenY(y), world, time, player.gogglesOn);
      }
    }

    // 5. Belt Items (with bouncy junction hops & real Mechanical Press dough flattening!)
    for (const item of createEngine.beltItems) {
      this.drawBeltItem(item, worldToScreenX(item.x), worldToScreenY(item.y), time);
    }

    // 6. Flying Frogport Parcels
    for (const fp of createEngine.frogParcels) {
      const lx = fp.fromX + (fp.toX - fp.fromX) * fp.t;
      const ly = fp.fromY + (fp.toY - fp.fromY) * fp.t - Math.sin(fp.t * Math.PI) * 3.2;
      const sx = worldToScreenX(lx);
      const sy = worldToScreenY(ly);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.rotate(fp.t * Math.PI * 2);
      this.drawGelBox(-10, -10, 20, 20, '#f5c28b', '#fff2db', 6);
      ctx.fillStyle = '#ff8fb8';
      ctx.fillRect(-10, -2, 20, 4);
      ctx.restore();
    }

    // 7. Automated Squishy Trains
    for (const tr of createEngine.trains) {
      const sx = worldToScreenX(tr.x);
      const sy = worldToScreenY(tr.y - 0.55 + tr.bounce);
      ctx.save();
      ctx.translate(sx, sy);
      ctx.scale(tr.dir, 1);
      // Soft rounded pastel locomotive
      this.drawGelBox(-28, -18, 56, 30, tr.color, '#fff2f8', 12);
      // Cabin window
      ctx.fillStyle = '#dff7ff';
      this.roundRect(4, -12, 16, 12, 5);
      ctx.fill();
      // Cute smokestack
      this.drawGelBox(-20, -28, 10, 12, '#ffe082', '#ffffff', 4);
      // Squishy wheels
      for (const wx of [-16, 0, 16]) {
        ctx.fillStyle = '#564761';
        ctx.beginPath();
        ctx.arc(wx, 14, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffd1e8';
        ctx.beginPath();
        ctx.arc(wx, 14, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 8. Aeronautics Flying & Off-Road Contraptions
    for (const c of aeroEngine.contraptions) {
      this.drawContraption(c, worldToScreenX(c.x), worldToScreenY(c.y), time);
    }

    // 9. AE2/RS Elastic Absorbing Droplets
    for (const drop of storageEngine.absorbingDrops) {
      const t = drop.t * drop.t;
      const dx = drop.tx - drop.x;
      const dy = drop.ty - drop.y;
      const px = worldToScreenX(drop.x + dx * t);
      const py = worldToScreenY(drop.y + dy * t);
      const ang = Math.atan2(dy, dx);
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(ang);
      const stretch = 1 + t * 1.9;
      const thin = Math.max(0.32, 1 - t * 0.55);
      ctx.scale(stretch, thin);
      ctx.fillStyle = drop.color;
      ctx.shadowColor = '#b8e8ff';
      ctx.shadowBlur = 10;
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath();
      ctx.arc(-2, -2, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 10. Mekanism Digital Miner Pastel Laser Beams
    for (const beam of mekEngine.lasers) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, beam.life * 2.5);
      ctx.strokeStyle = beam.color;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.shadowColor = beam.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.moveTo(worldToScreenX(beam.x1), worldToScreenY(beam.y1));
      ctx.lineTo(worldToScreenX(beam.x2), worldToScreenY(beam.y2));
      ctx.stroke();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // 11. Cute Squishy Player Avatar
    this.drawPlayer(player, worldToScreenX(player.x), worldToScreenY(player.y), time);

    // 12. Elastic Ghost Build Preview & Drag-to-Build Line
    const selectedId = player.hotbar[player.selectedHotbar];
    const selectedDef = getBlock(selectedId);
    const previewTiles = dragLine.length > 0 ? dragLine : aimTile ? [aimTile] : [];
    if (previewTiles.length > 0 && selectedDef?.placeable) {
      const pulse = 1 + Math.sin(time * 8) * 0.05;
      for (const pt of previewTiles) {
        const px = worldToScreenX(pt.x) + TILE_PX * 0.5;
        const py = worldToScreenY(pt.y) + TILE_PX * 0.5;
        ctx.save();
        ctx.translate(px, py);
        ctx.scale(pulse, 2 - pulse);
        ctx.globalAlpha = 0.56;
        this.drawGelBox(
          -TILE_PX * 0.48,
          -TILE_PX * 0.48,
          TILE_PX * 0.96,
          TILE_PX * 0.96,
          selectedDef.color,
          selectedDef.accent,
          10
        );
        ctx.strokeStyle = player.layerMode === 'bg' ? '#b392ff' : '#ffffff';
        ctx.lineWidth = 2;
        this.roundRect(-TILE_PX * 0.48, -TILE_PX * 0.48, TILE_PX * 0.96, TILE_PX * 0.96, 10);
        ctx.stroke();
        // Orientation arrow
        ctx.rotate((player.placeRot * Math.PI) / 2);
        ctx.fillStyle = '#4a3548';
        ctx.beginPath();
        ctx.moveTo(8, 0);
        ctx.lineTo(-4, -5);
        ctx.lineTo(-4, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    } else if (aimTile) {
      // Subtle targeting ring when holding tool or mining
      const px = worldToScreenX(aimTile.x);
      const py = worldToScreenY(aimTile.y);
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([5, 4]);
      this.roundRect(px + 2, py + 2, TILE_PX - 4, TILE_PX - 4, 10);
      ctx.stroke();
      ctx.restore();
    }

    // 13. Soft Gel & Bubble Particles
    for (const p of particles) {
      const px = worldToScreenX(p.x);
      const py = worldToScreenY(p.y);
      const t = 1 - p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = p.alpha * t;
      if (p.kind === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(px, py, p.radius * TILE_PX * (1.8 - t * 0.9), 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.kind === 'bubble') {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, p.radius * TILE_PX, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.beginPath();
        ctx.arc(px - 2, py - 2, p.radius * TILE_PX * 0.35, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(px, py, Math.max(2, p.radius * TILE_PX * t), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 14. Engineer's Goggles / Network Overlay HUD (Floating Telemetry)
    if (player.gogglesOn) {
      this.drawGogglesOverlay(world, minX, maxX, minY, maxY, worldToScreenX, worldToScreenY, storageEngine);
    }
  }

  private drawSkyAndParallax(
    biome: ReturnType<SquishyWorld['getBiomeAt']>,
    camX: number,
    camY: number,
    time: number
  ): void {
    const { ctx, width, height } = this;
    const sky = ctx.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, biome.skyTop);
    sky.addColorStop(1, biome.skyBottom);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, width, height);

    // Soft glowing pastel sun
    const sunX = width * 0.78 - ((camX * 0.6) % (width * 0.25));
    const sunY = height * 0.18;
    const sunGrad = ctx.createRadialGradient(sunX, sunY, 8, sunX, sunY, 74);
    sunGrad.addColorStop(0, 'rgba(255, 255, 245, 0.98)');
    sunGrad.addColorStop(0.45, 'rgba(255, 242, 196, 0.55)');
    sunGrad.addColorStop(1, 'rgba(255, 242, 196, 0)');
    ctx.fillStyle = sunGrad;
    ctx.beginPath();
    ctx.arc(sunX, sunY, 74, 0, Math.PI * 2);
    ctx.fill();

    // Squishy marshmallow clouds (parallax 0.15)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    for (let i = 0; i < 6; i++) {
      const cx = ((((i * 230 - camX * 7 + time * 8) % (width + 260)) + (width + 260)) % (width + 260)) - 130;
      const cy = 62 + (i % 3) * 44 + Math.sin(time * 0.7 + i) * 4;
      ctx.beginPath();
      ctx.arc(cx, cy, 24, 0, Math.PI * 2);
      ctx.arc(cx + 22, cy - 8, 28, 0, Math.PI * 2);
      ctx.arc(cx + 48, cy, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    // Far rolling squishy hills (parallax 0.22)
    this.drawHillBand(biome.hillFar, 0.22, height * 0.64 - (camY - 34) * 3, 46, camX, 0.62);
    // Near rolling hills (parallax 0.42)
    this.drawHillBand(biome.hillNear, 0.42, height * 0.76 - (camY - 34) * 6, 36, camX, 0.72);
  }

  private drawHillBand(
    color: string,
    parallax: number,
    baseY: number,
    amp: number,
    camX: number,
    alpha: number
  ): void {
    const { ctx, width, height } = this;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, height);
    const step = 36;
    for (let sx = 0; sx <= width + step; sx += step) {
      const wx = sx * 0.008 + camX * parallax * 0.12;
      const y = baseY + Math.sin(wx) * amp + Math.cos(wx * 0.55) * amp * 0.45;
      ctx.lineTo(sx, y);
    }
    ctx.lineTo(width, height);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  private drawForegroundTile(
    tile: TileCell,
    wx: number,
    wy: number,
    sx: number,
    sy: number,
    world: SquishyWorld,
    time: number,
    gogglesOn: boolean
  ): void {
    const def = getBlock(tile.fg);
    if (!def) return;
    const { ctx } = this;
    const sp = world.getSpring(wx, wy);

    let scaleX = sp ? sp.sx : 1;
    let scaleY = sp ? sp.sy : 1;
    let offsetY = sp ? sp.sinkY * TILE_PX : 0;

    // Overstressed Create machines wobble anxiously!
    let wobbleX = 0;
    if (tile.meta?.overstressed) {
      wobbleX = Math.sin(time * 42 + wx) * 2.4;
    }

    // Transparent copper pipe fluid bulge!
    if (def.isFluidPipe && (tile.meta?.bulge ?? 0) > 0) {
      const b = tile.meta!.bulge! * 0.24;
      scaleX += b;
      scaleY += b;
    }

    ctx.save();
    ctx.translate(sx + TILE_PX * 0.5 + wobbleX, sy + TILE_PX * 0.5 + offsetY);
    ctx.scale(scaleX, scaleY);

    const h = TILE_PX * 0.5;

    // Special Shapes: Slabs & 4-orientation Stairs
    if (def.shape === 'slab_bottom') {
      this.drawGelBox(-h + 1, 0, TILE_PX - 2, h - 1, def.color, def.accent, 8);
    } else if (def.shape === 'slab_top') {
      this.drawGelBox(-h + 1, -h + 1, TILE_PX - 2, h - 1, def.color, def.accent, 8);
    } else if (def.shape === 'slab_left') {
      this.drawGelBox(-h + 1, -h + 1, h - 1, TILE_PX - 2, def.color, def.accent, 8);
    } else if (def.shape === 'slab_right') {
      this.drawGelBox(0, -h + 1, h - 1, TILE_PX - 2, def.color, def.accent, 8);
    } else if (def.shape === 'stair') {
      ctx.rotate((tile.rot * Math.PI) / 2);
      this.drawGelBox(-h + 1, 0, TILE_PX - 2, h - 1, def.color, def.accent, 7);
      this.drawGelBox(0, -h + 1, h - 1, h + 4, def.color, def.accent, 7);
    } else if (def.id === 'mechanical_belt') {
      // Squishy rounded Conveyor Belt with animated chevrons
      this.drawGelBox(-h, -h * 0.35, TILE_PX, TILE_PX * 0.65, def.color, '#7f7891', 9);
      const rpm = Math.max(8, tile.meta?.rpm ?? 16);
      const dir = tile.rot === 2 ? -1 : 1;
      const offset = ((time * rpm * 1.6 * dir) % 14 + 14) % 14;
      ctx.strokeStyle = def.accent;
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      for (let i = -24; i <= 24; i += 14) {
        const cx = i + offset - 7;
        if (cx < -h + 4 || cx > h - 4) continue;
        ctx.beginPath();
        ctx.moveTo(cx - dir * 3, -4);
        ctx.lineTo(cx + dir * 3, 2);
        ctx.lineTo(cx - dir * 3, 8);
        ctx.stroke();
      }
    } else if (def.shape === 'pipe') {
      // Copper Pipe / Shaft
      const hasFluid = (tile.meta?.fluidAmt ?? 0) > 10;
      const pipeColor = def.id === 'shaft' ? def.color : def.color;
      this.drawGelBox(-h, -8, TILE_PX, 16, pipeColor, def.accent, 7);
      if (hasFluid) {
        const fCol = tile.meta?.fluidType === 'oil' ? '#7a5fa3' : '#7ae6ff';
        ctx.fillStyle = fCol;
        this.roundRect(-h + 2, -4, TILE_PX - 4, 8, 4);
        ctx.fill();
      }
      if (def.id === 'fluid_pump') {
        this.drawCog(0, 0, 11, 6, time * ((tile.meta?.rpm ?? 0) * 0.12), '#ffcf87');
      }
    } else if (def.shape === 'cable') {
      // AE2 / RS Liquid-Pulse Organic Cable!
      const pulse = 0.5 + 0.5 * Math.sin(time * 5.2 + wx * 0.7 + wy * 0.5);
      ctx.strokeStyle = def.color;
      ctx.lineWidth = def.id === 'dense_cable' ? 12 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-h, 0);
      ctx.lineTo(h, 0);
      ctx.moveTo(0, -h);
      ctx.lineTo(0, h);
      ctx.stroke();

      // Liquid organic glowing core
      ctx.fillStyle = def.accent;
      ctx.globalAlpha = 0.55 + pulse * 0.45;
      ctx.beginPath();
      ctx.arc(0, 0, (def.id === 'dense_cable' ? 8 : 5.5) + pulse * 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
      if (def.id !== 'fluix_cable' && def.id !== 'smart_cable' && def.id !== 'dense_cable' && def.id !== 'rs_cable') {
        ctx.font = '14px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.icon, 0, 1);
      }
    } else if (def.id === 'small_cog' || def.id === 'large_cog' || def.id === 'water_wheel' || def.id === 'large_water_wheel') {
      const rpm = tile.meta?.rpm ?? (def.suGen ? 12 : 0);
      const dir = tile.meta?.dir ?? 1;
      const rad = def.id === 'large_cog' || def.id === 'large_water_wheel' ? 21 : 15;
      const teeth = def.id === 'large_cog' || def.id === 'large_water_wheel' ? 10 : 7;
      this.drawCog(0, 0, rad, teeth, time * rpm * 0.08 * dir, def.color);
      ctx.fillStyle = def.accent;
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, Math.PI * 2);
      ctx.fill();
    } else if (def.id === 'water_gel' || def.id === 'oil_gel') {
      const wave = Math.sin(time * 3 + wx * 0.9) * 2;
      ctx.globalAlpha = 0.78;
      this.drawGelBox(-h, -h + wave * 0.5, TILE_PX, TILE_PX - wave * 0.5, def.color, def.accent, 6);
      ctx.globalAlpha = 1;
    } else if (def.id === 'resource_node') {
      // Glowing Satisfactory Infinite Ore Node!
      const oreDef = getBlock(tile.meta?.nodeResource ?? 'iron_ore');
      this.drawGelBox(-h + 1, -h + 1, TILE_PX - 2, TILE_PX - 2, '#d8c8d8', '#fff5fa', 10);
      const glow = 0.75 + 0.25 * Math.sin(time * 4 + wx);
      ctx.fillStyle = oreDef?.color ?? '#ffd166';
      ctx.globalAlpha = glow;
      // Three squishy crystal nuggets protruding from node
      for (const [cx, cy, r] of [
        [-9, -6, 7],
        [8, -4, 8],
        [0, 7, 7],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.beginPath();
        ctx.arc(cx - 2, cy - 2, 2.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = oreDef?.color ?? '#ffd166';
      }
      ctx.globalAlpha = 1;
      if (gogglesOn || Math.abs(wx) < 18) {
        const p = tile.meta?.nodePurity ?? 'normal';
        ctx.fillStyle = p === 'pure' ? '#4ad6aa' : p === 'normal' ? '#6bc4ff' : '#ffb673';
        this.roundRect(-16, -h - 12, 32, 12, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 8px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p === 'pure' ? 'PUR' : p === 'normal' ? 'NORM' : 'IMP', 0, -h - 6);
      }
    } else {
      // Standard full squishy silicone block / machine
      const alpha = def.shape === 'transparent' ? 0.58 : 1;
      ctx.globalAlpha = alpha;
      this.drawGelBox(-h + 1, -h + 1, TILE_PX - 2, TILE_PX - 2, def.color, def.accent, 11);
      ctx.globalAlpha = 1;

      // Special machine animated overlays
      if (def.id === 'mechanical_press') {
        const sq = tile.meta?.pressSquish ?? 0;
        const pistonY = sq * 22;
        ctx.fillStyle = '#5e566e';
        ctx.fillRect(-5, 6, 10, 12 + pistonY);
        this.drawGelBox(-14, 14 + pistonY, 28, 10, '#ff9ec7', '#ffffff', 5);
      } else if (def.id === 'fluid_tank' || def.id === 'gas_tank' || def.id === 'fluid_boiler') {
        const fill = Math.min(1, (tile.meta?.fluidAmt ?? 0) / Math.max(1, tile.meta?.fluidCap ?? 4000));
        if (fill > 0.02) {
          const fh = (TILE_PX - 10) * fill;
          ctx.fillStyle = tile.meta?.fluidType === 'oil' ? '#7a5fa3' : '#7ae6ff';
          this.roundRect(-h + 5, h - 5 - fh, TILE_PX - 10, fh, 5);
          ctx.fill();
        }
      } else if (def.id === 'me_controller' || def.id === 'rs_controller') {
        const pulse = 0.5 + 0.5 * Math.sin(time * 4.5);
        ctx.strokeStyle = `rgba(140, 245, 255, ${0.45 + pulse * 0.55})`;
        ctx.lineWidth = 3;
        this.roundRect(-h + 5, -h + 5, TILE_PX - 10, TILE_PX - 10, 8);
        ctx.stroke();
      } else if (def.id === 'frogport') {
        // Cute squishy mechanical frog eyes!
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(-7, -12, 5, 0, Math.PI * 2);
        ctx.arc(7, -12, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#3b2b3d';
        ctx.beginPath();
        ctx.arc(-7, -12, 2.2, 0, Math.PI * 2);
        ctx.arc(7, -12, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Machine icon badge
      if (def.shape === 'machine' || def.id === 'balloon_envelope' || def.id === 'levitite_block') {
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.icon, 0, 2);
      }

      // Mekanism FE charge bar & Factory Tier dot
      if (def.mekMachine && tile.meta?.feCap) {
        const pct = Math.min(1, (tile.meta.fe ?? 0) / tile.meta.feCap);
        ctx.fillStyle = 'rgba(40, 28, 45, 0.35)';
        this.roundRect(-h + 5, h - 8, TILE_PX - 10, 4, 2);
        ctx.fill();
        ctx.fillStyle = '#6ef2d6';
        this.roundRect(-h + 5, h - 8, (TILE_PX - 10) * pct, 4, 2);
        ctx.fill();

        if (tile.meta.mekTier && tile.meta.mekTier !== 'basic') {
          const tCol =
            tile.meta.mekTier === 'advanced'
              ? '#ff8598'
              : tile.meta.mekTier === 'elite'
                ? '#73c8ff'
                : '#d39bff';
          ctx.fillStyle = tCol;
          ctx.beginPath();
          ctx.arc(h - 7, -h + 7, 5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // Super Glue indicator
      if (tile.meta?.glued) {
        ctx.strokeStyle = '#73f0a6';
        ctx.lineWidth = 2;
        this.roundRect(-h + 2, -h + 2, TILE_PX - 4, TILE_PX - 4, 9);
        ctx.stroke();
      }

      // Underground ore sparkles
      if (tile.meta?.nodeResource && def.id !== 'resource_node') {
        const oDef = getBlock(tile.meta.nodeResource);
        ctx.fillStyle = oDef?.color ?? '#ffe066';
        ctx.beginPath();
        ctx.arc(-7, -5, 3.5, 0, Math.PI * 2);
        ctx.arc(7, 4, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  private drawBeltItem(item: BeltItem, sx: number, sy: number, time: number): void {
    const { ctx } = this;
    const def = getBlock(item.itemId);
    const hopY = -Math.sin(item.bounce * Math.PI) * 9;

    // Real soft-dough flattening under Mechanical Press!
    const squishX = 1 + item.squish * 0.95;
    const squishY = Math.max(0.24, 1 - item.squish * 0.74);

    ctx.save();
    ctx.translate(sx, sy + hopY);
    ctx.scale(squishX, squishY);

    const col = def?.color ?? '#ffd1e3';
    const acc = def?.accent ?? '#ffffff';
    this.drawGelBox(-9, -9, 18, 18, col, acc, 6);

    if (item.isPackage) {
      ctx.fillStyle = '#ff8fb8';
      ctx.fillRect(-9, -2, 18, 4);
      ctx.fillRect(-2, -9, 4, 18);
    } else if (def?.icon && item.squish < 0.4) {
      ctx.font = '11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.icon, 0, 1 + Math.sin(time * 6) * 0.5);
    }

    ctx.restore();
  }

  private drawContraption(c: Contraption, sx: number, sy: number, time: number): void {
    const { ctx } = this;
    const jiggle = 1 + Math.sin(time * 9) * 0.025 + c.squishBounce * 0.14;

    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(c.angle);
    ctx.scale(jiggle, 2 - jiggle);

    for (const b of c.blocks) {
      const def = getBlock(b.id);
      if (!def) continue;
      const bx = b.rx * TILE_PX;
      const by = b.ry * TILE_PX;
      const h = TILE_PX * 0.5;

      if (b.id === 'balloon_envelope') {
        const swell = 1 + Math.sin(time * 5 + b.rx) * 0.06;
        ctx.save();
        ctx.translate(bx, by);
        ctx.scale(swell, swell);
        this.drawGelBox(-h, -h, TILE_PX, TILE_PX, def.color, def.accent, 18);
        ctx.restore();
      } else {
        this.drawGelBox(bx - h + 1, by - h + 1, TILE_PX - 2, TILE_PX - 2, def.color, def.accent, 10);
        ctx.font = '18px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(def.icon, bx, by + 1);
      }

      // Spinning propeller blades
      if (b.id === 'propeller_bearing' || b.id === 'smart_propeller') {
        ctx.save();
        ctx.translate(bx, by);
        ctx.rotate(time * 16);
        ctx.fillStyle = '#ffffff';
        this.roundRect(-18, -3, 36, 6, 3);
        ctx.fill();
        ctx.restore();
      }
    }

    ctx.restore();
  }

  private drawPlayer(player: PlayerState, sx: number, sy: number, time: number): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(sx, sy);

    // Soft shadow on ground
    if (player.grounded) {
      ctx.fillStyle = 'rgba(110, 68, 108, 0.22)';
      ctx.beginPath();
      ctx.ellipse(0, player.h * TILE_PX * 0.48, 15, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Jetpack bubbles when flying
    if (player.jetpackActive) {
      ctx.fillStyle = '#80f0ff';
      ctx.beginPath();
      ctx.arc(-player.facing * 10, 14 + Math.sin(time * 30) * 4, 7, 0, Math.PI * 2);
      ctx.fill();
    }

    const walkBob = player.grounded && Math.abs(player.vx) > 0.3 ? Math.sin(time * 16) * 2.5 : 0;
    ctx.translate(0, walkBob);
    ctx.scale(player.squishX, player.squishY);

    // MekaSuit pastel aura
    if (player.mekaSuitEquipped) {
      ctx.strokeStyle = 'rgba(125, 245, 215, 0.85)';
      ctx.lineWidth = 3;
      this.roundRect(-16, -24, 32, 42, 15);
      ctx.stroke();
    }

    // Cute rounded silicone body
    const bodyCol = player.mekaSuitEquipped ? '#8af2d6' : '#ff9ec7';
    this.drawGelBox(-13, -20, 26, 36, bodyCol, '#fff5fa', 13);

    // Engineer helmet visor / goggles
    if (player.gogglesOn) {
      this.drawGelBox(-11, -18, 22, 10, '#ffe082', '#ffffff', 5);
      ctx.fillStyle = '#6bc4ff';
      ctx.beginPath();
      ctx.arc(-4 + player.facing * 2, -13, 3.5, 0, Math.PI * 2);
      ctx.arc(5 + player.facing * 2, -13, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Cute blinking eyes
    const blinking = player.blinkTimer > 3.6;
    ctx.fillStyle = '#4a3548';
    const eyeOffsetX = player.facing * 3.5;
    if (blinking) {
      ctx.fillRect(-6 + eyeOffsetX, -5, 4, 1.8);
      ctx.fillRect(3 + eyeOffsetX, -5, 4, 1.8);
    } else {
      ctx.beginPath();
      ctx.arc(-4 + eyeOffsetX, -5, 2.6, 0, Math.PI * 2);
      ctx.arc(5 + eyeOffsetX, -5, 2.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-4.7 + eyeOffsetX, -6, 1, 0, Math.PI * 2);
      ctx.arc(4.3 + eyeOffsetX, -6, 1, 0, Math.PI * 2);
      ctx.fill();
    }

    // Rosy cheeks
    ctx.fillStyle = 'rgba(255, 110, 160, 0.45)';
    ctx.beginPath();
    ctx.arc(-8 + eyeOffsetX, -1, 2.5, 0, Math.PI * 2);
    ctx.arc(9 + eyeOffsetX, -1, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawGogglesOverlay(
    world: SquishyWorld,
    minX: number,
    maxX: number,
    minY: number,
    maxY: number,
    worldToScreenX: (wx: number) => number,
    worldToScreenY: (wy: number) => number,
    storageEngine: StorageEngine
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.font = 'bold 9.5px sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let x = minX; x <= maxX; x++) {
      for (let y = minY; y <= maxY; y++) {
        const tile = world.getTile(x, y);
        if (!tile.fg) continue;
        const def = getBlock(tile.fg);
        if (!def) continue;

        let label = '';
        let bg = 'rgba(74, 53, 72, 0.85)';

        if (def.kinetic && tile.meta && (tile.meta.rpm || tile.meta.overstressed)) {
          label = tile.meta.overstressed
            ? 'SURCHARGE!'
            : `${tile.meta.rpm} RPM • ${tile.meta.suLoad ?? 0}/${tile.meta.suCap ?? 0} SU`;
          if (tile.meta.overstressed) bg = 'rgba(224, 62, 102, 0.92)';
        } else if (def.mekMachine && tile.meta?.feCap) {
          const pct = Math.round(((tile.meta.fe ?? 0) / tile.meta.feCap) * 100);
          label = `${pct}% FE`;
          bg = 'rgba(30, 122, 98, 0.88)';
        } else if (def.id === 'me_controller' || def.id === 'rs_controller' || def.id === 'smart_cable') {
          const s = storageEngine.summary;
          label = s.channelsMode
            ? `ME ${s.usedChannels}/${s.maxChannels} ch`
            : `Réseau ${s.usedItems}/${s.capacityItems}`;
          bg = s.overloaded ? 'rgba(224, 62, 102, 0.92)' : 'rgba(104, 72, 196, 0.9)';
        }

        if (label) {
          const sx = worldToScreenX(x + 0.5);
          const sy = worldToScreenY(y) - 8;
          const tw = ctx.measureText(label).width + 10;
          ctx.fillStyle = bg;
          this.roundRect(sx - tw * 0.5, sy - 8, tw, 15, 7);
          ctx.fill();
          ctx.fillStyle = '#ffffff';
          ctx.fillText(label, sx, sy);
        }
      }
    }
    ctx.restore();
  }

  private drawGelBox(
    x: number,
    y: number,
    w: number,
    h: number,
    color: string,
    accent: string,
    radius: number
  ): void {
    const { ctx } = this;
    // Soft plush drop shadow
    ctx.fillStyle = 'rgba(98, 60, 96, 0.14)';
    this.roundRect(x + 1, y + 3, w, h, radius);
    ctx.fill();

    // Soft vertical silicone gradient
    const g = ctx.createLinearGradient(x, y, x, y + h);
    g.addColorStop(0, accent);
    g.addColorStop(0.28, color);
    g.addColorStop(1, color);
    ctx.fillStyle = g;
    this.roundRect(x, y, w, h, radius);
    ctx.fill();

    // Glossy gel specular pill highlight (top-left)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
    this.roundRect(x + 4, y + 3, Math.max(6, w * 0.44), Math.max(3, h * 0.18), 4);
    ctx.fill();

    // Soft rim border
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
    ctx.lineWidth = 1.2;
    this.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, radius);
    ctx.stroke();
  }

  private drawCog(cx: number, cy: number, r: number, teeth: number, angle: number, color: string): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(angle);
    ctx.fillStyle = color;
    for (let i = 0; i < teeth; i++) {
      ctx.save();
      ctx.rotate((i / teeth) * Math.PI * 2);
      this.roundRect(-3.5, -r - 3, 7, 8, 3);
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.6)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.restore();
  }

  private roundRect(x: number, y: number, w: number, h: number, r: number): void {
    const { ctx } = this;
    const rad = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
