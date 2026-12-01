/**
 * Clean-slate Asset Resolver for Visual-First UI & Baseline Debug.
 * Strict Type-1 spoiler guard: NEVER reads or emits Type-1 character art.
 * Maps the 3 debug NPC slots strictly to isolated Type-2 filler_* stand-ins
 * and stages generic non-spoiler item/room thumbnails in `public/_temp_placeholders/`.
 */

export const INITIAL_DEBUG_VENUES = ['ginza_boss_loft', 'spa_hq', 'canal_sento'] as const;

export interface DebugPlaceholderSlot {
  slotKey: 'ph_slot_1' | 'ph_slot_2' | 'ph_slot_3';
  displayName: string;
  debugLabel: string;
  roleKind: 'romanceable_standin_a' | 'romanceable_standin_b' | 'supporting_standin';
  npcType: 'romanceable' | 'supporting';
  tachiUrl: string;
  isoUrl: string;
}

export const DEBUG_PLACEHOLDER_SLOTS: readonly DebugPlaceholderSlot[] = [
  {
    slotKey: 'ph_slot_1',
    displayName: '晴',
    debugLabel: '測試客 A [佔位]',
    roleKind: 'romanceable_standin_a',
    npcType: 'romanceable',
    tachiUrl: '/_temp_placeholders/chars/ph_slot_1_tachi.webp',
    isoUrl: '/_temp_placeholders/chars/ph_slot_1_iso.png',
  },
  {
    slotKey: 'ph_slot_2',
    displayName: '蓮司',
    debugLabel: '測試客 B [佔位]',
    roleKind: 'romanceable_standin_b',
    npcType: 'romanceable',
    tachiUrl: '/_temp_placeholders/chars/ph_slot_2_tachi.webp',
    isoUrl: '/_temp_placeholders/chars/ph_slot_2_iso.png',
  },
  {
    slotKey: 'ph_slot_3',
    displayName: '健二',
    debugLabel: '測試常客 C [佔位]',
    roleKind: 'supporting_standin',
    npcType: 'supporting',
    tachiUrl: '/_temp_placeholders/chars/ph_slot_3_tachi.webp',
    isoUrl: '/_temp_placeholders/chars/ph_slot_3_iso.png',
  },
] as const;

export function getProtagonistPlaceholderUrls(): { tachiUrl: string; isoUrl: string } {
  return {
    tachiUrl: '/_temp_placeholders/chars/boss_tachi.webp',
    isoUrl: '/_temp_placeholders/chars/boss_iso.png',
  };
}

export function isDebugVenueUnlocked(venueId: string): boolean {
  return (INITIAL_DEBUG_VENUES as readonly string[]).includes(venueId);
}

export function getRoomPlaceholderUrl(zoneId: string): string | null {
  if (
    zoneId.startsWith('ginza_boss_loft') ||
    zoneId.startsWith('spa_hq') ||
    zoneId.startsWith('canal_sento')
  ) {
    return `/_temp_placeholders/rooms/${zoneId}_2k.webp`;
  }
  return null;
}

export function getRoomOccluderPlaceholderUrl(zoneId: string): string | null {
  if (zoneId === 'spa_hq_main' || zoneId === 'canal_sento_bath') {
    return null;
  }
  if (
    zoneId.startsWith('ginza_boss_loft') ||
    zoneId.startsWith('spa_hq') ||
    zoneId.startsWith('canal_sento')
  ) {
    return `/_temp_placeholders/rooms/${zoneId}_occ.webp`;
  }
  return null;
}

export function getCityMapL0PlaceholderUrl(): string {
  return '/_temp_placeholders/map/city_l0_su.webp';
}

export function resolveStandInSlotForNpcIndex(idx: number): DebugPlaceholderSlot {
  return DEBUG_PLACEHOLDER_SLOTS[idx % DEBUG_PLACEHOLDER_SLOTS.length];
}

