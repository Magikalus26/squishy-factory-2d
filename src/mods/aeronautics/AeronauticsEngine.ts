import type {
  Contraption,
  ContraptionBlock,
  Particle,
  PlayerState,
} from '../../types/game';
import { getBlock } from '../../blocks/BlockRegistry';
import type { SquishyWorld } from '../../world/WorldGenerator';
import type { SquishyAudio } from '../../audio/SquishyAudio';

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

let cUid = 1;

export class AeronauticsEngine {
  public contraptions: Contraption[] = [];

  /**
   * Physics Assembler: scans connected glued / vehicle / factory blocks around (ax, ay)
   * and converts them into a live 2D free-body squishy airship or off-road rover!
   */
  public assembleAt(
    ax: number,
    ay: number,
    world: SquishyWorld,
    audio: SquishyAudio,
    particles: Particle[]
  ): { ok: boolean; message: string; contraption?: Contraption } {
    const visited = new Set<string>();
    const queue: Array<[number, number]> = [[ax, ay]];
    visited.add(`${ax},${ay}`);

    const collected: Array<{ x: number; y: number; id: string; rot: number; meta?: ContraptionBlock['meta'] }> = [];
    const MAX_BLOCKS = 48;

    while (queue.length > 0 && collected.length < MAX_BLOCKS) {
      const [x, y] = queue.shift()!;
      const cell = world.getTile(x, y);
      if (!cell.fg) continue;
      const def = getBlock(cell.fg);
      if (!def || def.id === 'resource_node' || def.id === 'hub_terminal' || def.id === 'space_elevator') {
        continue;
      }

      // Allow vehicle parts, glued blocks, or non-natural factory/wood blocks
      const isVehicleOrFactory =
        def.universe === 'aeronautics' ||
        def.universe === 'create' ||
        def.universe === 'mekanism' ||
        def.universe === 'ae2' ||
        def.universe === 'rs' ||
        def.id === 'foundation_gel' ||
        def.id === 'mint_wood' ||
        def.id === 'soft_glass' ||
        def.id === 'storage_chest' ||
        cell.meta?.glued;

      if (!isVehicleOrFactory && !(x === ax && y === ay)) continue;

      collected.push({ x, y, id: cell.fg, rot: cell.rot, meta: cell.meta });

      for (const [dx, dy] of DIRS) {
        const nx = x + dx;
        const ny = y + dy;
        const nk = `${nx},${ny}`;
        if (!visited.has(nk)) {
          visited.add(nk);
          queue.push([nx, ny]);
        }
      }
    }

    if (collected.length < 2) {
      return {
        ok: false,
        message: 'Ajoute des Ballons, Hélices, Roues ou un Siège de Pilote autour de l’Assembleur !',
      };
    }

    let sumX = 0;
    let sumY = 0;
    let totalMass = 0;
    let liftCapacity = 0;
    let thrustPower = 0;
    let hasWheels = false;
    let hasGyro = false;

    for (const b of collected) {
      const def = getBlock(b.id);
      const m = def?.aeroMass ?? 1.0;
      sumX += b.x * m;
      sumY += b.y * m;
      totalMass += m;
      liftCapacity += def?.aeroLift ?? 0;
      thrustPower += def?.aeroThrust ?? 0;
      if (def?.aeroWheel) hasWheels = true;
      if (b.id === 'gyro_sensor') hasGyro = true;
    }

    const cx = Math.round(sumX / Math.max(0.1, totalMass));
    const cy = Math.round(sumY / Math.max(0.1, totalMass));

    // Remove blocks from static world grid
    const blocks: ContraptionBlock[] = [];
    for (const b of collected) {
      world.setFg(b.x, b.y, null);
      blocks.push({
        rx: b.x - cx,
        ry: b.y - cy,
        id: b.id,
        rot: b.rot,
        meta: b.meta ? { ...b.meta } : undefined,
      });
      particles.push({
        x: b.x + 0.5,
        y: b.y + 0.5,
        vx: (Math.random() - 0.5) * 2.5,
        vy: -1.5 - Math.random() * 1.5,
        radius: 0.14,
        color: '#8ce3ff',
        alpha: 0.9,
        life: 0,
        maxLife: 0.5,
        kind: 'ring',
      });
    }

    const contraption: Contraption = {
      id: `aero_${cUid++}`,
      x: cx + 0.5,
      y: cy + 0.5 - 0.25,
      vx: 0,
      vy: liftCapacity > totalMass ? -1.4 : 0,
      angle: 0,
      vAngle: 0,
      blocks,
      mass: Math.max(1, totalMass),
      liftCapacity,
      thrustPower: Math.max(6, thrustPower),
      hasWheels,
      hasGyro,
      gyroEnabled: true,
      throttle: 0,
      liftInput: 0,
      steerInput: 0,
      squishBounce: 1,
    };

    this.contraptions.push(contraption);
    audio.playCrystalChime(true);
    return {
      ok: true,
      message: `Véhicule assemblé (${blocks.length} blocs • Portance ${liftCapacity.toFixed(0)} / Masse ${totalMass.toFixed(1)}) !`,
      contraption,
    };
  }

