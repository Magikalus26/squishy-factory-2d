import type {
  Particle,
  PlayerState,
  SavePayload,
  WorldSettings,
} from './types/game';
import { SquishyAudio } from './audio/SquishyAudio';
import { getBlock } from './blocks/BlockRegistry';
import { SquishyWorld, SURFACE_BASE_Y } from './world/WorldGenerator';
import { CreateEngine } from './mods/create/CreateEngine';
import { AeronauticsEngine } from './mods/aeronautics/AeronauticsEngine';
import { MekanismEngine } from './mods/mekanism/MekanismEngine';
import { StorageEngine } from './mods/storage/StorageEngine';
import { ProgressionManager } from './mods/progression/ProgressionManager';
import { SquishyRenderer } from './render/SquishyRenderer';
import { MobileHUD } from './ui/MobileHUD';
import { clearGameState, loadGameState, saveGameState } from './core/SaveManager';

function createInitialInventory(): Record<string, number> {
  return {
    wrench: 1,
    super_glue: 1,
    mechanical_belt: 24,
    auto_miner: 3,
    foundation_gel: 24,
    slab_bottom: 12,
    squishy_stair: 8,
    water_wheel: 2,
    shaft: 16,
    small_cog: 8,
    large_cog: 4,
    mechanical_press: 2,
    storage_chest: 4,
    funnel: 4,
    copper_pipe: 12,
    fluid_pump: 2,
    fluid_tank: 2,
    iron_ingot: 24,
    copper_ingot: 20,
    limestone: 32,
    mint_wood: 24,
    andesite_alloy: 16,
    iron_plate: 12,
    copper_plate: 8,
    zinc_ingot: 12,
  };
}

function createInitialPlayer(): PlayerState {
  return {
    x: 0.5,
    y: SURFACE_BASE_Y - 1.5,
    vx: 0,
    vy: 0,
    w: 0.68,
    h: 0.92,
    facing: 1,
    grounded: false,
    squishX: 1,
    squishY: 1,
    jetpackFuel: 100,
    jetpackMaxFuel: 100,
    jetpackActive: false,
    mekaSuitEquipped: false,
    energyFe: 50000,
    energyMaxFe: 50000,
    selectedHotbar: 0,
    hotbar: ['mechanical_belt', 'auto_miner', 'foundation_gel', 'wrench', 'mechanical_press'],
    layerMode: 'fg',
    placeRot: 0,
    dragBuild: false,
    gogglesOn: false,
    ridingContraptionId: null,
    ridingTrainId: null,
    blinkTimer: 0,
    stepTimer: 0,
  };
}

function setLoadingProgress(pct: number, text: string): void {
  const fill = document.getElementById('loading-bar-fill');
  const status = document.getElementById('loading-status');
  if (fill) fill.style.width = `${pct}%`;
  if (status) status.textContent = text;
}

