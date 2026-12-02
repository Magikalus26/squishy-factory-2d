export type UniverseId = 'base' | 'create' | 'aeronautics' | 'mekanism' | 'ae2' | 'rs';

export type BlockShape =
  | 'full'
  | 'slab_bottom'
  | 'slab_top'
  | 'slab_left'
  | 'slab_right'
  | 'stair'
  | 'machine'
  | 'pipe'
  | 'cable'
  | 'belt'
  | 'transparent'
  | 'item_only';

export type LayerMode = 'fg' | 'bg';

export type BiomeId =
  | 'marshmallow_meadow'
  | 'caramel_canyon'
  | 'mint_forest'
  | 'crystal_mountains'
  | 'bubble_swamp'
  | 'magma_gel_crater';

export type ResourcePurity = 'impure' | 'normal' | 'pure';

export type MekanismTier = 'basic' | 'advanced' | 'elite' | 'ultimate';

export interface Ingredient {
  id: string;
  count: number;
}

export interface BlockDef {
  id: string;
  name: string;
  universe: UniverseId;
  subCategory: string;
  shape: BlockShape;
  solid: boolean;
  color: string;
  accent: string;
  icon: string;
  description: string;
  tier: number; // 0 = Starter, 1..5 = HUB Tiers
  placeable: boolean;
  canBeBg?: boolean;
  isTool?: boolean;
  hardness?: number;
  craftRecipe?: Ingredient[];
  craftOutputCount?: number;
  // Create kinetic properties
  suGen?: number;
  suUse?: number;
  baseRpm?: number;
  kinetic?: boolean;
  isFluidPipe?: boolean;
  isFluidTank?: boolean;
  // Aeronautics properties
  aeroMass?: number;
  aeroLift?: number;
  aeroThrust?: number;
  aeroWheel?: boolean;
  aeroSeat?: boolean;
  aeroBore?: boolean;
  // Mekanism properties
  feGen?: number;
  feUse?: number;
  feCap?: number;
  mekMachine?: boolean;
  // Storage (AE2 / RS) properties
  storageNet?: 'ae2' | 'rs' | 'both';
  channelCost?: number;
  channelCap?: number;
  diskCapacity?: number;
}

export interface TileMeta {
  // Kinetic
  rpm?: number;
  dir?: number; // +1 or -1
  suLoad?: number;
  suCap?: number;
  overstressed?: boolean;
  targetRpm?: number;
  clutchOff?: boolean;
  inverted?: boolean;
  // Fluids / Gas
  fluidType?: string;
  fluidAmt?: number;
  fluidCap?: number;
  bulge?: number;
  // Energy (FE)
  fe?: number;
  feCap?: number;
  // Processing
  progress?: number;
  active?: boolean;
  inputItem?: string;
  outputItem?: string;
  mekTier?: MekanismTier;
  pressSquish?: number; // 0..1 visual flattening state
  // Storage / Inventories
  inventory?: Record<string, number>;
  disks?: string[]; // cell/disk IDs
  filterItem?: string;
  patternOutput?: string;
  spatialData?: SpatialSnapshot;
  // Satisfactory resource node
  nodeResource?: string;
  nodePurity?: ResourcePurity;
  // Glue & linking
  glued?: boolean;
  quantumFreq?: number;
  // Misc
  label?: string;
}

export interface TileCell {
  fg: string | null;
  bg: string | null;
  rot: number; // 0=R, 1=D, 2=L, 3=U
  meta?: TileMeta;
}

export interface SpringState {
  sx: number;
  sy: number;
  vx: number;
  vy: number;
  sinkY: number;
  sinkVy: number;
  wobble: number;
}

export interface BeltItem {
  id: string;
  itemId: string;
  x: number; // world tile coords (float)
  y: number;
  vx: number;
  vy: number;
  bounce: number;
  squish: number; // 0..1 when under mechanical press!
  isPackage?: boolean;
  packageContents?: Record<string, number>;
}

export interface FrogParcel {
  id: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number; // 0..1
  itemId: string;
  count: number;
}

