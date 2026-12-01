import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { execFileSync, spawnSync } from 'node:child_process';
import os from 'node:os';

const here = path.dirname(fileURLToPath(import.meta.url));
const luaExecutable = process.env.TQS_LUA_BIN ?? 'lua5.4';
assert.match(path.basename(luaExecutable), /^lua5\.4$/u,
  'TQS_LUA_BIN must point to a Lua 5.4 executable named lua5.4');
const packageDir = path.join(here, 'tqs_qa');
const nativeCatalog = JSON.parse(fs.readFileSync(path.join(packageDir, 'catalog.json'), 'utf8'));
const browserCatalogPath = path.resolve(here, '../../../game/web/scripts/real-lua-e2e/qa-scenarios.ts');
const browserCatalog = fs.readFileSync(browserCatalogPath, 'utf8');
const hegemonyModePath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/gamemodes/new_hegemony_mode.lua');
const battleRoyalPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/gamemodes/skills/new_battle_royal.lua');
const gameRulePath = path.resolve(here, '../../../runtime/packages/freekill-core/standard/aux_skills_dir/game_rule.lua');
const yijiSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/yiji.lua');
const luoshenSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/luoshen.lua');
const tianduSkillPath = path.resolve(here, '../../../runtime/packages/freekill-core/standard/pkg/skills/tiandu.lua');
const jizhiSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/jizhi.lua');
const mingshiSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/mingshi.lua');
const gongqingSkillPath = path.resolve(here, '../../../runtime/packages/tenyear/pkg/tenyear_xinghuo/skills/gongqing.lua');
const enyuanSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/power/skills/enyuan.lua');
const fuyinSkillPath = path.resolve(here, '../../../runtime/packages/shzl/pkg/thunder/skills/fuyin.lua');
const qianxunSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/qianxun.lua');
const weimuSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/weimu.lua');
const xiaojiSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/xiaoji.lua');
const sijianSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/sijian.lua');
const guanxingSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/guanxing.lua');
const yingziSkillPath = path.resolve(here, '../../../runtime/packages/standard_ex/pkg/general/skills/yingzi.lua');
const fanjianSkillPath = path.resolve(here, '../../../runtime/packages/standard_ex/pkg/general/skills/fanjian.lua');
const tianxiangSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/tianxiang.lua');
const duanchangSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/duanchang.lua');
const fankuiSkillPath = path.resolve(here, '../../../runtime/packages/freekill-core/standard/pkg/skills/fankui.lua');
const kuangguSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/kuanggu.lua');
const liegongSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/liegong.lua');
const jueqingSkillPath = path.resolve(here, '../../../runtime/packages/yj/pkg/yj2011/skills/jueqing.lua');
const ejueSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/jin_zqdl/skills/ejue.lua');
const dufuSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/jin_zfxp/skills/dufu.lua');
const jianzhiSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/jin_zqdl/skills/jianzhi.lua');
const zhimanSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/transformation/skills/zhiman.lua');
const jilixSkillPath = path.resolve(here, '../../../runtime/packages/hegemony/pkg/lord_ex/skills/jilix.lua');
const hegemonyUtilPath = path.resolve(here, '../../../runtime/packages/hegemony/util.lua');
const triggerSkillPath = path.resolve(here, '../../../runtime/packages/freekill-core/ltk/core/skill_type/trigger.lua');
const playerPath = path.resolve(here, '../../../runtime/packages/freekill-core/ltk/core/player.lua');
const skillEventPath = path.resolve(here, '../../../runtime/packages/freekill-core/ltk/server/events/skill.lua');
const serverPlayerPath = path.resolve(here, '../../../runtime/packages/freekill-core/ltk/server/serverplayer.lua');
const roomPath = path.resolve(here, '../../../runtime/packages/freekill-core/ltk/server/room.lua');
const nativePackageInstallerPath = path.resolve(here, '../scripts/install-packages.sh');
const nativeInstallVerifierPath = path.resolve(here, '../scripts/verify-install.sh');
const nativeRunServerPath = path.resolve(here, '../scripts/run-server.sh');
const nativeAmd64BootstrapPath = path.resolve(here, '../scripts/bootstrap-amd64.sh');
const nativeLuaRuntimePath = path.resolve(here, '../scripts/lua-runtime.sh');
const nativeFreekillPath = path.resolve(here, '../../../runtime/packages/freekill-core/lua/freekill.lua');

test('native tqs_qa catalog keeps the browser scenario ids, seeds and commands in lockstep', () => {
  for (const scenario of nativeCatalog.scenarios) {
    const key = scenario.id.includes('-') ? `'${scenario.id}'` : scenario.id;
    const match = browserCatalog.match(new RegExp(`${key.replace(/[.*+?^${}()|[\\]\\\\]/g, '\\$&')}: \\{([\\s\\S]*?)\\n  \\},`));
    assert.ok(match, `browser QA catalog is missing ${scenario.id}`);
    const seed = match[1].match(/seed: (0x[0-9a-f]+)/u)?.[1];
    const expectedCommand = match[1].match(/expectedCommand: '([^']+)'/u)?.[1];
    assert.equal(Number(seed), scenario.seed, `${scenario.id} seed drift`);
    assert.equal(expectedCommand, scenario.expectedCommand, `${scenario.id} expected command drift`);
  }
});

test('delta-lord-wenji pins the real lord_ex phase gift, unanswerable Slash and distinct Peach return', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'delta-lord-wenji');
  assert.ok(scenario, 'delta-lord-wenji native scenario is required');
  assert.equal(scenario.trigger, 'delta-lord-wenji');
  assert.equal(scenario.playerCount, 2);
  assert.equal(scenario.seed, 0x5d6e8022);
  assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill');
  assert.deepEqual(scenario.players, {
    actor: { general: 'ld__liuqi', deputy: 'nos_heg__zhanglu', kingdom: 'qun' },
    target: { general: 'nos_heg__caohong', deputy: 'nos_heg__yuejin', kingdom: 'wei' },
  });
  assert.deepEqual(scenario.cards.map(({ key, match, owner, area }) =>
    ({ key, trueName: match.trueName, owner, area })), [
    { key: 'lord-wenji-return', trueName: 'peach', owner: 'actor', area: 'hand' },
    { key: 'lord-wenji-gift', trueName: 'slash', owner: 'target', area: 'hand' },
    { key: 'lord-wenji-target-jink', trueName: 'jink', owner: 'target', area: 'hand' },
  ]);

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const browserRunner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  assert.match(qaInit, /validateDeltaLordWenjiScenario\(scenario\)/u);
  assert.match(qaInit, /room:handleAddLoseSkills\(state\.actor, "ld__wenji"/u);
  assert.match(qaInit, /room\.logic:trigger\(fk\.EventPhaseStart, state\.actor/u);
  assert.match(qaInit, /Fk:getCardById\(giftId\):getTableMark\("ld__wenji-turn"\)/u);
  assert.match(qaInit, /local function triggerDeltaLordWenji\(room, state\)/u);
  assert.match(qaInit, /\[TQS QA\] Upstream lord_ex 问计: phase_handoff=/u);
  assert.match(browserRunner, /deltaLordWenjiScenario && scenarioLordWenjiGateReply && scenarioLordWenjiPlayerReply/u);
  assert.match(browserRunner, /scenarioLordWenjiReturnReply/u);
  assert.match(browserRunner, /scenarioLordWenjiScope: deltaLordWenjiScenario/u);
  assert.match(browserRunner, /log\.startsWith\('\[TQS QA\] Upstream lord_ex 问计:'\)/u);
});

test('delta-xishe pins two equipment discards and the lower/equal HP response branches', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'delta-xishe');
  assert.ok(scenario, 'delta-xishe native scenario is required');
  assert.equal(scenario.trigger, 'delta-xishe');
  assert.equal(scenario.playerCount, 3);
  assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
  assert.deepEqual(scenario.players, {
    actor: { general: 'ld__huangzu', deputy: 'ld__yanbaihu', kingdom: 'qun' },
    target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    control: { general: 'hs__liubei', deputy: 'hs__guanyu', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards.map(({ key, match, owner, area }) =>
    ({ key, match, owner, area })), [
    { key: 'xishe-weapon', match: { type: 'equip', subtype: 'weapon' }, owner: 'actor', area: 'equip' },
    { key: 'xishe-armor', match: { type: 'equip', subtype: 'armor' }, owner: 'actor', area: 'equip' },
    { key: 'xishe-target-jink', match: { trueName: 'jink' }, owner: 'target', area: 'hand' },
    { key: 'xishe-control-jink', match: { trueName: 'jink' }, owner: 'control', area: 'hand' },
  ]);

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const runner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  assert.match(qaInit, /validateDeltaXisheScenario\(scenario\)/u);
  assert.match(qaInit, /room:handleAddLoseSkills\(state\.actor, "ld__xishe"/u);
  assert.match(qaInit, /room\.logic:trigger\(fk\.EventPhaseStart, state\.target/u);
  assert.match(qaInit, /room\.logic:trigger\(fk\.EventPhaseStart, state\.control/u);
  assert.match(qaInit, /state\.target\.hp ~= 2 or not table\.contains\(state\.target:getCardIds\(Player\.Hand\), targetJinkId\)/u);
  assert.match(qaInit, /state\.xisheResponseCount ~= 0/u);
  assert.match(qaInit, /state\.control\.hp ~= 4 or room:getCardArea\(controlJinkId\) == Card\.PlayerHand/u);
  assert.match(qaInit, /state\.xisheResponseCount ~= 1 or not state\.xisheControlResponded/u);
  assert.match(runner, /scenarioXisheWeaponReply && scenarioXisheCancelReply && scenarioXisheArmorReply/u);
  assert.match(runner, /lower_hp_blocked=true/u);
  assert.match(runner, /control_responded=true/u);
  assert.match(runner, /botAuditTrace\.every\(\(trace\) => trace\.gameOver === 1\)/u);
});

test('delta-bawei exercises real round damage, two physical Slashes, and selective native Jink response', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'delta-bawei');
  assert.ok(scenario, 'delta-bawei native scenario is required');
  assert.equal(scenario.trigger, 'delta-bawei');
  assert.equal(scenario.seed, 0x5d6e801a);
  assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
  assert.equal(scenario.playerCount, 3);
  assert.deepEqual(scenario.players, {
    actor: { general: 'm_heg__lordsunce', deputy: 'hs__sunquan', kingdom: 'wu' },
    target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    control: { general: 'hs__liubei', deputy: 'hs__guanyu', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards.map(({ key, match, owner, area }) =>
    ({ key, trueName: match.trueName, owner, area })), [
    { key: 'bawei-damaged-slash', trueName: 'slash', owner: 'actor', area: 'hand' },
    { key: 'bawei-control-slash', trueName: 'slash', owner: 'actor', area: 'hand' },
    { key: 'bawei-damaged-jink', trueName: 'jink', owner: 'target', area: 'hand' },
    { key: 'bawei-control-jink', trueName: 'jink', owner: 'control', area: 'hand' },
  ]);

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const runner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  assert.match(qaInit, /validateDeltaBaweiScenario\(scenario\)/u);
  assert.match(qaInit, /room:handleAddLoseSkills\(state\.actor, "m_heg__bawei"/u);
  assert.match(qaInit, /state\.actor:hasShownSkill\("m_heg__bawei"\)/u);
  assert.match(qaInit, /state\.scenario == "delta-xishe" or state\.scenario == "delta-bawei" or/u,
    'delta-bawei must be observed by the real SkillEffect collector');
  assert.match(qaInit, /room:damage\(\{ from = state\.actor, to = state\.target, damage = 1 \}\)/u);
  assert.match(qaInit, /room\.logic:getActualDamageEvents\(1,[\s\S]*?Player\.HistoryRound/u);
  assert.match(qaInit, /exclusive_targets = \{ to\.id \}, must_targets = \{ to\.id \}/u);
  assert.match(qaInit, /useReservedSlash\(damagedSlashId, state\.target, 1,/u);
  assert.match(qaInit, /useReservedSlash\(controlSlashId, state\.control, 2,/u);
  assert.match(qaInit, /entry\.skill == "m_heg__bawei"/u);
  assert.match(qaInit, /state\.scenario == "delta-bawei" and state\.currentDamageStep == 1 and player == state\.target/u,
    'delta-bawei must observe the damaged target Jink branch, including a forbidden response');
  assert.match(qaInit, /isDeltaJinkResponder\(state, player\)/u);
  assert.match(qaInit, /state\.target\.hp ~= 2 or not targetJinkRetained or state\.baweiResponseCount ~= 0/u);
  assert.match(qaInit, /state\.control\.hp ~= 4 or not controlJinkConsumed or[\s\S]*?state\.baweiResponseCount ~= 1 or not state\.baweiControlResponded/u);
  assert.match(qaInit, /\[TQS QA\] Upstream 霸威: round_damage_recorded=/u);
  assert.match(qaInit, /room:gameOver\(""\)/u);
  assert.match(runner, /scenarioBaweiGateReply && scenarioBaweiDamagedUseReply &&[\s\S]*?scenarioBaweiControlUseReply/u);
  assert.match(runner, /delta-bawei real clients must not receive a Jink request/u);
  assert.match(runner, /scenarioBaweiDamagedUseReply && scenarioBaweiControlUseReply/u);
  assert.match(runner, /publicBotAudit\.length, 2, 'delta-bawei must audit both real clients'/u);
  assert.match(runner, /round_damage_recorded=true[\s\S]*?damaged_response_blocked=true[\s\S]*?damaged_jink_retained=true[\s\S]*?control_responded=true/u);
  assert.match(runner, /botAuditTrace\.length === 2 && botAuditTrace\.every\(\(trace\) => trace\.gameOver === 1\)/u);
  assert.match(runner, /scenarioBaweiScope: deltaBaweiScenario/u);
});

test('delta-fengshi variants require real first UseCard, siege relation, and native Jink observation', () => {
  const cases = [
    { id: 'delta-fengshi-siege', seed: 0x5d6e801b,
      control: { general: 'hs__huatuo', deputy: 'hs__diaochan', kingdom: 'qun' } },
    { id: 'delta-fengshi-no-siege', seed: 0x5d6e801c,
      control: { general: 'hs__liubei', deputy: 'hs__guanyu', kingdom: 'shu' } },
  ];
  for (const { id, seed, control } of cases) {
    const scenario = nativeCatalog.scenarios.find((entry) => entry.id === id);
    assert.ok(scenario, `${id} native scenario is required`);
    assert.equal(scenario.trigger, id);
    assert.equal(scenario.seed, seed);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
    assert.equal(scenario.playerCount, 3);
    assert.deepEqual(scenario.players, {
      actor: { general: 'm_heg__zhangren', deputy: 'hs__jiling', kingdom: 'qun' },
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
      control,
    });
    assert.deepEqual(scenario.cards.map(({ key, match, owner, area }) =>
      ({ key, trueName: match.trueName, owner, area })), [
      { key: 'fengshi-first-slash', trueName: 'slash', owner: 'actor', area: 'hand' },
      { key: 'fengshi-target-jink', trueName: 'jink', owner: 'target', area: 'hand' },
    ]);
  }

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const runner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  assert.match(qaInit, /validateDeltaFengshiScenario\(scenario\)/u);
  assert.match(qaInit, /room:handleAddLoseSkills\(state\.actor, "m_heg__fengshi"/u);
  assert.match(qaInit, /state\.actor:hasShownSkill\("m_heg__fengshi"\)/u);
  assert.match(qaInit, /H\.inSiegeRelation\(state\.actor, state\.actor, p\)/u);
  assert.match(qaInit, /H\.inSiegeRelation\(p, p, state\.actor\)/u);
  assert.match(qaInit, /room\.logic:getEventsOfScope\(GameEvent\.UseCard, 1,[\s\S]*?Player\.HistoryTurn/u);
  assert.match(qaInit, /state\.actor:getMark\("m_heg__fengshi-turn"\) == 1/u);
  assert.match(qaInit, /actual\.card\.id == slashId/u);
  assert.match(qaInit, /actual\.tos\[1\] == state\.target/u);
  assert.match(qaInit, /exclusive_targets = \{ state\.target\.id \}, must_targets = \{ state\.target\.id \}/u);
  assert.match(qaInit, /room:useCard\(use\)/u);
  assert.match(qaInit, /entry\.skill == "m_heg__fengshi"/u);
  assert.match(qaInit, /state\.fengshiResponseCount ~= 0 or state\.fengshiTargetResponded/u);
  assert.match(qaInit, /state\.fengshiResponseCount ~= 1 or not state\.fengshiTargetResponded/u);
  assert.match(qaInit, /state\.scenario == "delta-fengshi-siege" or state\.scenario == "delta-fengshi-no-siege"/u);
  assert.match(qaInit, /data\.responseToEvent ~= nil/u);
  assert.match(qaInit, /\[TQS QA\] Upstream 锋矢: first_use=/u);
  assert.match(qaInit, /room:gameOver\(""\)/u);
  assert.match(runner, /deltaFengshiScenario && scenarioFengshiGateReply && scenarioFengshiSlashReply/u);
  assert.match(runner, /isDeltaFengshiGate = deltaFengshiScenario/u);
  assert.match(runner, /delta-fengshi real clients must not receive a Jink request/u);
  assert.match(runner, /scenarioFengshiSlashReply = true/u);
  assert.match(runner, /first_use=true[\s\S]*?siege_relation=\$\{expectSiege\}[\s\S]*?response_blocked=\$\{expectSiege\}[\s\S]*?target_jink_retained=\$\{expectSiege\}[\s\S]*?target_responded=\$\{!expectSiege\}/u);
  assert.match(runner, /scenarioFengshiScope: deltaFengshiScenario/u);
  assert.match(runner, /logs: audit\.logs\.filter\(\(log\) => log\.startsWith\('\[TQS QA\] Upstream 锋矢:'\)\)/u);
});

test('card-chosen pins a legal Pang De initial-pair offer before GamePrepared', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'card-chosen');
  assert.ok(scenario, 'card-chosen catalog entry is required');
  assert.equal(scenario.cardWire, true, 'card-chosen must negotiate the isolated card-wire v1 QA path');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__pangde', deputy: 'hs__jiaxu', kingdom: 'qun' },
    target: { general: 'hs__caocao', deputy: 'hs__simayi', kingdom: 'wei' },
  });
  assert.deepEqual(scenario.initialPairOffer.enabledKingdoms, ['qun']);
  assert.equal(scenario.initialPairOffer.offeredGroups.length, 2);
  for (const [seat, offered] of scenario.initialPairOffer.offeredGroups.entries()) {
    assert.equal(offered.length, 5, `seat ${seat + 1} must have five legal choices`);
    assert.ok(offered.includes('hs__pangde'), `seat ${seat + 1} must retain Pang De in the offer`);
  }

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const browserRunner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  assert.match(qaInit, /validateInitialPairOfferScenario\(scenario\)/u);
  assert.match(qaInit, /type\(scenario\.initialPairOffer\) ~= "table"/u);
  assert.match(qaInit, /local offer = scenario\.initialPairOffer or scenario/u);
  assert.match(qaInit, /type\(scenario\.initialPairOffer\) ~= "table"\) then/u);
  assert.match(browserRunner, /testScenario === 'card-chosen' && activeClient === scenarioClient && !scenarioCardChosenHidden/u);
  assert.match(browserRunner, /testScenario === 'card-chosen' && activeClient !== scenarioClient/u);
  assert.match(browserRunner, /Lấy ra/u);
  assert.match(browserRunner, /select-jianchu-before-slash/u);
});

test('poxi is explicitly opted into the isolated card-wire QA path', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'poxi');
  assert.ok(scenario, 'poxi catalog entry is required');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.equal(scenario.cardWire, true, 'poxi must negotiate the isolated card-wire v1 QA path');
  assert.equal(scenario.expectedCommand, 'AskForPoxi');
  assert.equal(scenario.seed, 2066864612);
  assert.equal(scenario.general, 'ty_heg__dengzhi');
  assert.equal(scenario.skill, 'ty_heg__weimeng');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'ty_heg__dengzhi', deputy: 'hs__guanyu', kingdom: 'shu' },
    target: { general: 'hs__caocao', deputy: 'hs__simayi', kingdom: 'wei' },
  });
  assert.deepEqual(scenario.cards.map(({ key, owner, area }) => ({ key, owner, area })), [
    { key: 'actor-slash', owner: 'actor', area: 'hand' },
    { key: 'actor-peach', owner: 'actor', area: 'hand' },
    { key: 'target-peach', owner: 'target', area: 'hand' },
    { key: 'target-jink', owner: 'target', area: 'hand' },
    { key: 'target-equip', owner: 'target', area: 'equip' },
  ]);
  assert.match(qaInit, /validatePoxiScenario\(scenario\)/u);
  assert.match(qaInit, /targetHand < 2 or targetEquip < 1/u);
});

