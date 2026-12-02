import type { HubTierDef, MachineRecipe } from '../types/game';

export const HUB_TIERS: HubTierDef[] = [
  {
    tier: 1,
    title: 'Palier 1 — Éveil Cinétique (Create)',
    universe: 'create',
    subtitle: 'Automatise le pressage et les alliages doux',
    requirements: [
      { id: 'iron_plate', count: 12 },
      { id: 'andesite_alloy', count: 10 },
      { id: 'copper_plate', count: 8 },
    ],
    unlockSummary:
      'Débloque Vapeur, Laiton, Roues de Broyage x2, Frogports, Trains & ouvre Create: Aeronautics !',
  },
  {
    tier: 2,
    title: 'Palier 2 — Cieux Élastiques (Aeronautics)',
    universe: 'aeronautics',
    subtitle: 'Conquiers le ciel en dirigeable usine',
    requirements: [
      { id: 'brass_plate', count: 14 },
      { id: 'windmill_sail', count: 8 },
      { id: 'levitite_block', count: 4 },
    ],
    unlockSummary:
      'Débloque tout Create: Aeronautics (Ballons, Hélices, Tunnelier) & ouvre Mekanism !',
  },
  {
    tier: 3,
    title: 'Palier 3 — Énergie FE & Usines x5 (Mekanism)',
    universe: 'mekanism',
    subtitle: 'Maîtrise l’énergie FE, le x5 et le plastique HDPE',
    requirements: [
      { id: 'infused_alloy', count: 14 },
      { id: 'basic_circuit', count: 10 },
      { id: 'hdpe_pellet', count: 8 },
    ],
    unlockSummary:
      'Débloque Nucléaire, Digital Miner, Jetpack, MekaSuit & ouvre Applied Energistics 2 !',
  },
  {
    tier: 4,
    title: 'Palier 4 — Matière Numérique (AE2)',
    universe: 'ae2',
    subtitle: 'Stocke la matière en lumière liquide organique',
    requirements: [
      { id: 'certus_quartz', count: 18 },
      { id: 'logic_processor', count: 8 },
      { id: 'engineering_processor', count: 6 },
    ],
    unlockSummary:
      'Débloque Stockage Spatial, Pont Quantique, Autocrafting ME & ouvre Refined Storage !',
  },
  {
    tier: 5,
    title: 'Palier 5 — Singularité Squishy (RS & Ascenseur)',
    universe: 'rs',
    subtitle: 'Lancement final de l’Ascenseur Spatial',
    requirements: [
      { id: 'antimatter_pellet', count: 4 },
      { id: 'storage_64k', count: 4 },
      { id: 'ultimate_circuit', count: 6 },
    ],
    unlockSummary:
      'Victoire Orbitale ! Débloque le trophée Ascenseur Spatial & tous les Crafters Netherite !',
  },
];

