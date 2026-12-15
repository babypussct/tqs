export interface BrandShowcaseEntry {
  kind: 'brand';
  id: 'brand-liu-bei';
  name: string;
  factionLabel: string;
  factionTone: 'brand';
  badgeTitle: string;
  subtitle: string;
  img: string;
  quote: string;
}

export interface GeneralShowcaseEntry {
  kind: 'general';
  id: string;
  generalId: string;
  packId: 'hegemony_standard';
  kingdom: 'wei' | 'shu' | 'wu' | 'qun';
  name: string;
  factionLabel: string;
  factionTone: 'wei' | 'shu' | 'wu' | 'qun';
  badgeTitle: string;
  subtitle: string;
  img: string;
  quote: string;
}

export type ShowcaseEntry = BrandShowcaseEntry | GeneralShowcaseEntry;

/** Promotional brand artwork — clearly distinguished from playable general IDs. */
export const BRAND_SHOWCASE_ENTRY: BrandShowcaseEntry = {
  kind: 'brand',
  id: 'brand-liu-bei',
  name: 'Lưu Bị · Bạch Mã',
  factionLabel: 'QUỐC CHIẾN',
  factionTone: 'brand',
  badgeTitle: 'BIỂU TƯỢNG',
  subtitle: 'Ảnh đại diện thương hiệu TQSVN',
  img: '/brand/liu-bei-white-horse.webp',
  quote: 'Hội tụ anh hùng · Dựng cờ Quốc Chiến',
};

/**
 * Playable generals verified against the pinned `new_heg_mode` (`hegemony_standard`)
 * roster and shipped portrait assets under `public/photo-assets/generals/`.
 */
export const HEGEMONY_SHOWCASE_GENERALS: readonly GeneralShowcaseEntry[] = [
  {
    kind: 'general',
    id: 'caocao',
    generalId: 'hs__caocao',
    packId: 'hegemony_standard',
    kingdom: 'wei',
    name: 'Tào Tháo',
    factionLabel: 'NGỤY',
    factionTone: 'wei',
    badgeTitle: 'KIẾN HÙNG',
    subtitle: 'Tướng Quốc Chiến · Thế lực Ngụy',
    img: '/photo-assets/generals/hs__caocao.jpg',
    quote: '"Hùng tâm định phương Bắc, mượn đòn địch phản kích chuyển bại thành thắng."',
  },
  {
    kind: 'general',
    id: 'zhaoyun',
    generalId: 'hs__zhaoyun',
    packId: 'hegemony_standard',
    kingdom: 'shu',
    name: 'Triệu Vân',
    factionLabel: 'THỤC',
    factionTone: 'shu',
    badgeTitle: 'LONG ĐẢM',
    subtitle: 'Tướng Quốc Chiến · Thế lực Thục',
    img: '/photo-assets/generals/hs__zhaoyun.jpg',
    quote: '"Công thủ vẹn toàn, tiến thoái tự nhiên giữa muôn trùng vây hãm."',
  },
  {
    kind: 'general',
    id: 'zhouyu',
    generalId: 'hs__zhouyu',
    packId: 'hegemony_standard',
    kingdom: 'wu',
    name: 'Chu Du',
    factionLabel: 'NGÔ',
    factionTone: 'wu',
    badgeTitle: 'ANH TƯ',
    subtitle: 'Tướng Quốc Chiến · Thế lực Ngô',
    img: '/photo-assets/generals/hs__zhouyu.jpg',
    quote: '"Quạt lông khăn lụa, mượn lửa Xích Bích xoay chuyển cục diện Giang Đông."',
  },
  {
    kind: 'general',
    id: 'lvbu',
    generalId: 'hs__lvbu',
    packId: 'hegemony_standard',
    kingdom: 'qun',
    name: 'Lữ Bố',
    factionLabel: 'QUẦN',
    factionTone: 'qun',
    badgeTitle: 'VÔ SONG',
    subtitle: 'Tướng Quốc Chiến · Thế lực Quần',
    img: '/photo-assets/generals/hs__lvbu.jpg',
    quote: '"Phương Thiên Họa Kích xuất trận, thế công áp đảo khó ai địch nổi."',
  },
];

export const SHOWCASE_ENTRIES: readonly ShowcaseEntry[] = [
  BRAND_SHOWCASE_ENTRY,
  ...HEGEMONY_SHOWCASE_GENERALS,
];