async function boot(): Promise<void> {
  setLoadingProgress(30, 'Création du monde pastel infini…');

  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLElement | null;
  if (!canvas || !hudRoot) {
    throw new Error('Canvas ou HUD root introuvable dans le DOM.');
  }

  const audio = new SquishyAudio();
  const renderer = new SquishyRenderer(canvas);
  const world = new SquishyWorld(202604);
  const createEngine = new CreateEngine();
  const aeroEngine = new AeronauticsEngine();
  const mekEngine = new MekanismEngine();
  const storageEngine = new StorageEngine();
  const progression = new ProgressionManager();

  let settings: WorldSettings = {
    seed: 202604,
    ae2ChannelsMode: false,
    sandboxCreative: false,
    audioMuted: false,
  };
  let player: PlayerState = createInitialPlayer();
  let inventory: Record<string, number> = createInitialInventory();
  const particles: Particle[] = [];

  setLoadingProgress(65, 'Restauration de votre usine IndexedDB…');

  // Restore saved world if present
  try {
    const saved = await loadGameState();
    if (saved && saved.version === 1) {
      settings = { ...settings, ...saved.settings };
      player = { ...player, ...saved.player };
      inventory = saved.inventory ?? inventory;
      progression.currentTier = saved.hubTier ?? 1;
      progression.delivered = saved.hubDelivered ?? {};
      world.seed = settings.seed;
      world.loadModifiedTiles(saved.modifiedTiles ?? []);
      aeroEngine.contraptions = saved.contraptions ?? [];
      createEngine.trains = saved.trains ?? [];
      createEngine.beltItems = saved.beltItems ?? [];
      storageEngine.encodedPatterns = saved.patterns ?? storageEngine.encodedPatterns;
      storageEngine.spatialCells = saved.spatialCells ?? {};
      audio.setMuted(settings.audioMuted);
    }
  } catch {
    // Start fresh silently
  }

  // Unlock Safari iOS Web Audio cleanly on very first interaction
  const unlockAudioOnce = () => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudioOnce, { passive: true });
  window.addEventListener('touchstart', unlockAudioOnce, { passive: true });

  let camX = player.x;
  let camY = player.y - 1.5;
  let aimTile: { x: number; y: number } | null = null;
  let dragLine: Array<{ x: number; y: number }> = [];
  let isCanvasDragging = false;
  let pointerDownPos: { x: number; y: number } | null = null;
  let mineCooldown = 0;

  const keys = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (document.activeElement?.tagName === 'INPUT') return;
    keys.add(e.code);
    if (e.code === 'KeyR') {
      player.placeRot = (player.placeRot + 1) % 4;
      audio.playPop(1.2);
    } else if (e.code === 'KeyG') {
      player.gogglesOn = !player.gogglesOn;
      audio.playPop(1.1);
    } else if (e.code === 'KeyF') {
      player.dragBuild = !player.dragBuild;
      hud.showToast(player.dragBuild ? 'Mode Glisser-Poser ACTIVÉ' : 'Mode Glisser-Poser DÉSACTIVÉ');
    } else if (e.code === 'KeyE') {
      if (hud.isModalOpen) hud.closeModal();
      else hud.openModal('build');
    }
  });
  window.addEventListener('keyup', (e) => {
    keys.delete(e.code);
  });

  window.addEventListener('resize', () => renderer.resize());

  const spawnGelBurst = (x: number, y: number, color: string, count = 7) => {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 4.5,
        vy: -Math.random() * 3.8 - 0.6,
        radius: 0.08 + Math.random() * 0.08,
        color,
        alpha: 0.95,
        life: 0,
        maxLife: 0.48 + Math.random() * 0.2,
        kind: 'gel',
      });
    }
  };

  const deliverToHub = (itemId: string, count: number, fromBag = false) => {
    if (fromBag) {
      const have = inventory[itemId] ?? 0;
      const take = Math.min(have, count);
      if (take <= 0) return;
      inventory[itemId] -= take;
      if (inventory[itemId] <= 0) delete inventory[itemId];
      count = take;
    }
    const res = progression.deliverItem(itemId, count);
    if (res.tierUnlocked) {
      audio.playCrystalChime(true);
      hud.showToast(`🎉 Palier ${res.tierUnlocked} débloqué ! Nouveaux mods disponibles !`);
      spawnGelBurst(player.x, player.y - 1, '#ffd166', 18);
    } else if (res.accepted) {
      audio.playCrystalChime(false);
      if (fromBag) {
        hud.showToast(`Livré ${count}× ${getBlock(itemId)?.name ?? itemId} au HUB !`);
      }
    }
  };

  const performSave = async (silent = false) => {
    const payload: SavePayload = {
      version: 1,
      savedAt: Date.now(),
      settings,
      player,
      inventory,
      hubTier: progression.currentTier,
      hubDelivered: progression.delivered,
      modifiedTiles: world.serializeModifiedTiles(),
      contraptions: aeroEngine.contraptions,
      trains: createEngine.trains,
      beltItems: createEngine.beltItems,
      patterns: storageEngine.encodedPatterns,
      spatialCells: storageEngine.spatialCells,
    };
    const ok = await saveGameState(payload);
    if (!silent) {
      audio.playPop(1.3);
      hud.showToast(ok ? '💾 Usine sauvegardée dans IndexedDB !' : '⚠️ Sauvegarde impossible');
    }
  };

  const getDefaultAimTile = (): { x: number; y: number } => {
    if (aimTile) return aimTile;
    return {
      x: Math.floor(player.x + player.facing * 1.35),
      y: Math.floor(player.y),
    };
  };

  const mineTileAt = (tx: number, ty: number) => {
    const tile = world.getTile(tx, ty);
    if (player.layerMode === 'bg') {
      if (!tile.bg) return;
      const bgDef = getBlock(tile.bg);
      inventory[tile.bg] = (inventory[tile.bg] ?? 0) + 1;
      world.setBg(tx, ty, null);
      audio.playSquish(0.8);
      spawnGelBurst(tx + 0.5, ty + 0.5, bgDef?.color ?? '#eedcf2', 5);
      return;
    }

    if (!tile.fg) return;
    const def = getBlock(tile.fg);
    if (!def) return;

    // Infinite Satisfactory Resource Node -> hand-mine infinite ore gently!
    if (def.id === 'resource_node' && tile.meta?.nodeResource) {
      const ore = tile.meta.nodeResource;
      const purity = tile.meta.nodePurity ?? 'normal';
      const qty = purity === 'pure' ? 2 : 1;
      inventory[ore] = (inventory[ore] ?? 0) + qty;
      world.impulseSpring(tx, ty, 1.24, 0.78);
      audio.playSquish(1.0);
      spawnGelBurst(tx + 0.5, ty + 0.5, getBlock(ore)?.color ?? '#ffd166', 6);
      hud.showToast(`+${qty} ${getBlock(ore)?.name ?? ore} (Gisement ${purity})`);
      return;
    }

    // Don't destroy HUB / Space Elevator by accident unless holding Wrench
    const heldId = player.hotbar[player.selectedHotbar];
    if ((def.id === 'hub_terminal' || def.id === 'space_elevator') && heldId !== 'wrench') {
      hud.showToast('Utilise la Clé à Molette 🔧 pour déplacer le HUB ou l’Ascenseur.');
      return;
    }

    // Loot meteor chest presses directly!
    if (def.id === 'meteor_chest' && tile.meta?.inventory) {
      for (const [k, v] of Object.entries(tile.meta.inventory)) {
        inventory[k] = (inventory[k] ?? 0) + v;
      }
      hud.showToast('☄️ Presses AE2 + Certus Quartz récupérés !');
      audio.playCrystalChime(true);
    } else if (tile.meta?.nodeResource) {
      inventory[tile.meta.nodeResource] = (inventory[tile.meta.nodeResource] ?? 0) + 2;
    } else {
      inventory[tile.fg] = (inventory[tile.fg] ?? 0) + 1;
    }

    world.setFg(tx, ty, null);
    audio.playSquish(1.0);
    spawnGelBurst(tx + 0.5, ty + 0.5, def.color, 8);
  };

  const placeOrInteractAt = (tx: number, ty: number, allowInteract = true) => {
    const heldId = player.hotbar[player.selectedHotbar];
    const heldDef = getBlock(heldId);
    const tile = world.getTile(tx, ty);
    const existingDef = getBlock(tile.fg);

    // 1. Check Aeronautics Contraption boarding if tapping near one
    if (allowInteract) {
      const nearAero = aeroEngine.findNearestSeat(tx + 0.5, ty + 0.5, 2.0);
      if (nearAero) {
        player.ridingContraptionId = nearAero.id;
        player.ridingTrainId = null;
        audio.playBoing(1.1);
        hud.showToast('🎈 À bord du Dirigeable ! Utilise le HUD de Pilotage.');
        return;
      }
      const nearTrain = createEngine.trains.find((tr) => Math.hypot(tr.x - (tx + 0.5), tr.y - (ty + 0.5)) < 1.8);
      if (nearTrain) {
        player.ridingTrainId = nearTrain.id;
        player.ridingContraptionId = null;
        nearTrain.autoMode = false;
        audio.playBoing(0.95);
        hud.showToast('🚂 Conduite du Train Squishy !');
        return;
      }
    }

    // 2. Tools: Wrench (rotate/configure), Super Glue (glue block), Tier Installer (upgrade Mekanism)
    if (heldId === 'wrench' && existingDef) {
      tile.rot = (tile.rot + 1) % 4;
      world.setTile(tx, ty, tile, true);
      world.impulseSpring(tx, ty, 1.25, 0.78);
      audio.playPop(1.3);
      hud.showToast(`🔧 ${existingDef.name} pivoté`);
      return;
    }
    if (heldId === 'super_glue' && existingDef) {
      if (!tile.meta) tile.meta = {};
      tile.meta.glued = !tile.meta.glued;
      world.setTile(tx, ty, tile, true);
      world.impulseSpring(tx, ty, 1.22, 0.82);
      audio.playSquish(0.9);
      hud.showToast(tile.meta.glued ? '🧪 Bloc collé (Super Glue)' : '🧪 Colle retirée');
      return;
    }
    if (heldId === 'tier_installer' && existingDef?.mekMachine) {
      const up = mekEngine.upgradeTier(world, tx, ty);
      if (up.ok) {
        if (!settings.sandboxCreative) inventory['tier_installer'] = Math.max(0, (inventory['tier_installer'] ?? 1) - 1);
        audio.playCrystalChime(false);
        hud.showToast(`⬆️ Usine améliorée : ${up.nextTier?.toUpperCase()} !`);
      } else {
        hud.showToast('Machine déjà au niveau ULTIME !');
      }
      return;
    }

    // 3. Hand Crank instant spin boost
    if (allowInteract && existingDef?.id === 'hand_crank') {
      world.impulseSpring(tx, ty, 1.3, 0.74);
      audio.playGearHum(48);
      hud.showToast('🔄 Manivelle tournée ! (32 RPM / 256 SU)');
      return;
    }

    // 4. Interact with existing interactive Machine / HUB / Space Elevator / Terminal / Chest / Assembler
    if (allowInteract && existingDef) {
      if (existingDef.id === 'hub_terminal' || existingDef.id === 'space_elevator') {
        world.impulseSpring(tx, ty, 1.22, 0.8);
        audio.playPop(1.1);
        hud.openModal('hub');
        return;
      }
      if (
        existingDef.shape === 'machine' ||
        existingDef.id === 'me_export_bus' ||
        existingDef.id === 'rs_exporter' ||
        existingDef.id === 'formation_plane' ||
        existingDef.id === 'rs_constructor'
      ) {
        world.impulseSpring(tx, ty, 1.2, 0.82);
        audio.playPop(1.15);
        hud.openMachinePanel({ x: tx, y: ty, id: existingDef.id });
        return;
      }
    }

    // 5. Place selected block (Foreground or Background layer!)
    if (!heldDef?.placeable) return;
    const count = inventory[heldId] ?? 0;
    if (!settings.sandboxCreative && count <= 0) {
      hud.showToast(`Plus de ${heldDef.name} dans le Sac — ouvre Construction !`);
      return;
    }

    if (player.layerMode === 'bg') {
      if (tile.bg === heldId) return;
      world.setBg(tx, ty, heldId);
      if (!settings.sandboxCreative) inventory[heldId] = count - 1;
      audio.playPop(0.92);
      spawnGelBurst(tx + 0.5, ty + 0.5, heldDef.color, 4);
      return;
    }

    // Foreground placement (avoid overwriting solid blocks or suffocating player)
    if (tile.fg && tile.fg !== 'water_gel' && tile.fg !== 'oil_gel') return;
    if (
      heldDef.solid &&
      Math.abs(tx + 0.5 - player.x) < 0.75 &&
      Math.abs(ty + 0.5 - player.y) < 0.85
    ) {
      return;
    }

    world.setFg(tx, ty, heldId, player.placeRot);
    world.impulseSpring(tx, ty, 1.34, 0.7);
    if (!settings.sandboxCreative) {
      inventory[heldId] = count - 1;
      if (inventory[heldId] <= 0) delete inventory[heldId];
    }
    audio.playPop(0.95 + Math.random() * 0.18);
    spawnGelBurst(tx + 0.5, ty + 0.5, heldDef.color, 5);
  };

  // Create Mobile HUD
  const hud = new MobileHUD(hudRoot, {
    onSave: () => void performSave(false),
    onToggleAudio: () => {
      const m = audio.toggleMute();
      settings.audioMuted = m;
      hud.showToast(m ? '🔇 Son ASMR coupé' : '🔊 Son ASMR activé');
      return m;
    },
    onToggleGoggles: () => {
      player.gogglesOn = !player.gogglesOn;
      audio.playPop(1.2);
      hud.showToast(player.gogglesOn ? '🥽 Lunettes & Overlay Réseaux ON' : '🥽 Lunettes OFF');
    },
    onSelectHotbar: (idx) => {
      player.selectedHotbar = idx;
      audio.playPop(1.1);
    },
    onEquipToHotbar: (itemId) => {
      const existingIdx = player.hotbar.indexOf(itemId);
      if (existingIdx >= 0) {
        player.selectedHotbar = existingIdx;
      } else {
        player.hotbar[player.selectedHotbar] = itemId;
      }
      audio.playPop(1.2);
    },
    onToggleLayer: () => {
      player.layerMode = player.layerMode === 'fg' ? 'bg' : 'fg';
      audio.playPop(1.05);
      hud.showToast(player.layerMode === 'fg' ? '🧱 Couche Avant-Plan' : '🖼️ Couche Mur de Fond');
    },
    onRotate: () => {
      player.placeRot = (player.placeRot + 1) % 4;
      audio.playPop(1.25);
    },
    onToggleDragBuild: () => {
      player.dragBuild = !player.dragBuild;
      audio.playPop(1.15);
      hud.showToast(player.dragBuild ? '✏️ Glisser-Poser : trace au doigt !' : '✏️ Glisser-Poser désactivé');
    },
    onCraftItem: (itemId) => {
      const crafted = progression.craftItem(itemId, inventory, settings.sandboxCreative);
      if (crafted > 0) {
        audio.playCrystalChime(false);
        hud.showToast(`✨ +${crafted} ${getBlock(itemId)?.name ?? itemId}`);
      } else {
        hud.showToast('Ingrédients insuffisants dans le Sac !');
      }
    },
    onDeliverToHub: (itemId, count) => deliverToHub(itemId, count, true),
    onToggleAe2Channels: () => {
      settings.ae2ChannelsMode = !settings.ae2ChannelsMode;
      audio.playPop(1.1);
    },
    onToggleSandbox: () => {
      settings.sandboxCreative = !settings.sandboxCreative;
      audio.playCrystalChime(false);
      hud.showToast(settings.sandboxCreative ? '🌈 Mode Créatif Sandbox ACTIVÉ !' : '🏭 Mode Progression HUB');
    },
    onResetWorld: () => {
      void clearGameState().then(() => window.location.reload());
    },
    onAssembleContraption: (x, y) => {
      const res = aeroEngine.assembleAt(x, y, world, audio, particles);
      hud.showToast(res.message);
      if (res.ok && res.contraption) {
        player.ridingContraptionId = res.contraption.id;
      }
    },
    onDisassembleContraption: (id) => {
      if (aeroEngine.disassemble(id, world, audio)) {
        player.ridingContraptionId = null;
        hud.showToast('⚓ Véhicule réassemblé sur la grille !');
      }
    },
    onExitVehicle: () => {
      if (player.ridingTrainId) {
        const tr = createEngine.trains.find((t) => t.id === player.ridingTrainId);
        if (tr) tr.autoMode = true;
      }
      player.ridingContraptionId = null;
      player.ridingTrainId = null;
      player.vy = -5.5;
      audio.playBoing(1.1);
    },
    onToggleGyro: (id) => {
      const c = aeroEngine.getById(id);
      if (c) c.gyroEnabled = !c.gyroEnabled;
    },
    onSpawnTrain: (x, y) => {
      const tr = createEngine.spawnTrainAt(x + 0.5, y);
      player.ridingTrainId = tr.id;
      tr.autoMode = false;
      audio.playCrystalChime(false);
      hud.showToast('🚂 Train Squishy invoqué !');
    },
    onUpgradeMekTier: (x, y) => {
      const hasInstaller = settings.sandboxCreative || (inventory['tier_installer'] ?? 0) > 0;
      if (!hasInstaller) {
        hud.showToast('Fabrique un Tier Installer (Mekanism) pour améliorer en Usine !');
        return;
      }
      const up = mekEngine.upgradeTier(world, x, y);
      if (up.ok) {
        if (!settings.sandboxCreative) inventory['tier_installer'] -= 1;
        audio.playCrystalChime(false);
        hud.showToast(`⬆️ Usine ${up.nextTier?.toUpperCase()} activée !`);
      }
    },
    onCaptureSpatial: (x, y) => {
      const res = storageEngine.captureSpatial(x, y, world, audio, particles);
      hud.showToast(res.message);
    },
    onDeploySpatial: (x, y, key) => {
      const res = storageEngine.deploySpatial(x, y, key, world, audio, particles);
      hud.showToast(res.message);
    },
    onAutocraft: (outputId, qty) => {
      const res = storageEngine.requestAutocraft(outputId, qty, world, audio);
      hud.showToast(res.message);
    },
    onEncodePattern: (outputId) => {
      if (storageEngine.encodePattern(outputId)) {
        audio.playPop(1.25);
        hud.showToast(`📐 Motif encodé : ${getBlock(outputId)?.name ?? outputId}`);
      }
    },
    onOpenWirelessGrid: () => {
      audio.playPop(1.2);
      hud.openWirelessTerminal();
    },
    onEquipGear: (itemId) => {
      if (itemId === 'mekasuit') {
        player.mekaSuitEquipped = !player.mekaSuitEquipped;
        audio.playCrystalChime(false);
        hud.showToast(player.mekaSuitEquipped ? '🛡️ MekaSuit Équipée !' : '🛡️ MekaSuit Retirée');
      } else if (itemId === 'hydrogen_jetpack') {
        player.jetpackFuel = player.jetpackMaxFuel;
        audio.playBoing(1.2);
        hud.showToast('🎒 Jetpack Hydrogène prêt — maintiens SAUT !');
      }
    },
    onMineAction: (down) => {
      if (down) {
        const t = getDefaultAimTile();
        mineTileAt(t.x, t.y);
      }
    },
    onPlaceAction: () => {
      const t = getDefaultAimTile();
      placeOrInteractAt(t.x, t.y, true);
    },
    onJumpAction: (down) => {
      if (down && player.grounded && !player.ridingContraptionId) {
        player.vy = player.mekaSuitEquipped ? -12.6 : -10.4;
        player.grounded = false;
        player.squishX = 0.78;
        player.squishY = 1.28;
        world.depressSpring(Math.floor(player.x), Math.floor(player.y + player.h * 0.55), 0.2);
        audio.playBoing(1.0);
      }
    },
  });

  hud.bindState({
    world,
    player,
    inventory,
    progression,
    storage: storageEngine,
    aero: aeroEngine,
    create: createEngine,
    mek: mekEngine,
    settings,
  });

  // Direct Canvas Touch / Mouse Pointer Handling (Tap to Place/Interact + Drag-to-Build!)
  canvas.addEventListener('pointerdown', (e) => {
    if (hud.isModalOpen) return;
    audio.unlock();
    const t = renderer.screenToWorld(e.clientX, e.clientY, camX, camY);
    aimTile = t;
    pointerDownPos = { x: e.clientX, y: e.clientY };

    if (player.dragBuild) {
      isCanvasDragging = true;
      dragLine = [t];
      return;
    }

    // Right-click on desktop mines cleanly
    if (e.button === 2) {
      mineTileAt(t.x, t.y);
      return;
    }

    // Immediate tap to interact/place within generous touch reach
    const dist = Math.hypot(t.x + 0.5 - player.x, t.y + 0.5 - player.y);
    if (dist <= 9.5) {
      placeOrInteractAt(t.x, t.y, true);
    } else {
      hud.showToast('Rapproche-toi un peu pour construire ici !');
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (hud.isModalOpen) return;
    const t = renderer.screenToWorld(e.clientX, e.clientY, camX, camY);
    aimTile = t;
    if (isCanvasDragging && player.dragBuild) {
      const last = dragLine[dragLine.length - 1];
      if (!last || last.x !== t.x || last.y !== t.y) {
        if (dragLine.length < 28) {
          dragLine.push(t);
        }
      }
    }
  });

  const endCanvasPointer = () => {
    if (isCanvasDragging && player.dragBuild && dragLine.length > 0) {
      for (const pt of dragLine) {
        placeOrInteractAt(pt.x, pt.y, false);
      }
    }
    isCanvasDragging = false;
    dragLine = [];
    pointerDownPos = null;
  };
  canvas.addEventListener('pointerup', endCanvasPointer);
  canvas.addEventListener('pointercancel', endCanvasPointer);
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Prevent unused lint warning for pointerDownPos (used for gesture tracking)
  void pointerDownPos;

  // Hide loading screen smoothly
  setLoadingProgress(100, 'Prêt ! Touche pour sentir le gel ASMR ✨');
  const loadingScreen = document.getElementById('loading-screen');
  window.setTimeout(() => {
    loadingScreen?.classList.add('fade-out');
  }, 220);

  // Main 60 FPS Game Loop
  let lastTime = performance.now();
  let fpsFrames = 0;
  let fpsAccum = 0;
  let currentFps = 60;
  let autosaveTimer = 0;
  let hudTick = 0;

  const frame = (now: number) => {
    const rawDt = (now - lastTime) / 1000;
    lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));
    const timeSec = now * 0.001;

    fpsFrames++;
    fpsAccum += rawDt;
    if (fpsAccum >= 0.5) {
      currentFps = Math.min(60, Math.round(fpsFrames / fpsAccum));
      fpsFrames = 0;
      fpsAccum = 0;
    }

    // 1. Gather Combined Touch + Keyboard Inputs
    let moveX = hud.input.moveX;
    if (keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft')) moveX = -1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) moveX = 1;
    const jumpHeld = hud.input.jumpHeld || keys.has('Space') || keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp');

    // Continuous mining when holding MINER button
    if (hud.input.mineHeld) {
      mineCooldown -= dt;
      if (mineCooldown <= 0) {
        const held = player.hotbar[player.selectedHotbar];
        mineCooldown = held === 'atomic_disassembler' ? 0.1 : 0.24;
        const t = getDefaultAimTile();
        mineTileAt(t.x, t.y);
      }
    } else {
      mineCooldown = 0;
    }

    // 2. Pilot Controls OR Walking/Jetpack Player Physics
    const ridingAero = aeroEngine.getById(player.ridingContraptionId);
    const ridingTrain = player.ridingTrainId
      ? createEngine.trains.find((t) => t.id === player.ridingTrainId)
      : undefined;

    if (ridingAero) {
      let steer = hud.input.pilotSteer;
      let lift = hud.input.pilotLift;
      if (keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft')) steer = -1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) steer = 1;
      if (keys.has('KeyW') || keys.has('KeyZ') || keys.has('ArrowUp') || keys.has('Space')) lift = 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) lift = -1;
      ridingAero.steerInput = steer;
      ridingAero.liftInput = lift;
    } else if (ridingTrain) {
      let steer = hud.input.pilotSteer;
      if (keys.has('KeyA') || keys.has('KeyQ') || keys.has('ArrowLeft')) steer = -1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) steer = 1;
      if (steer !== 0) {
        ridingTrain.dir = steer > 0 ? 1 : -1;
        ridingTrain.vx = steer * 6.5;
      }
      player.x = ridingTrain.x;
      player.y = ridingTrain.y - 1.1;
    } else {
      updatePlayerPhysics(dt, moveX, jumpHeld, world, player, inventory, audio, particles);
    }

    // 3. Step All Mod Engines & Soft-Body Springs
    world.updateSprings(dt);
    createEngine.update(dt, world, audio, particles, (itemId, count) => deliverToHub(itemId, count, false));
    aeroEngine.update(dt, world, player, inventory, audio, particles);
    mekEngine.update(dt, world, player, createEngine, audio, particles);
    storageEngine.update(dt, world, settings.ae2ChannelsMode, createEngine, audio, particles);

    // Subtle cozy ASMR gear purr when standing near active Create gears
    if (Math.random() < 0.04) {
      const nearTile = world.getTile(Math.floor(player.x), Math.floor(player.y));
      if ((nearTile.meta?.rpm ?? 0) > 0) {
        audio.playGearHum(nearTile.meta!.rpm!);
      }
    }

    // 4. Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'gel') {
        p.vy += 9.5 * dt;
      }
    }

    // 5. Smooth Elastic Camera Follow
    const targetCamX = player.x + player.vx * 0.14;
    const targetCamY = player.y - 1.3;
    camX += (targetCamX - camX) * Math.min(1, dt * 7.5);
    camY += (targetCamY - camY) * Math.min(1, dt * 6.5);

    // 6. Render Frame
    renderer.render({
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
      time: timeSec,
    });

    // 7. HUD Overlay Update (10 Hz to stay super lightweight on iOS Safari DOM)
    hudTick += dt;
    if (hudTick >= 0.1) {
      hudTick = 0;
      hud.updateOverlay(currentFps);
    }

    // 8. Autosave every 30s
    autosaveTimer += dt;
    if (autosaveTimer >= 30) {
      autosaveTimer = 0;
      void performSave(true);
    }

    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