test('QA v1 negotiation requires every physical client capability and keeps mismatch on legacy', () => {
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qaInit, /hasAllCardWireCapabilities\(\)/u);
  assert.match(qaInit, /card_wire_rejected scenario=%s reason=capability_mismatch session=legacy/u);
  assert.match(qaInit, /card_wire_legacy_session scenario=%s reason=capability_mismatch/u);
  assert.match(qaInit, /room\.card_wire_negotiation_state = "legacy_rejected"/u);
  assert.match(qaInit, /room\.card_wire_negotiation_state = "v1"/u);
  assert.match(qaInit, /return false\n  end\n  room:negotiateCardWireV1\(\)/u);
});

test('QA rollback drain keeps the active room on v1 and disables only new admission', () => {
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qaInit, /cardWireRollbackMode/u);
  assert.match(qaInit, /cardWireRollbackMode == "drain" and config\.cardWireVersion ~= 1/u);
  assert.match(qaInit, /room\.card_wire_version == 1 and\s+room\.card_wire_negotiated == true/u);
  assert.match(qaInit, /config\.cardWireVersion = nil/u);
  assert.match(qaInit, /room\.card_wire_rollback_state = "draining"/u);
  assert.match(qaInit, /activeRoomProtocol":1,"newRoomAdmission":"legacy","reconnectProtocol":1/u);
  assert.match(qaInit, /state\.cardWireRollbackMode == "drain" and\n          not state\.cardWireRollbackApplied/u);
});

test('hidden guanxing variants are explicitly opted into the card-wire ArrangeCards QA path', () => {
  for (const [id, seed, deputy] of [
    ['hidden-guanxing', 1567522730, false],
    ['hidden-guanxing-deputy', 1567522731, true],
  ]) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.cardWire, true, `${id} must negotiate the isolated card-wire v1 QA path`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
    assert.equal(scenario.seed, seed);
    assert.equal(scenario.trigger, 'hidden-guanxing');
    assert.equal(scenario.players.actor.general, deputy ? 'hs__zhaoyun' : 'hs__zhugeliang');
    assert.equal(scenario.players.actor.deputy, deputy ? 'hs__zhugeliang' : 'hs__zhaoyun');
  }
});

test('hidden luoshen variants are explicitly opted into the card-wire AG QA path', () => {
  for (const [id, seed, deputy] of [
    ['hidden-luoshen', 1567522712, false],
    ['hidden-luoshen-deputy', 1567522713, true],
  ]) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.cardWire, true, `${id} must negotiate the isolated card-wire v1 QA path`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
    assert.equal(scenario.seed, seed);
    assert.equal(scenario.trigger, 'hidden-luoshen');
    assert.equal(scenario.players.actor.general, deputy ? 'hs__simayi' : 'hs__zhenji');
    assert.equal(scenario.players.actor.deputy, deputy ? 'hs__zhenji' : 'hs__simayi');
  }
});

test('ai-trace exposes an explicit multi-seed semantic roster matrix', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'ai-trace');
  assert.ok(scenario, 'ai-trace catalog entry is required');
  assert.deepEqual(scenario.seedRange, { min: 1780420130, max: 1780420132 });
  assert.equal(scenario.seedVariants.length, 3);
  assert.deepEqual(scenario.seedVariants.map(({ seed }) => seed), [1780420130, 1780420131, 1780420132]);
  for (const variant of scenario.seedVariants) {
    assert.equal(variant.seatRosters.length, 4, `${variant.seed} must pin four seat rosters`);
    assert.equal(variant.fixedHands.length, 4, `${variant.seed} must pin four semantic hands`);
    assert.deepEqual(variant.seatRosters.map(({ general, deputy, kingdom }) => ({ general, deputy, kingdom })),
      variant.seatRosters, `${variant.seed} roster entries must stay semantic-only`);
    assert.deepEqual(variant.fixedHands.map(({ trueName, suit, color }) => ({ trueName, suit, color })),
      variant.fixedHands, `${variant.seed} hand entries must stay semantic-only`);
  }
  assert.notDeepEqual(scenario.seedVariants[0].fixedHands, scenario.seedVariants[1].fixedHands,
    'the matrix must exercise more than one semantic hand state');
  assert.notDeepEqual(scenario.seedVariants[0].seatRosters, scenario.seedVariants[1].seatRosters,
    'the matrix must exercise more than one seat roster');
});

