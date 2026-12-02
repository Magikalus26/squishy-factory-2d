import type {
  PlayerState,
  UniverseId,
  WorldSettings,
} from '../types/game';
import {
  ALL_BLOCKS,
  getBlock,
  getBlocksByUniverseAndSub,
  getSubCategoriesForUniverse,
  UNIVERSE_META,
} from '../blocks/BlockRegistry';
import { HUB_TIERS } from '../blocks/Recipes';
import type { SquishyWorld } from '../world/WorldGenerator';
import type { ProgressionManager } from '../mods/progression/ProgressionManager';
import type { StorageEngine } from '../mods/storage/StorageEngine';
import type { AeronauticsEngine } from '../mods/aeronautics/AeronauticsEngine';
import type { CreateEngine } from '../mods/create/CreateEngine';
import type { MekanismEngine } from '../mods/mekanism/MekanismEngine';

export type ModalTab = 'bag' | 'build' | 'hub' | 'machine' | 'ponder';

export interface ActiveMachineRef {
  x: number;
  y: number;
  id: string;
}

export interface HudCallbacks {
  onSave: () => void;
  onToggleAudio: () => boolean;
  onToggleGoggles: () => void;
  onSelectHotbar: (index: number) => void;
  onEquipToHotbar: (itemId: string) => void;
  onToggleLayer: () => void;
  onRotate: () => void;
  onToggleDragBuild: () => void;
  onCraftItem: (itemId: string) => void;
  onDeliverToHub: (itemId: string, count: number) => void;
  onToggleAe2Channels: () => void;
  onToggleSandbox: () => void;
  onResetWorld: () => void;
  onAssembleContraption: (x: number, y: number) => void;
  onDisassembleContraption: (id: string) => void;
  onExitVehicle: () => void;
  onToggleGyro: (id: string) => void;
  onSpawnTrain: (x: number, y: number) => void;
  onUpgradeMekTier: (x: number, y: number) => void;
  onCaptureSpatial: (x: number, y: number) => void;
  onDeploySpatial: (x: number, y: number, key: string) => void;
  onAutocraft: (outputId: string, qty: number) => void;
  onEncodePattern: (outputId: string) => void;
  onOpenWirelessGrid: () => void;
  onEquipGear: (itemId: string) => void;
  onMineAction: (active: boolean) => void;
  onPlaceAction: () => void;
  onJumpAction: (active: boolean) => void;
}

export interface VirtualInputState {
  moveX: number;
  moveY: number;
  jumpHeld: boolean;
  mineHeld: boolean;
  pilotThrottle: number;
  pilotLift: number;
  pilotSteer: number;
}

const UNIVERSE_ORDER: UniverseId[] = ['base', 'create', 'aeronautics', 'mekanism', 'ae2', 'rs'];

export class MobileHUD {
  private root: HTMLElement;
  private cb: HudCallbacks;
  public input: VirtualInputState = {
    moveX: 0,
    moveY: 0,
    jumpHeld: false,
    mineHeld: false,
    pilotThrottle: 0,
    pilotLift: 0,
    pilotSteer: 0,
  };

  // Persistent HUD elements
  private statusTextEl!: HTMLElement;
  private audioBtn!: HTMLButtonElement;
  private gogglesBtn!: HTMLButtonElement;
  private toastEl!: HTMLElement;
  private hotbarEl!: HTMLElement;
  private hotbarTagEl!: HTMLElement;
  private quickToolsEl!: HTMLElement;
  private joystickZone!: HTMLElement;
  private joystickKnob!: HTMLElement;
  private actionPad!: HTMLElement;
  private pilotBar!: HTMLElement;
  private pilotTelemetry!: HTMLElement;

  // Modal elements
  private modalBackdrop!: HTMLElement;
  private modalBody!: HTMLElement;
  private modalTabBtns = new Map<ModalTab, HTMLButtonElement>();
  public isModalOpen = false;
  private activeTab: ModalTab = 'build';
  private activeUniverse: UniverseId = 'create';
  private activeSubCategory = 'Tout';
  private searchQuery = '';
  public activeMachine: ActiveMachineRef | null = null;
  private wirelessOpen = false;
  private toastTimer = 0;