export const MACHINE_RECIPES: MachineRecipe[] = [
  // Mechanical Press
  { id: 'press_iron', machine: 'press', input: 'iron_ingot', output: 'iron_plate', outputCount: 1, time: 1.4 },
  { id: 'press_copper', machine: 'press', input: 'copper_ingot', output: 'copper_plate', outputCount: 1, time: 1.4 },
  { id: 'press_brass', machine: 'press', input: 'brass_ingot', output: 'brass_plate', outputCount: 1, time: 1.5 },
  { id: 'press_iron_ore', machine: 'press', input: 'iron_ore', output: 'iron_plate', outputCount: 1, time: 1.8 },

  // Mechanical Mixer + Basin
  { id: 'mix_andesite', machine: 'mixer', input: 'limestone', secondary: 'iron_ingot', output: 'andesite_alloy', outputCount: 2, time: 1.8 },
  { id: 'mix_brass', machine: 'mixer', input: 'copper_ingot', secondary: 'zinc_ingot', output: 'brass_ingot', outputCount: 2, time: 2.0 },
  { id: 'mix_andesite_ore', machine: 'mixer', input: 'iron_ore', output: 'andesite_alloy', outputCount: 2, time: 2.0 },

  // Millstone & Crushing Wheel (x2)
  { id: 'mill_iron', machine: 'mill', input: 'iron_ore', output: 'iron_ingot', outputCount: 2, time: 2.2 },
  { id: 'mill_copper', machine: 'mill', input: 'copper_ore', output: 'copper_ingot', outputCount: 2, time: 2.2 },
  { id: 'mill_zinc', machine: 'mill', input: 'zinc_ore', output: 'zinc_ingot', outputCount: 2, time: 2.2 },
  { id: 'mill_osmium', machine: 'mill', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 2, time: 2.4 },
  { id: 'crush_iron', machine: 'crush', input: 'iron_ore', output: 'iron_ingot', outputCount: 2, time: 1.4 },
  { id: 'crush_copper', machine: 'crush', input: 'copper_ore', output: 'copper_ingot', outputCount: 2, time: 1.4 },
  { id: 'crush_zinc', machine: 'crush', input: 'zinc_ore', output: 'zinc_ingot', outputCount: 2, time: 1.4 },
  { id: 'crush_tin', machine: 'crush', input: 'tin_ore', output: 'tin_ingot', outputCount: 2, time: 1.4 },
  { id: 'crush_osmium', machine: 'crush', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 2, time: 1.5 },
  { id: 'crush_uranium', machine: 'crush', input: 'uranium_ore', output: 'uranium_ingot', outputCount: 2, time: 1.6 },

  // Mechanical Saw
  { id: 'saw_wood', machine: 'saw', input: 'mint_wood', output: 'windmill_sail', outputCount: 2, time: 1.4 },
  { id: 'saw_stone', machine: 'saw', input: 'limestone', output: 'slab_bottom', outputCount: 4, time: 1.4 },

  // Encased Fan (wash / smelt)
  { id: 'fan_iron', machine: 'fan_smelt', input: 'iron_ore', output: 'iron_ingot', outputCount: 1, time: 1.6 },
  { id: 'fan_copper', machine: 'fan_smelt', input: 'copper_ore', output: 'copper_ingot', outputCount: 1, time: 1.6 },
  { id: 'fan_zinc', machine: 'fan_smelt', input: 'zinc_ore', output: 'zinc_ingot', outputCount: 1, time: 1.6 },
  { id: 'fan_tin', machine: 'fan_smelt', input: 'tin_ore', output: 'tin_ingot', outputCount: 1, time: 1.6 },
  { id: 'fan_osmium', machine: 'fan_smelt', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 1, time: 1.7 },
  { id: 'fan_uranium', machine: 'fan_smelt', input: 'uranium_ore', output: 'uranium_ingot', outputCount: 1, time: 1.8 },

  // Mekanism: Metallurgic Infuser
  { id: 'inf_infused', machine: 'infuser', input: 'iron_ingot', output: 'infused_alloy', outputCount: 2, time: 1.8 },
  { id: 'inf_basic_circ', machine: 'infuser', input: 'osmium_ingot', output: 'basic_circuit', outputCount: 2, time: 2.0 },
  { id: 'inf_reinforced', machine: 'infuser', input: 'infused_alloy', output: 'reinforced_alloy', outputCount: 2, time: 2.1 },
  { id: 'inf_atomic', machine: 'infuser', input: 'reinforced_alloy', output: 'atomic_alloy', outputCount: 1, time: 2.4 },
  { id: 'inf_adv_circ', machine: 'infuser', input: 'basic_circuit', output: 'advanced_circuit', outputCount: 1, time: 2.2 },
  { id: 'inf_elite_circ', machine: 'infuser', input: 'advanced_circuit', output: 'elite_circuit', outputCount: 1, time: 2.4 },
  { id: 'inf_ult_circ', machine: 'infuser', input: 'elite_circuit', output: 'ultimate_circuit', outputCount: 1, time: 2.8 },

  // Mekanism: Enrichment Chamber (x2)
  { id: 'enr_iron', machine: 'enrichment', input: 'iron_ore', output: 'iron_ingot', outputCount: 2, time: 1.5 },
  { id: 'enr_copper', machine: 'enrichment', input: 'copper_ore', output: 'copper_ingot', outputCount: 2, time: 1.5 },
  { id: 'enr_osmium', machine: 'enrichment', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 2, time: 1.5 },
  { id: 'enr_uranium', machine: 'enrichment', input: 'uranium_ore', output: 'uranium_ingot', outputCount: 2, time: 1.6 },
  { id: 'enr_crystal', machine: 'enrichment', input: 'iron_crystal', output: 'iron_ingot', outputCount: 1, time: 1.0 },

  // Mekanism: Crusher
  { id: 'mcrush_bio', machine: 'mek_crusher', input: 'mint_wood', output: 'biofuel', outputCount: 4, time: 1.3 },
  { id: 'mcrush_clump', machine: 'mek_crusher', input: 'iron_clump', output: 'iron_ingot', outputCount: 1, time: 1.0 },

  // Mekanism: Energized Smelter
  { id: 'smelt_iron', machine: 'smelter', input: 'iron_ore', output: 'iron_ingot', outputCount: 1, time: 1.1 },
  { id: 'smelt_copper', machine: 'smelter', input: 'copper_ore', output: 'copper_ingot', outputCount: 1, time: 1.1 },
  { id: 'smelt_osmium', machine: 'smelter', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 1, time: 1.1 },
  { id: 'smelt_uranium', machine: 'smelter', input: 'uranium_ore', output: 'uranium_ingot', outputCount: 1, time: 1.2 },

  // Mekanism: Osmium Compressor
  { id: 'ocomp_reinf', machine: 'osmium_comp', input: 'infused_alloy', output: 'reinforced_alloy', outputCount: 2, time: 1.8 },
  { id: 'ocomp_atom', machine: 'osmium_comp', input: 'reinforced_alloy', output: 'atomic_alloy', outputCount: 2, time: 2.0 },

  // Mekanism: Purification (x3) -> Injection (x4) -> Dissolution/Washer/Crystallizer (x5)
  { id: 'puri_iron', machine: 'purification', input: 'iron_ore', output: 'iron_clump', outputCount: 3, time: 1.7 },
  { id: 'puri_copper', machine: 'purification', input: 'copper_ore', output: 'copper_ingot', outputCount: 3, time: 1.7 },
  { id: 'puri_osmium', machine: 'purification', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 3, time: 1.8 },
  { id: 'inj_iron', machine: 'injection', input: 'iron_ore', output: 'iron_shard', outputCount: 4, time: 1.8 },
  { id: 'inj_copper', machine: 'injection', input: 'copper_ore', output: 'copper_ingot', outputCount: 4, time: 1.8 },
  { id: 'inj_osmium', machine: 'injection', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 4, time: 1.9 },
  { id: 'diss_iron', machine: 'dissolution', input: 'iron_ore', output: 'iron_crystal', outputCount: 5, time: 2.0 },
  { id: 'diss_osmium', machine: 'dissolution', input: 'osmium_ore', output: 'osmium_ingot', outputCount: 5, time: 2.1 },
  { id: 'wash_iron', machine: 'washer', input: 'iron_shard', output: 'iron_crystal', outputCount: 2, time: 1.4 },
  { id: 'crys_iron', machine: 'crystallizer', input: 'iron_ore', output: 'iron_ingot', outputCount: 5, time: 2.0 },

  // Mekanism: Chemistry & SPS
  { id: 'elec_h2', machine: 'electrolytic', input: 'water_gel', output: 'hydrogen', outputCount: 2, secondaryOutput: 'oxygen', time: 1.6 },
  { id: 'prc_hdpe', machine: 'prc', input: 'biofuel', output: 'hdpe_pellet', outputCount: 2, time: 2.0 },
  { id: 'sps_anti', machine: 'sps', input: 'uranium_ingot', output: 'antimatter_pellet', outputCount: 1, time: 3.5 },

  // AE2: Inscriber
  { id: 'ins_logic', machine: 'inscriber', input: 'brass_ingot', output: 'logic_processor', outputCount: 2, time: 1.5 },
  { id: 'ins_calc', machine: 'inscriber', input: 'certus_quartz', output: 'calc_processor', outputCount: 2, time: 1.5 },
  { id: 'ins_eng', machine: 'inscriber', input: 'fluorite', output: 'engineering_processor', outputCount: 2, time: 1.6 },
];

export function findRecipe(
  machine: MachineRecipe['machine'],
  inputId: string
): MachineRecipe | undefined {
  return MACHINE_RECIPES.find((r) => r.machine === machine && r.input === inputId);
}
