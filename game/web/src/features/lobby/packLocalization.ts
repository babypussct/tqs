import type { RoomPack } from '../../engine/gameAdapter';

export const ROOM_MODE_LABELS: Record<string, string> = {
  new_heg_mode: 'Quốc Chiến',
  standard: 'Tiêu chuẩn',
  standard_mode: 'Tiêu chuẩn',
};

export const PACK_NAME_LOCALIZATION: Record<string, string> = {
  hegemony_standard: 'Quốc Chiến Tiêu Chuẩn',
  hegemony_nos: 'Quốc Chiến Cổ Điển',
  formation: 'Trận Pháp',
  momentum: 'Biến Cục',
  transformation: 'Biến Hóa',
  power: 'Quyền Lực',
  lord_ex: 'Quân Chủ Mở Rộng',
  zqdl: 'Tử Khí Đông Lai (Tấn)',
  jyzs: 'Kim Ấn Tử Thụ (Tấn)',
  zfxp: 'Tử Phượng Hàm Bội (Tấn)',
  online_heg: 'Bản Quyền OL',
  mobile_heg: 'Bản Quyền Mobile',
  tenyear_heg: 'Quốc Chiến Thập Niên',
  overseas_heg: 'Quốc Chiến Quốc Tế',
  offline_heg: 'Quốc Chiến Ngoại Tuyến',
  hegemony_cards: 'Bài Tiêu Chuẩn',
  strategic_advantage: 'Ưu Thế Chiến Lược',
  nine_variations: 'Quốc Chiến Cửu Biến',
  lord_cards: 'Quân Lâm Thiên Hạ',
  m_lord_cards: 'Quân Lâm Thiên Hạ Mobile',
  '国战-紫气东来': 'Tử Khí Đông Lai (Tấn)',
  '国战-金印紫授': 'Kim Ấn Tử Thụ (Tấn)',
  '国战-紫凤衔佩': 'Tử Phượng Hàm Bội (Tấn)',
  '国战-OL专属': 'Bản Quyền OL',
  '国战-手杀专属': 'Bản Quyền Mobile',
  '国战-十周年专属': 'Quốc Chiến Thập Niên',
  '国战-国际服专属': 'Quốc Chiến Quốc Tế',
  '国战-线下': 'Quốc Chiến Ngoại Tuyến',
  '国战·九变篇': 'Quốc Chiến Cửu Biến',
  '君临天下卡牌': 'Quân Lâm Thiên Hạ',
  'Hegemony Standard': 'Quốc Chiến Tiêu Chuẩn',
  'Strategic Advantage': 'Ưu Thế Chiến Lược',
  'Tenyear Heg.': 'Quốc Chiến Thập Niên',
  'Overseas Heg.': 'Quốc Chiến Quốc Tế',
  'Lord EX': 'Quân Chủ Mở Rộng',
  'Power': 'Quyền Lực',
  'Transformation': 'Biến Hóa',
  'Momentum': 'Biến Cục',
};

export function getPackLabel(pack: RoomPack, text: (key: string) => string): string {
  if (PACK_NAME_LOCALIZATION[pack.id]) return PACK_NAME_LOCALIZATION[pack.id];
  if (PACK_NAME_LOCALIZATION[pack.label]) return PACK_NAME_LOCALIZATION[pack.label];
  const translated = text(pack.id);
  if (translated && translated !== pack.id && !PACK_NAME_LOCALIZATION[translated]) {
    if (!/[\u4e00-\u9fa5]/.test(translated)) return translated;
  }
  return PACK_NAME_LOCALIZATION[pack.label] ?? pack.label;
}

export function formatRoomMode(mode: string): string {
  return ROOM_MODE_LABELS[mode] ?? (mode ? 'Chế độ chiến trường' : 'Quốc Chiến');
}