  // Joystick pointer tracking
  private joyPointerId: number | null = null;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.cb = callbacks;
    this.buildShell();
  }

  private buildShell(): void {
    this.root.innerHTML = '';

    // 1. Clean Top Bar (Left status pill + 4 right buttons)
    const topBar = document.createElement('div');
    topBar.className = 'hud-top';

    const statusPill = document.createElement('div');
    statusPill.className = 'hud-status-pill';
    statusPill.innerHTML = `<span class="hud-status-dot"></span><span id="hud-status-text">Prairie Guimauve • Palier 1/5 • 60 FPS</span>`;
    this.statusTextEl = statusPill.querySelector('#hud-status-text') as HTMLElement;
    statusPill.addEventListener('click', () => this.openModal('hub'));

    const actions = document.createElement('div');
    actions.className = 'hud-top-actions';

    const saveBtn = this.makeIconBtn('💾', 'Sauvegarder', () => this.cb.onSave());
    this.audioBtn = this.makeIconBtn('🔊', 'Son ASMR On/Off', () => {
      const muted = this.cb.onToggleAudio();
      this.audioBtn.textContent = muted ? '🔇' : '🔊';
      this.audioBtn.classList.toggle('active', !muted);
    });
    this.audioBtn.classList.add('active');

    this.gogglesBtn = this.makeIconBtn('🥽', 'Lunettes / Réseaux', () => {
      this.cb.onToggleGoggles();
    });

    const menuBtn = this.makeIconBtn('☰', 'Menu', () => this.openModal(this.activeTab));
    menuBtn.classList.add('menu-btn');

    actions.append(saveBtn, this.audioBtn, this.gogglesBtn, menuBtn);
    topBar.append(statusPill, actions);

    // 2. Toast banner
    this.toastEl = document.createElement('div');
    this.toastEl.className = 'hud-toast';

    // 3. Hotbar Name Tag + Quick Tools + Hotbar
    this.hotbarTagEl = document.createElement('div');
    this.hotbarTagEl.className = 'hotbar-name-tag';

    this.quickToolsEl = document.createElement('div');
    this.quickToolsEl.className = 'hud-quick-tools';

    this.hotbarEl = document.createElement('div');
    this.hotbarEl.className = 'hud-hotbar';

    // 4. Left Virtual Joystick
    this.joystickZone = document.createElement('div');
    this.joystickZone.className = 'hud-joystick-zone';
    this.joystickKnob = document.createElement('div');
    this.joystickKnob.className = 'hud-joystick-knob';
    this.joystickZone.appendChild(this.joystickKnob);
    this.bindJoystick();

    // 5. Right Action Pad (Separated MINER/ASPIRER vs POSER/INTERAGIR + SAUT)
    this.actionPad = document.createElement('div');
    this.actionPad.className = 'hud-action-pad';

    const jumpBtn = document.createElement('button');
    jumpBtn.type = 'button';
    jumpBtn.className = 'action-gel-btn btn-jump';
    jumpBtn.innerHTML = `<span class="btn-ico">⬆️</span><span>SAUT / JET</span>`;
    this.bindHoldBtn(jumpBtn, (down) => {
      this.input.jumpHeld = down;
      this.cb.onJumpAction(down);
    });

    const mineBtn = document.createElement('button');
    mineBtn.type = 'button';
    mineBtn.className = 'action-gel-btn btn-mine';
    mineBtn.innerHTML = `<span class="btn-ico">⛏️</span><span>MINER</span>`;
    this.bindHoldBtn(mineBtn, (down) => {
      this.input.mineHeld = down;
      this.cb.onMineAction(down);
    });

    const placeBtn = document.createElement('button');
    placeBtn.type = 'button';
    placeBtn.className = 'action-gel-btn btn-place';
    placeBtn.innerHTML = `<span class="btn-ico">✨</span><span>POSER</span>`;
    placeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.cb.onPlaceAction();
    });

    this.actionPad.append(jumpBtn, mineBtn, placeBtn);

    // 6. Pilot HUD Bar (Auto-shown when piloting Aeronautics Airship/Rover or Train)
    this.pilotBar = document.createElement('div');
    this.pilotBar.className = 'hud-pilot-bar';
    this.pilotBar.style.display = 'none';

    const leftGrp = document.createElement('div');
    leftGrp.className = 'pilot-group';
    const leftBtn = this.makePilotHoldBtn('◀', (d) => (this.input.pilotSteer = d ? -1 : 0));
    const rightBtn = this.makePilotHoldBtn('▶', (d) => (this.input.pilotSteer = d ? 1 : 0));
    leftGrp.append(leftBtn, rightBtn);

    this.pilotTelemetry = document.createElement('div');
    this.pilotTelemetry.className = 'pilot-telemetry interactive';
    this.pilotTelemetry.title = 'Toucher pour activer/désactiver le Gyroscope';
    this.pilotTelemetry.innerHTML = `<span>🎈 VOL</span><span>0 km/h</span>`;
    this.pilotTelemetry.addEventListener('click', () => {
      if (this.currentRidingContraptionId) {
        this.cb.onToggleGyro(this.currentRidingContraptionId);
      }
    });

    const rightGrp = document.createElement('div');
    rightGrp.className = 'pilot-group';
    const upBtn = this.makePilotHoldBtn('▲', (d) => (this.input.pilotLift = d ? 1 : 0));
    const downBtn = this.makePilotHoldBtn('▼', (d) => (this.input.pilotLift = d ? -1 : 0));
    const landBtn = document.createElement('button');
    landBtn.type = 'button';
    landBtn.className = 'pilot-btn mint';
    landBtn.textContent = '⚓';
    landBtn.title = 'Réassembler au sol';
    landBtn.addEventListener('click', () => {
      if (this.currentRidingContraptionId) {
        this.cb.onDisassembleContraption(this.currentRidingContraptionId);
      }
    });
    const exitBtn = document.createElement('button');
    exitBtn.type = 'button';
    exitBtn.className = 'pilot-btn danger';
    exitBtn.textContent = 'Sortir';
    exitBtn.addEventListener('click', () => this.cb.onExitVehicle());

    rightGrp.append(upBtn, downBtn, landBtn, exitBtn);
    this.pilotBar.append(leftGrp, this.pilotTelemetry, rightGrp);

    // 7. Hierarchical Modal Menu
    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'hud-modal-backdrop hidden';
    this.modalBackdrop.addEventListener('click', (e) => {
      if (e.target === this.modalBackdrop) this.closeModal();
    });

    const modal = document.createElement('div');
    modal.className = 'hud-modal';

    const header = document.createElement('div');
    header.className = 'modal-header';

    const tabs = document.createElement('div');
    tabs.className = 'modal-tabs';
    const tabDefs: Array<[ModalTab, string]> = [
      ['bag', '🎒 Sac'],
      ['build', '🏗️ Construction'],
      ['hub', '🚀 HUB'],
      ['machine', '⚙️ Machine'],
      ['ponder', '📖 Ponder'],
    ];
    for (const [id, label] of tabDefs) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'modal-tab-btn';
      btn.textContent = label;
      btn.addEventListener('click', () => {
        this.activeTab = id;
        this.wirelessOpen = false;
        this.refreshModalContent();
      });
      this.modalTabBtns.set(id, btn);
      tabs.appendChild(btn);
    }

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'modal-close-btn';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', () => this.closeModal());

    header.append(tabs, closeBtn);

    this.modalBody = document.createElement('div');
    this.modalBody.className = 'modal-body';

    modal.append(header, this.modalBody);
    this.modalBackdrop.appendChild(modal);

    this.root.append(
      topBar,
      this.toastEl,
      this.hotbarTagEl,
      this.quickToolsEl,
      this.hotbarEl,
      this.joystickZone,
      this.actionPad,
      this.pilotBar,
      this.modalBackdrop
    );
  }

  private currentRidingContraptionId: string | null = null;
  private latestState: {
    world: SquishyWorld;
    player: PlayerState;
    inventory: Record<string, number>;
    progression: ProgressionManager;
    storage: StorageEngine;
    aero: AeronauticsEngine;
    create: CreateEngine;
    mek: MekanismEngine;
    settings: WorldSettings;
  } | null = null;

  public bindState(state: NonNullable<MobileHUD['latestState']>): void {
    this.latestState = state;
  }

  public showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
    }, 2400);
  }

  public openModal(tab: ModalTab): void {
    this.activeTab = tab;
    this.isModalOpen = true;
    this.modalBackdrop.classList.remove('hidden');
    this.refreshModalContent();
  }

  public openMachinePanel(ref: ActiveMachineRef): void {
    this.activeMachine = ref;
    this.wirelessOpen = false;
    this.openModal('machine');
  }

  public openWirelessTerminal(): void {
    this.wirelessOpen = true;
    this.openModal('machine');
  }

  public closeModal(): void {
    this.isModalOpen = false;
    this.modalBackdrop.classList.add('hidden');
  }

  public updateOverlay(fps: number): void {
    if (!this.latestState) return;
    const { world, player, inventory, progression, storage, aero } = this.latestState;
    const biome = world.getBiomeAt(Math.floor(player.x));
    const tierStr =
      progression.currentTier > 5 ? 'Palier MAX ✨' : `Palier ${progression.currentTier}/5`;
    this.statusTextEl.textContent = `${biome.name} • ${tierStr} • ${fps} FPS`;
    this.gogglesBtn.classList.toggle('active', player.gogglesOn);

    // Toggle Pilot HUD vs Standard Walking/Building HUD automatically!
    const ridingAero = aero.getById(player.ridingContraptionId);
    const ridingTrain = Boolean(player.ridingTrainId);
    this.currentRidingContraptionId = ridingAero?.id ?? null;

    const inVehicle = Boolean(ridingAero || ridingTrain);
    this.pilotBar.style.display = inVehicle ? 'flex' : 'none';
    this.joystickZone.style.display = inVehicle ? 'none' : 'grid';
    this.actionPad.style.display = inVehicle ? 'none' : 'grid';
    this.hotbarEl.style.display = inVehicle ? 'none' : 'flex';
    this.quickToolsEl.style.display = inVehicle ? 'none' : 'flex';
    this.hotbarTagEl.style.display = inVehicle ? 'none' : 'block';

    if (ridingAero) {
      const spd = Math.round(Math.hypot(ridingAero.vx, ridingAero.vy) * 10);
      const alt = Math.max(0, Math.round(36 - ridingAero.y));
      this.pilotTelemetry.innerHTML = `<span>🎈 Alt ${alt}m</span><span>${spd} u/s • Gyro ${ridingAero.gyroEnabled ? 'ON' : 'OFF'}</span>`;
    } else if (ridingTrain) {
      this.pilotTelemetry.innerHTML = `<span>🚂 TRAIN</span><span>Conduite libre</span>`;
    }

    // Update hotbar & quick tools
    this.renderHotbar(player, inventory, storage.summary.wirelessAvailable);
  }

  private lastHotbarSig = '';

  private renderHotbar(
    player: PlayerState,
    inventory: Record<string, number>,
    wirelessReady: boolean
  ): void {
    const selId = player.hotbar[player.selectedHotbar];
    const selDef = getBlock(selId);
    const sig = `${player.selectedHotbar}|${player.layerMode}|${player.placeRot}|${player.dragBuild}|${wirelessReady}|${player.hotbar
      .map((id) => `${id}:${inventory[id] ?? 0}`)
      .join(',')}`;
    if (sig === this.lastHotbarSig) return;
    this.lastHotbarSig = sig;

    const rotLabels = ['→', '↓', '←', '↑'];
    this.hotbarTagEl.textContent = selDef
      ? `${selDef.icon} ${selDef.name}`
      : 'Main libre';

    // Quick tool pills
    this.quickToolsEl.innerHTML = '';
    const layerBtn = document.createElement('button');
    layerBtn.type = 'button';
    layerBtn.className = `quick-pill-btn ${player.layerMode === 'bg' ? 'warn-active' : ''}`;
    layerBtn.textContent = player.layerMode === 'fg' ? '🧱 Avant' : '🖼️ Fond';
    layerBtn.addEventListener('click', () => this.cb.onToggleLayer());

    const rotBtn = document.createElement('button');
    rotBtn.type = 'button';
    rotBtn.className = 'quick-pill-btn';
    rotBtn.textContent = `↻ ${rotLabels[player.placeRot % 4]}`;
    rotBtn.addEventListener('click', () => this.cb.onRotate());

    const dragBtn = document.createElement('button');
    dragBtn.type = 'button';
    dragBtn.className = `quick-pill-btn ${player.dragBuild ? 'active' : ''}`;
    dragBtn.textContent = player.dragBuild ? '✏️ Glisser ON' : '✏️ Glisser';
    dragBtn.addEventListener('click', () => this.cb.onToggleDragBuild());

    this.quickToolsEl.append(layerBtn, rotBtn, dragBtn);

    if (wirelessReady || (inventory['wireless_portable_grid'] ?? 0) > 0) {
      const wBtn = document.createElement('button');
      wBtn.type = 'button';
      wBtn.className = 'quick-pill-btn active';
      wBtn.textContent = '📱 Grid';
      wBtn.addEventListener('click', () => this.cb.onOpenWirelessGrid());
      this.quickToolsEl.appendChild(wBtn);
    }

    // Hotbar slots (5 ergonomic slots)
    this.hotbarEl.innerHTML = '';
    player.hotbar.forEach((id, idx) => {
      const def = getBlock(id);
      const slot = document.createElement('button');
      slot.type = 'button';
      slot.className = `hotbar-slot ${idx === player.selectedHotbar ? 'selected' : ''}`;
      const cnt = inventory[id] ?? 0;
      slot.innerHTML = `
        <div class="hotbar-swatch" style="background:${def?.color ?? '#eee'}">${def?.icon ?? '•'}</div>
        <span class="hotbar-count">${def?.isTool ? '' : cnt > 999 ? '999+' : cnt}</span>
      `;
      slot.addEventListener('click', () => this.cb.onSelectHotbar(idx));
      this.hotbarEl.appendChild(slot);
    });
  }

  public refreshModalContent(): void {
    if (!this.isModalOpen || !this.latestState) return;
    for (const [id, btn] of this.modalTabBtns.entries()) {
      btn.classList.toggle('active', id === this.activeTab);
    }

    this.modalBody.innerHTML = '';
    switch (this.activeTab) {
      case 'bag':
        this.renderBagTab();
        break;
      case 'build':
        this.renderBuildTab();
        break;
      case 'hub':
        this.renderHubTab();
        break;
      case 'machine':
        this.renderMachineTab();
        break;
      case 'ponder':
        this.renderPonderTab();
        break;
    }
  }

  private renderBagTab(): void {
    const { inventory, player } = this.latestState!;
    const search = document.createElement('input');
    search.className = 'search-input';
    search.placeholder = '🔍 Rechercher dans ton sac…';
    search.value = this.searchQuery;
    search.addEventListener('input', () => {
      this.searchQuery = search.value;
      this.refreshModalContent();
    });
    this.modalBody.appendChild(search);

    const grid = document.createElement('div');
    grid.className = 'catalog-grid';

    const entries = Object.entries(inventory)
      .filter(([, count]) => count > 0)
      .map(([id, count]) => ({ id, count, def: getBlock(id) }))
      .filter((e) => {
        if (!e.def) return false;
        if (!this.searchQuery.trim()) return true;
        return e.def.name.toLowerCase().includes(this.searchQuery.toLowerCase());
      })
      .sort((a, b) => b.count - a.count);

    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'soft-panel';
      empty.innerHTML = `<h3>Sac vide 🫧</h3><p>Mine des blocs ou ouvre l’onglet Construction pour fabriquer tes machines !</p>`;
      this.modalBody.appendChild(empty);
      return;
    }

    for (const entry of entries) {
      const def = entry.def!;
      const card = document.createElement('div');
      card.className = 'catalog-card';
      card.innerHTML = `
        <div class="card-top">
          <div class="card-icon" style="background:${def.color}">${def.icon}</div>
          <div>
            <div class="card-title">${def.name}</div>
            <div class="card-sub">Qté : <strong>${entry.count}</strong></div>
          </div>
        </div>
        <div class="card-desc">${def.description}</div>
      `;

      const acts = document.createElement('div');
      acts.className = 'card-actions';

      if (def.placeable || def.isTool) {
        const eqBtn = document.createElement('button');
        eqBtn.type = 'button';
        eqBtn.className = 'gel-btn';
        eqBtn.textContent = player.hotbar.includes(def.id) ? 'Sélectionner' : 'Barre Rapide';
        eqBtn.addEventListener('click', () => {
          this.cb.onEquipToHotbar(def.id);
          this.closeModal();
        });
        acts.appendChild(eqBtn);
      }

      if (def.id === 'hydrogen_jetpack' || def.id === 'mekasuit' || def.id === 'wireless_portable_grid') {
        const useBtn = document.createElement('button');
        useBtn.type = 'button';
        useBtn.className = 'gel-btn sky';
        useBtn.textContent = def.id === 'wireless_portable_grid' ? 'Ouvrir' : 'Équiper';
        useBtn.addEventListener('click', () => {
          if (def.id === 'wireless_portable_grid') {
            this.cb.onOpenWirelessGrid();
          } else {
            this.cb.onEquipGear(def.id);
            this.refreshModalContent();
          }
        });
        acts.appendChild(useBtn);
      }

      card.appendChild(acts);
      grid.appendChild(card);
    }

    this.modalBody.appendChild(grid);
  }

  private renderBuildTab(): void {
    const { inventory, progression, settings } = this.latestState!;

    // Universe selector row (6 Universes)
    const uniRow = document.createElement('div');
    uniRow.className = 'pill-row';
    for (const u of UNIVERSE_ORDER) {
      const m = UNIVERSE_META[u];
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `filter-pill ${u === this.activeUniverse ? 'active' : ''}`;
      pill.textContent = `${m.icon} ${m.name}`;
      pill.addEventListener('click', () => {
        this.activeUniverse = u;
        this.activeSubCategory = 'Tout';
        this.refreshModalContent();
      });
      uniRow.appendChild(pill);
    }
    this.modalBody.appendChild(uniRow);

    // Sub-category selector row
    const subs = ['Tout', ...getSubCategoriesForUniverse(this.activeUniverse)];
    const subRow = document.createElement('div');
    subRow.className = 'pill-row';
    for (const sc of subs) {
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = `filter-pill sub ${sc === this.activeSubCategory ? 'active' : ''}`;
      pill.textContent = sc;
      pill.addEventListener('click', () => {
        this.activeSubCategory = sc;
        this.refreshModalContent();
      });
      subRow.appendChild(pill);
    }
    this.modalBody.appendChild(subRow);

    const blocks = getBlocksByUniverseAndSub(this.activeUniverse, this.activeSubCategory);
    const grid = document.createElement('div');
    grid.className = 'catalog-grid';

    for (const def of blocks) {
      const unlocked = progression.isBlockUnlocked(def.tier, settings.sandboxCreative);
      const have = inventory[def.id] ?? 0;
      const canCraft = progression.canCraft(def.id, inventory, settings.sandboxCreative);

      const card = document.createElement('div');
      card.className = `catalog-card ${unlocked ? '' : 'locked'}`;

      const recipeText = def.craftRecipe
        ? def.craftRecipe
            .map((ing) => `${ing.count}× ${getBlock(ing.id)?.name ?? ing.id}`)
            .join(' + ')
        : 'Ressource naturelle / gisement';

      card.innerHTML = `
        <div class="card-top">
          <div class="card-icon" style="background:${def.color}">${def.icon}</div>
          <div>
            <div class="card-title">${def.name}</div>
            <div class="card-sub">${unlocked ? `Sac : ${have}` : `🔒 Palier ${def.tier}`}</div>
          </div>
        </div>
        <div class="card-desc">${def.description}</div>
        <div class="card-recipe">${recipeText}</div>
      `;

      const acts = document.createElement('div');
      acts.className = 'card-actions';

      if (unlocked && (def.craftRecipe || settings.sandboxCreative)) {
        const craftBtn = document.createElement('button');
        craftBtn.type = 'button';
        craftBtn.className = 'gel-btn';
        craftBtn.disabled = !canCraft;
        craftBtn.textContent = settings.sandboxCreative ? '+ Obtenir' : `Craft ×${def.craftOutputCount ?? 1}`;
        craftBtn.addEventListener('click', () => {
          this.cb.onCraftItem(def.id);
          this.refreshModalContent();
        });
        acts.appendChild(craftBtn);
      }

      if (unlocked && (def.placeable || def.isTool) && (have > 0 || settings.sandboxCreative)) {
        const eqBtn = document.createElement('button');
        eqBtn.type = 'button';
        eqBtn.className = 'gel-btn secondary';
        eqBtn.textContent = 'Poser';
        eqBtn.addEventListener('click', () => {
          if (have === 0 && settings.sandboxCreative) {
            this.cb.onCraftItem(def.id);
          }
          this.cb.onEquipToHotbar(def.id);
          this.closeModal();
        });
        acts.appendChild(eqBtn);
      }

      card.appendChild(acts);
      grid.appendChild(card);
    }

    this.modalBody.appendChild(grid);
  }

  private renderHubTab(): void {
    const { progression, inventory, mek, storage } = this.latestState!;
    const activeTier = progression.getActiveTierDef();

    const banner = document.createElement('div');
    banner.className = 'soft-panel';
    if (activeTier) {
      banner.innerHTML = `
        <h3>🚀 ${activeTier.title}</h3>
        <p>${activeTier.subtitle} — <em>${activeTier.unlockSummary}</em></p>
        <p><span class="badge mint">Astuce</span> Relie un Tapis Roulant directement au Terminal HUB ou à l’Ascenseur Spatial pour livrer automatiquement !</p>
      `;

      for (const req of activeTier.requirements) {
        const done = progression.getDeliveredCount(activeTier.tier, req.id);
        const pct = Math.min(100, Math.round((done / req.count) * 100));
        const def = getBlock(req.id);
        const inBag = inventory[req.id] ?? 0;

        const row = document.createElement('div');
        row.style.marginBottom = '10px';
        row.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;font-size:12px;font-weight:800;">
            <span>${def?.icon ?? '📦'} ${def?.name ?? req.id}</span>
            <span>${done} / ${req.count} (${pct}%)</span>
          </div>
          <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
        `;

        if (done < req.count && inBag > 0) {
          const delBtn = document.createElement('button');
          delBtn.type = 'button';
          delBtn.className = 'gel-btn';
          delBtn.style.marginTop = '4px';
          const amt = Math.min(inBag, req.count - done);
          delBtn.textContent = `Livrer ${amt}× depuis le Sac`;
          delBtn.addEventListener('click', () => {
            this.cb.onDeliverToHub(req.id, amt);
            this.refreshModalContent();
          });
          row.appendChild(delBtn);
        }

        banner.appendChild(row);
      }
    } else {
      banner.innerHTML = `
        <h3>🎉 Ascenseur Spatial Lancé — Tous les 5 Paliers Complétés !</h3>
        <p>Tu as maîtrisé Create, Aeronautics, Mekanism, Applied Energistics 2 et Refined Storage dans un monde 100 % squishy !</p>
      `;
    }
    this.modalBody.appendChild(banner);

    // Global Factory Telemetry
    const stats = document.createElement('div');
    stats.className = 'soft-panel';
    stats.innerHTML = `
      <h3>📊 Télémétrie Globale de l’Usine</h3>
      <p>⚡ Réseau FE Mekanism : <strong>${mek.totalFeGen} FE/t</strong> • Stocké : <strong>${mek.totalFeStored} / ${mek.totalFeCapacity} FE</strong></p>
      <p>💠 Réseau Numérique ME/RS : <strong>${storage.summary.online ? 'EN LIGNE' : 'Hors-ligne'}</strong> • Objets : <strong>${storage.summary.usedItems} / ${storage.summary.capacityItems}</strong></p>
    `;
    this.modalBody.appendChild(stats);

    // Roadmap of all 5 Tiers
    for (const t of HUB_TIERS) {
      const done = progression.currentTier > t.tier;
      const card = document.createElement('div');
      card.className = 'soft-panel';
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;">
          <h3>${done ? '✅' : progression.currentTier === t.tier ? '⏳' : '🔒'} ${t.title}</h3>
          <span class="badge ${done ? 'mint' : 'sky'}">${UNIVERSE_META[t.universe].name}</span>
        </div>
        <p>${t.unlockSummary}</p>
      `;
      this.modalBody.appendChild(card);
    }
  }

  private renderMachineTab(): void {
    const { world, inventory, storage } = this.latestState!;

    // Wireless Portable Grid OR ME/RS Terminal
    const tile = this.activeMachine ? world.getTile(this.activeMachine.x, this.activeMachine.y) : null;
    const def = this.activeMachine ? getBlock(tile?.fg ?? this.activeMachine.id) : null;

    const isDigitalTerminal =
      this.wirelessOpen ||
      (def &&
        (def.id === 'me_terminal' ||
          def.id === 'me_crafting_terminal' ||
          def.id === 'me_pattern_terminal' ||
          def.id === 'rs_grid' ||
          def.id === 'rs_crafting_grid' ||
          def.id === 'rs_pattern_grid' ||
          def.id === 'me_controller' ||
          def.id === 'rs_controller' ||
          def.id === 'me_drive' ||
          def.id === 'rs_disk_drive'));

    if (isDigitalTerminal) {
      this.renderDigitalTerminalPanel(storage, world, inventory);
      return;
    }

    if (!this.activeMachine || !tile || !def) {
      const empty = document.createElement('div');
      empty.className = 'soft-panel';
      empty.innerHTML = `
        <h3>⚙️ Aucune machine sélectionnée</h3>
        <p>Touche une machine dans le monde (Presse, Assembleur Physique, Coffre, Terminal ME/RS, Gare, Port IO Spatial, Usine Mekanism…) avec le bouton <strong>POSER / INTERAGIR</strong> ou en tapant directement dessus !</p>
      `;
      this.modalBody.appendChild(empty);
      return;
    }

    const { x, y } = this.activeMachine;
    const header = document.createElement('div');
    header.className = 'soft-panel';
    header.innerHTML = `
      <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;">
        <div class="card-icon" style="background:${def.color}">${def.icon}</div>
        <div>
          <h3 style="margin:0;">${def.name}</h3>
          <div class="card-sub">Position (${x}, ${y}) • ${UNIVERSE_META[def.universe].name}</div>
        </div>
      </div>
      <p>${def.description}</p>
    `;

    // 1. Physics Assembler (Aeronautics)
    if (def.id === 'physics_assembler') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gel-btn sky';
      btn.textContent = '🎈 Assembler en Dirigeable / Véhicule Physique !';
      btn.addEventListener('click', () => {
        this.cb.onAssembleContraption(x, y);
        this.closeModal();
      });
      header.appendChild(btn);
    }

    // 2. Train Station
    if (def.id === 'train_station') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gel-btn secondary';
      btn.textContent = '🚂 Invoquer & Embarquer dans un Train Squishy';
      btn.addEventListener('click', () => {
        this.cb.onSpawnTrain(x, y);
        this.closeModal();
      });
      header.appendChild(btn);
    }

    // 3. Create Speed Controller / Clutch
    if (def.id === 'speed_controller') {
      const cur = tile.meta?.targetRpm ?? 32;
      const wrap = document.createElement('div');
      wrap.innerHTML = `<p>Vitesse réglée : <strong>${cur} RPM</strong></p>`;
      const row = document.createElement('div');
      row.className = 'pill-row';
      for (const rpm of [8, 16, 32, 64, 128, 256]) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `filter-pill ${cur === rpm ? 'active' : ''}`;
        b.textContent = `${rpm} RPM`;
        b.addEventListener('click', () => {
          if (!tile.meta) tile.meta = {};
          tile.meta.targetRpm = rpm;
          this.refreshModalContent();
        });
        row.appendChild(b);
      }
      wrap.appendChild(row);
      header.appendChild(wrap);
    }

    if (def.id === 'clutch') {
      const off = Boolean(tile.meta?.clutchOff);
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gel-btn';
      b.textContent = off ? '▶️ Réactiver la transmission' : '⏸️ Couper la transmission';
      b.addEventListener('click', () => {
        if (!tile.meta) tile.meta = {};
        tile.meta.clutchOff = !off;
        this.refreshModalContent();
      });
      header.appendChild(b);
    }

    // 4. Spatial IO Port (AE2 Spatial Storage!)
    if (def.id === 'spatial_io_port') {
      const capBtn = document.createElement('button');
      capBtn.type = 'button';
      capBtn.className = 'gel-btn sky';
      capBtn.textContent = '💾 Capturer la zone des Pylônes Spatiaux';
      capBtn.addEventListener('click', () => {
        this.cb.onCaptureSpatial(x, y);
        this.refreshModalContent();
      });
      header.appendChild(capBtn);

      const cellKeys = Object.keys(storage.spatialCells);
      if (cellKeys.length > 0) {
        const list = document.createElement('div');
        list.style.marginTop = '10px';
        for (const ck of cellKeys) {
          const snap = storage.spatialCells[ck];
          const depBtn = document.createElement('button');
          depBtn.type = 'button';
          depBtn.className = 'gel-btn';
          depBtn.style.marginBottom = '6px';
          depBtn.textContent = `✨ Redéployer : ${snap.name}`;
          depBtn.addEventListener('click', () => {
            this.cb.onDeploySpatial(x, y, ck);
            this.closeModal();
          });
          list.appendChild(depBtn);
        }
        header.appendChild(list);
      }
    }

    // 5. Export Bus / Exporter / Constructor / Brass Tunnel Filter
    if (
      def.id === 'me_export_bus' ||
      def.id === 'rs_exporter' ||
      def.id === 'formation_plane' ||
      def.id === 'rs_constructor' ||
      def.id === 'brass_tunnel'
    ) {
      const fRow = document.createElement('div');
      fRow.innerHTML = `<p>Filtre actif : <strong>${getBlock(tile.meta?.filterItem)?.name ?? 'Aucun'}</strong></p>`;
      const choices = [
        'iron_ore',
        'iron_ingot',
        'iron_plate',
        'copper_plate',
        'andesite_alloy',
        'brass_ingot',
        'osmium_ingot',
        'certus_quartz',
        'foundation_gel',
      ];
      const pills = document.createElement('div');
      pills.className = 'pill-row';
      for (const cid of choices) {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = `filter-pill ${tile.meta?.filterItem === cid ? 'active' : ''}`;
        b.textContent = `${getBlock(cid)?.icon ?? ''} ${getBlock(cid)?.name ?? cid}`;
        b.addEventListener('click', () => {
          if (!tile.meta) tile.meta = {};
          tile.meta.filterItem = cid;
          this.refreshModalContent();
        });
        pills.appendChild(b);
      }
      fRow.appendChild(pills);
      header.appendChild(fRow);
    }

    // 6. Mekanism Machine Status & Tier Installer Upgrade
    if (def.mekMachine) {
      const fe = Math.round(tile.meta?.fe ?? 0);
      const cap = Math.round(tile.meta?.feCap ?? def.feCap ?? 20000);
      const tier = tile.meta?.mekTier ?? 'basic';
      const info = document.createElement('div');
      info.innerHTML = `
        <p>⚡ Énergie : <strong>${fe} / ${cap} FE</strong> • Niveau Usine : <span class="badge mint">${tier.toUpperCase()}</span></p>
      `;
      if (tier !== 'ultimate') {
        const upBtn = document.createElement('button');
        upBtn.type = 'button';
        upBtn.className = 'gel-btn secondary';
        upBtn.textContent = '⬆️ Appliquer Tier Installer (Usine Parallèle)';
        upBtn.addEventListener('click', () => {
          this.cb.onUpgradeMekTier(x, y);
          this.refreshModalContent();
        });
        info.appendChild(upBtn);
      }
      header.appendChild(info);
    }

    // 7. Kinetic Status
    if (def.kinetic) {
      const kInfo = document.createElement('p');
      kInfo.innerHTML = `⚙️ Cinétique : <strong>${tile.meta?.rpm ?? 0} RPM</strong> • Charge : <strong>${tile.meta?.suLoad ?? 0} / ${tile.meta?.suCap ?? 0} SU</strong> ${
        tile.meta?.overstressed ? '<span class="badge warn">SURCHARGE !</span>' : ''
      }`;
      header.appendChild(kInfo);
    }

    this.modalBody.appendChild(header);

    // 8. Machine Inventory Transfer (Chest, Vault, Auto-Miner, Digital Miner, Mekanism, Inscriber, Meteor Core)
    if (
      def.id === 'storage_chest' ||
      def.id === 'item_vault' ||
      def.id === 'auto_miner' ||
      def.id === 'digital_miner' ||
      def.id === 'inscriber' ||
      def.id === 'meteor_chest' ||
      def.id === 'crystal_accelerator' ||
      def.mekMachine
    ) {
      if (!tile.meta) tile.meta = {};
      if (!tile.meta.inventory) tile.meta.inventory = {};
      const mInv = tile.meta.inventory;

      const invPanel = document.createElement('div');
      invPanel.className = 'soft-panel';
      invPanel.innerHTML = `<h3>📦 Stock interne de la machine</h3>`;

      const takeAllBtn = document.createElement('button');
      takeAllBtn.type = 'button';
      takeAllBtn.className = 'gel-btn';
      takeAllBtn.style.marginBottom = '8px';
      takeAllBtn.textContent = '⬇️ Tout récupérer dans le Sac';
      takeAllBtn.addEventListener('click', () => {
        for (const [k, v] of Object.entries(mInv)) {
          if (v > 0) {
            inventory[k] = (inventory[k] ?? 0) + v;
            delete mInv[k];
          }
        }
        this.showToast('Objets transférés dans le Sac !');
        this.refreshModalContent();
      });
      invPanel.appendChild(takeAllBtn);

      const mEntries = Object.entries(mInv).filter(([, c]) => c > 0);
      if (mEntries.length === 0) {
        const p = document.createElement('p');
        p.textContent = 'Vide pour le moment.';
        invPanel.appendChild(p);
      } else {
        const row = document.createElement('div');
        row.className = 'pill-row';
        row.style.flexWrap = 'wrap';
        for (const [k, c] of mEntries) {
          const bDef = getBlock(k);
          const chip = document.createElement('button');
          chip.type = 'button';
          chip.className = 'filter-pill';
          chip.textContent = `${bDef?.icon ?? '📦'} ${bDef?.name ?? k} ×${c}`;
          chip.addEventListener('click', () => {
            inventory[k] = (inventory[k] ?? 0) + c;
            delete mInv[k];
            this.refreshModalContent();
          });
          row.appendChild(chip);
        }
        invPanel.appendChild(row);
      }

      // Deposit ores/materials from Bag into Machine
      const depHeader = document.createElement('p');
      depHeader.style.marginTop = '8px';
      depHeader.innerHTML = `<strong>Déposer depuis le Sac :</strong>`;
      invPanel.appendChild(depHeader);

      const depRow = document.createElement('div');
      depRow.className = 'pill-row';
      depRow.style.flexWrap = 'wrap';
      for (const [k, c] of Object.entries(inventory)) {
        if (c <= 0) continue;
        const bDef = getBlock(k);
        if (!bDef || bDef.isTool) continue;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'filter-pill sub';
        chip.textContent = `+ ${bDef.icon} ${bDef.name} (${c})`;
        chip.addEventListener('click', () => {
          const move = Math.min(8, inventory[k] ?? 0);
          if (move > 0) {
            inventory[k] -= move;
            if (inventory[k] <= 0) delete inventory[k];
            mInv[k] = (mInv[k] ?? 0) + move;
            this.refreshModalContent();
          }
        });
        depRow.appendChild(chip);
      }
      invPanel.appendChild(depRow);
      this.modalBody.appendChild(invPanel);
    }
  }

  private renderDigitalTerminalPanel(
    storage: StorageEngine,
    world: SquishyWorld,
    inventory: Record<string, number>
  ): void {
    const s = storage.summary;
    const head = document.createElement('div');
    head.className = 'soft-panel';
    head.innerHTML = `
      <h3>💠 Terminal Numérique Unifié AE2 / RS ${this.wirelessOpen ? '(Sans-Fil 📶)' : ''}</h3>
      <p>
        Statut : <span class="badge ${s.online ? 'mint' : 'warn'}">${s.online ? 'EN LIGNE' : s.overloaded ? 'CANAUX SATURÉS' : 'HORS-LIGNE'}</span>
        ${s.channelsMode ? `<span class="badge sky">Canaux AE2 : ${s.usedChannels}/${s.maxChannels}</span>` : `<span class="badge sky">Canaux : Illimités (RS)</span>`}
        ${s.quantumLinked ? `<span class="badge mint">🌀 Pont Quantique</span>` : ''}
      </p>
      <p>Stock Objets : <strong>${s.usedItems} / ${s.capacityItems}</strong> • Fluides : <strong>${s.usedFluids} / ${s.capacityFluids} mB</strong> • Jobs Autocraft : <strong>${storage.jobs.length}</strong></p>
    `;

    const depAll = document.createElement('button');
    depAll.type = 'button';
    depAll.className = 'gel-btn sky';
    depAll.textContent = '🧲 Tout déposer (Ressources du Sac → Réseau)';
    depAll.disabled = !s.online;
    depAll.addEventListener('click', () => {
      let moved = 0;
      for (const [k, v] of Object.entries(inventory)) {
        const d = getBlock(k);
        if (!d || d.isTool || d.placeable) continue;
        const stored = storage.insertItem(k, v, world);
        if (stored > 0) {
          inventory[k] -= stored;
          if (inventory[k] <= 0) delete inventory[k];
          moved += stored;
        }
      }
      this.showToast(moved > 0 ? `${moved} ressources absorbées en lumière liquide !` : 'Rien à déposer.');
      this.refreshModalContent();
    });
    head.appendChild(depAll);
    this.modalBody.appendChild(head);

    // Stored Items Withdraw Grid
    const stockPanel = document.createElement('div');
    stockPanel.className = 'soft-panel';
    stockPanel.innerHTML = `<h3>💾 Objets stockés (touche pour retirer ×8)</h3>`;
    const itemEntries = Object.entries(s.items).filter(([, c]) => c > 0);
    if (itemEntries.length === 0) {
      const p = document.createElement('p');
      p.textContent = 'Connecte un ME Drive / RS Disk Drive ou un Storage Bus sur un Coffre !';
      stockPanel.appendChild(p);
    } else {
      const row = document.createElement('div');
      row.className = 'pill-row';
      row.style.flexWrap = 'wrap';
      for (const [id, count] of itemEntries) {
        const d = getBlock(id);
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'filter-pill';
        btn.textContent = `${d?.icon ?? '📦'} ${d?.name ?? id} ×${count}`;
        btn.addEventListener('click', () => {
          const got = storage.extractItem(id, Math.min(8, count), world);
          if (got > 0) {
            inventory[id] = (inventory[id] ?? 0) + got;
            this.refreshModalContent();
          }
        });
        row.appendChild(btn);
      }
      stockPanel.appendChild(row);
    }
    this.modalBody.appendChild(stockPanel);

    // 1-Touch Crafting & Autocrafting Patterns
    const autoPanel = document.createElement('div');
    autoPanel.className = 'soft-panel';
    autoPanel.innerHTML = `<h3>🧬 Autocrafting & Motifs Encodés (1 Toucher)</h3>`;
    const patGrid = document.createElement('div');
    patGrid.className = 'catalog-grid';
    for (const pid of storage.encodedPatterns) {
      const d = getBlock(pid);
      if (!d) continue;
      const card = document.createElement('div');
      card.className = 'catalog-card';
      card.innerHTML = `
        <div class="card-top">
          <div class="card-icon" style="background:${d.color}">${d.icon}</div>
          <div class="card-title">${d.name}</div>
        </div>
        <div class="card-recipe">${(d.craftRecipe ?? [])
          .map((i) => `${i.count}× ${getBlock(i.id)?.name ?? i.id}`)
          .join(' + ')}</div>
      `;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gel-btn';
      btn.textContent = '⚡ Autocraft ×1';
      btn.addEventListener('click', () => {
        this.cb.onAutocraft(pid, 1);
        this.refreshModalContent();
      });
      card.appendChild(btn);
      patGrid.appendChild(card);
    }
    autoPanel.appendChild(patGrid);

    // Quick Pattern Encoder
    const encTitle = document.createElement('p');
    encTitle.style.marginTop = '10px';
    encTitle.innerHTML = `<strong>📐 Encoder un nouveau motif :</strong>`;
    autoPanel.appendChild(encTitle);
    const encRow = document.createElement('div');
    encRow.className = 'pill-row';
    for (const b of ALL_BLOCKS.filter((x) => x.craftRecipe && !storage.encodedPatterns.includes(x.id)).slice(0, 12)) {
      const pb = document.createElement('button');
      pb.type = 'button';
      pb.className = 'filter-pill sub';
      pb.textContent = `+ ${b.icon} ${b.name}`;
      pb.addEventListener('click', () => {
        this.cb.onEncodePattern(b.id);
        this.refreshModalContent();
      });
      encRow.appendChild(pb);
    }
    autoPanel.appendChild(encRow);
    this.modalBody.appendChild(autoPanel);
  }

  private renderPonderTab(): void {
    const { settings } = this.latestState!;

    // Settings toggles
    const cfg = document.createElement('div');
    cfg.className = 'soft-panel';
    cfg.innerHTML = `<h3>🎛️ Options & Modes de Jeu</h3>`;

    const row1 = document.createElement('div');
    row1.className = 'toggle-row';
    row1.innerHTML = `<div><strong>Mode Canaux AE2</strong><div class="card-sub">Limite 8 ch (Fluix/Smart) & 32 ch (Dense/Controller). Désactivé = style RS libre.</div></div>`;
    const chBtn = document.createElement('button');
    chBtn.type = 'button';
    chBtn.className = `quick-pill-btn ${settings.ae2ChannelsMode ? 'active' : ''}`;
    chBtn.textContent = settings.ae2ChannelsMode ? 'ACTIVÉ' : 'DÉSACTIVÉ';
    chBtn.addEventListener('click', () => {
      this.cb.onToggleAe2Channels();
      this.refreshModalContent();
    });
    row1.appendChild(chBtn);

    const row2 = document.createElement('div');
    row2.className = 'toggle-row';
    row2.innerHTML = `<div><strong>Mode Créatif / Sandbox</strong><div class="card-sub">Débloque les 5 Paliers et l’obtention instantanée de toutes les machines.</div></div>`;
    const sbBtn = document.createElement('button');
    sbBtn.type = 'button';
    sbBtn.className = `quick-pill-btn ${settings.sandboxCreative ? 'warn-active' : ''}`;
    sbBtn.textContent = settings.sandboxCreative ? 'CRÉATIF ON' : 'SURVIE HUB';
    sbBtn.addEventListener('click', () => {
      this.cb.onToggleSandbox();
      this.refreshModalContent();
    });
    row2.appendChild(sbBtn);

    const row3 = document.createElement('div');
    row3.className = 'toggle-row';
    row3.innerHTML = `<div><strong>Nouveau Monde</strong><div class="card-sub">Réinitialise la sauvegarde locale IndexedDB.</div></div>`;
    const rstBtn = document.createElement('button');
    rstBtn.type = 'button';
    rstBtn.className = 'quick-pill-btn';
    rstBtn.textContent = '♻️ Réinitialiser';
    rstBtn.addEventListener('click', () => this.cb.onResetWorld());
    row3.appendChild(rstBtn);

    cfg.append(row1, row2, row3);
    this.modalBody.appendChild(cfg);

    // Visual Ponder Cards for all 5 Mods!
    const guides: Array<[string, string]> = [
      [
        '⚙️ Palier 1 — Create (Cinétique, Presse & Frogports)',
        'Relie une Roue à Eau (au contact d’Eau Gel = x2 !), une Éolienne (+Voiles) ou un Moteur à Vapeur à des Arbres, Engrenages (Grand→Petit = x2 RPM !) et Tapis Roulants. Pose une Presse Mécanique au-dessus d’un tapis pour voir les lingots s’aplatir comme de la pâte molle ! Pose deux Frogports au-dessus de coffres pour expédier des colis rebondissants.',
      ],
      [
        '🎈 Palier 2 — Create: Aeronautics (Dirigeables & Rovers)',
        'Construis un pont avec un Assembleur Physique, un Siège de Pilote, des Enveloppes de Ballon ou Blocs de Levitite (portance), et des Hélices ou Pneus Tout-Terrain (+ Tunnelier Borehead). Touche l’Assembleur Physique -> Assembler ! Tu peux marcher sur le pont en plein vol et les machines embarquées continuent de tourner !',
      ],
      [
        '⚡ Palier 3 — Mekanism (FE, Usines x5 & Digital Miner)',
        'Produis des FE (Solaire, Éolienne, Fission, Fusion), recharge ton Jetpack & ta MekaSuit sur un Chargepad, applique des Tier Installers sur les machines pour les transformer en Usines parallèles, et déploie un Digital Miner qui aspire les minerais par rayon laser !',
      ],
      [
        '💠 Paliers 4 & 5 — AE2 & Refined Storage (Spatial & Autocraft)',
        'Pose un ME Controller ou RS Controller + un ME Drive / Disk Drive + un Terminal/Grid. Relie Coffres et Item Vaults via Storage Bus / External Storage, aspire les objets des tapis en goutte liquide via Import Bus / Importer, et capture une usine entière dans une Cellule Spatiale avec des Pylônes Spatiaux + Port IO Spatial !',
      ],
      [
        '📱 Contrôles Tactiles iPhone 16e & Clavier',
        'Pouce gauche : joystick (ou ZQSD/WASD). Pouce droit : SAUT/JET, MINER, POSER. Touche l’écran pour viser un bloc ou active « Glisser » pour tracer une ligne de tapis/murs d’un seul doigt ! Touche une machine pour ouvrir son panneau.',
      ],
    ];

    for (const [title, text] of guides) {
      const p = document.createElement('div');
      p.className = 'soft-panel';
      p.innerHTML = `<h3>${title}</h3><p>${text}</p>`;
      this.modalBody.appendChild(p);
    }
  }

  private makeIconBtn(ico: string, title: string, onClick: () => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'gel-icon-btn';
    btn.textContent = ico;
    btn.title = title;
    btn.setAttribute('aria-label', title);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  private makePilotHoldBtn(label: string, onChange: (down: boolean) => void): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'pilot-btn';
    btn.textContent = label;
    this.bindHoldBtn(btn, onChange);
    return btn;
  }

  private bindHoldBtn(btn: HTMLElement, onChange: (down: boolean) => void): void {
    const down = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.add('pressed');
      onChange(true);
    };
    const up = (e: PointerEvent) => {
      e.preventDefault();
      e.stopPropagation();
      btn.classList.remove('pressed');
      onChange(false);
    };
    btn.addEventListener('pointerdown', down);
    btn.addEventListener('pointerup', up);
    btn.addEventListener('pointercancel', up);
    btn.addEventListener('pointerleave', up);
  }

  private bindJoystick(): void {
    const maxR = 34;

    const updateFromEvent = (e: PointerEvent) => {
      const rect = this.joystickZone.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      let dx = e.clientX - cx;
      let dy = e.clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      this.joystickKnob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.input.moveX = Math.abs(dx / maxR) < 0.14 ? 0 : dx / maxR;
      this.input.moveY = Math.abs(dy / maxR) < 0.14 ? 0 : dy / maxR;
    };

    this.joystickZone.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.joyPointerId = e.pointerId;
      this.joystickZone.setPointerCapture(e.pointerId);
      updateFromEvent(e);
    });

    this.joystickZone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== this.joyPointerId) return;
      e.preventDefault();
      updateFromEvent(e);
    });

    const reset = (e: PointerEvent) => {
      if (e.pointerId !== this.joyPointerId) return;
      this.joyPointerId = null;
      this.joystickKnob.style.transform = 'translate(0px, 0px)';
      this.input.moveX = 0;
      this.input.moveY = 0;
    };
    this.joystickZone.addEventListener('pointerup', reset);
    this.joystickZone.addEventListener('pointercancel', reset);
  }
}