const ITEM_ICON_FILE_MAP: Record<string, string> = {
  food_herbal_tea: 'cons_herbal_tea.png',
  food_bento_box: 'cons_bento_box.png',
  food_menthol_towel: 'cons_menthol_towel.png',
  food_omamori_charm: 'cons_omamori_charm.png',
  gift_cedar_perfume: 'gift_cedar_perfume.png',
  gift_vintage_vinyl: 'gift_vintage_vinyl.png',
  gift_whey_pack: 'gift_whey_pack.png',
  gift_silk_pocket_square: 'gift_silk_pocket_square.png',
  gift_single_malt: 'gift_single_malt.png',
  prep_bergamot_oil: 'prep_bergamot_oil.png',
  prep_kampo_incense: 'prep_kampo_incense.png',
  prep_warming_balm: 'prep_warming_balm.png',
  impl_velvet_cuff: 'prep_velvet_cuff.png',
  impl_silicone_sleeve: 'prep_edge_ring.png',
  impl_anatomical_probe: 'prep_warming_balm.png',
  key_spa_deed: 'key_spa_deed.png',
};

const UPGRADE_PHOTO_MAP: Record<string, string> = {
  room_basic_massage: '/_temp_placeholders/rooms/spa_hq_main_2k.webp',
  room_hinoki_bath: '/_temp_placeholders/rooms/canal_sento_bath_2k.webp',
  room_glory_partition: '/_temp_placeholders/rooms/spa_hq_vip_2k.webp',
  room_sensory_suite: '/_temp_placeholders/rooms/spa_hq__aroma_vault_2k.webp',
  fixture_oil_warmer: '/_temp_placeholders/rooms/spa_hq__courtyard_terrace_2k.webp',
  fixture_bass_audio: '/_temp_placeholders/rooms/ginza_boss_loft__vinyl_study_2k.webp',
};

const QUEST_PHOTO_MAP: Record<string, string> = {
  quest_settle_bedroom: '/_temp_placeholders/rooms/ginza_boss_loft__sleep_bath_pier_2k.webp',
  quest_restore_basic_room: '/_temp_placeholders/rooms/spa_hq_main_2k.webp',
  quest_first_booked_session: '/_temp_placeholders/rooms/spa_hq_lobby_2k.webp',
  quest_expand_second_room: '/_temp_placeholders/rooms/spa_hq_vip_2k.webp',
  quest_redeem_debt_tranche_1: '/_temp_placeholders/rooms/spa_hq__courtyard_terrace_2k.webp',
  quest_full_debt_redemption: '/_temp_placeholders/rooms/ginza_boss_loft_2k.webp',
  goal_network_builder: '/_temp_placeholders/rooms/canal_sento__roten_deck_2k.webp',
  goal_multi_specialty: '/_temp_placeholders/rooms/spa_hq__aroma_vault_2k.webp',
};

const CONCISE_QUEST_TITLES: Record<string, string> = {
  quest_settle_bedroom: '安頓閣樓睡房',
  quest_restore_basic_room: '整修標準調理室',
  quest_first_booked_session: '首筆預約調理',
  quest_expand_second_room: '擴建進階療程房',
  quest_redeem_debt_tranche_1: '清償首期本金',
  quest_full_debt_redemption: '全額清償獨立',
  goal_network_builder: '街區熟客預約網',
  goal_multi_specialty: '解鎖三類療程房',
};

const CONCISE_UPGRADE_TITLES: Record<string, string> = {
  room_basic_massage: '標準調理室',
  room_hinoki_bath: '檜木湯浴室',
  room_glory_partition: '隱密隔牆房',
  room_sensory_suite: '低光感官室',
  fixture_oil_warmer: '恆溫精油座',
  fixture_bass_audio: '低頻隔音牆',
};

const CONCISE_ITEM_TITLES: Record<string, string> = {
  food_herbal_tea: '漢方養生茶',
  food_bento_box: '炭火牛舌便當',
  food_menthol_towel: '冰鎮濕毛巾',
  food_omamori_charm: '良緣祈願符',
  gift_cedar_perfume: '冷杉淡香精',
  gift_vintage_vinyl: '爵士黑膠碟',
  gift_whey_pack: '胺基酸禮盒',
  gift_silk_pocket_square: '絲質口袋巾',
  gift_single_malt: '單一麥芽酒',
  prep_bergamot_oil: '佛手柑暖油',
  prep_kampo_incense: '沉香溫感貼',
  prep_warming_balm: '薄荷舒緩膏',
  impl_velvet_cuff: '天鵝絨腕帶',
  impl_silicone_sleeve: '控速輔助器',
  impl_anatomical_probe: '溫感按摩棒',
  key_spa_deed: '經營權契約',
};

