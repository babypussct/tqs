import type { GameAdapter, RoomGeneral } from '../../engine/gameAdapter';

export interface QaGeneralScenario {
  generalId: string;
  packId: string;
  sameKingdom: boolean;
  capacity: number;
  modeSettings: Record<string, boolean>;
}

export interface QaGeneralPlan {
  disabledGenerals: string[];
  kept: RoomGeneral[];
  error?: string;
}

export function readQaGeneralScenario(search = window.location.search): QaGeneralScenario | null {
  const params = new URLSearchParams(search);
  const generalId = params.get('tqs-qa-general') ?? '';
  const packId = params.get('tqs-qa-pack') ?? '';
  if (!/^[A-Za-z0-9_:-]{1,160}$/.test(generalId) || !/^[A-Za-z0-9_:-]{1,160}$/.test(packId)) return null;
  const mode = params.get('tqs-qa-mode') ?? '';
  const sameKingdom = params.get('tqs-qa-kingdom') === 'same';
  const capacityValue = Number(params.get('tqs-qa-capacity') ?? '2');
  const capacity = capacityValue === 2 || capacityValue === 4 ? capacityValue : 0;
  if (!capacity) return null;
  if (mode && mode !== 'battle-royal-new' && mode !== 'battle-royal-old') return null;
  return {
    generalId,
    packId,
    sameKingdom,
    capacity,
    modeSettings: mode === 'battle-royal-new'
      ? { enterBattleRoyalOnFirstShuffle: true, old_battle_royal: false }
      : mode === 'battle-royal-old'
      ? { enterBattleRoyalOnFirstShuffle: true, old_battle_royal: true }
      : sameKingdom ? { revealAllOnStart: true } : {},
  };
}

export function buildQaGeneralPlan(
  adapter: Pick<GameAdapter, 'getRoomGenerals' | 'getInitialGeneralCount'>,
  scenario: QaGeneralScenario,
): QaGeneralPlan {
  const candidates = adapter.getRoomGenerals([]);
  const target = candidates.find((general) => general.id === scenario.generalId && general.package === scenario.packId);
  if (!target) return { disabledGenerals: [], kept: [], error: 'Caller QA không có trong package native đã cài.' };

  const requiredGenerals = scenario.capacity * adapter.getInitialGeneralCount();
  const kept: RoomGeneral[] = [target];
  const trueNames = new Set([target.trueName]);
  const targetKingdoms = new Set([target.kingdom, target.subkingdom].filter((value): value is string => !!value));
  const sharesTargetKingdom = (general: RoomGeneral) => targetKingdoms.has(general.kingdom ?? '') ||
    targetKingdoms.has(general.subkingdom ?? '');
  let kingdomCandidates = candidates;
  if (scenario.sameKingdom) {
    let fallbackKingdom = '';
    if (target.kingdom === 'wild') {
      const counts = new Map<string, number>();
      for (const general of candidates) {
        if (general.id === target.id || !general.kingdom || general.kingdom === 'wild') continue;
        counts.set(general.kingdom, (counts.get(general.kingdom) ?? 0) + 1);
      }
      fallbackKingdom = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? '';
    }
    kingdomCandidates = candidates.filter((general) => general.id === target.id ||
      (fallbackKingdom ? general.kingdom === fallbackKingdom : sharesTargetKingdom(general)));
  }
  const ordered = kingdomCandidates.filter((general) => general.id !== target.id).sort((a, b) => {
    const aSame = targetKingdoms.has(a.kingdom ?? '') || targetKingdoms.has(a.subkingdom ?? '');
    const bSame = targetKingdoms.has(b.kingdom ?? '') || targetKingdoms.has(b.subkingdom ?? '');
    return Number(bSame) - Number(aSame);
  });
  for (const general of ordered) {
    if (kept.length >= requiredGenerals) break;
    if (!trueNames.has(general.trueName)) {
      trueNames.add(general.trueName);
      kept.push(general);
    }
  }
  if (kept.length < requiredGenerals) {
    return {
      disabledGenerals: [],
      kept,
      error: scenario.sameKingdom
        ? `Caller QA không tạo được bể ${requiredGenerals} tướng cùng thế lực khác tên.`
        : `Caller QA không tạo được bể ${requiredGenerals} tướng khác tên.`,
    };
  }
  const keptIds = new Set(kept.map((general) => general.id));
  return { disabledGenerals: candidates.filter((general) => !keptIds.has(general.id)).map((general) => general.id), kept };
}