export interface TrainEntity {
  id: string;
  x: number;
  y: number;
  vx: number;
  dir: number;
  color: string;
  cargo: Record<string, number>;
  autoMode: boolean;
  bounce: number;
}

export interface ContraptionBlock {
  rx: number; // relative integer offset from center of mass
  ry: number;
  id: string;
  rot: number;
  meta?: TileMeta;
}

export interface Contraption {
  id: string;
  x: number; // world float tile coords
  y: number;
  vx: number;
  vy: number;
  angle: number;
  vAngle: number;
  blocks: ContraptionBlock[];
  mass: number;
  liftCapacity: number;
  thrustPower: number;
  hasWheels: boolean;
  hasGyro: boolean;
  gyroEnabled: boolean;
  throttle: number; // -1..1
  liftInput: number; // -1..1
  steerInput: number; // -1..1
  squishBounce: number;
}

export interface AbsorbingDrop {
  id: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  t: number;
  color: string;
  itemId: string;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  kind: 'gel' | 'bubble' | 'spark' | 'ring' | 'droplet';
}

export interface LaserBeamFX {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
}

export interface SpatialSnapshot {
  width: number;
  height: number;
  cells: Array<{ rx: number; ry: number; cell: TileCell }>;
  name: string;
}

export interface AutocraftJob {
  id: string;
  outputId: string;
  remaining: number;
  progress: number;
  crafterX: number;
  crafterY: number;
}

export interface StorageNetworkSummary {
  online: boolean;
  controllerCount: number;
  usedChannels: number;
  maxChannels: number;
  channelsMode: boolean;
  overloaded: boolean;
  usedItems: number;
  capacityItems: number;
  usedFluids: number;
  capacityFluids: number;
  items: Record<string, number>;
  fluids: Record<string, number>;
  patterns: string[];
  wirelessAvailable: boolean;
  quantumLinked: boolean;
  nodeCoords: Array<{ x: number; y: number }>;
  cableCoords: Array<{ x: number; y: number }>;
}

export interface MachineRecipe {
  id: string;
  machine:
    | 'press'
    | 'mixer'
    | 'mill'
    | 'crush'
    | 'saw'
    | 'fan_wash'
    | 'fan_smelt'
    | 'infuser'
    | 'enrichment'
    | 'mek_crusher'
    | 'smelter'
    | 'osmium_comp'
    | 'purification'
    | 'injection'
    | 'dissolution'
    | 'washer'
    | 'crystallizer'
    | 'electrolytic'
    | 'prc'
    | 'inscriber'
    | 'sps';
  input: string;
  inputCount?: number;
  secondary?: string;
  output: string;
  outputCount: number;
  secondaryOutput?: string;
  time: number; // seconds
}

export interface HubTierDef {
  tier: number;
  title: string;
  universe: UniverseId;
  subtitle: string;
  requirements: Ingredient[];
  unlockSummary: string;
}

export interface PlayerState {
  x: number; // world tile coordinates (float)
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  facing: 1 | -1;
  grounded: boolean;
  squishX: number;
  squishY: number;
  jetpackFuel: number;
  jetpackMaxFuel: number;
  jetpackActive: boolean;
  mekaSuitEquipped: boolean;
  energyFe: number;
  energyMaxFe: number;
  selectedHotbar: number;
  hotbar: string[];
  layerMode: LayerMode;
  placeRot: number;
  dragBuild: boolean;
  gogglesOn: boolean;
  ridingContraptionId: string | null;
  ridingTrainId: string | null;
  blinkTimer: number;
  stepTimer: number;
}

export interface WorldSettings {
  seed: number;
  ae2ChannelsMode: boolean;
  sandboxCreative: boolean;
  audioMuted: boolean;
}

export interface SavePayload {
  version: number;
  savedAt: number;
  settings: WorldSettings;
  player: PlayerState;
  inventory: Record<string, number>;
  hubTier: number;
  hubDelivered: Record<string, number>;
  modifiedTiles: Array<[string, TileCell]>;
  contraptions: Contraption[];
  trains: TrainEntity[];
  beltItems: BeltItem[];
  patterns: string[];
  spatialCells: Record<string, SpatialSnapshot>;
}