function updatePlayerPhysics(
  dt: number,
  moveX: number,
  jumpHeld: boolean,
  world: SquishyWorld,
  player: PlayerState,
  inventory: Record<string, number>,
  audio: SquishyAudio,
  particles: Particle[]
): void {
  const maxSpeed = player.mekaSuitEquipped ? 9.6 : 6.8;
  player.vx += (moveX * maxSpeed - player.vx) * Math.min(1, dt * 14);
  if (Math.abs(moveX) > 0.1) {
    player.facing = moveX > 0 ? 1 : -1;
  }

  // Jump or Hydrogen Jetpack Flight!
  const hasJetpack = (inventory['hydrogen_jetpack'] ?? 0) > 0 || player.mekaSuitEquipped;
  if (jumpHeld && player.grounded) {
    player.vy = player.mekaSuitEquipped ? -12.6 : -10.4;
    player.grounded = false;
    player.squishX = 0.78;
    player.squishY = 1.28;
    world.depressSpring(Math.floor(player.x), Math.floor(player.y + player.h * 0.55), 0.2);
    audio.playBoing(1.0);
  } else if (jumpHeld && !player.grounded && hasJetpack && player.jetpackFuel > 0) {
    player.jetpackActive = true;
    player.vy = Math.max(-7.5, player.vy - 34 * dt);
    player.jetpackFuel = Math.max(0, player.jetpackFuel - 14 * dt);
    if (Math.random() < 0.45) {
      particles.push({
        x: player.x - player.facing * 0.25,
        y: player.y + 0.4,
        vx: (Math.random() - 0.5) * 1.4,
        vy: 3.5,
        radius: 0.12,
        color: '#80f0ff',
        alpha: 0.85,
        life: 0,
        maxLife: 0.35,
        kind: 'bubble',
      });
    }
  } else {
    player.jetpackActive = false;
    if (player.grounded) {
      player.jetpackFuel = Math.min(player.jetpackMaxFuel, player.jetpackFuel + 12 * dt);
    }
  }

  // Gravity
  player.vy += (player.mekaSuitEquipped ? 21 : 25) * dt;
  player.vy = Math.min(18, player.vy);

  // Horizontal Move & Auto Step-Up for Slabs / Stairs
  const nextX = player.x + player.vx * dt;
  const sideX = Math.floor(nextX + (player.vx >= 0 ? player.w * 0.5 : -player.w * 0.5));
  const footY = Math.floor(player.y + player.h * 0.42);
  const headY = Math.floor(player.y - player.h * 0.42);

  if (world.isSolidAt(sideX, footY) || world.isSolidAt(sideX, headY)) {
    // Soft auto-step over single stair/slab/1-block ledge!
    if (
      player.grounded &&
      !world.isSolidAt(sideX, footY - 1) &&
      !world.isSolidAt(sideX, headY - 1)
    ) {
      player.y -= 0.92;
      player.x = nextX;
    } else {
      player.vx = 0;
    }
  } else {
    player.x = nextX;
  }

  // Vertical Move & Soft Cushioned Landing!
  const wasGrounded = player.grounded;
  const nextY = player.y + player.vy * dt;
  const leftFootX = Math.floor(player.x - player.w * 0.38);
  const rightFootX = Math.floor(player.x + player.w * 0.38);

  if (player.vy >= 0) {
    const checkY = Math.floor(nextY + player.h * 0.5);
    if (world.isSolidAt(leftFootX, checkY) || world.isSolidAt(rightFootX, checkY)) {
      const impact = player.vy;
      player.y = checkY - player.h * 0.5 - 0.001;
      player.vy = 0;
      player.grounded = true;

      if (!wasGrounded && impact > 3.2) {
        // Cushioned squishy landing! Surface sinks softly underfoot!
        player.squishX = 1.32;
        player.squishY = 0.72;
        world.depressSpring(Math.floor(player.x), checkY, Math.min(0.24, impact * 0.022));
        audio.playSquish(Math.min(1.2, impact * 0.09));
      }
    } else {
      player.y = Math.max(1, nextY);
      player.grounded = false;
    }
  } else {
    const checkTopY = Math.floor(nextY - player.h * 0.5);
    if (world.isSolidAt(leftFootX, checkTopY) || world.isSolidAt(rightFootX, checkTopY)) {
      player.vy = 0;
    } else {
      player.y = Math.max(1, nextY);
    }
    player.grounded = false;
  }

  // Walking softly depresses blocks beneath feet!
  if (player.grounded && Math.abs(player.vx) > 0.6) {
    player.stepTimer += dt;
    if (player.stepTimer > 0.22) {
      player.stepTimer = 0;
      world.depressSpring(Math.floor(player.x), Math.floor(player.y + player.h * 0.55), 0.11);
    }
  }

  // Elastic spring recovery on player body
  player.squishX += (1 - player.squishX) * Math.min(1, dt * 12);
  player.squishY += (1 - player.squishY) * Math.min(1, dt * 12);
  player.blinkTimer = (player.blinkTimer + dt) % 3.85;
}

boot().catch((err) => {
  const show = (window as unknown as { __SQUISHY_SHOW_ERR?: (m: string) => void }).__SQUISHY_SHOW_ERR;
  const msg = err instanceof Error ? err.stack ?? err.message : String(err);
  if (show) show(`Boot failure:\n${msg}`);
  else console.error(err);
});