test('ai-trace exercises actual native request handlers and separates fallback reasons', () => {
  const source = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(source, /local function runAiRealHandlerReplyProbe\(room, state\)/u);
  assert.match(source, /room\.request_handlers\s+and\s+room\.request_handlers\[command\]/u);
  assert.match(source, /probe:makeReply\(\)/u);
  assert.match(source, /"malformed_non_nil"[\s\S]*?"infeasible_non_nil"[\s\S]*?"no_strategy"[\s\S]*?"no_decision"/u);
  assert.match(source, /runAiMalformedReplyProbe\(room, state\)[\s\S]*?runAiRealHandlerReplyProbe\(room, state\)[\s\S]*?runAiSupportedGeneralPairProbe\(room, state\)/u);
  assert.match(source, /\[tqs_qa_real_handler_reply\].*native_handlers=4 snapshots=5 cases=%d/u);
  assert.match(source, /\[tqs_qa_real_handler_case\].*snapshot=%s command=%s error=%s expected_reply=cancel observed_reply=%s expected_reason=%s observed_reason=%s expected_detail=%s observed_detail=%s classification=%s rejected=1 state_unchanged=1/u);
  assert.match(source, /\[tqs_qa_malformed_case\].*snapshot=synthetic command=%s error=%s expected_reply=%s observed_reply=%s.*classification=%s state_unchanged=%d/u);
  assert.match(source, /aiTraceReplyMetricDelta\(probe, command, beforeMetric\)/u);
  assert.match(source, /local function soleIncrement\(earlier, later\)[\s\S]*?for key, count in pairs\(earlier\)[\s\S]*?for key, count in pairs\(later\)/u,
    'metric attribution must reject disappearing counters and multiple increments');
  assert.match(source, /if reason or detail then return "metric_drift", "none" end/u,
    'an accepted reply must not increase fallback reason or invalid detail');
  assert.match(source, /local unchanged = aiTraceEngineState\(room\) == beforeState/u);
  assert.match(source, /local unsupportedOk = unsupported == "__cancel" and reason == "unsupported_command" and detail == "none"/u);
  assert.match(source, /if failed > 0 then fail\("real native handler classification mismatches:/u);
  assert.match(source, /requestSnapshots\[spec\.snapshot\]/u);
  assert.match(source, /local unchanged = before == after[\s\S]*?if not unchanged then[\s\S]*?real handler changed engine state/u);
  assert.match(source, /metrics\.total ~= 17[\s\S]*?details\.feasibility_rejected ~= 4/u);
});

test('native per-request metric delta fails closed on stale, missing and ambiguous counters', () => {
  const source = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const implementation = source.match(/aiTraceReplyMetricDelta = function\(probe, command, before\)[\s\S]*?\nend\n\nlocal function runAiRealHandlerReplyProbe/u)?.[0];
  assert.ok(implementation, 'use the actual native metric-delta implementation');
  const fixture = `
    aiTraceReplyMetricSnapshot = function(probe) return probe.after end
    ${implementation.replace(/\nlocal function runAiRealHandlerReplyProbe$/u, '')}
    local function snapshot(total, fallback, reasons, details)
      return { total = total, fallback = fallback, reasons = reasons or {}, details = details or {} }
    end
    local function expect(expectedReason, expectedDetail, before, after)
      local reason, detail = aiTraceReplyMetricDelta({ after = after }, "PlayCard", before)
      assert(reason == expectedReason, "reason drift: " .. tostring(reason))
      assert(detail == expectedDetail, "detail drift: " .. tostring(detail))
    end
    local zero = snapshot(0, 0)
    expect("accepted", "none", zero, snapshot(1, 0))
    expect("invalid_reply", "none", zero, snapshot(1, 1, { invalid_reply = 1 }))
    expect("illegal_reply", "feasibility_rejected", zero,
      snapshot(1, 1, { illegal_reply = 1 }, { feasibility_rejected = 1 }))
    expect("unsupported_command", "none", zero,
      snapshot(1, 1, { unsupported_command = 1 }))
    expect("metric_drift", "none", zero, snapshot(1, 1))
    expect("metric_drift", "none", zero, snapshot(1, 0, { invalid_reply = 1 }))
    expect("metric_drift", "none", zero, snapshot(1, 0, {}, { feasibility_rejected = 1 }))
    expect("metric_drift", "none", zero, snapshot(1, 1, { invalid_reply = 1, illegal_reply = 1 }))
    expect("metric_drift", "none", zero,
      snapshot(1, 1, { invalid_reply = 1 }, { feasibility_rejected = 1 }))
    expect("metric_drift", "none", snapshot(2, 1, { invalid_reply = 1 }),
      snapshot(3, 2, {}))
    expect("metric_drift", "none", zero, snapshot(2, 1, { invalid_reply = 1 }))
    print("metric-delta PASS")
  `;
  assert.match(execFileSync(luaExecutable, ['-'], { input: fixture, encoding: 'utf8' }), /metric-delta PASS/u);
});

test('Prompt4 native private-hand differential preserves exact offers and checks independent tactical feasibility', () => {
  const source = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(source, /local function nativePrivacyDifferential\(\)/u);
  assert.match(source, /room:setCardArea\(leftCard, Card\.PlayerHand, right\.id\)/u);
  assert.match(source, /room:setCardArea\(rightCard, Card\.PlayerHand, left\.id\)/u);
  assert.match(source, /if swapped then swapHands\(\) end/u);
  assert.match(source, /local function publicState\(item\)[\s\S]*?role = candidate\.role_shown and candidate\.role or "hidden"/u);
  assert.match(source, /mark:sub\(1, 1\) == "@"/u);
  assert.doesNotMatch(source.match(/local function publicState\(item\)([\s\S]*?)local function trial\(item\)/u)?.[1] || '',
    /aiTraceInputFingerprint|__heg_general\)|marks = candidate\.mark/u,
    'native differential must compare a public-only projection');
  assert.match(source, /a1\.public ~= b1\.public[\s\S]*?a1\.offers ~= b1\.offers/u);
  assert.match(source, /b1\.reply ~= b2\.reply or a1\.reply ~= b1\.reply/u);
  assert.match(source, /local reason = aiTraceReplyMetricDelta\(actor\.ai, item\.command, beforeMetric\)[\s\S]*?if reason ~= "accepted" or type\(reply\) ~= "table" then/u);
  assert.match(source, /verifyNativeLegality\(item, reply, false\)/u,
    'all five privacy variants must pass the actual native legality checker');
  assert.match(source, /privacy differential handler offer construction mutated engine state/u);
  assert.match(source, /\[tqs_prompt4_privacy_trial\] schema=2.*snapshot=%s public_equal=1 offers_equal=1 decision_equal=1 native_legal=1 state_unchanged=1/u);
  assert.doesNotMatch(source, /actor\.ai\._ai_last_metric_reason == nil/u,
    'missing optional telemetry must never be interpreted as an accepted native decision');
  assert.match(source, /\[tqs_prompt4_privacy\] summary schema=1.*decisions=%d variants=2 trials=%d/u);
  assert.match(source, /local function verifyNativeLegality\(item, reply, reportCoverage\)/u);
  assert.match(source, /actor\.ai\._last_ai_reply = handler, nil/u);
  assert.match(source, /pcall\(function\(\)[\s\S]*?return actor\.ai:validateReply\(item\.command, item\.data, copy\)/u);
  assert.match(source, /tactical legality revalidation mutated native engine state/u);
  assert.match(source, /target_faction_expected=18 state_unchanged=18/u);
  assert.match(source, /room:getCardOwner\(id\), room:getCardArea\(id\)/u);
  assert.match(source, /\[tqs_prompt4_legality\] summary schema=1.*decisions=18 handler_feasible=18/u);
});

test('rescue and founding fixtures stay aligned with native source law', () => {
  const normal = nativeCatalog.scenarios.find(({ id }) => id === 'rescue-normal');
  const battle = nativeCatalog.scenarios.find(({ id }) => id === 'rescue-battle');
  const founding = nativeCatalog.scenarios.find(({ id }) => id === 'founding');
  assert.ok(normal && battle && founding, 'rescue-normal, rescue-battle and founding catalog entries are required');
  assert.equal(normal.cards[0].owner, 'actor', 'ordinary Peach must belong to the external rescuer');
  assert.equal(battle.cards[0].owner, 'target', 'Battle Royal Peach must belong to the dying self-rescuer');
  assert.equal(founding.general, 'heg__jiananfeng');

  const battleRoyal = fs.readFileSync(battleRoyalPath, 'utf8');
  const gameRule = fs.readFileSync(gameRulePath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(battleRoyal, /pattern = "analeptic"/u);
  assert.match(battleRoyal, /trueName == "peach"/u);
  assert.match(battleRoyal, /trueName ~= "peach"/u);
  assert.match(gameRule, /local cardNames = \{"peach"\}/u);
  assert.match(gameRule, /if player == dyingPlayer then[\s\S]*table\.insert\(cardNames, "analeptic"\)/u);
  assert.match(qaInit, /scenario\.trigger == "rescue-battle"[\s\S]*enterBattleRoyalMode\(room\)/u);
  assert.match(qaInit, /scenario\.trigger == "founding"[\s\S]*triggerFounding\(room, state\)/u);
});

test('fazheng-enyuan locks three real Slashes, Longdan conversions and optional reactions', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'fazheng-enyuan');
  assert.ok(scenario, 'fazheng-enyuan catalog entry is required');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.attackSteps.map(({ from, to, amount, mandatorySkills, optionalSkills }) => ({
    from, to, amount, mandatorySkills, optionalSkills,
  })), [
    { from: 'actor', to: 'target', amount: 0, mandatorySkills: [], optionalSkills: [] },
    { from: 'actor', to: 'target', amount: 1, mandatorySkills: ['ld__enyuan'], optionalSkills: [] },
    { from: 'actor', to: 'target', amount: 1, mandatorySkills: ['ld__enyuan'], optionalSkills: [] },
    { from: 'target', to: 'actor', amount: 1, mandatorySkills: [], optionalSkills: ['hs__yiji', 'fankui'] },
  ]);
  assert.deepEqual(scenario.attackSteps[3].expectedInvokedSkills, ['hs__yiji', 'fankui']);
  assert.equal(scenario.cards.filter((card) => card.owner === 'actor' && card.match.trueName === 'slash').length, 3);
  assert.deepEqual(scenario.cards.filter((card) => card.owner === 'target').map((card) => card.match.trueName),
    ['slash', 'jink', 'peach']);
});

test('hidden-yiji locks the hidden Quách Gia prelight branch contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'hidden-yiji');
  assert.ok(scenario, 'hidden-yiji catalog entry is required');
  assert.equal(scenario.seed, 0x74d1c0de);
  assert.equal(scenario.trigger, 'hidden-yiji');
  assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards, []);

  // Keep the catalog assertion tied to the actual source law. The browser
  // fixture may prove the React request/reply path, but it must not be able
  // to make this case pass if the upstream hidden-trigger gate or reveal
  // ordering has drifted.
  const mode = fs.readFileSync(hegemonyModePath, 'utf8');
  const yiji = fs.readFileSync(yijiSkillPath, 'utf8');
  const trigger = fs.readFileSync(triggerSkillPath, 'utf8');
  const player = fs.readFileSync(playerPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const serverPlayer = fs.readFileSync(serverPlayerPath, 'utf8');

  assert.match(mode, /暗置武将牌没有技能/u);
  assert.match(mode, /不“预亮”的技能不会询问/u);
  assert.match(yiji, /name = "hs__yiji"[\s\S]*yiji:addEffect\(fk\.Damaged/u);
  assert.match(trigger, /target:hasSkill\(self:getSkeleton\(\)\.name\)/u);
  assert.match(player, /self:isFakeSkill\(skill\)[\s\S]*table\.contains\(self\.prelighted_skills, skill\)/u);

  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Yiji effect');

  const revealBySkillName = serverPlayer.slice(serverPlayer.indexOf('function ServerPlayer:revealBySkillName'));
  assert.match(revealBySkillName, /getMark\("__heg_general"\)[\s\S]*revealGeneral\(false\)/u);
  assert.match(revealBySkillName, /getMark\("__heg_deputy"\)[\s\S]*revealGeneral\(true\)/u);
});

