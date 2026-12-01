import type { RoomPaletteThemeId } from '../scene/bakedVenueManifest.ts';

export const ROOM_THEME_META: Readonly<
  Record<RoomPaletteThemeId, { label: string; dot: string }>
> = {
  oat_hinoki: { label: '燕麥白檜', dot: '#C9B9A3' },
  sage_atelier: { label: '海霧鼠尾草', dot: '#8FA9A6' },
  onsen_stone: { label: '湯屋石木', dot: '#9AA6AC' },
};

const FURNITURE_ZH_LABELS: Readonly<Record<string, string>> = {
  f001_heated_jade_stone_table: '溫玉熱石調理床',
  f002_copper_alembic_distill_bench: '銅製蒸餾調香台',
  f003_hinoki_cold_plunge_barrel: '檜木冷泉浴桶',
  f004_loyly_tiered_sauna_stove: '芬蘭三層桑拿爐',
  f009_dual_group_espresso_counter: '義式雙頭咖啡吧',
  f016_flipbin_vinyl_listening_island: '黑膠試聽選碟島',
  f022_bamboo_towel_drying_ladder: '竹製浴巾烘乾梯',
  f023_hot_stone_basalt_cauldron: '玄武岩熱石釜',
  f024_shoji_translucent_room_screen: '透光障子屏風',
  f026_herbal_foot_soak_bench: '草本足湯長凳',
  f028_spa_reception_ledger_podium: '迎賓帳簿講台',
  f029_chilled_towel_steamer_cabinet: '冷熱毛巾蒸箱櫃',
  f038_indoor_moss_tsukubai_basin: '室內青苔蹲踞盆',
  f041_japanese_cypress_robe_locker: '扁柏浴衣更衣櫃',
  f042_heated_quartz_sand_cradle: '溫感石英砂浴床',
  f044_sento_double_faucet_washbay: '錢湯雙人洗浴台',
  f045_wooden_bucket_stool_tower: '木桶澡凳疊座',
  f047_glass_milk_bottle_cooler_box: '玻璃瓶鮮奶冰櫃',
  f048_shoe_key_wooden_cubby_wall: '玄關木格鞋鑰櫃',
  f049_bamboo_outdoor_onsen_lantern: '竹韻戶外溫泉燈',
  f050_cedar_cold_mist_shower_arch: '杉木冷霧淋浴門',
  f052_tatami_after_bath_daybed: '湯後榻榻米臥榻',
  f054_hinoki_cypress_steam_bench: '檜木蒸氣長階座',
  f055_copper_onsen_mineral_spout: '銅製湯泉湧口台',
  f056_vintage_analog_weight_scale: '復古指針體重計',
  f060_sento_fujisan_tile_easel: '富士磁磚畫架',
  f061_wooden_geta_drying_rack: '木屐晾乾架',
  f064_foot_pressure_bamboo_walk: '足底竹壓步道',
  f065_onsen_stone_bench_canopy: '石造湯屋涼亭凳',
  f087_locker_vanity_mirror_sink: '更衣室梳妝鏡台',
  f095_chesterfield_tufted_sofa_3seat: '三座拉釦長沙發',
  f107_cashmere_throw_lounge_daybed: '羊絨貴妃躺椅',
  f121_izakaya_noren_ticket_counter: '暖簾番台售票口',
  f203_dj_monitor_corner_booth_desk: '監聽轉角工作桌',
  f242_irori_charcoal_kettle_table: '圍爐裡炭火茶几',
  f243_cantilevered_arc_floor_lamp: '懸臂弧形落地燈',
  f247_umbrella_brass_stand_tray: '黃銅玄關傘架',
  f250_tea_ceremony_mizuya_tansu: '茶道水屋五斗櫃',
  f252_hinoki_essential_oil_rack_wall: '檜木精油陳列架',
  f264_zen_linen_bolster_storage_chest: '亞麻抱枕收納箱',
  f275_spa_private_robe_bench_alcove: '包廂換衣長凳座',
  f280_cedar_ice_sauna_bucket_stand: '杉木冰桶蒸氣架',
  f281_sento_beverage_vending_fridge: '錢湯飲料冷藏櫃',
  f282_kurotake_bamboo_umbrella_awning: '黑竹和風遮陽傘',
  f289_steam_room_marble_corner_seat: '大理石轉角蒸座',
  f300_sauna_reclining_deck_pod: '桑拿木質躺椅組',
  f438_boss_loft_vinyl_listening_console: '黑膠音響主控櫃',
  f451_paper_akari_noguchi_lantern: '和紙彫刻立燈',
  f452_brass_banker_library_floor_lamp: '黃銅書房立燈',
  f453_kumiko_lattice_room_partition: '組子細工隔屏',
  f457_walnut_record_vinyl_credenza: '胡桃木唱片長櫃',
  f458_brass_sconce_mirror_console: '黃銅壁燈妝鏡台',
  f461_terrazzo_curved_reception_sofa: '磨石子弧形沙發',
  f468_minimalist_coat_rack_bench_set: '極簡玄關衣帽凳',
  f471_wooden_tea_caddy_display_shelf: '茶罐陳列高木架',
  f474_steamer_trunk_coffee_table: '復古皮箱咖啡几',
  f476_spa_vip_double_canopy_bed: '雙人四柱木床榻',
  f496_boss_loft_spiral_book_tower: '螺旋造型藏書塔',
  f497_spa_hq_hinoki_double_onsen_pool: '檜木雙人湯池組',
  f500_zen_grand_tsukubai_courtyard: '枯山水大蹲踞庭',
};

export function resolveFurnitureLabelZh(catalogId: string): string {
  const exact = FURNITURE_ZH_LABELS[catalogId];
  if (exact) return exact;
  return catalogId.replace(/^f\d+_/i, '').replaceAll('_', ' ');
}