  /** Re-snaps a flying/rolling contraption cleanly onto the static tile grid */
  public disassemble(
    contraptionId: string,
    world: SquishyWorld,
    audio: SquishyAudio
  ): boolean {
    const idx = this.contraptions.findIndex((c) => c.id === contraptionId);
    if (idx < 0) return false;
    const c = this.contraptions[idx];
    const baseX = Math.round(c.x - 0.5);
    const baseY = Math.round(c.y - 0.5);

    for (const b of c.blocks) {
      const wx = baseX + b.rx;
      const wy = baseY + b.ry;
      world.setFg(wx, wy, b.id, b.rot, b.meta);
      world.impulseSpring(wx, wy, 1.24, 0.78);
    }

    this.contraptions.splice(idx, 1);
    audio.playPop(0.95);
    return true;
  }

  public getById(id: string | null): Contraption | undefined {
    if (!id) return undefined;
    return this.contraptions.find((c) => c.id === id);
  }

  public findNearestSeat(px: number, py: number, maxDist = 3.5): Contraption | undefined {
    let best: Contraption | undefined;
    let bestD = maxDist;
    for (const c of this.contraptions) {
      const d = Math.hypot(c.x - px, c.y - py);
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  public update(
    dt: number,
    world: SquishyWorld,
    player: PlayerState,
    inventory: Record<string, number>,
    audio: SquishyAudio,
    particles: Particle[]
  ): void {
    for (const c of this.contraptions) {
      c.squishBounce = Math.max(0, c.squishBounce - dt * 2.5);

      const gravity = 14.0;
      const liftRatio = c.liftCapacity / Math.max(1, c.mass * 1.4);
      const canFly = c.liftCapacity > 0;

      // Vertical buoyancy & altitude control
      let ay = gravity;
      if (canFly) {
        const neutralBuoyancy = Math.min(1.02, liftRatio) * gravity;
        const pilotLift = c.liftInput * (7.5 + Math.min(12, liftRatio * 5));
        ay = gravity - neutralBuoyancy - pilotLift;
        if (c.gyroEnabled && Math.abs(c.liftInput) < 0.05 && liftRatio >= 0.85) {
          ay -= c.vy * 3.8; // Gentle hover damping
        }
      }

      // Horizontal thrust / wheel drive
      const accelX = (c.steerInput + c.throttle) * (5.5 + c.thrustPower * 0.45);
      c.vx += accelX * dt;
      c.vy += ay * dt;

      // Air drag
      c.vx *= Math.pow(0.28, dt);
      c.vy *= Math.pow(canFly ? 0.35 : 0.88, dt);
      c.vx = Math.max(-13, Math.min(13, c.vx));
      c.vy = Math.max(-10, Math.min(12, c.vy));

      // Compute bounding extents
      let minRx = 0;
      let maxRx = 0;
      let minRy = 0;
      let maxRy = 0;
      for (const b of c.blocks) {
        minRx = Math.min(minRx, b.rx);
        maxRx = Math.max(maxRx, b.rx);
        minRy = Math.min(minRy, b.ry);
        maxRy = Math.max(maxRy, b.ry);
      }

      // Borehead auto-excavation!
      for (const b of c.blocks) {
        const def = getBlock(b.id);
        if (def?.aeroBore && Math.abs(c.vx) > 0.25) {
          const dir = c.vx >= 0 ? 1 : -1;
          const bx = Math.floor(c.x + b.rx + dir * 0.85);
          const by = Math.floor(c.y + b.ry);
          const target = world.getTile(bx, by);
          if (target.fg && target.fg !== 'resource_node' && target.fg !== 'hub_terminal') {
            const drop = target.meta?.nodeResource ?? target.fg;
            inventory[drop] = (inventory[drop] ?? 0) + 1;
            world.setFg(bx, by, null);
            audio.playSquish(0.75);
            particles.push({
              x: bx + 0.5,
              y: by + 0.5,
              vx: -dir * 2.2,
              vy: -1.5,
              radius: 0.14,
              color: '#ff96c0',
              alpha: 0.9,
              life: 0,
              maxLife: 0.4,
              kind: 'gel',
            });
          }
        }
      }

      // Horizontal move + gentle climb for wheels
      const nextX = c.x + c.vx * dt;
      let blockedX = false;
      for (const b of c.blocks) {
        const wx = Math.floor(nextX + b.rx);
        const wy = Math.floor(c.y + b.ry);
        if (world.isSolidAt(wx, wy)) {
          blockedX = true;
          break;
        }
      }
      if (!blockedX) {
        c.x = nextX;
      } else if (c.hasWheels && !world.isSolidAt(Math.floor(nextX + maxRx), Math.floor(c.y + maxRy - 1))) {
        // Off-road squishy tire step-up!
        c.y -= 1.05;
        c.x = nextX;
        c.squishBounce = 0.7;
      } else {
        c.vx *= -0.2;
        c.squishBounce = 0.6;
      }

      // Vertical move + soft bounce collision
      const nextY = Math.max(3, c.y + c.vy * dt);
      let hitGround = false;
      for (const b of c.blocks) {
        const wx = Math.floor(c.x + b.rx);
        const wy = Math.floor(nextY + b.ry + 0.45);
        if (world.isSolidAt(wx, wy)) {
          hitGround = true;
          break;
        }
      }
      if (!hitGround) {
        c.y = nextY;
      } else {
        if (c.vy > 2.2) {
          c.squishBounce = 0.85;
          audio.playBoing(0.8);
        }
        c.vy = 0;
      }

      // Tilt slightly into velocity (stabilized by gyro)
      const targetAngle = c.gyroEnabled ? c.vx * 0.012 : c.vx * 0.025;
      c.angle += (targetAngle - c.angle) * Math.min(1, dt * 6);

      // Keep embedded machines spinning on board!
      for (const b of c.blocks) {
        const d = getBlock(b.id);
        if (d?.kinetic) {
          if (!b.meta) b.meta = {};
          b.meta.rpm = Math.max(24, b.meta.rpm ?? 32);
        }
      }

      // Particles from balloons / propellers
      if ((Math.abs(c.vx) > 1.2 || Math.abs(c.liftInput) > 0.1) && Math.random() < 0.35) {
        particles.push({
          x: c.x + (Math.random() - 0.5) * (maxRx - minRx + 1),
          y: c.y + maxRy + 0.4,
          vx: -c.vx * 0.25,
          vy: 1.2,
          radius: 0.12,
          color: '#e6f7ff',
          alpha: 0.8,
          life: 0,
          maxLife: 0.45,
          kind: 'bubble',
        });
      }

      // Walk-on-Deck Support! If player isn't seated, let them ride/walk on top of moving deck!
      if (player.ridingContraptionId === c.id) {
        const seat = c.blocks.find((b) => getBlock(b.id)?.aeroSeat) ?? c.blocks[0];
        player.x = c.x + (seat?.rx ?? 0);
        player.y = c.y + (seat?.ry ?? 0) - 0.55;
        player.vx = c.vx;
        player.vy = c.vy;
        player.grounded = true;
      } else {
        const deckLeft = c.x + minRx - 0.6;
        const deckRight = c.x + maxRx + 0.6;
        const deckTop = c.y + minRy - 0.5;
        if (
          player.x >= deckLeft &&
          player.x <= deckRight &&
          player.y + player.h * 0.5 >= deckTop - 0.35 &&
          player.y + player.h * 0.5 <= deckTop + 0.65 &&
          player.vy >= -0.5
        ) {
          player.y = deckTop - player.h * 0.5;
          player.x += c.vx * dt;
          player.vy = 0;
          player.grounded = true;
        }
      }
    }
  }
}