export function getItemPlaceholderUrl(itemId: string): string {
  const file = ITEM_ICON_FILE_MAP[itemId] ?? 'cons_herbal_tea.png';
  return `/_temp_placeholders/items/${file}`;
}

export function getUpgradePhotoPlaceholderUrl(upgradeId: string): string {
  return UPGRADE_PHOTO_MAP[upgradeId] ?? '/_temp_placeholders/rooms/spa_hq_main_2k.webp';
}

export function getQuestPhotoPlaceholderUrl(questId: string): string {
  return QUEST_PHOTO_MAP[questId] ?? '/_temp_placeholders/rooms/spa_hq_lobby_2k.webp';
}

export function getConciseQuestTitle(questId: string, fallback: string): string {
  return CONCISE_QUEST_TITLES[questId] ?? fallback.slice(0, 8);
}

export function getConciseUpgradeTitle(upgradeId: string, fallback: string): string {
  return CONCISE_UPGRADE_TITLES[upgradeId] ?? fallback.slice(0, 8);
}

export function getConciseItemTitle(itemId: string, fallback: string): string {
  return CONCISE_ITEM_TITLES[itemId] ?? fallback.slice(0, 8);
}

const CONCISE_VENUE_ALIASES: Readonly<Record<string, string>> = {
  ginza_boss_loft: '店長閣樓',
  spa_hq: '凪 本店',
  canal_sento: '運河錢湯',
  roastery_cafe: '烘豆珈琲',
  aroma_boutique: '香氛選物',
  shibuya_gym: '運動俱樂部',
  ginza_lounge: '微醺酒廊',
  ginza_fetish_boutique: '秘境選物',
  rural_shrine_stairs: '山麓神社',
  cbd_corporate_plaza: '丸之內廣場',
  sumida_riverwalk: '隅田河岸',
  sumida_izakaya_alley: '下町橫丁',
  opera_pier_terrace: '白帆碼頭',
  seaside_promenade: '海濱長廊',
  shinjuku_neon_bar: '新宿夜巷',
  port_warehouse_loft: '港區倉庫',
  tokyo_station_hub: '東京站',
};

export function getConciseVenueAlias(venueId: string, fallbackName: string): string {
  if (CONCISE_VENUE_ALIASES[venueId]) {
    return CONCISE_VENUE_ALIASES[venueId];
  }
  const cleaned = fallbackName
    .replace(/^銀座(三樓|本店)/, '')
    .replace(/[《》]/g, '')
    .trim();
  return (cleaned || fallbackName).slice(0, 6);
}

const STAGED_CYCLES_VENUES = new Set([
  'ginza_boss_loft',
  'spa_hq',
  'canal_sento',
  'aroma_boutique',
  'roastery_cafe',
  'shibuya_gym',
  'ginza_lounge',
  'ginza_fetish_boutique',
  'rural_shrine_stairs',
]);

/**
 * Eye-level Cycles VN background URLs for starter venues and non-spoiler public shops.
 */
export function getVnCyclesBgPlaceholderUrl(
  venueId: string,
  variant: 'raw' | 'l298' | 'alt' = 'raw'
): string {
  if (variant === 'alt') {
    if (venueId === 'spa_hq') return '/_temp_placeholders/vn_bg/cycles_spa_hq__window_alt_vn.png';
    if (venueId === 'canal_sento') return '/_temp_placeholders/vn_bg/cycles_canal_sento__water_low_front.png';
  }
  const safeVenue = STAGED_CYCLES_VENUES.has(venueId) ? venueId : 'spa_hq';
  const hasL298 =
    safeVenue === 'ginza_boss_loft' || safeVenue === 'spa_hq' || safeVenue === 'canal_sento';
  return variant === 'l298' && hasL298
    ? `/_temp_placeholders/vn_bg/vn_bg_${safeVenue}_l298.png`
    : `/_temp_placeholders/vn_bg/cycles_${safeVenue}.png`;
}

/**
 * Resolve future character interactive body CG (`front`/`back` x `towel`/`no_towel`).
 * Returns `null` when bespoke raster CGs are not yet dropped into `public/characters/`,
 * allowing InteractiveSessionStage to render its stylized anatomical vector canvas cleanly.
 */
export function getSessionBodyCgUrl(
  _slotKey: string,
  _pose: 'front' | 'back',
  _cover: 'towel' | 'no_towel'
): string | null {
  return null;
}