test('hidden-rehide-yiji locks prelight retention across reveal and hideGeneral for both slots', () => {
  const expected = {
    'hidden-rehide-yiji': {
      seed: 0x5d6e7fb0,
      actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    },
    'hidden-rehide-yiji-deputy': {
      seed: 0x5d6e7fb1,
      actor: { general: 'hs__simayi', deputy: 'hs__guojia', kingdom: 'wei' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-rehide-yiji', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} command drift`);
    assert.equal(scenario.playerCount, 2, `${id} player count drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu',
    }, `${id} target roster drift`);
    assert.deepEqual(scenario.cards, []);
  }

  const serverPlayer = fs.readFileSync(serverPlayerPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const hideStart = serverPlayer.indexOf('function ServerPlayer:hideGeneral');
  const hideEnd = serverPlayer.indexOf('\n\n--- 获取下家', hideStart);
  assert.ok(hideStart >= 0 && hideEnd > hideStart, 'ServerPlayer:hideGeneral source not found');
  const hideSource = serverPlayer.slice(hideStart, hideEnd);
  assert.match(hideSource, /handleAddLoseSkills\(self, "-" \.\. sname/u);
  assert.match(hideSource, /self:addFakeSkill\(s\)/u);
  assert.match(serverPlayer, /if table\.contains\(self\.prelighted_skills, skill\) then[\s\S]*(?:self:doNotify|self:notifyConcealedSkillOwner)\("PrelightSkill", \{ skill\.name, true \}\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-rehide-yiji"[\s\S]*validateHiddenRehideYijiScenario/u);
  assert.match(qaInit, /local hiddenStartTriggers = \{[\s\S]*\["hidden-yiji"\] = true[\s\S]*\["hidden-rehide-yiji"\] = true[\s\S]*\}/u);
  assert.match(qaInit, /if hiddenStartTriggers\[scenario\.trigger\] then[\s\S]*state\.actor:hideGeneral\(false\)[\s\S]*state\.actor:hideGeneral\(true\)/u);
  assert.match(qaInit, /state\.rehideAfterYiji = true[\s\S]*triggerHiddenYiji\(room, state\)/u);
  assert.match(qaInit, /state\.actor:hideGeneral\(yijiIsDeputy\)[\s\S]*isFakeSkill\("hs__yiji"\)[\s\S]*isPrelighted\(state\.actor, "hs__yiji"\)/u);
  assert.match(qaInit, /regularDuplicate = table\.contains\(state\.actor\.player_skills, Fk\.skills\.hs__yiji\)/u);
});

test('hidden-jianxiong locks the hidden Cao Cao choice/effect contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'hidden-jianxiong');
  assert.ok(scenario, 'hidden-jianxiong catalog entry is required');
  assert.equal(scenario.seed, 0x5d6e7f87);
  assert.equal(scenario.trigger, 'hidden-jianxiong');
  assert.equal(scenario.expectedCommand, 'AskForChoices');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__caocao', deputy: 'hs__simayi', kingdom: 'wei' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards, [
    { key: 'jianxiong-card', match: { trueName: 'slash' }, owner: 'target', area: 'hand' },
  ]);
});

test('hidden-fankui locks compulsory Damaged reveal and source-card obtain for both slots', () => {
  const expected = {
    'hidden-fankui': {
      seed: 0x5d6e7f96,
      actor: { general: 'hs__simayi', deputy: 'hs__guojia', kingdom: 'wei' },
    },
    'hidden-fankui-deputy': {
      seed: 0x5d6e7f97,
      actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-fankui', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForCardChosen', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'fankui-damage', match: { trueName: 'slash' }, owner: 'target', area: 'hand' },
      { key: 'fankui-loot', match: { trueName: 'peach' }, owner: 'target', area: 'hand' },
    ]);
  }

  // Fankui is compulsory on fk.Damaged; its only user choice is the source
  // card to obtain. The QA gate is deliberately outside the source-law path
  // and exists only to let the browser prelight the hidden skill first.
  const fankui = fs.readFileSync(fankuiSkillPath, 'utf8');
  assert.match(fankui, /fankui:addEffect\(fk\.Damaged/u);
  assert.match(fankui, /room:askToChooseCard\(player/u);
  assert.match(fankui, /room:obtainCard\(player, card/u);
  assert.doesNotMatch(fankui, /askToSkillInvoke\(player, fankui/u,
    'fankui must not add a second optional invoke gate to the native Damaged trigger');
});

test('hidden-jizhi locks optional CardUsing reveal, invoke and draw for both slots', () => {
  const expected = {
    'hidden-jizhi': {
      seed: 0x5d6e7f9a,
      actor: { general: 'hs__huangyueying', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-jizhi-deputy': {
      seed: 0x5d6e7f9b,
      actor: { general: 'hs__zhaoyun', deputy: 'hs__huangyueying', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-jizhi', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} target roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'jizhi-card', match: { trueName: 'duel' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const jizhi = fs.readFileSync(jizhiSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(jizhi, /name = "hs__jizhi"/u);
  assert.match(jizhi, /jizhi:addEffect\(fk\.CardUsing/u);
  assert.match(jizhi, /data\.card:isCommonTrick\(\)/u);
  assert.match(jizhi, /player:drawCards\(1, jizhi\.name\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-jizhi"[\s\S]*triggerHiddenJizhi\(room, state\)/u);
});

test('hidden-mingshi locks compulsory DamageInflicted reduction from a hidden source', () => {
  const expected = {
    'hidden-mingshi': {
      seed: 0x5d6e7f9c,
      actor: { general: 'hs__kongrong', deputy: 'hs__jiling', kingdom: 'qun' },
    },
    'hidden-mingshi-deputy': {
      seed: 0x5d6e7f9d,
      actor: { general: 'hs__jiling', deputy: 'hs__kongrong', kingdom: 'qun' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-mingshi', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'PlayCard', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu',
    }, `${id} hidden source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'mingshi-damage', match: { trueName: 'slash' }, owner: 'target', area: 'hand' },
    ]);
  }

  const mingshi = fs.readFileSync(mingshiSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(mingshi, /name = "mingshi"/u);
  assert.match(mingshi, /tags = \{ Skill\.Compulsory \}/u);
  assert.match(mingshi, /mingshi:addEffect\(fk\.DamageInflicted/u);
  assert.match(mingshi, /data\.from\.general == "anjiang"/u);
  assert.match(mingshi, /data:changeDamage\(-1\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-mingshi"[\s\S]*triggerHiddenMingshi\(room, state\)/u);
});

test('hidden-gongqing locks both native attack-range damage branches for both slots', () => {
  const expected = {
    'hidden-gongqing': {
      seed: 0x5d6e7fba,
      actor: { general: 'panjun', deputy: 'hs__sunquan', kingdom: 'wu' },
    },
    'hidden-gongqing-deputy': {
      seed: 0x5d6e7fbb,
      actor: { general: 'hs__sunquan', deputy: 'panjun', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-gongqing', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'gongqing-bow', match: { name: 'kylin_bow' }, owner: 'target', area: 'hand' },
    ]);
  }

  const gongqing = fs.readFileSync(gongqingSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(gongqing, /name = "gongqing"/u);
  assert.match(gongqing, /gongqing:addEffect\(fk\.DamageInflicted/u);
  assert.match(gongqing, /data\.from:getAttackRange\(\) > 3/u);
  assert.match(gongqing, /gongqing:addEffect\(fk\.DetermineDamageInflicted/u);
  assert.match(gongqing, /data\.from:getAttackRange\(\) < 3[\s\S]*data\.damage > 1/u);
  assert.match(gongqing, /data:changeDamage\(1\)/u);
  assert.match(gongqing, /data:changeDamage\(1 - data\.damage\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-gongqing"[\s\S]*triggerHiddenGongqing\(room, state\)/u);
  assert.match(qaInit, /hidden-gongqing[\s\S]*Kylin Bow[\s\S]*DamageInflicted/u);
});

test('hidden-enyuan locks TargetConfirmed Peach draw and hidden main/deputy reveal', () => {
  const expected = {
    'hidden-enyuan': {
      seed: 0x5d6e7fc0,
      actor: { general: 'ld__fazheng', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-enyuan-deputy': {
      seed: 0x5d6e7fc1,
      actor: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-enyuan', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'enyuan-peach', match: { trueName: 'peach' }, owner: 'target', area: 'hand' },
    ]);
  }

  const enyuan = fs.readFileSync(enyuanSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(enyuan, /name = "ld__enyuan"/u);
  assert.match(enyuan, /tags = \{ Skill\.Compulsory \}/u);
  assert.match(enyuan, /enyuan:addEffect\(fk\.TargetConfirmed/u);
  assert.match(enyuan, /data\.card\.trueName == "peach"/u);
  assert.match(enyuan, /data\.from ~= player/u);
  assert.match(enyuan, /data\.from:drawCards\(1, enyuan\.name\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-enyuan"[\s\S]*triggerHiddenEnyuan\(room, state\)/u);
  assert.match(qaInit, /skill_name = "tqs_qa_hidden_enyuan_peach"[\s\S]*fix_targets = \{ state\.actor\.id \}/u);
  assert.match(qaInit, /director:addEffect\(fk\.TargetConfirmed[\s\S]*hiddenEnyuanTargetConfirmed = true/u);
  assert.match(qaInit, /move\.skillName == "ld__enyuan"[\s\S]*hiddenEnyuanDrawCount/u);
});

test('hidden-fuyin locks TargetConfirmed Slash nullification and hidden main/deputy reveal', () => {
  const expected = {
    'hidden-fuyin': {
      seed: 0x5d6e7fc2,
      actor: { general: 'zhugezhan', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-fuyin-deputy': {
      seed: 0x5d6e7fc3,
      actor: { general: 'hs__zhaoyun', deputy: 'zhugezhan', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-fuyin', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'PlayCard', `${id} source-card command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'fuyin-slash', match: { trueName: 'slash' }, owner: 'target', area: 'hand' },
    ]);
  }

  const fuyin = fs.readFileSync(fuyinSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(fuyin, /name = "fuyin"/u);
  assert.match(fuyin, /tags = \{Skill\.Compulsory\}/u);
  assert.match(fuyin, /fuyin:addEffect\(fk\.TargetConfirmed/u);
  assert.match(fuyin, /data\.card\.trueName\)/u);
  assert.match(fuyin, /data\.from:getHandcardNum\(\) < player:getHandcardNum\(\)/u);
  assert.match(fuyin, /data\.nullified = true/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-fuyin"[\s\S]*state\.hiddenFuyinPending = true/u);
  assert.match(qaInit, /director:addEffect\(fk\.EventPhaseStart[\s\S]*state\.hiddenFuyinPending[\s\S]*data\.phase == Player\.Start[\s\S]*triggerHiddenFuyin\(player\.room, state\)/u);
  assert.match(qaInit, /state\.hiddenFuyinPending = false[\s\S]*player\.room:delay\(1500\)/u);
  assert.match(qaInit, /local function askQaSkillInvoke\(room, player, params\)[\s\S]*req\.timeout = math\.max\(tonumber\(room\.timeout\) or 0, 60\)/u);
  assert.match(qaInit, /local gate = askQaSkillInvoke\(room, state\.actor, \{[\s\S]*tqs_qa_hidden_fuyin_gate/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-fuyin"[\s\S]*for _ = 1, 4 do[\s\S]*trueName = "jink"/u);
  assert.match(qaInit, /skill_name = "tqs_qa_hidden_fuyin_damage"[\s\S]*exclusive_targets = \{ state\.actor\.id \}/u);
  assert.match(qaInit, /director:addEffect\(fk\.TargetConfirmed[\s\S]*hiddenFuyinTargetConfirmed = true/u);
  assert.match(qaInit, /hiddenFuyinNullified = data\.nullified == true/u);
});

test('hidden-qianxun locks TargetConfirming cancellation for both slots', () => {
  const expected = {
    'hidden-qianxun': {
      seed: 0x5d6e7f9e,
      actor: { general: 'hs__luxun', deputy: 'hs__sunquan', kingdom: 'wu' },
    },
    'hidden-qianxun-deputy': {
      seed: 0x5d6e7f9f,
      actor: { general: 'hs__sunquan', deputy: 'hs__luxun', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-qianxun', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} Snatch source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'qianxun-snatch', match: { trueName: 'snatch' }, owner: 'target', area: 'hand' },
      { key: 'qianxun-victim', match: { trueName: 'peach' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const qianxun = fs.readFileSync(qianxunSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qianxun, /name = "hs__qianxun"/u);
  assert.match(qianxun, /tags = \{Skill\.Compulsory\}/u);
  assert.match(qianxun, /qianxun:addEffect\(fk\.TargetConfirming/u);
  assert.match(qianxun, /data\.card\.trueName == "snatch"/u);
  assert.match(qianxun, /data:cancelTarget\(player\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-qianxun"[\s\S]*triggerHiddenQianxun\(room, state\)/u);
});

test('hidden-qianxun locks BeforeCardsMove cancellation of Indulgence for both slots', () => {
  const expected = {
    'hidden-qianxun-indulgence': {
      seed: 0x5d6e7fa0,
      actor: { general: 'hs__luxun', deputy: 'hs__sunquan', kingdom: 'wu' },
    },
    'hidden-qianxun-indulgence-deputy': {
      seed: 0x5d6e7fa1,
      actor: { general: 'hs__sunquan', deputy: 'hs__luxun', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-qianxun', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} Indulgence source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'qianxun-indulgence', match: { trueName: 'indulgence' }, owner: 'target', area: 'hand' },
    ]);
  }

  const qianxun = fs.readFileSync(qianxunSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qianxun, /qianxun:addEffect\(fk\.BeforeCardsMove/u);
  assert.match(qianxun, /move\.toArea == Card\.PlayerJudge/u);
  assert.match(qianxun, /c\.trueName == "indulgence"/u);
  assert.match(qianxun, /player\.room:cancelMove\(data/u);
  assert.match(qianxun, /mirror_move\.toArea = Card\.DiscardPile/u);
  assert.match(qaInit, /hidden-qianxun-indulgence[\s\S]*qianxun-indulgence/u);
});

test('hidden-kongcheng locks empty-hand TargetConfirming cancellation for both slots', () => {
  const expected = {
    'hidden-kongcheng': {
      seed: 0x5d6e7fa2,
      actor: { general: 'hs__zhugeliang', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-kongcheng-deputy': {
      seed: 0x5d6e7fa3,
      actor: { general: 'hs__zhaoyun', deputy: 'hs__zhugeliang', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-kongcheng', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} Duel source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'kongcheng-duel', match: { trueName: 'duel' }, owner: 'target', area: 'hand' },
    ]);
  }

  const kongcheng = fs.readFileSync(path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/skills/kongcheng.lua'), 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(kongcheng, /name = "hs__kongcheng"/u);
  assert.match(kongcheng, /player:isKongcheng()/u);
  assert.match(kongcheng, /kongcheng:addEffect\(fk\.TargetConfirming/u);
  assert.match(kongcheng, /data\.card\.trueName == "slash" or data\.card\.name == "duel"/u);
  assert.match(kongcheng, /data:cancelTarget\(player\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-kongcheng"[\s\S]*triggerHiddenKongcheng\(room, state\)/u);
});

test('hidden-weimu locks black Trick TargetConfirming cancellation for both slots', () => {
  const expected = {
    'hidden-weimu': {
      seed: 0x5d6e7fa4,
      actor: { general: 'hs__jiaxu', deputy: 'hs__pangde', kingdom: 'qun' },
    },
    'hidden-weimu-deputy': {
      seed: 0x5d6e7fa5,
      actor: { general: 'hs__pangde', deputy: 'hs__jiaxu', kingdom: 'qun' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-weimu', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} black Duel source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'weimu-duel', match: { trueName: 'duel', color: 'black' }, owner: 'target', area: 'hand' },
    ]);
  }

  const weimu = fs.readFileSync(weimuSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(weimu, /name = "hs__weimu"/u);
  assert.match(weimu, /tags = \{Skill\.Compulsory\}/u);
  assert.match(weimu, /weimu:addEffect\(fk\.TargetConfirming/u);
  assert.match(weimu, /data\.card\.color == Card\.Black/u);
  assert.match(weimu, /data\.card\.type == Card\.TypeTrick/u);
  assert.match(weimu, /data:cancelTarget\(player\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-weimu"[\s\S]*triggerHiddenWeimu\(room, state\)/u);
});

test('hidden-weimu locks black delayed Trick BeforeCardsMove cancellation for both slots', () => {
  const expected = {
    'hidden-weimu-indulgence': {
      seed: 0x5d6e7fa6,
      actor: { general: 'hs__jiaxu', deputy: 'hs__pangde', kingdom: 'qun' },
    },
    'hidden-weimu-indulgence-deputy': {
      seed: 0x5d6e7fa7,
      actor: { general: 'hs__pangde', deputy: 'hs__jiaxu', kingdom: 'qun' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-weimu', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} black Indulgence source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'weimu-indulgence', match: { trueName: 'indulgence', color: 'black' }, owner: 'target', area: 'hand' },
    ]);
  }

  const weimu = fs.readFileSync(weimuSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(weimu, /weimu:addEffect\(fk\.BeforeCardsMove/u);
  assert.match(weimu, /move\.toArea == Card\.PlayerJudge/u);
  assert.match(weimu, /c\.sub_type == Card\.SubtypeDelayedTrick/u);
  assert.match(weimu, /c\.color == Card\.Black/u);
  assert.match(weimu, /player\.room:cancelMove/u);
  assert.match(weimu, /mirror_move\.toArea = Card\.DiscardPile/u);
  assert.match(qaInit, /hidden-weimu-indulgence[\s\S]*weimu-indulgence/u);
  assert.match(qaInit, /before_cards_move=black_indulgence/u);
});

test('hidden-xiaoji locks equipment-loss AfterCardsMove draw for both slots', () => {
  const expected = {
    'hidden-xiaoji': {
      seed: 0x5d6e7fa8,
      actor: { general: 'hs__sunshangxiang', deputy: 'hs__sunquan', kingdom: 'wu' },
    },
    'hidden-xiaoji-deputy': {
      seed: 0x5d6e7fa9,
      actor: { general: 'hs__sunquan', deputy: 'hs__sunshangxiang', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-xiaoji', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'xiaoji-equip', match: { type: 'equip' }, owner: 'actor', area: 'equip' },
    ]);
  }

  const xiaoji = fs.readFileSync(xiaojiSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(xiaoji, /name = "hs__xiaoji"/u);
  assert.match(xiaoji, /xiaoji:addEffect\(fk\.AfterCardsMove/u);
  assert.match(xiaoji, /info\.fromArea == Card\.PlayerEquip/u);
  assert.match(xiaoji, /player:drawCards\(player\.room\.current == player and 1 or 3, xiaoji\.name\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-xiaoji"[\s\S]*triggerHiddenXiaoji\(room, state\)/u);
  assert.match(qaInit, /after_cards_move=equipment/u);
});

test('Tử Gián only triggers after the owner loses hand cards and becomes empty-handed', () => {
  const probe = path.join(here, 'sijian-trigger-probe.lua');
  assert.match(execFileSync(luaExecutable, [probe, sijianSkillPath, 'empty'], { encoding: 'utf8' }),
    /PASS sijian source-level empty: 8 cases/u);

  const sijian = fs.readFileSync(sijianSkillPath, 'utf8');
  assert.match(sijian, /player:hasSkill\(sijian\.name\) and player:isKongcheng\(\)/u);
  assert.doesNotMatch(sijian, /player:hasSkill\(sijian\.name\) and not player:isKongcheng\(\)/u);
  assert.match(sijian, /move\.from == player[\s\S]*?info\.fromArea == Card\.PlayerHand/u);
});

test('hidden-guanxing locks EventPhaseStart reveal and native arrange for both slots', () => {
  const expected = {
    'hidden-guanxing': {
      seed: 0x5d6e7faa,
      actor: { general: 'hs__zhugeliang', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-guanxing-deputy': {
      seed: 0x5d6e7fab,
      actor: { general: 'hs__zhaoyun', deputy: 'hs__zhugeliang', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-guanxing', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} source roster drift`);
    assert.deepEqual(scenario.cards, []);
  }

  const guanxing = fs.readFileSync(guanxingSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(guanxing, /name = "hs__guanxing"/u);
  assert.match(guanxing, /guanxing:addEffect\(fk\.EventPhaseStart/u);
  assert.match(guanxing, /player\.phase == Player\.Start/u);
  assert.match(guanxing, /room:askToGuanxing\(player/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-guanxing"[\s\S]*triggerHiddenGuanxing\(room, state\)/u);
  assert.match(qaInit, /hidden-guanxing[\s\S]*AskForArrangeCards/iu);
});

test('hidden-yingzi locks compulsory DrawNCards reveal and extra draw for both slots', () => {
  const expected = {
    'hidden-yingzi': {
      seed: 0x5d6e7fb2,
      actor: { general: 'hs__zhouyu', deputy: 'hs__daqiao', kingdom: 'wu' },
    },
    'hidden-yingzi-deputy': {
      seed: 0x5d6e7fb3,
      actor: { general: 'hs__daqiao', deputy: 'hs__zhouyu', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-yingzi', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} readiness command drift`);
    assert.equal(scenario.playerCount, 2, `${id} player count drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} source roster drift`);
    assert.deepEqual(scenario.cards, []);
  }

  const yingzi = fs.readFileSync(yingziSkillPath, 'utf8');
  const hegemonyStandard = fs.readFileSync(
    path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/init.lua'), 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(yingzi, /name = "ex__yingzi"/u);
  assert.match(yingzi, /tags = \{ Skill\.Compulsory \}/u);
  assert.match(yingzi, /yingzi:addEffect\(fk\.DrawNCards/u);
  assert.match(yingzi, /data\.n = data\.n \+ 1/u);
  assert.match(hegemonyStandard, /hs__zhouyu[\s\S]*addSkills\{ "ex__yingzi", "ex__fanjian" \}/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-yingzi"[\s\S]*triggerHiddenYingzi\(room, state\)/u);
  assert.match(qaInit, /hidden-yingzi[\s\S]*fk\.AfterDrawNCards[\s\S]*after_draw_n/u);
});

test('hidden-tianxiang locks damage redirect, card/target selection and reveal for both slots', () => {
  const expected = {
    'hidden-tianxiang': {
      seed: 0x5d6e7fac,
      actor: { general: 'hs__xiaoqiao', deputy: 'hs__sunquan', kingdom: 'wu' },
    },
    'hidden-tianxiang-deputy': {
      seed: 0x5d6e7fad,
      actor: { general: 'hs__sunquan', deputy: 'hs__xiaoqiao', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-tianxiang', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'tianxiang-heart', match: { suit: 'heart' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const tianxiang = fs.readFileSync(tianxiangSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(tianxiang, /name = "hs__tianxiang"/u);
  assert.match(tianxiang, /tianxiang:addEffect\(fk\.DetermineDamageInflicted/u);
  assert.match(tianxiang, /pattern = ".\|\.\|heart\|hand"/u);
  assert.match(tianxiang, /room:askToChooseCardsAndPlayers/u);
  assert.match(tianxiang, /room:throwCard/u);
  assert.match(tianxiang, /room:loseHp/u);
  assert.match(tianxiang, /room:obtainCard/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-tianxiang"[\s\S]*triggerHiddenTianxiang\(room, state\)/u);
  assert.match(qaInit, /determine_damage_inflicted=true[\s\S]*choice=lose_hp/iu);
});

test('hidden-duanchang locks compulsory Death choice and chosen-slot skill loss for both slots', () => {
  const expected = {
    'hidden-duanchang': {
      seed: 0x5d6e7fae,
      actor: { general: 'hs__caiwenji', deputy: 'hs__yuanshao', kingdom: 'qun' },
    },
    'hidden-duanchang-deputy': {
      seed: 0x5d6e7faf,
      actor: { general: 'hs__yuanshao', deputy: 'hs__caiwenji', kingdom: 'qun' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-duanchang', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForChoices', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 4, `${id} must reserve four seats before fk.Death`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__caocao', deputy: 'hs__simayi', kingdom: 'wei',
    }, `${id} killer roster drift`);
    assert.deepEqual(scenario.cards, []);
  }

  const duanchang = fs.readFileSync(duanchangSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(duanchang, /name = "hs__duanchang"/u);
  assert.match(duanchang, /duanchang:addEffect\(fk\.Death/u);
  assert.match(duanchang, /player:hasSkill\(duanchang\.name, false, true\)/u);
  assert.match(duanchang, /room:askToChoice/u);
  assert.match(duanchang, /room:handleAddLoseSkills/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-duanchang"[\s\S]*triggerHiddenDuanchang\(room, state\)/u);
  assert.match(qaInit, /hidden-duanchang[\s\S]*AskForChoices/iu);
});

test('hidden-reveal locks the hidden compulsory active reveal contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'hidden-reveal');
  assert.ok(scenario, 'hidden-reveal catalog entry is required');
  assert.equal(scenario.seed, 0x5d6e7f81);
  assert.equal(scenario.trigger, 'hidden-reveal');
  assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__luxun', deputy: 'hs__sunquan', kingdom: 'wu' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards, []);
});

test('hidden trigger fixtures restore both slots before immediate native reveal paths', () => {
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  const immediateHiddenTriggers = [
    'hidden-yiji', 'hidden-rehide-yiji', 'hidden-jianxiong', 'hidden-fankui',
    'hidden-enyuan', 'hidden-kuanggu', 'hidden-liegong', 'hidden-jueqing',
    'hidden-ejue', 'hidden-dufu', 'hidden-jianzhi', 'hidden-zhiman',
    'hidden-reveal', 'hidden-active', 'hidden-fanjian', 'hidden-view-as',
    'hidden-dual', 'hidden-tiandu', 'hidden-luoshen', 'hidden-jizhi',
    'hidden-mingshi', 'hidden-gongqing', 'hidden-qianxun', 'hidden-kongcheng',
    'hidden-weimu', 'hidden-xiaoji', 'hidden-guanxing', 'hidden-yingzi',
    'hidden-tianxiang', 'hidden-duanchang',
  ];
  for (const trigger of immediateHiddenTriggers) {
    assert.ok(nativeCatalog.scenarios.some((scenario) => scenario.trigger === trigger),
      `${trigger} must remain represented in the native QA catalog`);
  }
  assert.match(qaInit, /local hiddenStartTriggers = \{[\s\S]*\["hidden-reveal"\] = true[\s\S]*\["hidden-duanchang"\] = true[\s\S]*\}/u);
  assert.match(qaInit, /if hiddenStartTriggers\[scenario\.trigger\] then[\s\S]*state\.actor:hideGeneral\(false\)[\s\S]*state\.actor:hideGeneral\(true\)/u);
});

test('hidden-active locks native PlayCard reveal-before-SkillEffect contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'hidden-active');
  assert.ok(scenario, 'hidden-active catalog entry is required');
  assert.equal(scenario.seed, 0x5d6e7f82);
  assert.equal(scenario.trigger, 'hidden-active');
  assert.equal(scenario.expectedCommand, 'PlayCard');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__luxun', deputy: 'hs__sunquan', kingdom: 'wu' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards, [
    { key: 'zhiheng-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
  ]);
});

test('ai-trace locks the deterministic four-seat native SmartAI snapshot contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'ai-trace');
  assert.ok(scenario, 'ai-trace catalog entry is required');
  assert.equal(scenario.seed, 0x6a1f0e22);
  assert.equal(scenario.trigger, 'ai-trace');
  assert.equal(scenario.expectedCommand, 'PlayCard');
  assert.equal(scenario.playerCount, 4);
  assert.deepEqual(scenario.seatRosters, [
    { general: 'hs__luxun', deputy: 'hs__sunquan', kingdom: 'wu' },
    { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    { general: 'hs__caocao', deputy: 'hs__simayi', kingdom: 'wei' },
    { general: 'hs__zhouyu', deputy: 'hs__daqiao', kingdom: 'wu' },
  ]);
  assert.deepEqual(scenario.cards, []);

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qaInit, /scenario\.trigger == "ai-trace"[\s\S]*runAiTraceProbe\(room, state\)/u);
  assert.deepEqual(scenario.fixedHands, [
    { trueName: 'slash', suit: 'heart', color: 'red' },
    { trueName: 'jink', suit: 'heart', color: 'red' },
    { trueName: 'peach', suit: 'heart', color: 'red' },
    { trueName: 'duel', suit: 'spade', color: 'black' },
  ]);
  assert.deepEqual(scenario.prompt4Skills, [
    'tianyi', 'shangyi', 'tiaoxin', 'hs__zhiheng', 'hs__kurou', 'hs__qiangxi',
    'hs__longdan', 'hs__luanji', 'hs__wusheng', 'huoji', 'jijiu', 'kanpo',
    'aocai', 'beizhu', 'dimeng', 'choufa', 'cunsi', 'duanfa',
  ]);
  assert.match(qaInit, /takeCard\(room, scenario\.fixedHands\[seat\], reserved\)/u);
  assert.match(qaInit, /#actual ~= 1[\s\S]*fixed\[1\] ~= actual\[1\]/u);
  assert.match(qaInit, /cardMatches\(card, scenario\.fixedHands\[seat\]\)/u);
  assert.match(qaInit, /fixture=semantic_v3/u);
  assert.match(qaInit, /command=%s skill=%s input=%s/u);
  assert.match(qaInit, /aiTraceInputFingerprint[\s\S]*privateHand/u);
  assert.match(qaInit, /trace\.probeErrors or 0/gu);
  assert.match(qaInit, /runPrompt4NativeProbe\(room, state\)/u);
  assert.match(qaInit, /\[tqs_prompt4_trace\] summary/u);
  assert.match(qaInit, /\[tqs_prompt4_trace\] decision/u);
  assert.match(qaInit, /fixture=semantic_v1/u);
  assert.match(qaInit, /metadata=shape_v1/u);
  assert.match(qaInit, /target_profile=%s card_profile=%s resource_shape=%s/u);
  assert.match(qaInit, /selected_cards=%d selected_targets=%d target_quality=%s/u);
  assert.match(qaInit, /expectedTargetProfile/u);
  assert.match(qaInit, /hs__wusheng\s*=\s*\{[\s\S]*?targetPolicy\s*=\s*"native_bot"/u);
  assert.match(qaInit, /native_bot_jink/u);
  assert.match(qaInit, /tianyi\s*=\s*\{[\s\S]*?actorPolicy\s*=\s*"native_bot"[\s\S]*?targetPolicy\s*=\s*"native_bot_other"/u);
  assert.match(qaInit, /native_bot_tianyi_high/u);
  assert.match(qaInit, /native_bot_tianyi_low/u);
  assert.match(qaInit, /markAny\s*=\s*\{\s*"tianyi_win-turn",\s*"tianyi_lose-turn"\s*\}/u);
  assert.match(qaInit, /tiaoxin\s*=\s*\{[\s\S]*?actorPolicy\s*=\s*"native_bot"[\s\S]*?targetPolicy\s*=\s*"native_bot_tiaoxin"/u);
  assert.match(qaInit, /tiaoxin\s*=\s*\{[\s\S]*?nestedMetrics\s*=\s*\{[\s\S]*?AskForUseCard[\s\S]*?AskForResponseCard/u);
  assert.match(qaInit, /native_bot_tiaoxin_slash/u);
  assert.match(qaInit, /choufa\s*=\s*\{[\s\S]*?actorPolicy\s*=\s*"native_bot"[\s\S]*?targetPolicy\s*=\s*"native_bot_other"[\s\S]*?AskForCardChosen/u);
  assert.match(qaInit, /aocai\s*=\s*\{[\s\S]*?executeResponseResult\s*=\s*true/u);
  assert.match(qaInit, /skill\s*=\s*"aocai"[\s\S]*?requiresOutOfTurn\s*=\s*true/u);
  assert.match(qaInit, /cardRequest\s*=\s*effectReplayItem\.command ~= "AskForUseActiveSkill"/u);
  assert.match(qaInit, /is_response\s*=\s*responseRequest/u);
  assert.match(qaInit, /shangyi\s*=\s*\{[\s\S]*?actorPolicy\s*=\s*"native_bot"[\s\S]*?targetPolicy\s*=\s*"native_bot_other"/u);
  assert.match(qaInit, /shangyi_black/u);
  assert.match(qaInit, /targetRetargeted\s*=\s*false/u);
  assert.match(qaInit, /target_policy=%s actor_policy=%s target_retargeted=%d/u);
  assert.match(qaInit, /nested_requests=%d nested_fallback=%d nested_invalid=%d nested_metric_errors=%d/u);
  assert.match(qaInit, /nested_metrics=%s/u);
  assert.match(qaInit, /local function runAiMalformedReplyProbe\(room, state\)/u);
  assert.match(qaInit, /runAiMalformedReplyProbe\(room, state\)/u);
  assert.match(qaInit, /local isolated = \{ request_handlers = \{\} \}/u);
  assert.match(qaInit, /function isolated:getSettings\(\) return nil end/u);
  assert.match(qaInit, /function isolated:getPlayerById\(id\) return room:getPlayerById\(id\) end/u);
  assert.match(qaInit, /local probe = SmartAI:new\(room\.players\[1\]\)/u);
  assert.match(qaInit, /local value = probe:makeReply\(\)/u);
  assert.match(qaInit, /"AskForUseActiveSkill", "AskForUseCard", "AskForResponseCard", "PlayCard"/u);
  assert.match(qaInit, /probe\["handle" \.\. command\] = injectedReply/u);
  assert.match(qaInit, /probe\.handleCustomDialog = injectedReply/u);
  assert.match(qaInit, /probe\.data = nil -- native PlayCard has no request payload/u);
  assert.match(qaInit, /check\(command, "card_type", "cancel", "invalid_reply"\)/u);
  assert.match(qaInit, /check\(command, "target_non_integer", "cancel", "invalid_reply"\)/u);
  assert.match(qaInit, /check\(command, "feasibility", "cancel", "illegal_reply", "feasibility_rejected"\)/u);
  assert.match(qaInit, /check\(command, "special_skill", "cancel", "illegal_reply", "special_skill_missing"\)/u);
  assert.match(qaInit, /check\(command, "no_strategy", "cancel", "no_strategy"\)/u);
  assert.match(qaInit, /check\(command, "no_decision", "cancel", "no_decision"\)/u);
  assert.match(qaInit, /check\("CustomDialog", "unknown_table", "cancel", "invalid_reply"\)/u);
  assert.match(qaInit, /check\("CustomDialog", "unknown_string", "cancel", "invalid_reply"\)/u);
  assert.match(qaInit, /check\("TqsQaUnsupported", "unsupported", "cancel", "unsupported_command"\)/u);
  assert.match(qaInit, /metrics\.total ~= 44 or metrics\.fallback ~= 40 or[\s\S]*metrics\.invalid ~= 30/u);
  assert.match(qaInit, /bucket\.total ~= 10 or[\s\S]*bucket\.invalid ~= 7/u);
  assert.match(qaInit, /\[tqs_qa_malformed_reply\] schema=2[\s\S]*no_decision_reason=%d unsupported_command=%d/u);
  assert.match(qaInit, /local function runAiSupportedGeneralPairProbe\(room, state\)/u);
  assert.match(qaInit, /runAiSupportedGeneralPairProbe\(room, state\)/u);
  assert.match(qaInit, /local Pair = require "ltk\.server\.ai\.general_pair"/u);
  assert.match(qaInit, /local legal = Pair\.choose\(offer\)/u);
  assert.match(qaInit, /probe:makeReply\(\)/u);
  assert.match(qaInit, /check\("strategy_legal", "table", "accepted"\)/u);
  assert.match(qaInit, /check\("strategy_repeat", "table", "accepted"\)/u);
  for (const label of ["duplicate_general", "unoffered_general", "disabled_kingdom", "wrong_reply_type", "missing_kingdom", "invalid_offer"]) {
    assert.match(qaInit, new RegExp(`check\\("${label}", "cancel", "invalid_reply"\\)`, 'u'));
  }
  assert.match(qaInit, /check\("nil_no_strategy", "cancel", "no_strategy"\)/u);
  assert.match(qaInit, /check\("nil_no_decision", "cancel", "no_decision"\)/u);
  assert.match(qaInit, /\[tqs_qa_supported_dialog\] schema=1[\s\S]*cases=%d accepted=2 fallback=8 invalid=6/u);
});

test('chooser-trace preserves ai-trace and pins six native generic request opportunities', () => {
  const reference = nativeCatalog.scenarios.find(({ id }) => id === 'ai-trace');
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'chooser-trace');
  assert.ok(scenario && reference, 'both independent native QA traces are required');
  assert.equal(scenario.seed, 0x6a1f0e24);
  assert.equal(scenario.expectedCommand, 'AskForUseActiveSkill');
  assert.equal(scenario.trigger, 'chooser-trace');
  assert.equal(scenario.playerCount, 4);
  assert.deepEqual(scenario.seatRosters, reference.seatRosters);
  assert.deepEqual(scenario.fixedHands, reference.fixedHands);
  assert.deepEqual(scenario.cards, []);
  assert.deepEqual(scenario.cases, [
    { skill: 'choose_players_skill', variant: 'mandatory' },
    { skill: 'choose_cards_skill', variant: 'mandatory' },
    { skill: 'ex__choose_skill', variant: 'mandatory' },
    { skill: 'choose_players_skill', variant: 'optional' },
    { skill: 'choose_cards_skill', variant: 'optional' },
    { skill: 'ex__choose_skill', variant: 'optional' },
  ]);
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qaInit, /function validateChooserTraceScenario\(scenario\)/u);
  assert.match(qaInit, /scenario\.trigger == "chooser-trace"[\s\S]*runChooserTraceProbe\(room, state\)/u);
  assert.match(qaInit, /player\.ai|actor\.ai/u);
  assert.match(qaInit, /ai:makeReply\(\)/u);
  assert.match(qaInit, /\[tqs_chooser_trace\] summary/u);
  assert.match(qaInit, /\[tqs_chooser_trace\] decision/u);
  assert.match(qaInit, /fixture=semantic_v1/u);
});

test('general-pair win-rate matrix locks paired seeds, four faction rosters, seat swaps and public telemetry', () => {
  const matrix = nativeCatalog.generalPairMatrix;
  assert.ok(matrix, 'generalPairMatrix is required');
  assert.equal(matrix.initialGeneralCount, 10);
  assert.deepEqual(matrix.seedRange, { min: 1780421000, max: 1780421031 });
  assert.deepEqual(Object.keys(matrix.seatPermutations).sort(), ['A', 'B', 'C', 'D']);
  for (const permutation of Object.values(matrix.seatPermutations)) {
    assert.deepEqual([...permutation].sort((a, b) => a - b), [1, 2, 3, 4]);
  }
  assert.deepEqual(Object.keys(matrix.rosterSets).sort(), ['r1', 'r2', 'r3', 'r4']);
  for (const roster of Object.values(matrix.rosterSets)) {
    assert.deepEqual(roster.enabledKingdoms, ['wei', 'shu', 'wu', 'qun']);
    assert.equal(roster.offeredGroups.length, 4);
    assert.ok(roster.offeredGroups.every((group) => group.length === matrix.initialGeneralCount));
  }
  const scenarios = nativeCatalog.scenarios.filter(({ matrixFamily }) => matrixFamily === 'general-pair-winrate-v1');
  assert.equal(scenarios.length, 4);
  assert.deepEqual(scenarios.map(({ matrixSeatPermutation }) => matrixSeatPermutation), ['A', 'B', 'C', 'D']);
  assert.ok(scenarios.every(({ seedRange, matrixRosterSets }) =>
    seedRange.min === matrix.seedRange.min && seedRange.max === matrix.seedRange.max &&
    matrixRosterSets.join(',') === 'r1,r2,r3,r4'));

  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(qaInit, /resolveGeneralPairScenario\(scenario, seed\)/u);
  assert.match(qaInit, /matrixRosterSet = scenario\.matrixRosterSet or "fixed"/u);
  assert.match(qaInit, /\[TQS QA\] PairDecisionSummary/u);
  assert.match(qaInit, /\[TQS QA\] PairMatchResult/u);
});

test('hidden-fanjian locks active PlayCard reveal, gift and target-choice contract for both slots', () => {
  const expected = {
    'hidden-fanjian': {
      seed: 0x5d6e7fb4,
      actor: { general: 'hs__zhouyu', deputy: 'hs__daqiao', kingdom: 'wu' },
    },
    'hidden-fanjian-deputy': {
      seed: 0x5d6e7fb5,
      actor: { general: 'hs__daqiao', deputy: 'hs__zhouyu', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-fanjian', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'PlayCard', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2, `${id} player-count drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.players.target, {
      general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei',
    }, `${id} source roster drift`);
    assert.deepEqual(scenario.cards, [
      { key: 'fanjian-card', match: { trueName: 'peach' }, owner: 'actor', area: 'hand' },
      { key: 'fanjian-target-card', match: { trueName: 'jink' }, owner: 'target', area: 'hand' },
    ]);
  }

  const fanjian = fs.readFileSync(fanjianSkillPath, 'utf8');
  const hegemonyStandard = fs.readFileSync(
    path.resolve(here, '../../../runtime/packages/hegemony/pkg/standard/init.lua'), 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(fanjian, /name = "ex__fanjian"/u);
  assert.match(fanjian, /fanjian:addEffect\("active"/u);
  assert.match(fanjian, /usedSkillTimes\(fanjian\.name, Player\.HistoryPhase\)/u);
  assert.match(fanjian, /room:obtainCard\(target, cid/u);
  assert.match(fanjian, /room:askToChoice\(target/u);
  assert.match(fanjian, /room:loseHp\(target, 1, fanjian\.name\)/u);
  assert.match(hegemonyStandard, /hs__zhouyu[\s\S]*addSkills\{ "ex__yingzi", "ex__fanjian" \}/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-fanjian"[\s\S]*triggerHiddenFanjian\(room, state\)/u);
  assert.match(qaInit, /hidden-fanjian[\s\S]*SkillEffect[\s\S]*ex__fanjian/iu);
});

test('hidden slot mirrors lock main/deputy placement instead of relying on one roster order', () => {
  const expected = {
    'hidden-yiji-deputy': {
      trigger: 'hidden-yiji',
      actor: { general: 'hs__simayi', deputy: 'hs__guojia', kingdom: 'wei' },
    },
    'hidden-rehide-yiji': {
      trigger: 'hidden-rehide-yiji',
      actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    },
    'hidden-rehide-yiji-deputy': {
      trigger: 'hidden-rehide-yiji',
      actor: { general: 'hs__simayi', deputy: 'hs__guojia', kingdom: 'wei' },
    },
    'hidden-jianxiong-deputy': {
      trigger: 'hidden-jianxiong',
      actor: { general: 'hs__simayi', deputy: 'hs__caocao', kingdom: 'wei' },
    },
    'hidden-reveal-deputy': {
      trigger: 'hidden-reveal',
      actor: { general: 'hs__sunquan', deputy: 'hs__luxun', kingdom: 'wu' },
    },
    'hidden-active-main': {
      trigger: 'hidden-active',
      actor: { general: 'hs__sunquan', deputy: 'hs__luxun', kingdom: 'wu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.trigger, contract.trigger, `${id} trigger drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
  }
});

test('hidden ViewAsSkill mirrors locked Longdan conversion and reveal slot', () => {
  const expected = {
    'hidden-view-as': {
      actor: { general: 'hs__guanyu', deputy: 'hs__zhaoyun', kingdom: 'shu' },
      card: { key: 'longdan-card', match: { trueName: 'jink' }, owner: 'actor', area: 'hand' },
    },
    'hidden-view-as-main': {
      actor: { general: 'hs__zhaoyun', deputy: 'hs__guanyu', kingdom: 'shu' },
      card: { key: 'longdan-card', match: { trueName: 'jink' }, owner: 'actor', area: 'hand' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.trigger, 'hidden-view-as', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'PlayCard', `${id} command drift`);
    assert.deepEqual(scenario.players.actor, contract.actor, `${id} actor slot drift`);
    assert.deepEqual(scenario.cards, [contract.card], `${id} card contract drift`);
  }
});

test('hidden dual skill locks trigger prelight, color source and ViewAs Duel contract', () => {
  const scenario = nativeCatalog.scenarios.find(({ id }) => id === 'hidden-dual');
  assert.ok(scenario, 'hidden-dual catalog entry is required');
  assert.equal(scenario.seed, 0x5d6e7f95);
  assert.equal(scenario.trigger, 'hidden-dual');
  assert.equal(scenario.expectedCommand, 'AskForSkillInvoke');
  assert.equal(scenario.playerCount, 2);
  assert.deepEqual(scenario.players, {
    actor: { general: 'hs__yanliangwenchou', deputy: 'hs__yuanshao', kingdom: 'qun' },
    target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
  });
  assert.deepEqual(scenario.cards, [
    { key: 'shuangxiong-card', match: { trueName: 'slash', color: 'black' }, owner: 'actor', area: 'hand' },
    { key: 'shuangxiong-discard', match: { trueName: 'jink', color: 'red' }, owner: 'target', area: 'hand' },
  ]);
});

test('hidden-luoshen locks phase-start prelight, reveal and judgment obtain for both slots', () => {
  const expected = {
    'hidden-luoshen': {
      seed: 0x5d6e7f98,
      actor: { general: 'hs__zhenji', deputy: 'hs__simayi', kingdom: 'wei' },
    },
    'hidden-luoshen-deputy': {
      seed: 0x5d6e7f99,
      actor: { general: 'hs__simayi', deputy: 'hs__zhenji', kingdom: 'wei' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-luoshen', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, []);
  }

  const luoshen = fs.readFileSync(luoshenSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(luoshen, /luoshen:addEffect\(fk\.EventPhaseStart/u);
  assert.match(luoshen, /room:judge\(judge\)/u);
  assert.match(luoshen, /room:askToSkillInvoke\(player/u);
  assert.match(luoshen, /room:moveCardTo\(cards, Card\.PlayerHand/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-luoshen"[\s\S]*triggerHiddenLuoshen\(room, state\)/u);
});

test('hidden-tiandu locks FinishJudge obtain and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-tiandu': {
      seed: 0x5d6e7fb6,
      actor: { general: 'hs__guojia', deputy: 'hs__simayi', kingdom: 'wei' },
    },
    'hidden-tiandu-deputy': {
      seed: 0x5d6e7fb7,
      actor: { general: 'hs__simayi', deputy: 'hs__guojia', kingdom: 'wei' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-tiandu', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, []);
  }

  const tiandu = fs.readFileSync(tianduSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(tiandu, /tiandu:addEffect\(fk\.FinishJudge/u);
  assert.match(tiandu, /target == player and player:hasSkill\(tiandu\.name\)/u);
  assert.match(tiandu, /getCardArea\(data\.card\) == Card\.Processing/u);
  assert.match(tiandu, /obtainCard\(player, data\.card, true, fk\.ReasonJustMove, player, tiandu\.name\)/u);
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name before Tiandu');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running the FinishJudge effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-tiandu"[\s\S]*triggerHiddenTiandu\(room, state\)/u);
});

test('hidden-kuanggu locks close-range Damage marker, choice and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-kuanggu': {
      seed: 0x5d6e7fb8,
      actor: { general: 'hs__weiyan', deputy: 'hs__huangzhong', kingdom: 'shu' },
    },
    'hidden-kuanggu-deputy': {
      seed: 0x5d6e7fb9,
      actor: { general: 'hs__huangzhong', deputy: 'hs__weiyan', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-kuanggu', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'kuanggu-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
      { key: 'kuanggu-target-card', match: { trueName: 'peach' }, owner: 'target', area: 'hand' },
    ]);
  }

  const kuanggu = fs.readFileSync(kuangguSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(kuanggu, /name = "hs__kuanggu"/u);
  assert.match(kuanggu, /kuanggu:addEffect\(fk\.Damage/u);
  assert.match(kuanggu, /data\.extra_data.*kuanggucheck/u);
  assert.match(kuanggu, /room:askToChoice/u);
  assert.match(kuanggu, /player:drawCards\(1, kuanggu\.name\)/u);
  assert.match(kuanggu, /kuanggu:addEffect\(fk\.BeforeHpChanged/u);
  assert.match(kuanggu, /data\.damageEvent\.extra_data.*kuanggucheck/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-kuanggu"[\s\S]*triggerHiddenKuanggu\(room, state\)/u);
  assert.match(qaInit, /hidden-kuanggu[\s\S]*BeforeHpChanged[\s\S]*fk\.Damage/u);
});

test('hidden-liegong locks TargetSpecified damage-plus-one and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-liegong': {
      seed: 0x5d6e7fb4,
      actor: { general: 'hs__huangzhong', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-liegong-deputy': {
      seed: 0x5d6e7fb5,
      actor: { general: 'hs__zhaoyun', deputy: 'hs__huangzhong', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-liegong', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'liegong-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
      { key: 'liegong-target-card', match: { trueName: 'peach' }, owner: 'target', area: 'hand' },
    ]);
  }

  const liegong = fs.readFileSync(liegongSkillPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(liegong, /name = "hs__liegong"/u);
  assert.match(liegong, /liegong:addEffect\(fk\.TargetSpecified/u);
  assert.match(liegong, /data\.additionalDamage = \(data\.additionalDamage or 0\) \+ 1/u);
  assert.match(liegong, /hs__liegong_damage/u);
  assert.match(liegong, /room:askToChoice/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-liegong"[\s\S]*triggerHiddenLiegong\(room, state\)/u);
  assert.match(qaInit, /hidden-liegong[\s\S]*fk\.TargetSpecified[\s\S]*liegongTargetSpecified/u);
});

test('hidden-jueqing locks PreDamage HP-loss conversion and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-jueqing': {
      seed: 0x5d6e7fbe,
      actor: { general: 'zhangchunhua', deputy: 'hs__simayi', kingdom: 'wei' },
    },
    'hidden-jueqing-deputy': {
      seed: 0x5d6e7fbf,
      actor: { general: 'hs__simayi', deputy: 'zhangchunhua', kingdom: 'wei' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-jueqing', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'ld__fazheng', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'jueqing-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const jueqing = fs.readFileSync(jueqingSkillPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(jueqing, /name = "jueqing"/u);
  assert.match(jueqing, /jueqing:addEffect\(fk\.PreDamage/u);
  assert.match(jueqing, /loseHp\(data\.to, data\.damage, jueqing\.name\)/u);
  assert.match(jueqing, /data:preventDamage\(\)/u);
  assert.match(skillEvent, /player:revealBySkillName\(main_skill\.name\)/u);
  assert.match(qaInit, /scenario\.trigger == "hidden-jueqing"[\s\S]*triggerHiddenJueqing\(room, state\)/u);
  assert.match(qaInit, /hidden-jueqing[\s\S]*fk\.PreDamage[\s\S]*jueqingPreDamage/u);
});

test('hidden-ejue locks DamageCaused damage+1 and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-ejue': {
      seed: 0x5d6e7fc0,
      actor: { general: 'heg__zhangchunhua', deputy: 'heg__simayi', kingdom: 'jin' },
    },
    'hidden-ejue-deputy': {
      seed: 0x5d6e7fc1,
      actor: { general: 'heg__simayi', deputy: 'heg__zhangchunhua', kingdom: 'jin' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-ejue', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'hs__zhangfei', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'ejue-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const ejue = fs.readFileSync(ejueSkillPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(ejue, /name = "heg__ejue"/u);
  assert.match(ejue, /ejue:addEffect\(fk\.DamageCaused/u);
  assert.match(ejue, /data:changeDamage\(1\)/u);
  assert.match(ejue, /data\.card\.trueName == "slash"/u);
  assert.match(ejue, /data\.to\.kingdom == "unknown"/u);
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Ejue effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-ejue"[\s\S]*triggerHiddenEjue\(room, state\)/u);
  assert.match(qaInit, /hidden-ejue[\s\S]*fk\.DamageCaused[\s\S]*hiddenEjueDamageCaused/u);
});

test('hidden-dufu locks DamageCaused damage+1 and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-dufu': {
      seed: 0x5d6e7fc4,
      actor: { general: 'heg__simajiong', deputy: 'heg__simayi', kingdom: 'jin' },
    },
    'hidden-dufu-deputy': {
      seed: 0x5d6e7fc5,
      actor: { general: 'heg__simayi', deputy: 'heg__simajiong', kingdom: 'jin' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-dufu', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'hs__zhangfei', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'dufu-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const dufu = fs.readFileSync(dufuSkillPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(dufu, /name = "heg__dufu"/u);
  assert.match(dufu, /dufu:addEffect\(fk\.DamageCaused/u);
  assert.match(dufu, /data:changeDamage\(1\)/u);
  assert.match(dufu, /H\.compareKingdomWith\(p, player\)/u);
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Dufu effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-dufu"[\s\S]*triggerHiddenDufu\(room, state\)/u);
  assert.match(qaInit, /hidden-dufu[\s\S]*fk\.DamageCaused[\s\S]*hiddenDufuDamageCaused/u);
});

test('hidden-jianzhi locks lethal DamageCaused discard/reward and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-jianzhi': {
      seed: 0x5d6e7fc6,
      actor: { general: 'heg__jiachong', deputy: 'heg__simayi', kingdom: 'jin' },
    },
    'hidden-jianzhi-deputy': {
      seed: 0x5d6e7fc7,
      actor: { general: 'heg__simayi', deputy: 'heg__jiachong', kingdom: 'jin' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-jianzhi', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhaoyun', deputy: 'hs__zhangfei', kingdom: 'shu' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'jianzhi-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
      { key: 'jianzhi-filler', match: { trueName: 'jink' }, owner: 'actor', area: 'hand' },
    ]);
  }

  const jianzhi = fs.readFileSync(jianzhiSkillPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(jianzhi, /name = "heg__jianzhi"/u);
  assert.match(jianzhi, /jianzhi:addEffect\(fk\.DamageCaused/u);
  assert.match(jianzhi, /data\.damage >= \(data\.to\.hp \+ data\.to\.shield\)/u);
  assert.match(jianzhi, /not player:isKongcheng\(\)/u);
  assert.match(jianzhi, /player:throwAllCards\("h", jianzhi\.name\)/u);
  assert.match(jianzhi, /room:setBanner\("additional_reward", n \+ 2\)/u);
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Jianzhi effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-jianzhi"[\s\S]*triggerHiddenJianzhi\(room, state\)/u);
  assert.match(qaInit, /hidden-jianzhi[\s\S]*fk\.DamageCaused[\s\S]*hiddenJianzhiDamageCaused/u);
});

test('hidden-zhiman locks DamageCaused prevention, equipment obtain and reveal-before-effect for both slots', () => {
  const expected = {
    'hidden-zhiman': {
      seed: 0x5d6e7fc8,
      actor: { general: 'ld__masu', deputy: 'hs__zhaoyun', kingdom: 'shu' },
    },
    'hidden-zhiman-deputy': {
      seed: 0x5d6e7fc9,
      actor: { general: 'hs__zhaoyun', deputy: 'ld__masu', kingdom: 'shu' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-zhiman', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'AskForSkillInvoke', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'zhiman-card', match: { trueName: 'slash' }, owner: 'actor', area: 'hand' },
      { key: 'zhiman-equip', match: { type: 'equip' }, owner: 'target', area: 'equip' },
    ]);
  }

  const zhiman = fs.readFileSync(zhimanSkillPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(zhiman, /name = "ld__zhiman"/u);
  assert.match(zhiman, /zhiman:addEffect\(fk\.DamageCaused/u);
  assert.match(zhiman, /data:preventDamage\(\)/u);
  assert.match(zhiman, /target:getCardIds\("ej"\)/u);
  assert.match(zhiman, /room:obtainCard\(player, card/u);
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Zhiman effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-zhiman"[\s\S]*triggerHiddenZhiman\(room, state\)/u);
  assert.match(qaInit, /hidden-zhiman[\s\S]*fk\.DamageCaused[\s\S]*hiddenZhimanDamageCaused/u);
});

test('hidden-jilix locks red TargetConfirmed branches and owning-slot outcomes for both slots', () => {
  const expected = {
    'hidden-jilix': {
      seed: 0x5d6e7fca,
      actor: { general: 'ld__yanbaihu', deputy: 'ld__huangzu', kingdom: 'qun' },
    },
    'hidden-jilix-deputy': {
      seed: 0x5d6e7fcb,
      actor: { general: 'ld__huangzu', deputy: 'ld__yanbaihu', kingdom: 'qun' },
    },
  };
  for (const [id, contract] of Object.entries(expected)) {
    const scenario = nativeCatalog.scenarios.find(({ id: scenarioId }) => scenarioId === id);
    assert.ok(scenario, `${id} catalog entry is required`);
    assert.equal(scenario.seed, contract.seed, `${id} seed drift`);
    assert.equal(scenario.trigger, 'hidden-jilix', `${id} trigger drift`);
    assert.equal(scenario.expectedCommand, 'PlayCard', `${id} acceptance command drift`);
    assert.equal(scenario.playerCount, 2);
    assert.deepEqual(scenario.players, {
      actor: contract.actor,
      target: { general: 'hs__zhangliao', deputy: 'hs__xuchu', kingdom: 'wei' },
    });
    assert.deepEqual(scenario.cards, [
      { key: 'jilix-slash', match: { trueName: 'slash', color: 'red' }, owner: 'target', area: 'hand' },
    ]);
  }

  const jilix = fs.readFileSync(jilixSkillPath, 'utf8');
  const hegemonyUtil = fs.readFileSync(hegemonyUtilPath, 'utf8');
  const skillEvent = fs.readFileSync(skillEventPath, 'utf8');
  const qaInit = fs.readFileSync(path.join(packageDir, 'init.lua'), 'utf8');
  assert.match(jilix, /name = "ld__jilix"/u);
  assert.match(jilix, /tags = \{ Skill\.Compulsory \}/u);
  assert.match(jilix, /jilix:addEffect\(fk\.TargetConfirmed/u);
  assert.match(jilix, /data\.card\.color == Card\.Red/u);
  assert.match(jilix, /data\.use\.additionalEffect/u);
  assert.match(jilix, /data\.card\.type == Card\.TypeBasic or data\.card:isCommonTrick\(\)/u);
  assert.match(jilix, /data:isOnlyTarget\(player\)/u);
  assert.match(jilix, /choices = \{ "ld__jilix_effect", "ld__jilix_remove" \}/u);
  assert.match(jilix, /if choice == "ld__jilix_effect" then[\s\S]*data\.use\.additionalEffect[\s\S]*else/u);
  assert.doesNotMatch(jilix, /jilix:addEffect\(fk\.DamageInflicted|data:preventDamage\(\)/u);
  assert.match(jilix, /H\.inGeneralSkills\(player, jilix\.name\) == "m" then\s*H\.removeGeneral\(player, false\)/u);
  assert.match(jilix, /H\.inGeneralSkills\(player, jilix\.name\) == "d" then\s*H\.removeGeneral\(player, true\)/u);
  assert.match(hegemonyUtil, /local main = HegUtil\.getActualGeneral\(player, false\)/u,
    'hidden Jilix ownership must resolve the private main-general mark while the slot is anjiang');
  assert.match(hegemonyUtil, /local deputy = HegUtil\.getActualGeneral\(player, true\)/u,
    'hidden Jilix ownership must resolve the private deputy-general mark while the slot is anjiang');
  const revealIndex = skillEvent.indexOf('player:revealBySkillName(main_skill.name)');
  const effectCallbackIndex = skillEvent.indexOf('effect_cb()');
  assert.ok(revealIndex >= 0, 'SkillEffect must reveal the hidden general by skill name');
  assert.ok(effectCallbackIndex > revealIndex,
    'SkillEffect must reveal the matching slot before running Jilix effect');
  assert.match(qaInit, /scenario\.trigger == "hidden-jilix"[\s\S]*triggerHiddenJilix\(room, state\)/u);
  assert.match(qaInit, /state\.hiddenJilixPending = false[\s\S]*player\.room:delay\(1500\)/u);
  assert.match(qaInit, /local gate = askQaSkillInvoke\(room, state\.actor, \{[\s\S]*tqs_qa_hidden_jilix_gate/u);
  assert.match(qaInit, /hidden-jilix[\s\S]*fk\.TargetConfirmed[\s\S]*hiddenJilixTargetConfirmed/u);
  assert.match(qaInit, /hidden-jilix[\s\S]*fk\.DamageInflicted[\s\S]*hiddenJilixDamageInflicted/u);
  assert.match(qaInit, /local removed = installed == "blank_shibing"\s+local retained = installed == "ld__yanbaihu"/u);
  assert.match(qaInit, /local expectedDamage = removed and 1 or 2/u);
  assert.match(qaInit, /room:sendLog\{\s*type = "\[TQS QA\] Ký Ly PASS %arg, ô %arg2, sát thương %arg3"/u);
});

test('server prelight projection is idempotent, ownership-safe and stale-cleanup-safe', () => {
  const source = fs.readFileSync(serverPlayerPath, 'utf8');
  const start = source.indexOf('function ServerPlayer:prelightSkill(skill, isPrelight)');
  const end = source.indexOf('\n\n---@param isDeputy?', start);
  assert.ok(start >= 0 && end > start, 'ServerPlayer:prelightSkill source not found');
  const functionSource = source.slice(start, end);
  assert.match(functionSource, /table\.insertIfNeed\(self\.prelighted_skills, skill\)/u);
  assert.match(functionSource, /table\.insertIfNeed\(self\.prelighted_skills, s\)/u);
  assert.doesNotMatch(functionSource, /table\.insert\(self\.prelighted_skills/u);

  const addFakeSourceStart = source.indexOf('function ServerPlayer:addFakeSkill(skill)');
  const addFakeSourceEnd = source.indexOf('\n\n---@param skill string | Skill', addFakeSourceStart);
  assert.ok(addFakeSourceStart >= 0 && addFakeSourceEnd > addFakeSourceStart,
    'ServerPlayer:addFakeSkill source not found');
  const addFakeSource = source.slice(addFakeSourceStart, addFakeSourceEnd);
  assert.match(addFakeSource, /(?:self:doNotify|self:notifyConcealedSkillOwner)\("PrelightSkill", \{ skill\.name, true \}\)/u);

  // Execute the exact function body with the smallest native-like fixture.
  // This catches the real failure mode: duplicate true requests followed by
  // one false request must not leave a fake skill prelighted.
  const fixture = `
    function table.contains(items, value)
      for _, item in ipairs(items) do if item == value then return true end end
      return false
    end
    function table.removeOne(items, value)
      for index, item in ipairs(items) do
        if item == value then table.remove(items, index); return true end
      end
      return false
    end
    function table.insertIfNeed(items, value)
      if not table.contains(items, value) then table.insert(items, value); return true end
      return false
    end
    Fk = {skills = {}}
    Skill = {}
    local ServerPlayer = {}
    ${functionSource}
    local related = {name = 'related'}
    local skill = {name = 'hs__yiji', related_skills = {related}}
    function skill:isInstanceOf(_) return true end
    Fk.skills[skill.name] = skill
    local added = 0
    local notifications = 0
    local player = {
      _prelighted_skills = {}, prelighted_skills = {},
      room = {addSkill = function() added = added + 1 end},
    }
    function player:hasSkill(_) return false end
    function player:doNotify(_, _) notifications = notifications + 1 end
    setmetatable(player, {__index = ServerPlayer})
    player:prelightSkill(skill, true)
    player:prelightSkill(skill, true)
    assert(#player.prelighted_skills == 2, 'repeated prelight must not duplicate skill projection')
    assert(added == 1, 'room skill registration must remain one-time')
    player:prelightSkill(skill, false)
    assert(#player.prelighted_skills == 0, 'one un-prelight must fully clear an idempotent projection')
    assert(not table.contains(player.prelighted_skills, skill))
    assert(not table.contains(player.prelighted_skills, related))
    assert(notifications == 3)
    print('server prelight idempotency fixture PASS')
  `;
  assert.match(execFileSync(luaExecutable, ['-'], { input: fixture, encoding: 'utf8' }), /fixture PASS/u);

  const fakeFixture = `
    function table.contains(items, value)
      for _, item in ipairs(items) do if item == value then return true end end
      return false
    end
    function table.insertIfNeed(items, value)
      if not table.contains(items, value) then table.insert(items, value); return true end
      return false
    end
    Player = {}
    function Player.addFakeSkill(_, skill) return skill end
    local ServerPlayer = {}
    ${addFakeSource}
    local skill = {name = 'hs__yiji', related_skills = {}}
    local events = {}
    local player = {
      _manually_fake_skills = {}, prelighted_skills = {skill},
      doNotify = function(_, command, data) events[#events + 1] = {command, data} end,
    }
    setmetatable(player, {__index = ServerPlayer})
    player:addFakeSkill(skill)
    assert(#events == 2, 'reattaching a retained prelighted skill must send AddSkill and PrelightSkill')
    assert(events[1][1] == 'AddSkill' and events[2][1] == 'PrelightSkill',
      'retained prelight notification must follow AddSkill')
    assert(events[2][2][1] == 'hs__yiji' and events[2][2][2] == true)
    print('server fake-skill retained prelight fixture PASS')
  `;
  assert.match(execFileSync(luaExecutable, ['-'], { input: fakeFixture, encoding: 'utf8' }), /fixture PASS/u);

  const roomSource = fs.readFileSync(roomPath, 'utf8');
  const roomStart = roomSource.indexOf('function Room:handlePrelight(id, data)');
  const roomEnd = roomSource.indexOf('\n\nfunction Room:handleUpdateMini', roomStart);
  assert.ok(roomStart >= 0 && roomEnd > roomStart, 'Room:handlePrelight source not found');
  const handlerSource = roomSource.slice(roomStart, roomEnd);
  assert.match(handlerSource, /type\(data\) ~= "table"/u);
  assert.match(handlerSource, /Fk\.skills\[data\[3\]\]/u);
  assert.match(handlerSource, /if not p:isFakeSkill\(skill\) then return end/u);
  assert.match(handlerSource, /elseif not table\.contains\(p\.prelighted_skills, skill\) then/u);

  const handlerFixture = `
    function table.find(items, predicate)
      for _, item in ipairs(items) do if predicate(item) then return item end end
    end
    function table.contains(items, value)
      for _, item in ipairs(items) do if item == value then return true end end
      return false
    end
    Fk = {skills = {hs__yiji = {name = 'hs__yiji'}}}
    local Room = {}
    ${handlerSource}
    local controller = {_splayer = {}}
    local fake = false
    local calls = 0
    local lastEnabled = nil
    local player = {_observers = {controller._splayer}, prelighted_skills = {}}
    function player:isFakeSkill(skill) return fake and skill.name == 'hs__yiji' end
    function player:prelightSkill(skill, enabled)
      calls = calls + 1
      lastEnabled = enabled
      assert(skill.name == 'hs__yiji')
    end
    local room = {players = {player}}
    function room:getPlayerById(_) return controller end
    setmetatable(room, {__index = Room})

    room:handlePrelight(1, {'prelight', 'hs__yiji', 'hs__yiji', 'true'})
    assert(calls == 0, 'unattached skills must not be prelighted by the network handler')
    fake = true
    room:handlePrelight(1, {'prelight', 'hs__yiji', 'hs__yiji', 'true'})
    assert(calls == 1, 'currently attached fake skills must remain prelightable')
    table.insert(player.prelighted_skills, Fk.skills.hs__yiji)
    room:handlePrelight(1, {'prelight', 'hs__yiji', 'hs__yiji', 'false'})
    assert(calls == 2 and lastEnabled == false, 'retained prelight choices must remain clearable')
    table.remove(player.prelighted_skills, 1)
    room:handlePrelight(1, {'prelight', 'hs__yiji', 'hs__yiji', 'false'})
    assert(calls == 2, 'unknown false cleanup must not reach ServerPlayer')
    room:handlePrelight(1, {'prelight', 'unknown', 'missing', 'true'})
    room:handlePrelight(1, {'prelight', 'hs__yiji', 'hs__yiji', 'invalid'})
    assert(calls == 2, 'unknown and malformed prelight payloads must be ignored')
    print('room prelight ownership fixture PASS')
  `;
  assert.match(execFileSync(luaExecutable, ['-'], { input: handlerFixture, encoding: 'utf8' }), /fixture PASS/u);
});

test('native package install and verification keep prelight hardening in the deployed runtime', () => {
  const installer = fs.readFileSync(nativePackageInstallerPath, 'utf8');
  const verifier = fs.readFileSync(nativeInstallVerifierPath, 'utf8');
  assert.match(installer, /CORE_SERVERPLAYER=.*freekill-core\/ltk\/server\/serverplayer\.lua/u);
  assert.match(installer, /table\.insertIfNeed\(self\.prelighted_skills, skill\)/u);
  assert.match(installer, /table\.insertIfNeed\(self\.prelighted_skills, s\)/u);
  assert.match(installer, /Native ServerPlayer prelight projection hardening did not apply/u);
  assert.match(installer, /Native ServerPlayer retained prelight notification hardening did not apply/u);
  assert.match(installer, /CORE_ROOM=.*freekill-core\/ltk\/server\/room\.lua/u);
  assert.match(installer, /Native Room fake-skill ownership hardening did not apply/u);
  assert.match(installer, /Native Room stale-prelight cleanup hardening did not apply/u);
  assert.match(installer, /TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_PATH/u);
  assert.match(installer, /Native runtime source overlay does not match the pinned upstream checkout/u);
  assert.match(installer, /Native source overlay: \$TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_FILE_COUNT QML files/u);
  assert.match(verifier, /ServerPlayer prelight projection: idempotent source hardening verified/u);
  assert.match(verifier, /ServerPlayer prelight function still contains duplicate-unsafe append/u);
  assert.match(verifier, /ServerPlayer fake-skill reattach: retained prelight state verified/u);
  assert.match(verifier, /Room prelight ownership: fake-skill and stale-cleanup checks verified/u);
  assert.match(verifier, /Native runtime source overlay marker is missing/u);
  assert.match(verifier, /Native source overlay: \$source_overlay_file_count QML files/u);
});

test('native launcher fails closed on Lua 5.5 and prepares Lua 5.4 modules', () => {
  const launcher = fs.readFileSync(nativeRunServerPath, 'utf8');
  const luaRuntime = fs.readFileSync(nativeLuaRuntimePath, 'utf8');
  const amd64Bootstrap = fs.readFileSync(nativeAmd64BootstrapPath, 'utf8');
  const verifier = fs.readFileSync(nativeInstallVerifierPath, 'utf8');
  const browserRunner = fs.readFileSync(path.resolve(here, '../../../game/web/scripts/multiplayer-e2e/run.ts'), 'utf8');
  const nativeDeckAuditor = fs.readFileSync(path.resolve(here, 'card-wire-native-deck-audit.lua'), 'utf8');
  assert.match(launcher, /source "\$SCRIPT_DIR\/lua-runtime\.sh"/u);
  assert.match(launcher, /lua54_prepare "\$RUNTIME_DIR"/u);
  assert.match(luaRuntime, /lua5\.4/u);
  assert.match(luaRuntime, /version=.*io\.write\(_VERSION\)/u);
  assert.match(luaRuntime, /version.*Lua 5\.4/u);
  assert.match(luaRuntime, /rocks54\/share\/lua\/5\.4/u);
  assert.match(luaRuntime, /rocks54\/lib\/lua\/5\.4/u);
  assert.match(luaRuntime, /require\("socket"\)/u);
  assert.match(luaRuntime, /require\("lfs"\)/u);
  assert.match(amd64Bootstrap, /lua5\.4 lua-socket lua-filesystem/u);
  assert.match(verifier, /lua54_prepare "\$RUNTIME_DIR"/u);
  assert.match(browserRunner, /const luaExecutable = process\.env\.TQS_LUA_BIN \?\? 'lua5\.4'/u);
  assert.match(browserRunner, /spawnSync\(luaExecutable, \['-e', 'assert\(_VERSION == "Lua 5\.4"\)'\]/u,
    'native privacy audit must preflight an executable Lua 5.4 runtime');
  assert.match(browserRunner, /assert\.equal\(luaPreflight\.status, 0/u,
    'native privacy audit must fail closed when lua5.4 is missing or wrong');
  assert.doesNotMatch(browserRunner, /spawnSync\('lua'/u,
    'native privacy audit must not execute the host default Lua binary');
  assert.match(browserRunner, /TQS_LIVE_QA_CLEANUP_TIMEOUT_MS \?\? '120000'/u,
    'bounded native GameOver cleanup must default to the full 120-second window');
  assert.match(nativeDeckAuditor, /TQS_PRIVACY_AUDIT_SALT/u,
    'native raw-wire audit must use an ephemeral salt for hidden-reference comparison');
  assert.match(nativeDeckAuditor, /hiddenFingerprints/u,
    'native raw-wire audit must expose only bounded hidden-reference fingerprints');
  assert.match(browserRunner, /parsePrivacyAudit\(audit\.stdout\)/u,
    'browser runner must consume the semantic hidden-reference audit result');
  assert.match(browserRunner, /native-hidden-reference-audience-collision/u,
    'browser runner must fail closed on cross-audience hidden-reference reuse');
});

test('native supplemental audit follows the upstream Player semantic-tag contract', () => {
  const auditor = fs.readFileSync(path.resolve(here, 'card-wire-native-supplemental-audit.lua'), 'utf8');
  const playerSource = fs.readFileSync(playerPath, 'utf8');
  assert.match(playerSource, /local CBOR_TAG_PLAYER = 33001/u);
  assert.match(playerSource, /cbor\.tagged\(CBOR_TAG_PLAYER, self\.id\)/u);
  assert.match(auditor, /local CBOR_TAG_PLAYER = 33001/u);
  assert.match(auditor, /fields\(value, \{ tag = true, value = true \}\)/u);
  assert.match(auditor, /assert\(value\.tag == CBOR_TAG_PLAYER\)/u);
  assert.match(auditor, /playerReference\(item\[i\]\)/u);
  assert.match(auditor, /mark == "ld__yigui_extra_data"/u);
  assert.match(auditor, /local function yiguiExtraData\(value\)/u);
  assert.doesNotMatch(auditor, /fields\(item\[i\], \{ id = true, player = true, serverplayer = true, class = true \}\)/u);
});

test('native supplemental audit validates new public mark schemas on raw CBOR packets', () => {
  const core = path.resolve(here, '../../../runtime/packages/freekill-core');
  const auditor = path.join(here, 'card-wire-native-supplemental-audit.lua');
  const cases = [
    ['_extra_turn_count', '{"game_rule", "_tqs_extra_turn", "threaten_emperor_skill"}', true],
    ['_extra_turn_count', '{}', true],
    ['_extra_turn_count', '0', true],
    ['_extra_turn_count', '{"concealed_fixture_skill"}', false],
    ['_extra_turn_count', '{123}', false],
    ['_extra_turn_count', '"concealed_fixture_skill"', false],
    ['naxiang', '{-2, 17}', true],
    ['naxiang', '{"not_a_player"}', false],
    ['naxiang', '{0}', false],
    ['@@ty_heg__mingfa_delay', '{-2, 17}', true],
    ['@@ty_heg__mingfa_delay', '0', true],
    ['@@ty_heg__mingfa_delay', '{"17"}', false],
    ['@@ty_heg__mingfa_delay', '{0}', false],
    ['@@ty_heg__mingfa_delay', '17', false],
    ['heg__bingxin-turn', '{"slash"}', true],
    ['heg__bingxin-turn', '{123}', false],
    ['ld__xing_skills', '{"hs__yiji"}', true],
    ['ld__xing_skills', '{{id = 123}}', false],
    ['@quanbian-phase', '{"log_club", "log_diamond"}', true],
    ['@quanbian-phase', '0', true],
    ['@quanbian-phase', '{"log_nosuit"}', false],
    ['@quanbian-phase', '{123}', false],
    ['ld__zhidao-phase', 'cbor.tagged(33001, -2)', true],
    ['ld__zhidao-phase', '{id = -2}', false],
    ['ol_heg__suchao-phase', '{cbor.tagged(33001, -2), cbor.tagged(33001, 17), cbor.tagged(33001, 18)}', true],
    ['ol_heg__suchao-phase', '0', true],
    ['ol_heg__suchao-phase', '{-2, 17}', false],
    ['ol_heg__suchao-phase', '{{id = -2}}', false],
    ['ol_heg__suchao-phase', '{"17"}', false],
    ['ol_heg__suchao-phase', '{cbor.tagged(33001, 0)}', false],
    ['ol_heg__suchao-phase', '{cbor.tagged(33002, -2)}', false],
    ['ol_heg__suchao-phase', '{[2] = cbor.tagged(33001, -2)}', false],
    ['ol_heg__suchao-phase', '100', false],
    ['InvalidSkills-round', '{fixture_skill = {"fixture_source"}}', true],
    ['InvalidSkills-round', '{}', true],
    ['InvalidSkills-round', '0', true],
    ['InvalidSkills-round', '{fixture_skill = {123}}', false],
    ['InvalidSkills-round', '{"fixture_skill"}', false],
    ['RevealProhibited-turn', '{"fixture_source"}', true],
    ['unknown_fixture_mark', '{123}', false],
  ];
  for (const [mark, value, accepted] of cases) {
    const script = `local cbor = dofile(${JSON.stringify(path.join(core, 'lua/server/rpc/cbor.lua'))})
      local packet = cbor.encode({0, 0, "SetPlayerMark", cbor.encode({17, ${JSON.stringify(mark)}, ${value}})})
      io.write((packet:gsub(".", function(byte) return string.format("%02x", byte:byte()) end)))`;
    const packet = execFileSync(luaExecutable, ['-e', script], { encoding: 'utf8' });
    const result = spawnSync(luaExecutable, [auditor, core, '--raw-packet', 'observer', '', 'incoming'],
      { input: packet, encoding: 'utf8' });
    assert.equal(result.status, accepted ? 0 : 2, `${mark} ${value}: ${result.stderr}`);
    if (accepted) assert.match(result.stdout, /^PASS;channel=metadata;observed=1/u);
  }
});

test('native launcher preserves the native MD5 and makes QA overlay optional', () => {
  const launcher = fs.readFileSync(nativeRunServerPath, 'utf8');
  const freekill = fs.readFileSync(nativeFreekillPath, 'utf8');
  assert.doesNotMatch(launcher, /publicize_flist|wait_for_public_flist/u);
  assert.match(launcher, /exec "\$RUNTIME_DIR\/freekill-asio" --port "\$FREEKILL_PORT"/u);
  assert.match(launcher, /if \[\[ -f "\$RUNTIME_DIR\/qa_packages\/tqs_qa\/init\.lua" \]\]; then/u);
  assert.match(launcher, /unexpected QA path in production runtime/u);
  assert.match(launcher, /command -v lsof/u,
    'macOS QA startup must have a listener probe when procfs is unavailable');
  assert.match(launcher, /mv -f -- "\$ready_link" "\$QA_LINK"/u,
    'QA symlink promotion must work with BSD mv on macOS');
  assert.doesNotMatch(launcher, /mv -Tf/u,
    'QA symlink promotion must not require GNU-only mv -T');
  assert.match(freekill, /dofile "qa_packages\/tqs_qa\/init\.lua"/u);
  assert.doesNotMatch(freekill, /dofile "packages\/tqs_qa\/init\.lua"/u);
});

// Execute the package's actual startup validation/registration in Lua. JSON
// decoding and engine registration are stubs; this is not C++ gameplay proof.
function luaValue(value) {
  if (Array.isArray(value)) return `{${value.map(luaValue).join(',')}}`;
  if (value && typeof value === 'object') return `{${Object.entries(value)
    .map(([key, item]) => `[${JSON.stringify(key)}]=${luaValue(item)}`).join(',')}}`;
  if (value === null) return 'nil';
  return JSON.stringify(value);
}

function loadNativeCatalog(catalog) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-qa-load-'));
  try {
    const manifest = { schemaVersion: 1, package: 'tqs_qa', status: 'verified',
      sourceRevision: 'fixture', catalogSha256: 'fixture', packageSha256: 'fixture' };
    const dir = path.join(root, 'qa_packages/tqs_qa');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'package.manifest.json'), JSON.stringify(manifest));
    fs.writeFileSync(path.join(dir, 'catalog.json'), JSON.stringify(catalog));
    fs.writeFileSync(path.join(root, 'load.lua'), `
      ServerConfig = {tqsQa={enabled=true,allowedUsers={'qa-fixture'}}}
      function table.contains(items, value)
        for _, item in ipairs(items) do if item == value then return true end end
        return false
      end
      local decoded = {${luaValue(manifest)}, ${luaValue(catalog)}}
      local index = 0
      json = {decode=function() index = index + 1; return decoded[index] end}
      local registered
      Package = {SpecialPack=1, new=function() return {
        loadSkillSkels=function(self, skills)
          assert(#skills == 1 and #skills[1].effects >= 8, 'missing director effects')
          registered = skills[1]
        end
      } end}
      fk = setmetatable({CreateSkill=function(spec)
        spec.effects = {}
        function spec:addEffect(event, effect) table.insert(self.effects, {event, effect}) end
        return spec
      end}, {__index=function(_, key) return key end})
      local extension = dofile(arg[1])
      assert(extension and extension.extensionName == 'tqs_qa')
      for _, event in ipairs({fk.DrawInitialCards, fk.GameStart, fk.RoundStart, fk.GameFinished}) do
        local automatic
        for _, entry in ipairs(registered.effects) do if entry[1] == event then automatic = entry[2] end end
        assert(automatic and type(automatic.on_trigger) == 'function' and automatic.on_use == nil,
          'QA lifecycle must execute directly without asking to invoke the director')
      end
      local room = {players={}}
      function room:getSettings(key) return key == 'roomName' and 'TQSQA/fazheng-enyuan/0x6e9a2026' end
      function room:getTag() return nil end
      local p = {id=1, room=room, _splayer={getScreenName=function() return 'not-allowlisted' end}}
      room.players = {p, {id=2, room=room}}
      local prepared
      for _, entry in ipairs(registered.effects) do if entry[1] == fk.GamePrepared then prepared = entry[2] end end
      local ok, err = pcall(function() prepared.on_trigger(nil, nil, nil, p, {}) end)
      assert(not ok and tostring(err):find('non%-allowlisted player'),
        'GamePrepared must read the native _splayer name and enforce the allowlist')
      print('native catalog startup fixture PASS')
    `);
    return execFileSync(luaExecutable, [path.join(root, 'load.lua'), path.join(packageDir, 'init.lua')],
      { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test('actual Lua startup accepts four Slash steps and rejects the old two-damage or compulsory-Yiji contract', () => {
  assert.match(loadNativeCatalog(nativeCatalog), /startup fixture PASS/);
  const old = structuredClone(nativeCatalog);
  old.scenarios.find(({ id }) => id === 'fazheng-enyuan').attackSteps.length = 2;
  assert.throws(() => loadNativeCatalog(old), /four Slash steps/);
  const compulsory = structuredClone(nativeCatalog);
  compulsory.scenarios.find(({ id }) => id === 'fazheng-enyuan').attackSteps[3].mandatorySkills = ['hs__yiji'];
  assert.throws(() => loadNativeCatalog(compulsory), /must remain optional/);
});
