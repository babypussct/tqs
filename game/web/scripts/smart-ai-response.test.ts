import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { LuaRuntime } from '../src/engine/luaRuntime';

const PACKAGE_FILE = /\.(lua|json|md|qml|js)$/iu;

function mountRuntimePackages(): Map<string, Uint8Array> {
  const packagesRoot = path.resolve(process.cwd(), '../../runtime/packages');
  const files = new Map<string, Uint8Array>();

  const visit = (directory: string, packageName: string) => {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === '.git') continue;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        visit(absolute, packageName);
      } else if (entry.isFile() && PACKAGE_FILE.test(entry.name)) {
        const relative = path.relative(packagesRoot, absolute).split(path.sep).join('/');
        files.set(`packages/${relative}`, fs.readFileSync(absolute));
      }
    }
  };

  for (const packageName of fs.readdirSync(packagesRoot)) {
    const absolute = path.join(packagesRoot, packageName);
    if (fs.statSync(absolute).isDirectory()) visit(absolute, packageName);
  }
  return files;
}

function setupScript(): string {
  return `
    FileIO.cd('packages/freekill-core')
    dofile('ltk/server/ai/init.lua')
    Request = dofile('lua/server/request.lua')
    FileIO.cd('../..')

    local tags = {}
    RoomInstance = {
      request_handlers = {},
      timeout = 1,
      getTag = function(_, key) return tags[key] end,
      setTag = function(_, key, value) tags[key] = value end,
      getPlayerById = function(_, id)
        if id == 17 or id == 18 then return { id = id } end
      end,
      checkNoHuman = function() end,
    }

    local target = {
      id = 18,
      getCardIds = function() return { 101, 102 } end,
    }
    local player = {
      id = 17,
      isFriend = function() return true end,
    }
    local ai = SmartAI:new(player)
    ai.room = RoomInstance

    local strategy = {
      makeReply = function(_, _) return 101 end,
    }
    ai.findStrategyOfSkill = function(_, _, skill_name)
      return skill_name == 'skill_x' and strategy or nil
    end

    -- The caller continues in the same Lua chunk so these locals remain in
    -- scope for each regression request below.
  `;
}

test('Quốc Chiến SmartAI plays or responds with every enabled card through Lua handlers', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const results = runtime.eval<Record<string, boolean>>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      local Response = require 'ltk.core.request_type.response_card'
      local Use = require 'ltk.core.request_type.use_card'
      local Play = require 'ltk.core.request_type.play_card'
      local Active = require 'ltk.core.request_type.active_skill'
      FileIO.cd('../..')
      ClientInstance = nil

      local me, enemy, ally = Player:new(), Player:new(), Player:new()
      local players = {me, enemy, ally}
      local room = {
        players = players, alive_players = players, status_skills = {},
        request_handlers = {
          AskForResponseCard = Response, AskForUseCard = Use, PlayCard = Play, AskForUseActiveSkill = Active,
        },
        logic = { skill_table = {}, getCurrentSkillName = function() end },
        owner_map = {}, card_place = {}, card_marks = {}, current = me,
        deadPlayerFilter = function(_, ids) return ids end,
        getCurrent = function(self) return self.current end,
        getSettings = function(_, key) if key == 'gameMode' then return 'new_heg_mode' end end,
        getPlayerById = function(_, id) return players[id] end,
        getOtherPlayers = function(_, player)
          return table.filter(players, function(p) return p ~= player end)
        end,
        getCardOwner = function(self, id) return self.owner_map[id] end,
        getCardArea = function(self, card)
          local areas = {}
          for _, id in ipairs(Card:getIdList(card)) do
            table.insertIfNeed(areas, self.card_place[id] or Card.Unknown)
          end
          return #areas == 1 and areas[1] or Card.Unknown
        end,
        getTag = function() end, setTag = function() end,
      }
      RoomInstance = room
      Fk.currentRoom = function() return room end
      Fk.filtered_cards = {}
      Fk.printed_cards = {}
      for id, player in ipairs(players) do
        player.room, player.id, player.seat = room, id, id
        player.hp, player.maxHp, player.phase = 3, 3, Player.Play
        player.next = players[id % #players + 1]
      end
      me.kingdom, enemy.kingdom, ally.kingdom = 'wei', 'shu', 'wei'
      local ai = SmartAI:new(me)
      local allyIsEnemy = false
      function ai:getFactionRelation(player)
        if player ~= me and player.kingdom == 'unknown' then
          return { state = 'unknown', confidence = 0, attitude = 0 }
        end
        local friend = player ~= enemy and (player ~= ally or not allyIsEnemy)
        return { state = friend and 'friend' or 'enemy', confidence = 1, attitude = friend and 1 or -1 }
      end

      local function cardId(name, color)
        return assert(table.find(Fk.cards, function(card)
          return card.name == name and (not color or card.color == color)
        end)).id
      end
      local black, red = cardId('slash', Card.Black), cardId('slash', Card.Red)
      local function put(player, area, ids)
        player.player_cards[area] = ids
        for _, id in ipairs(ids) do
          room.owner_map[id], room.card_place[id] = player, area
        end
      end
      local function ask(command, data)
        ai.command, ai.data = command, data
        Fk.currentResponsePattern = (command == 'AskForResponseCard' or command == 'AskForUseCard') and data[2] or nil
        local answer = ai:makeReply()
        if ai._ai_last_metric_reason == 'handler_error' then
          ai.handler = room.request_handlers[command]:new(me, data)
          ai.handler:setup()
          ai['handle' .. command](ai, data)
        end
        Fk.currentResponsePattern = nil
        assert(ai._ai_last_metric_reason ~= 'handler_error', command .. ' raised a handler error')
        return answer
      end

      me.player_skills = {Fk.skills.qingguo}
      put(me, Player.Hand, {red, black})
      local response = ask('AskForResponseCard', {'', 'jink', '', true, {}})
      local defense = ask('AskForUseCard', {'', 'jink', '', true, {}})
      put(me, Player.Hand, {red})
      local noMaterial = ask('AskForUseCard', {'', 'jink', '', true, {}})

      me.player_skills = {Fk.skills.weijing}
      put(me, Player.Hand, {})
      local freeJink = ask('AskForUseCard', {'', 'jink', '', true, {}})

      local convertedMaterial = assert(table.find(Fk.cards, function(card)
        return card.name == 'jink' and card.suit == Card.Diamond
      end)).id
      me.player_skills = {Fk.skills.guose}
      put(me, Player.Hand, {convertedMaterial})
      put(enemy, Player.Hand, {cardId('peach'), cardId('analeptic'), cardId('duel')})
      local convertedTrick = ask('PlayCard', {})
      put(enemy, Player.Hand, {})

      me.player_skills = {}
      put(me, Player.Hand, {black})
      local forcedSlash = ask('AskForUseActiveSkill', {'virtual_viewas', '', true, {
        choices = {'slash'}, all_choices = {'slash'}, subcards = {},
        skillName = 'heg__pozhu', bypass_times = true,
        card_filter = { n = {1, 1}, cards = {black}, pattern = '.' },
      }})
      put(me, Player.Hand, {})
      me.hp = 1
      local offeredHeal = ask('AskForUseActiveSkill', {'virtual_viewas', '', true, {
        choices = {'slash', 'peach'}, all_choices = {'slash', 'peach'}, subcards = {},
        skillName = 'ex__rende', namebox = true,
        card_filter = { n = {0, 0}, cards = {}, pattern = '.' },
        exclusive_targets = {me.id},
      }})
      me.hp = 3

      local drowning = cardId('sa__drowning')
      put(me, Player.Hand, {drowning})
      put(enemy, Player.Equip, {cardId('vine')})
      put(ally, Player.Equip, {cardId('silver_lion')})
      local attack = ask('PlayCard', {})
      put(enemy, Player.Equip, {})
      local decline = ask('PlayCard', {})

      local function play(name, otherCards)
        local id = cardId(name)
        put(me, Player.Hand, table.connect({id}, otherCards or {}))
        local answer = ask('PlayCard', {})
        return type(answer) == 'table' and answer.card == id and answer
      end
      local burning = play('burning_camps')
      local burnsUnformedEnemy = (function()
        local H = require 'packages.hegemony.util'
        local card = Fk:getCardById(cardId('burning_camps'))
        local targets = card:getFixedTargets(me)
        local armor = cardId('amiantus_robe')
        put(enemy, Player.Equip, {armor})
        enemy.player_skills = {Fk.skills['#amiantus_robe_skill']}
        local ignoresImmuneEnemy = not play('burning_camps')
        put(enemy, Player.Equip, {})
        enemy.player_skills = {}
        return type(burning) == 'table' and #H.getFormationRelation(enemy) == 0
          and #targets == 1 and targets[1] == enemy and ignoresImmuneEnemy
      end)()
      enemy.kingdom = 'unknown'
      local imperial = play('imperial_order')
      enemy.kingdom = 'shu'
      local fight = play('fight_together')
      local emperor = play('threaten_emperor', {convertedMaterial})
      local emperorWithoutSpare = play('threaten_emperor')
      local worthlessLure = play('lure_tiger')
      local usefulLure = play('lure_tiger', {cardId('archery_attack')})
      local fullHpFeast = play('alliance_feast')
      me.hp = 1
      local woundedFeast = play('alliance_feast')

      put(me, Player.Hand, {convertedMaterial, cardId('jink')})
      local extraTurnCost = ask('AskForUseActiveSkill', {'discard_skill', '#TE-ask', true, {
        num = 1, min_num = 1, include_equip = false, pattern = '.',
        skillName = '#threaten_emperor_skill_2_trig',
      }})
      me.hp, ally.hp = 2, 2
      me.player_skills = {Fk.skills.ex__rende}
      local gift = ask('PlayCard', {})
      me.player_skills = {Fk.skills.ld__sanyao}
      local strike = ask('PlayCard', {})

      room.current = enemy
      local invokeAgainstEnemy = ask('AskForSkillInvoke', {'hengjiang', ''})
      room.current = ally
      put(ally, Player.Hand, {black, red})
      local skipAgainstAlly = ask('AskForSkillInvoke', {'hengjiang', ''})
      local grantInvoke = ask('AskForSkillInvoke', {'yongjue', ''})
      room.current = me

      local Equipment = require 'ltk.server.ai.equipment'
      local equipment, seen = {}, {}
      for _, card in ipairs(Fk.cards) do
        if card.type == Card.TypeEquip and card.package and not seen[card.name] and
            not table.contains(Fk.game_mode_disabled.new_heg_mode, card.package.name) then
          seen[card.name] = true
          table.insert(equipment, card)
        end
      end
      assert(#equipment == 44, 'unexpected equipment inventory')
      me.player_skills = {}
      me.hp = 3
      for index, card in ipairs(equipment) do
        assert(Equipment.hasProfile(card.name), 'missing rating for ' .. card.name)
        put(me, Player.Equip, {})
        assert(play(card.name), 'empty slot rejected ' .. card.name)
        local incumbent = card:clone()
        incumbent.id = -1000 - index
        Fk.printed_cards[incumbent.id] = incumbent
        put(me, Player.Equip, {incumbent.id})
        assert(not play(card.name), 'unnecessary duplicate replacement for ' .. card.name)
      end
      put(me, Player.Equip, {cardId('silver_lion')})
      me.hp = 1
      local removesLionToHeal = play('sa__breastplate')
      put(me, Player.Equip, {cardId('jade_seal')})
      local keepsSeal = not play('wooden_ox')
      put(me, Player.Equip, {cardId('wooden_ox')})
      me.special_cards['$sa_carriage'] = {black, red, convertedMaterial}
      local keepsCarriage = not play('jade_seal')
      me.special_cards['$sa_carriage'] = nil
      me.equipSlots = table.connect(me.equipSlots, {Player.ArmorSlot})
      put(me, Player.Equip, {cardId('eight_diagram'), cardId('silver_lion')})
      room.logic.getCurrentEvent = function()
        return { data = { card = Fk:getCardById(cardId('sa__breastplate')) } }
      end
      local replacementChoices = {'#EquipmentChoice:1::first', '#EquipmentChoice:2::second'}
      local equipmentChoice = ask('AskForChoice', {replacementChoices, replacementChoices, 'replace_equip'})
      room.logic.getCurrentEvent = nil
      put(me, Player.Equip, {})

      local played = {}
      local function verify(name, otherCards)
        if play(name, otherCards) then played[name] = true end
      end
      me.hp, me.maxHp, ally.hp = 2, 4, 2
      enemy.hp, enemy.general, enemy.deputyGeneral = 3, 'anjiang', 'anjiang'
      enemy.kingdom = 'shu'
      room.draw_pile, room.discard_pile = {}, {}
      put(enemy, Player.Equip, {cardId('vine'), cardId('spear')})
      put(enemy, Player.Hand, {cardId('jink')})
      put(ally, Player.Hand, {})
      put(ally, Player.Equip, {})
      for _, name in ipairs({
        'amazing_grace', 'await_exhausted', 'befriend_attacking', 'collateral', 'dismantlement', 'duel',
        'ex_nihilo', 'fire__slash', 'fight_together', 'god_salvation', 'indulgence',
        'iron_chain', 'overbearing', 'peach', 'sa__drowning', 'slash', 'snatch',
        'supply_shortage', 'thunder__slash', 'unworthy_continuation',
      }) do verify(name) end
      verify('fire_attack', {cardId('nullification'), convertedMaterial})
      verify('tricky_heist')
      verify('analeptic', {red})
      verify('threaten_emperor', {convertedMaterial})
      verify('alliance_feast')
      verify('lure_tiger', {cardId('archery_attack')})
      verify('burning_camps')
      room.discard_pile = {cardId('dunjia_book')}
      verify('reveal_intention')
      room.discard_pile = {}
      me.hp = 1
      verify('part_ways')
      allyIsEnemy, ally.kingdom = true, 'qun'
      verify('archery_attack')
      verify('savage_assault')
      me.hp = 3
      local recycledPartWays = play('part_ways')
      me.hp, me.maxHp = 4, 4
      verify('lightning')
      allyIsEnemy, ally.kingdom = false, 'wei'
      enemy.kingdom = 'unknown'
      verify('known_both')
      enemy.kingdom = 'shu'

      -- Physical defense and each nullification variant through the actual
      -- use-card handler, with only the tested response available.
      for _, name in ipairs({'jink', 'rob__jink', 'nullification', 'heg__nullification'}) do
        local id = cardId(name)
        local pattern = Fk:getCardById(id).trueName
        put(me, Player.Hand, {id})
        local reply = ask('AskForUseCard', {'', pattern, '', true, {effectTo = me.id}})
        played[name] = type(reply) == 'table' and reply.card == id
      end
      -- Record the card names already exercised in more specific board setups.
      played.imperial_order = type(imperial) == 'table'
      played.lure_tiger = type(usefulLure) == 'table'
      played.sa__drowning = type(attack) == 'table'
      played.alliance_feast = type(woundedFeast) == 'table'
      local missing = {}
      local ordinary = 0
      for _, card in ipairs(Fk.cards) do
        if card.type ~= Card.TypeEquip and card.package and not seen[card.name] and
            not table.contains(Fk.game_mode_disabled.new_heg_mode, card.package.name) then
          seen[card.name], ordinary = true, ordinary + 1
          if not played[card.name] then table.insert(missing, card.name) end
        end
      end
      assert(ordinary == 38 and #missing == 0, 'unexercised cards: ' .. table.concat(missing, ', '))

      local blindEnemyHand = enemy:getHandcardNum()
      local originalEnemyCardIds = enemy.getCardIds
      enemy.getHandcardNum = function() return blindEnemyHand end
      enemy.getCardIds = function(self, area, ...)
        assert(area ~= 'h' and area ~= Player.Hand, 'SmartAI read an opponent hand')
        return originalEnemyCardIds(self, area, ...)
      end
      put(enemy, Player.Equip, {})
      local blind = ask('AskForCardChosen', {enemy, 'h', '', 'snatch_skill'})
      local illegalBlind = ask('AskForCardChosen', {enemy, 'e', '', 'snatch_skill'})
      enemy.getHandcardNum = nil
      enemy.getCardIds = nil

      me.hp, me.shield = 2, 0
      local lethal = ask('AskForSkillInvoke', {'#sa__breastplate_skill', '#sa__breastplate-ask:::2:normal'})
      me.shield = 1
      local nonlethal = ask('AskForSkillInvoke', {'#sa__breastplate_skill', '#sa__breastplate-ask:::2:normal'})
      me.shield = 0
      local dragonEnemy = ask('AskForSkillInvoke', {'#dragon_phoenix_skill', '#dragon_phoenix-slash::' .. enemy.id})
      local dragonAlly = ask('AskForSkillInvoke', {'#dragon_phoenix_skill', '#dragon_phoenix-slash::' .. ally.id})
      put(me, Player.Hand, {cardId('lightning'), cardId('nullification')})
      enemy.hp = 1
      local function axeCost(target)
        return ask('AskForUseActiveSkill', {'discard_skill', '#axe-invoke::' .. target.id, true, {
          num = 2, min_num = 2, include_equip = true, pattern = '.', skillName = '#axe_skill',
        }})
      end
      local paysAxe = axeCost(enemy)
      local declinesAxe = axeCost(ally)

      put(enemy, Player.Equip, {cardId('vine')})
      enemy.player_skills = {Fk.skills['#vine_skill']}
      local avoidsVine = not play('slash')
      local burnsVine = play('fire__slash')
      put(me, Player.Equip, {cardId('qinggang_sword')})
      me.player_skills = {Fk.skills['#qinggang_sword_skill']}
      local bypassesVine = play('slash')
      me.player_skills, enemy.player_skills = {}, {}
      put(enemy, Player.Equip, {})
      put(me, Player.Equip, {})
      put(me, Player.Equip, {cardId('turban_shell_cup')})
      me.player_skills = {Fk.skills['turban_shell_cup_skill&']}
      room.draw_pile = {red}
      put(me, Player.Hand, {black})
      local cup = ask('PlayCard', {})
      me.drank = 1
      local slashAfterCup = ask('PlayCard', {})
      me.drank = 0
      put(me, Player.Hand, {})
      local noSlashForCup = ask('PlayCard', {})
      me.player_skills = {}
      room.draw_pile = {}
      put(me, Player.Equip, {})
      local noFireAttackFuel = not play('fire_attack')

      local hegChoices = {'hegN-single::1', 'hegN-all:::wei'}
      local protectedSeats = {me, ally}
      room.logic.getCurrentEvent = function()
        return { data = { responseToEvent = {
          card = Fk:getCardById(cardId('burning_camps')), from = enemy, to = me, tos = protectedSeats,
        } } }
      end
      local coversFaction = ask('AskForChoice', {hegChoices, hegChoices, 'heg__nullification'})
      protectedSeats = {me, enemy}
      local coversOne = ask('AskForChoice', {hegChoices, hegChoices, 'heg__nullification'})
      room.logic.getCurrentEvent = nil

      local peach, wine = cardId('peach'), cardId('analeptic')
      local function rescue(target, pattern, prompt)
        return ask('AskForUseCard', {'peach', pattern, prompt, true, {
          analepticRecover = true, fix_targets = {target.id}, must_targets = {target.id},
        }})
      end
      me.hp = 0
      put(me, Player.Hand, {peach, wine})
      local selfRescue = rescue(me, 'peach,analeptic', '#AskForPeachesSelf:::1')
      put(me, Player.Hand, {wine})
      local wineOnly = rescue(me, 'analeptic', '#AskForPeachesSelf:::1')
      me.hp, ally.hp, enemy.hp = 2, 0, 0
      put(me, Player.Hand, {peach})
      local friendRescue = rescue(ally, 'peach', '#AskForPeaches:3::1')
      local enemyRescue = rescue(enemy, 'peach', '#AskForPeaches:2::1')
      ally.hp, enemy.hp = 3, 3

      local normalJink, robJink = cardId('jink'), cardId('rob__jink')
      put(me, Player.Hand, {normalJink, robJink})
      put(enemy, Player.Equip, {cardId('dunjia_book')})
      local rewardedJink = ask('AskForUseCard', {'', 'jink', '#slash-jink:2', true, {}})
      put(enemy, Player.Equip, {})
      local plainJink = ask('AskForUseCard', {'', 'jink', '#slash-jink:2', true, {}})
      local barrageJink = ask('AskForResponseCard', {'jink', 'jink', '', true, {}})

      local normalSlash, fireSlash = cardId('slash'), cardId('fire__slash')
      put(me, Player.Hand, {fireSlash, normalSlash})
      local duelSlash = ask('AskForResponseCard', {'duel', 'slash', '', true, {}})
      put(enemy, Player.Equip, {cardId('vine')})
      enemy.player_skills = {Fk.skills['#vine_skill']}
      local function borrowedSlash(target)
        return ask('AskForUseCard', {'slash', 'slash', '#collateral-slash:2:' .. target.id, true, {
          must_targets = {target.id}, bypass_times = true,
        }})
      end
      local collateralEnemy = borrowedSlash(enemy)
      local collateralAlly = borrowedSlash(ally)
      enemy.player_skills = {}
      put(enemy, Player.Equip, {})

      put(enemy, Player.Equip, {cardId('nioh_shield')})
      enemy.player_skills = {Fk.skills['#nioh_shield_skill']}
      put(me, Player.Hand, {black})
      local avoidsBlackSlash = ask('PlayCard', {})
      put(me, Player.Hand, {cardId('thunder__slash', Card.Black)})
      local avoidsBlackThunderSlash = ask('PlayCard', {})
      put(me, Player.Hand, {black, red})
      local prefersRedSlash = ask('PlayCard', {})
      put(me, Player.Equip, {cardId('qinggang_sword')})
      me.player_skills = {Fk.skills['#qinggang_sword_skill']}
      put(me, Player.Hand, {black})
      local blackIgnoresShield = ask('PlayCard', {})
      me.player_skills = {}
      put(me, Player.Equip, {})
      put(enemy, Player.Equip, {})

      local xiangle = Fk.skills.xiangle
      enemy.player_skills = {xiangle}
      local cantPayXiangle = ask('PlayCard', {})
      put(me, Player.Hand, {black, wine})
      local plansToPayXiangle = ask('PlayCard', {})
      put(me, Player.Hand, {black, peach})
      local preservesOnlyPeach = ask('PlayCard', {})
      put(me, Player.Hand, {black})
      allyIsEnemy = true
      local avoidsCostlyTarget = ask('PlayCard', {})
      allyIsEnemy = false
      enemy.isFakeSkill = function(_, name) return name == 'xiangle' end
      local ignoresConcealedSkill = ask('PlayCard', {})
      enemy.isFakeSkill = nil

      local xiangleEffect = xiangle:getSkeleton().effect_spec_list[1][3].on_use
      local function applyXiangle(target, slash, hand)
        put(me, Player.Hand, hand)
        local targetData = {from = me, to = target, card = Fk:getCardById(slash)}
        room.logic.getCurrentEvent = function()
          return {event = GameEvent.UseCard, findParent = GameEvent.findParent, data = targetData}
        end
        local payment
        room.askToDiscard = function(_, owner, params)
          assert(owner == me)
          local reply = ask('AskForUseActiveSkill', {'discard_skill', params.prompt, params.cancelable, {
            num = params.max_num, min_num = params.min_num, include_equip = params.include_equip,
            pattern = params.pattern, skillName = params.skill_name,
          }})
          payment = type(reply) == 'table' and reply.card.subcards[1] or nil
          return payment and {payment} or {}
        end
        xiangleEffect(nil, nil, target, target, targetData)
        room.logic.getCurrentEvent, room.askToDiscard = nil, nil
        return payment, targetData.nullified == true
      end
      local paidWithWine, wineNullified = applyXiangle(enemy, black, {peach, wine})
      local keptPeach, peachNullified = applyXiangle(enemy, black, {peach})
      local noBasic, noBasicNullified = applyXiangle(enemy, black, {cardId('duel')})
      put(enemy, Player.Equip, {cardId('nioh_shield')})
      enemy.player_skills = {xiangle, Fk.skills['#nioh_shield_skill']}
      local avoidedUselessCost, blockedNullified = applyXiangle(enemy, black, {wine})
      put(me, Player.Equip, {cardId('qinggang_sword')})
      me.player_skills = {Fk.skills['#qinggang_sword_skill']}
      local paidPastShield, nullifiedPastShield = applyXiangle(enemy, black, {wine})
      local noWaivedPayment, nullifiedWithoutPayment = applyXiangle(enemy, black, {cardId('duel')})
      me.player_skills = {}
      put(me, Player.Equip, {})
      enemy.player_skills = {}
      put(enemy, Player.Equip, {})

      local kongcheng = Fk.skills.hs__kongcheng
      enemy.player_skills = {kongcheng}
      put(enemy, Player.Hand, {})
      enemy.special_cards.zither = {cardId('threaten_emperor')}
      local noSlashIntoKongcheng = not play('slash')
      local noFireSlashIntoKongcheng = not play('fire__slash')
      local noDuelIntoKongcheng = not play('duel')
      local noBorrowedSlashIntoKongcheng = borrowedSlash(enemy) == '__cancel'
      put(me, Player.Equip, {cardId('qinggang_sword')})
      me.player_skills = {Fk.skills['#qinggang_sword_skill']}
      local swordDoesNotBypass = not play('slash')
      me.player_skills = {}
      put(me, Player.Equip, {})
      allyIsEnemy = true
      local alternativeSlash = play('slash')
      allyIsEnemy = false
      put(enemy, Player.Equip, {cardId('dilu')})
      local canDismantle = play('dismantlement')
      put(enemy, Player.Equip, {})
      put(enemy, Player.Hand, {normalJink})
      local reenabledSlash = play('slash')
      local reenabledDuel = play('duel')
      put(enemy, Player.Hand, {})
      enemy.isFakeSkill = function(_, name) return name == 'hs__kongcheng' end
      local doesNotReadHiddenSkill = play('slash')
      enemy.isFakeSkill = nil
      enemy.special_cards.zither = nil
      enemy.player_skills = {}

      local function multiDodge(index, count)
        return ask('AskForUseCard', {'jink', 'jink', '#slash-jink-multi:2::' .. index .. ':' .. count, true, {}})
      end
      put(me, Player.Hand, {normalJink})
      local insufficientDodges = multiDodge(1, 2)
      local insufficientAtSecond = multiDodge(2, 3)
      local lastDodge = multiDodge(2, 2)
      put(me, Player.Hand, {normalJink, robJink})
      local firstOfTwoDodges = multiDodge(1, 2)
      local restrictedDodge = tostring(Exppattern{ id = {normalJink} })
      local restrictedFirstDodge = ask('AskForUseCard',
        {'jink', restrictedDodge, '#slash-jink-multi:2::1:2', true, {}})
      local restrictedLastDodge = ask('AskForUseCard',
        {'jink', restrictedDodge, '#slash-jink-multi:2::2:2', true, {}})
      put(me, Player.Hand, {robJink})
      put(enemy, Player.Equip, {cardId('dunjia_book')})
      local rewardDespiteIncompleteSet = multiDodge(1, 2)
      put(enemy, Player.Equip, {})
      me.player_skills = {Fk.skills.qingguo}
      put(me, Player.Hand, {normalJink, black})
      local physicalBeforeConversion = multiDodge(1, 2)
      put(me, Player.Hand, {black})
      local conversionCompletesSet = multiDodge(2, 2)
      me.player_skills = {}

      local function multiResponse(pattern, index, count)
        return ask('AskForResponseCard', {pattern, pattern,
          '#AskForResponseMultiCard:::' .. pattern .. ':' .. index .. ':' .. count, true, {}})
      end
      local insufficientSlashes = multiResponse('slash', 1, 2)
      local lastSlash = multiResponse('slash', 2, 2)
      put(me, Player.Hand, {black, fireSlash})
      local enoughSlashes = multiResponse('slash', 1, 2)
      put(me, Player.Hand, {normalJink})
      local insufficientBarrageDodges = multiResponse('jink', 1, 2)

      enemy.hp, ally.hp = 3, 3
      enemy.chained, ally.chained = true, true
      local avoidsFriendlyChain = not play('fire__slash')
      enemy.chained = false
      local firesAtUnchainedEnemy = play('fire__slash')
      enemy.chained = true
      ally.player_skills = {Fk.skills['#peace_spell_skill']}
      put(ally, Player.Equip, {cardId('peace_spell')})
      me.player_skills = {Fk.skills['#qinggang_sword_skill']}
      put(me, Player.Equip, {cardId('qinggang_sword')})
      local firesWithAllyProtected = play('fire__slash')
      me.player_skills = {}
      put(me, Player.Equip, {})
      ally.player_skills = {}
      put(ally, Player.Equip, {})

      local AIGameLogic = require 'ltk.server.ai.logic'
      local chain = AIGameLogic:new(ai)
      chain:damage{from = me, to = enemy, damage = 1, damageType = fk.FireDamage}
      chain:damage{from = me, to = ally, damage = 1, damageType = fk.FireDamage}
      local singlePropagation = chain:getProjectedProperty(enemy, 'hp') == 2
        and chain:getProjectedProperty(ally, 'hp') == 1 and enemy.hp == 3 and ally.hp == 3
        and enemy.chained and ally.chained
      enemy.chained, ally.chained = false, false

      local lion, vine = cardId('silver_lion'), cardId('vine')
      enemy.player_skills = {Fk.skills['#silver_lion_skill'], Fk.skills['#vine_skill']}
      enemy.shield = 1
      local function shieldThenHp(armor)
        put(enemy, Player.Equip, armor)
        local prediction = AIGameLogic:new(ai)
        local hit = {from = me, to = enemy, card = Fk:getCardById(fireSlash), damage = 2, damageType = fk.FireDamage}
        prediction:damage(hit)
        local absorbed = prediction:getProjectedProperty(enemy, 'hp') == 3
          and prediction:getProjectedProperty(enemy, 'shield') == 0
        prediction:damage(hit)
        return absorbed and prediction:getProjectedProperty(enemy, 'hp') == 2
          and enemy.hp == 3 and enemy.shield == 1
      end
      local armorOrderStable = shieldThenHp({lion, vine}) and shieldThenHp({vine, lion})
      enemy.shield = 0
      enemy.player_skills = {}
      put(enemy, Player.Equip, {})

      local chainId = cardId('iron_chain')
      local recastsIdleChain = play('iron_chain')
      ally.chained = true
      local unchainsAlly = play('iron_chain')
      ally.chained = false
      allyIsEnemy = true
      local preparesFire = play('iron_chain', {fireSlash})
      local preparesThunder = play('iron_chain', {cardId('thunder__slash')})
      enemy.chained, ally.chained = true, true
      local followsWithFire = play('fire__slash')
      enemy.chained, ally.chained = false, false
      allyIsEnemy = false
      put(me, Player.Hand, {chainId, fireSlash})
      local attacksWithoutSetup = ask('PlayCard', {})
      put(enemy, Player.Equip, {cardId('iron_armor')})
      enemy.player_skills = {Fk.skills['#iron_armor_skill']}
      local ironArmorStopsChain = AIGameLogic:new(ai)
      ironArmorStopsChain:setPlayerProperty(enemy, 'chained', true)
      local staysUnchained = not ironArmorStopsChain:getProjectedProperty(enemy, 'chained')
      enemy.player_skills = {}
      put(enemy, Player.Equip, {})

      local normalNull = cardId('nullification')
      put(me, Player.Hand, {normalNull, cardId('heg__nullification')})
      local counter = Fk:getCardById(normalNull)
      local originalEffect = {card = Fk:getCardById(cardId('burning_camps')), from = enemy, to = ally}
      local firstCounter = {card = counter, from = me, responseToEvent = originalEffect}
      local secondCounter = {card = counter, from = enemy, responseToEvent = firstCounter}
      local activeEffect = originalEffect
      room.logic.getCurrentEvent = function()
        return {
          event = GameEvent.UseCard, findParent = GameEvent.findParent,
          parent = {event = GameEvent.CardEffect, data = activeEffect},
        }
      end
      local directNull = ask('AskForUseCard', {'nullification', 'nullification', '#AskForNullification::3:burning_camps', true, {}})
      local groupRequest = {'nullification', 'nullification', '#AskForNullification::3:burning_camps', true, {}}
      originalEffect.tos = {ally, me}
      local groupNull = ask('AskForUseCard', groupRequest)
      originalEffect.tos = {me, ally}
      local lastSeatNull = ask('AskForUseCard', groupRequest)
      local counterRequest = {'nullification', 'nullification', '#AskForNullificationWithoutTo:1::nullification', true, {}}
      activeEffect = firstCounter
      local leavesFriendlyCounter = ask('AskForUseCard', counterRequest)
      activeEffect = secondCounter
      local recountersHarm = ask('AskForUseCard', counterRequest)
      ally.hp = 2
      originalEffect.card = Fk:getCardById(cardId('god_salvation'))
      activeEffect = originalEffect
      local leavesHealing = ask('AskForUseCard', groupRequest)
      activeEffect = firstCounter
      local restoresHealing = ask('AskForUseCard', counterRequest)
      ally.hp = 3
      room.logic.getCurrentEvent = nil
      local jadeSeal = cardId('jade_seal')
      put(me, Player.Hand, {})
      local takesFirstDodge = ask('AskForAG', {{jadeSeal, normalJink}, false, 'amazing_grace_skill'})
      put(me, Player.Hand, {robJink})
      local takesUpgrade = ask('AskForAG', {{jadeSeal, normalJink}, false, 'amazing_grace_skill'})

      local choices = {{'sa__drowning_damage:2', 'sa__drowning_throw'}, {}, 'sa__drowning', ''}
      me.hp = 1
      local preserveHp = ask('AskForChoice', choices)
      me.hp = 3
      put(me, Player.Equip, {cardId('vine'), cardId('axe'), cardId('chitu')})
      local preserveGear = ask('AskForChoice', choices)
      local function remainingCardDecisions()
        local checks = {}
        put(me, Player.Equip, {})
        local indulgence, supply = cardId('indulgence'), cardId('supply_shortage')
        local dismantlement, vine = cardId('dismantlement'), cardId('vine')
        allyIsEnemy = true
        put(enemy, Player.Hand, {})
        put(ally, Player.Hand, {cardId('peach'), cardId('duel'), cardId('analeptic')})
        local skipPlay = play('indulgence')
        local skipDraw = play('supply_shortage')
        checks.delayedTricksChooseByVisiblePressure = type(skipPlay) == 'table' and skipPlay.targets[1] == ally.id
          and type(skipDraw) == 'table' and skipDraw.targets[1] == enemy.id
        allyIsEnemy = false

        local nioh, seal = cardId('nioh_shield'), cardId('jade_seal')
        enemy.player_skills = {Fk.skills['#nioh_shield_skill']}
        put(enemy, Player.Equip, {nioh, seal})
        put(me, Player.Hand, {black, dismantlement})
        local opensAttack = ask('PlayCard', {})
        local picksBlocker = ask('AskForCardChosen', {enemy, 'ej', '', 'dismantlement_skill'})
        put(enemy, Player.Equip, {seal})
        enemy.player_skills = {}
        put(me, Player.Hand, {black})
        local followsAttack = ask('PlayCard', {})
        checks.removesBlockingArmorBeforeSlash = type(opensAttack) == 'table' and opensAttack.card == dismantlement
          and picksBlocker == nioh and type(followsAttack) == 'table' and followsAttack.card == black
          and followsAttack.targets[1] == enemy.id

        put(ally, Player.Equip, {vine})
        put(ally, Player.Judge, {indulgence})
        put(enemy, Player.Judge, {supply})
        local move = ask('AskForMoveCardInBoard',
          {playerIds = {ally.id, enemy.id}, cards = {vine, supply, indulgence}, cardsPosition = {0, 1, 0}})
        checks.movesHarmfulJudgeFromAllyToEnemy = type(move) == 'table' and move.cardId == indulgence and move.pos == 0
        do
          local effect = {card = Fk:getCardById(indulgence), to = ally}
          room.logic.getCurrentEvent = function()
            return {event = GameEvent.CardEffect, findParent = GameEvent.findParent, data = effect}
          end
          put(me, Player.Hand, {normalNull})
          local allyJudge = ask('AskForUseCard', {'nullification', 'nullification',
            '#AskForNullification::3:indulgence', true, {}})
          effect.to, effect.card = enemy, Fk:getCardById(supply)
          local enemyJudge = ask('AskForUseCard', {'nullification', 'nullification',
            '#AskForNullification::2:supply_shortage', true, {}})
          checks.nullifiesPendingJudgementOnAlly = type(allyJudge) == 'table' and allyJudge.card == normalNull
            and enemyJudge == '__cancel'
          room.logic.getCurrentEvent = nil
        end
        put(ally, Player.Equip, {})
        put(ally, Player.Judge, {})
        put(enemy, Player.Judge, {})
        put(enemy, Player.Equip, {})

        local legal, sealed = cardId('dunjia_book'), cardId('amiantus_robe')
        me.sealedSlots = {Player.ArmorSlot}
        local gear = ask('AskForCardChosen', {me, {card_data = {{'unworthy_continuation_skill', {sealed, legal}}}},
          '#unworthy_continuation-ask', 'unworthy_continuation_skill'})
        checks.publicEquipOfferRespectsLockedSlot = gear == legal
        me.sealedSlots = {}
        enemy.sealedSlots = {Player.ArmorSlot}
        local givesEnemyNoUpgrade = ask('AskForCardChosen', {me,
          {card_data = {{'reveal_intention_skill', {legal, sealed}}}}, '#reveal_intention-ask::' .. enemy.id,
          'reveal_intention_skill'})
        enemy.sealedSlots = {}
        room.discard_pile = {legal}
        local offersEffect = {card = Fk:getCardById(cardId('unworthy_continuation')), from = enemy}
        checks.equipmentTricksUsePublicDiscard = givesEnemyNoUpgrade == sealed
          and ai:estimatePublicCardEffect(offersEffect, ally) > 0
          and ai:estimatePublicCardEffect(offersEffect, enemy) < 0
        room.discard_pile = {}

        local syntheticJink = Fk:cloneCard('jink', Card.Spade, 2)
        syntheticJink.id = -2001
        Fk.printed_cards[syntheticJink.id] = syntheticJink
        local blackJink = syntheticJink.id
        me.player_skills = {Fk.skills.qingguo}
        put(me, Player.Hand, {blackJink})
        local overlap = multiDodge(1, 2)
        put(me, Player.Hand, {blackJink, black})
        local separate = multiDodge(1, 2)
        checks.countsPhysicalAndConvertedCardOnce = overlap == '__cancel'
          and type(separate) == 'table' and separate.card == blackJink

        do
          me.player_skills = {Fk.skills['spear_skill&']}
          put(me, Player.Equip, {cardId('spear')})
          local peach, duel, drought, wine = cardId('peach'), cardId('duel'), supply, cardId('analeptic')
          put(me, Player.Hand, {peach, duel, drought})
          local short = multiResponse('slash', 1, 2)
          put(me, Player.Hand, {peach, duel, drought, wine})
          local first = multiResponse('slash', 1, 2)
          local second
          if type(first) == 'table' then
            put(me, Player.Hand, table.filter(me:getCardIds('h'), function(id)
              return not table.contains(first.card.subcards, id)
            end))
            second = multiResponse('slash', 2, 2)
          end
          checks.spearNeedsTwoSeparatePairs = short == '__cancel' and type(first) == 'table'
            and first.card.skill == 'spear_skill&' and #first.card.subcards == 2 and type(second) == 'table'
            and second.card.skill == 'spear_skill&' and #second.card.subcards == 2
          put(me, Player.Equip, {})
          me.player_skills = {Fk.skills.qingguo}
        end

        local makeStrategy = ai.findStrategyOfSkill
        function ai:findStrategyOfSkill(strategyType, name)
          if strategyType == Fk.Ltk.AI.ActiveStrategy and name == 'qingguo' then
            return {makeReply = function()
              return {card = {skill = 'qingguo', subcards = {red}}, targets = {}}, 100
            end}
          end
          return makeStrategy(self, strategyType, name)
        end
        put(me, Player.Hand, {black, red})
        local rejectsInvalidStrategy = ask('AskForResponseCard', {'jink', 'jink', '', true, {}})
        ai.findStrategyOfSkill = nil
        checks.replaysInvalidStrategyBeforeFallback = type(rejectsInvalidStrategy) == 'table'
          and rejectsInvalidStrategy.card.skill == 'qingguo' and rejectsInvalidStrategy.card.subcards[1] == black

        local discardArgs = {num = 1, min_num = 1, include_equip = false, pattern = '.'}
        discardArgs.skillName = '#double_swords_skill'
        put(me, Player.Hand, {normalJink})
        local preservesDodge = ask('AskForUseActiveSkill',
          {'discard_skill', '#double_swords-invoke:' .. enemy.id, true, discardArgs})
        put(me, Player.Hand, {supply, normalJink})
        local deniesDraw = ask('AskForUseActiveSkill',
          {'discard_skill', '#double_swords-invoke:' .. enemy.id, true, discardArgs})
        checks.doubleSwordsDiscardsOnlyExpendableCard = preservesDodge == '__cancel'
          and type(deniesDraw) == 'table' and deniesDraw.card.subcards[1] == supply

        do
          local lion = cardId('silver_lion')
          put(me, Player.Equip, {lion, seal})
          put(me, Player.Hand, {supply, cardId('peach')})
          me.hp = 2
          local awaitCost = ask('AskForUseActiveSkill', {'discard_skill', '', false, {
            num = 2, min_num = 2, include_equip = true, pattern = '.', skillName = 'await_exhausted_skill',
          }})
          checks.mandatoryDiscardUsesEquipmentValue = type(awaitCost) == 'table'
            and table.contains(awaitCost.card.subcards, lion) and table.contains(awaitCost.card.subcards, supply)
          put(me, Player.Equip, {})
          put(me, Player.Hand, {supply, normalJink})
          me.hp = 3
        end

        discardArgs.skillName = '#yan_blood_armor_skill'
        local paysArmor = ask('AskForUseActiveSkill',
          {'discard_skill', '#yan_blood_armor-discard', false, discardArgs})
        me.player_skills = {}
        enemy.player_skills = {Fk.skills['#yan_blood_armor_skill']}
        put(enemy, Player.Equip, {cardId('yan_blood_armor')})
        put(enemy, Player.Hand, {cardId('peach')})
        local protectsWithHand = not play('slash')
        put(enemy, Player.Hand, {})
        local exposesWithoutHand = play('slash')
        checks.yanBloodArmorUsesCompulsoryCost = type(paysArmor) == 'table' and paysArmor.card.subcards[1] == supply
          and protectsWithHand and type(exposesWithoutHand) == 'table'

        do
          put(enemy, Player.Equip, {seal})
          enemy.player_skills = {Fk.skills.hs__qianxun}
          local declinesSnatch, declinesIndulgence = not play('snatch'), not play('indulgence')
          allyIsEnemy = true
          local alternative = play('indulgence')
          allyIsEnemy = false
          enemy.player_skills = {Fk.skills.hs__weimu}
          local blackDuel = cardId('duel', Card.Black)
          local redDuel = cardId('duel', Card.Red)
          put(me, Player.Hand, {blackDuel})
          local avoidsBlackTrick = ask('PlayCard', {})
          put(me, Player.Hand, {redDuel})
          local permitsRedTrick = ask('PlayCard', {})
          enemy.isFakeSkill = function(_, name) return name == 'hs__weimu' end
          put(me, Player.Hand, {blackDuel})
          local hidesWeimu = ask('PlayCard', {})
          enemy.isFakeSkill = nil
          checks.respectsPublicTrickProtections = declinesSnatch and declinesIndulgence
            and type(alternative) == 'table' and alternative.targets[1] == ally.id
            and avoidsBlackTrick == '__cancel' and type(permitsRedTrick) == 'table'
            and permitsRedTrick.card == redDuel and type(hidesWeimu) == 'table'
        end
        do
          put(me, Player.Hand, {supply, normalJink})
          local robe = {'discard_skill', '#amiantus_robe-invoke::' .. enemy.id, true, {
            num = 1, min_num = 1, include_equip = false, pattern = '.', skillName = '#amiantus_robe_skill',
          }}
          enemy.player_skills = {Fk.skills['#peace_spell_skill']}
          put(enemy, Player.Equip, {cardId('peace_spell')})
          local declinesWhenFireBlocked = ask('AskForUseActiveSkill', robe)
          enemy.player_skills = {}
          put(enemy, Player.Equip, {})
          local paysForFire = ask('AskForUseActiveSkill', robe)
          checks.robePaysOnlyForEffectiveRetaliation = declinesWhenFireBlocked == '__cancel'
            and type(paysForFire) == 'table' and paysForFire.card.subcards[1] == supply

          local triblade = ask('AskForUseActiveSkill', {'ex__choose_skill', '#triblade-invoke::3', true, {
            targets = {ally.id, enemy.id}, max_t_num = 1, min_t_num = 1, max_c_num = 1, min_c_num = 1,
            pattern = tostring(Exppattern{id = {supply, normalJink}}), skillName = '#triblade_skill',
          }})
          checks.tribladeChoosesAnEnemyAndAnExpendableCard = type(triblade) == 'table'
            and triblade.card.subcards[1] == supply and triblade.targets[1] == enemy.id

          local scoutEnemy = ask('AskForSkillInvoke', {'#blood_seal_skill', '#blood_seal-invoke:' .. enemy.id})
          local scoutAlly = ask('AskForSkillInvoke', {'#blood_seal_skill', '#blood_seal-invoke:' .. ally.id})
          checks.bloodSealScoutsEnemy = scoutEnemy == '1' and scoutAlly == '__cancel'

          ally.hp = 1
          put(ally, Player.Hand, {})
          local function offerOx()
            return ask('AskForUseActiveSkill', {'choose_players_skill', '#wooden_ox-move', true, {
              targets = {enemy.id, ally.id}, num = 1, min_num = 1, pattern = '', skillName = 'wooden_ox_skill',
            }})
          end
          local transfersOx = offerOx()
          me.hp = 2
          local retainsOx = offerOx()
          checks.tradesOxOnlyToHelpAlly = type(transfersOx) == 'table' and transfersOx.targets[1] == ally.id
            and retainsOx == '__cancel'
        end
        do
          local find = ai.findStrategyOfSkill
          function ai:findStrategyOfSkill(strategyType, name)
            if strategyType == Fk.Ltk.AI.ActiveStrategy and name == 'choose_cards_skill' then
              return {makeReply = function() return {card = {subcards = {supply}}, targets = {}}, 1 end}
            end
            return find(self, strategyType, name)
          end
          local args = {'choose_cards_skill', '', false, {num = 1, min_num = 1, pattern = '.'}}
          local rawReply = ask('AskForUseActiveSkill', args)
          ai.findStrategyOfSkill = nil
          checks.rawChooserKeepsActiveSkill = type(rawReply) == 'table' and rawReply.card.subcards[1] == supply
        end
        return checks
      end
      local remaining = remainingCardDecisions()
      return {
        remainingDelayedTricks = remaining.delayedTricksChooseByVisiblePressure,
        remainingArmorAndSlash = remaining.removesBlockingArmorBeforeSlash,
        remainingBoardTransfer = remaining.movesHarmfulJudgeFromAllyToEnemy,
        remainingDelayedNullification = remaining.nullifiesPendingJudgementOnAlly,
        remainingLegalGearOffer = remaining.publicEquipOfferRespectsLockedSlot,
        remainingEquipTrickBenefits = remaining.equipmentTricksUsePublicDiscard,
        remainingDisjointResponse = remaining.countsPhysicalAndConvertedCardOnce,
        remainingSpearPairs = remaining.spearNeedsTwoSeparatePairs,
        remainingInvalidStrategyFallback = remaining.replaysInvalidStrategyBeforeFallback,
        remainingDoubleSwords = remaining.doubleSwordsDiscardsOnlyExpendableCard,
        remainingAwaitExhausted = remaining.mandatoryDiscardUsesEquipmentValue,
        remainingYanBloodArmor = remaining.yanBloodArmorUsesCompulsoryCost,
        remainingVisibleTrickProtections = remaining.respectsPublicTrickProtections,
        remainingAmiantusRobe = remaining.robePaysOnlyForEffectiveRetaliation,
        remainingTriblade = remaining.tribladeChoosesAnEnemyAndAnExpendableCard,
        remainingBloodSeal = remaining.bloodSealScoutsEnemy,
        remainingWoodenOx = remaining.tradesOxOnlyToHelpAlly,
        remainingRawChooser = remaining.rawChooserKeepsActiveSkill,
        convertedResponse = type(response) == 'table' and response.card.skill == 'qingguo'
          and response.card.subcards[1] == black and #response.card.subcards == 1,
        convertedUse = type(defense) == 'table' and defense.card.skill == 'qingguo'
          and defense.card.subcards[1] == black and #defense.card.subcards == 1,
        wrongColorDeclined = noMaterial == '__cancel',
        interactiveResponse = type(freeJink) == 'table' and freeJink.card.skill == 'weijing'
          and freeJink.interaction_data == 'jink' and #freeJink.card.subcards == 0,
        convertedDuringPlay = type(convertedTrick) == 'table' and convertedTrick.card.skill == 'guose'
          and convertedTrick.card.subcards[1] == convertedMaterial and convertedTrick.targets[1] == enemy.id,
        virtualWithMaterials = type(forcedSlash) == 'table' and forcedSlash.card.skill == 'virtual_viewas'
          and forcedSlash.card.subcards[1] == black and forcedSlash.targets[1] == enemy.id,
        virtualChoice = type(offeredHeal) == 'table' and offeredHeal.card.skill == 'virtual_viewas'
          and offeredHeal.interaction_data == 'peach' and #offeredHeal.card.subcards == 0,
        enemySelected = type(attack) == 'table' and attack.card == drowning and attack.targets[1] == enemy.id,
        allyOnlyDeclined = decline == '__cancel',
        burnsEnemyFormation = type(burning) == 'table',
        burnsAdjacentEnemyEvenWithoutFormation = burnsUnformedEnemy,
        imperialOrdersHiddenSeat = type(imperial) == 'table',
        chainsEnemyKingdom = type(fight) == 'table' and fight.targets[1] == enemy.id,
        buysExtraTurn = type(emperor) == 'table' and not emperorWithoutSpare,
        paysExtraTurn = type(extraTurnCost) == 'table' and #extraTurnCost.card.subcards == 1,
        protectsAllyFromFollowup = type(usefulLure) == 'table' and usefulLure.targets[1] == ally.id and not worthlessLure,
        feastBalancesRecovery = not fullHpFeast and type(woundedFeast) == 'table'
          and #woundedFeast.targets == 1 and woundedFeast.targets[1] == enemy.id,
        giftReachesBasicCardThreshold = type(gift) == 'table' and gift.card.skill == 'ex__rende'
          and #gift.card.subcards == 2 and gift.targets[1] == ally.id,
        strikeUsesHighestHpEnemy = type(strike) == 'table' and strike.card.skill == 'ld__sanyao'
          and #strike.card.subcards == 1 and strike.targets[1] == enemy.id,
        invokeDependsOnRecipient = invokeAgainstEnemy == '1' and skipAgainstAlly == '__cancel',
        grantedSkillInvokes = grantInvoke == '1',
        tradesLionToHeal = type(removesLionToHeal) == 'table',
        valuesTreasureAndStoredCards = keepsSeal and keepsCarriage,
        choosesCorrectEquipmentSlot = equipmentChoice == replacementChoices[2],
        recastsRatherThanChangingFaction = type(recycledPartWays) == 'table'
          and recycledPartWays.special_skill == 'recast',
        selectsHiddenHandWithoutFace = blind == -1 and illegalBlind == '__cancel',
        armorSpentOnlyForLethalDamage = lethal == '1' and nonlethal == '__cancel',
        dragonPhoenixUsesFaction = dragonEnemy == '1' and dragonAlly == '__cancel',
        paysAxeToFinishEnemy = type(paysAxe) == 'table' and #paysAxe.card.subcards == 2
          and declinesAxe == '__cancel',
        respectsArmorWhenChoosingSlash = avoidsVine and type(burnsVine) == 'table'
          and type(bypassesVine) == 'table',
        cupCombinesWineAndSlash = type(cup) == 'table' and cup.card.skill == 'turban_shell_cup_skill&'
          and type(slashAfterCup) == 'table' and slashAfterCup.card == black and noSlashForCup == '__cancel',
        reservesFireAttackWithoutFuel = noFireAttackFuel,
        choosesScopeOfFactionNullification = coversFaction == hegChoices[2] and coversOne == hegChoices[1],
        prioritizesWineForSelfRescue = type(selfRescue) == 'table' and selfRescue.card == wine
          and type(wineOnly) == 'table' and wineOnly.card == wine,
        healsAllyAndDeclinesEnemy = type(friendRescue) == 'table' and friendRescue.card == peach
          and enemyRescue == '__cancel',
        dodgeChoiceAccountsForTreasure = type(rewardedJink) == 'table' and rewardedJink.card == robJink
          and type(plainJink) == 'table' and plainJink.card == normalJink
          and type(barrageJink) == 'table' and barrageJink.card == normalJink,
        duelReservesElementalSlash = type(duelSlash) == 'table' and duelSlash.card == normalSlash,
        collateralRespectsTargets = type(collateralEnemy) == 'table' and collateralEnemy.card == fireSlash
          and collateralEnemy.targets[1] == enemy.id and collateralAlly == '__cancel',
        niohShieldDistinguishesSlashColor = avoidsBlackSlash == '__cancel' and avoidsBlackThunderSlash == '__cancel' and
          type(prefersRedSlash) == 'table' and prefersRedSlash.card == red and
          type(blackIgnoresShield) == 'table' and blackIgnoresShield.card == black,
        xiangleRequiresSpareBasic = cantPayXiangle == '__cancel',
        xianglePlansPaymentBeforeSlash = type(plansToPayXiangle) == 'table' and plansToPayXiangle.card == black,
        xianglePreservesOnlyPeach = type(preservesOnlyPeach) ~= 'table' or preservesOnlyPeach.card ~= black,
        xiangleAvoidsCostlyTarget = type(avoidsCostlyTarget) == 'table' and avoidsCostlyTarget.targets[1] == ally.id,
        xiangleIgnoresConcealedSkill = type(ignoresConcealedSkill) == 'table',
        xianglePaysOnlyWhenWorthIt = paidWithWine == wine and not wineNullified and
          not keptPeach and peachNullified and not noBasic and noBasicNullified and
          not avoidedUselessCost and blockedNullified,
        qinggangBypassesShieldButNotXiangle = paidPastShield == wine and not nullifiedPastShield and
          not noWaivedPayment and nullifiedWithoutPayment,
        respectsEmptyKongcheng = noSlashIntoKongcheng and noFireSlashIntoKongcheng and noDuelIntoKongcheng
          and noBorrowedSlashIntoKongcheng and swordDoesNotBypass,
        choosesOtherTargetOrCardAgainstKongcheng = type(alternativeSlash) == 'table' and
          alternativeSlash.targets[1] == ally.id and type(canDismantle) == 'table' and canDismantle.targets[1] == enemy.id,
        rechecksKongchengAfterHandChanges = type(reenabledSlash) == 'table' and
          type(reenabledDuel) == 'table' and type(doesNotReadHiddenSkill) == 'table',
        conservesIncompleteDodgeSet = insufficientDodges == '__cancel' and insufficientAtSecond == '__cancel'
          and type(lastDodge) == 'table' and lastDodge.card == normalJink and restrictedFirstDodge == '__cancel'
          and type(restrictedLastDodge) == 'table' and restrictedLastDodge.card == normalJink,
        multiDodgePlansResourceAlternatives = type(firstOfTwoDodges) == 'table' and firstOfTwoDodges.card == normalJink
          and type(rewardDespiteIncompleteSet) == 'table' and rewardDespiteIncompleteSet.card == robJink
          and type(physicalBeforeConversion) == 'table' and physicalBeforeConversion.card == normalJink
          and type(conversionCompletesSet) == 'table' and conversionCompletesSet.card.skill == 'qingguo',
        multiResponseConservesInsufficientCards = insufficientSlashes == '__cancel'
          and insufficientBarrageDodges == '__cancel' and type(lastSlash) == 'table' and lastSlash.card == black
          and type(enoughSlashes) == 'table' and enoughSlashes.card == black,
        elementalChoiceRespectsChainAndArmor = avoidsFriendlyChain and type(firesAtUnchainedEnemy) == 'table'
          and type(firesWithAllyProtected) == 'table' and singlePropagation and armorOrderStable,
        recastsIdleIronChain = type(recastsIdleChain) == 'table' and recastsIdleChain.special_skill == 'recast',
        unchainsAllyOnly = type(unchainsAlly) == 'table' and unchainsAlly.targets[1] == ally.id and #unchainsAlly.targets == 1,
        setsUpElementalAttacksOnEnemies = type(preparesFire) == 'table' and #preparesFire.targets == 2
          and type(preparesThunder) == 'table' and #preparesThunder.targets == 2 and staysUnchained,
        followsOrSkipsSetup = type(followsWithFire) == 'table' and type(attacksWithoutSetup) == 'table'
          and attacksWithoutSetup.card == fireSlash,
        nullificationFollowsEffectChain = type(directNull) == 'table' and directNull.card == normalNull
          and leavesFriendlyCounter == '__cancel' and type(recountersHarm) == 'table' and recountersHarm.card == normalNull,
        preservesHelpfulTricks = leavesHealing == '__cancel' and type(restoresHealing) == 'table'
          and restoresHealing.card == normalNull,
        factionNullificationNeedsPendingTargets = type(groupNull) == 'table'
          and groupNull.card == cardId('heg__nullification')
          and type(lastSeatNull) == 'table' and lastSeatNull.card == normalNull,
        draftAccountsForMissingDefense = takesFirstDodge == normalJink and takesUpgrade == jadeSeal,
        lowHpDiscards = preserveHp == 'sa__drowning_throw',
        equippedTakesDamage = preserveGear == 'sa__drowning_damage:2',
      }
    `);
    for (const [name, value] of Object.entries(results)) assert.equal(value, true, name);
  } finally {
    runtime.close();
  }
});

test('SmartAI response guard handles malformed prompts, invalid replies, and metrics', async () => {
  const logs: string[] = [];
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: {
      send() {},
      ui() {},
      setup() {},
      log: (level, message) => {
        if (level === 'warn' || level === 'error') logs.push(message);
      },
    },
  });

  await runtime.start();
  try {
    const result = runtime.eval<{
      valid: number | string;
      contextual_valid: number | string;
      valid_metric: { skill: string; reason: string; detail: string };
      rejected_active: string;
      rejected_metric: { skill: string; reason: string; detail: string };
      play_metric_reply: { card: number; targets: number[] };
      play_metric: { skill: string; reason: string; detail: string };
      malformed: string;
      invalid: string;
      choice: string;
      missing: string;
      missing_choice: string;
      exception: string;
      metrics: {
        total: number;
        processing_ms: number;
        fallback_reasons: Record<string, number>;
        by_command: Record<string, { total: number; fallback: number }>;
      };
      request_reply: string;
      request_reason: string;
      defense: { card: number; targets: number[] };
      response: { card: number; targets: number[] };
      defense_target_count: number;
      response_target_count: number;
      active: { card: { skill: string; subcards: number[] }; targets: number[] };
      play: { card: number; targets: number[] };
      invalid_target: string;
      trust_response: { card: number; targets: number[] };
      trust_malformed: string;
      multi_choices: string[];
      strategic_choice: string[];
      invalid_strategy_choice: string[];
      optional_choices: string[];
      ag_card: number;
      board_move: { cardId: number; pos: number };
      duplicate_choices: string;
      sparse_choices: string;
      illegal_cancel: string;
      allowed_cancel: string[];
      invalid_ag: string;
      invalid_board_move: string;
      disabled_cards: string;
      duplicate_cards: string;
      valid_cards: { cards: number[]; choice: string };
      filtered_cards: string;
      no_enabled_cards: string;
    }>(`${setupScript()}
      ai.command = 'AskForCardChosen'
      ai.data = { target, 'h', '#AskForChooseCard:18::skill_x' }
      local valid = ai:makeReply()

      -- The room adapter preserves skill_name separately so a valid custom
      -- display prompt does not have to be parsed as a strategy identifier.
      ai.command = 'AskForCardChosen'
      ai.data = { target, 'h', '#custom-card-prompt', 'skill_x' }
      local contextual_valid = ai:makeReply()

      ai.command = 'AskForCardChosen'
      ai.data = { target, 'h', '#AskForChooseCard:18' }
      local malformed = ai:makeReply()

      strategy.makeReply = function(_, _) return 999 end
      ai.command = 'AskForCardChosen'
      ai.data = { target, 'h', '#AskForChooseCard:18::skill_x' }
      local invalid = ai:makeReply()

      strategy.makeReply = function(_, _) return 'not-an-option' end
      ai.command = 'AskForChoice'
      ai.data = { {'ok', 'cancel'}, {'ok', 'cancel'}, 'skill_x', 'prompt' }
      local choice = ai:makeReply()

      ai.command = 'AskForSkillInvoke'
      ai.data = nil
      local missing = ai:makeReply()

      ai.command = 'AskForChoice'
      ai.data = nil
      local missing_choice = ai:makeReply()

      function ai:handleRegressionBoom()
        error('secret payload must not enter the AI log')
      end
      ai.command = 'RegressionBoom'
      ai.data = {}
      local exception = ai:makeReply()

      local request_player = {
        class = true,
        id = 17,
        room = RoomInstance,
        serverplayer = { getState = function() return -999 end },
        ai = {
          makeReply = function() error('request exception') end,
          recordExternalFallback = function(_, _, reason) RoomInstance:setTag('__request_reason', reason) end,
        },
      }
      local request = Request:new(request_player, 'AskForSkillInvoke')
      request.data[17] = { 'skill_x', 'prompt' }
      local request_reply = request:_checkReply(request_player, true)

      -- Exercise the four dashboard-shaped response families with a minimal
      -- handler whose feasible() method is authoritative.  The cards/targets
      -- are still checked by Base.AI and AI:validateReply before returning.
      local valid_skill_name = next(Fk.skills)
      local valid_card_id
      for id in pairs(Fk.cards) do
        if type(id) == 'number' then
          valid_card_id = id
          break
        end
      end
      if not valid_card_id then valid_card_id = 101 end
      local getCardById = Fk.getCardById
      Fk.getCardById = function(_, id)
        if id == valid_card_id then return { id = id } end
        return getCardById(Fk, id)
      end
      local FakeHandler = {}
      function FakeHandler:new(_, data)
        return {
          skill_name = type(data) == 'table' and data[1] or nil,
          reject = type(data) == 'table' and data[1] == 'reject_active',
          setup = function() end,
          isInstanceOf = function(_, class) return class == FakeHandler end,
          feasible = function(self) return not self.reject end,
        }
      end
      RoomInstance.request_handlers.AskForUseCard = FakeHandler
      RoomInstance.request_handlers.AskForResponseCard = FakeHandler
      RoomInstance.request_handlers.AskForUseActiveSkill = FakeHandler
      RoomInstance.request_handlers.PlayCard = FakeHandler
      ai.getEnabledCards = function() return { valid_card_id } end
      ai.selectCard = function() end
      ai.doOKButton = function() return { card = valid_card_id, targets = {} } end
      ai.currentSkill = function() return nil end
      ai.findStrategyOfSkill = function(_, _, skill_name)
        if skill_name == 'skill_x' then return strategy end
        if skill_name == 'fake_active' then
          return { makeReply = function() return {
            card = { skill = valid_skill_name, subcards = {} }, targets = { 18 },
          } end }
        end
        if skill_name == 'reject_active' then
          return { makeReply = function() return {
            card = { skill = valid_skill_name, subcards = {} }, targets = { 18 },
          } end }
        end
        if skill_name == 'play_metric_skill' then
          return {
            skill_name = skill_name,
            use_priority = 1,
            makeReply = function() return { card = valid_card_id, targets = { 18 } }, 1 end,
          }
        end
      end

      ai.command = 'AskForUseCard'
      ai.data = { nil, 'jink', 'prompt', true, {}, {} }
      local defense = ai:makeReply()
      ai.command = 'AskForResponseCard'
      ai.data = { nil, 'jink', 'prompt', true, {}, {} }
      local response = ai:makeReply()
      ai.command = 'AskForUseActiveSkill'
      ai.data = { 'fake_active', 'prompt', true, {} }
      local active = ai:makeReply()
      local valid_metric = {
        skill = ai._ai_last_metric_skill,
        reason = ai._ai_last_metric_reason,
        detail = ai._ai_last_metric_detail,
      }
      ai.command = 'AskForUseActiveSkill'
      ai.data = { 'reject_active', 'prompt', true, {} }
      local rejected_active = ai:makeReply()
      local rejected_metric = {
        skill = ai._ai_last_metric_skill,
        reason = ai._ai_last_metric_reason,
        detail = ai._ai_last_metric_detail,
      }
      local savedGetEnabledSkills = ai.getEnabledSkills
      local savedGetEnabledCards = ai.getEnabledCards
      local savedSelectSkill = ai.selectSkill
      local savedUnSelectAll = ai.unSelectAll
      ai.getEnabledSkills = function() return { 'play_metric_skill' } end
      ai.getEnabledCards = function() return {} end
      ai.selectSkill = function() end
      ai.unSelectAll = function() end
      ai.command = 'PlayCard'
      ai.data = nil
      local play_metric_reply = ai:makeReply()
      local play_metric = {
        skill = ai._ai_last_metric_skill,
        reason = ai._ai_last_metric_reason,
        detail = ai._ai_last_metric_detail,
      }
      ai.getEnabledSkills = savedGetEnabledSkills
      ai.getEnabledCards = savedGetEnabledCards
      ai.selectSkill = savedSelectSkill
      ai.unSelectAll = savedUnSelectAll
      ai.handlePlayCard = function() return { card = valid_card_id, targets = { 18 } } end
      ai.command = 'PlayCard'
      ai.data = nil
      local play = ai:makeReply()
      ai.handlePlayCard = function() return { card = valid_card_id, targets = { 999 } } end
      local invalid_target = ai:makeReply()

      -- Keep the simpler TrustAI path covered as well: opponent/possessed BOT
      -- responses share the base validator but do not use SmartAI strategies.
      local trust = TrustAI:new(player)
      trust.room = RoomInstance
      trust.getEnabledCards = function() return { valid_card_id } end
      trust.selectCard = function() end
      trust.doOKButton = function() return { card = valid_card_id, targets = {} } end
      trust.command = 'AskForResponseCard'
      trust.data = { nil, 'jink', 'prompt', true, {}, {} }
      local trust_response = trust:makeReply()
      trust.command = 'AskForUseCard'
      trust.data = { nil, 'nullification', nil }
      local trust_malformed = trust:makeReply()

      local function ask(command, data)
        ai.command, ai.data = command, data
        return ai:makeReply()
      end
      local choice_data = { {'left', 'right', 'third'}, {'left', 'right', 'third'},
        {2, 2}, false, '', '', false, false }
      local multi_choices = ask('AskForChoices', choice_data)
      strategy.makeReply = function() return 'right' end
      local single_data = { {'left', 'right'}, {'left', 'right'},
        {1, 1}, false, 'skill_x', '', false, true }
      local strategic_choice = ask('AskForChoices', single_data)
      strategy.makeReply = function() return 'out-of-request' end
      local invalid_strategy_choice = ask('AskForOptions', single_data)
      local optional_choices = ask('AskForChoices', {
        {'left'}, {'left'}, {0, 1}, true, '', '', false, false
      })

      ai.getCardValue = function(_, id) return id == 102 and 10 or 1 end
      local ag_card = ask('AskForAG', { {101, 102}, false, 'amazing_grace' })
      local board_data = {
        cards = {101, 102}, cardsPosition = {1, 0}, playerIds = {17, 18}
      }
      local board_move = ask('AskForMoveCardInBoard', board_data)

      ai.handleAskForChoices = function() return {'left', 'left'} end
      local duplicate_choices = ask('AskForChoices', choice_data)
      ai.handleAskForChoices = function() return {[1] = 'left', [3] = 'right'} end
      local sparse_choices = ask('AskForChoices', choice_data)
      ai.handleAskForChoices = nil

      ai.handleAskForOptions = function() return {'Cancel'} end
      local illegal_cancel = ask('AskForOptions', single_data)
      local allowed_cancel = ask('AskForOptions', {
        {'left'}, {'left'}, {1, 1}, true, '', '', true
      })
      ai.handleAskForOptions = nil

      ai.handleAskForAG = function() return 999 end
      local invalid_ag = ask('AskForAG', { {101, 102}, false, 'amazing_grace' })
      ai.handleAskForAG = nil
      ai.handleAskForMoveCardInBoard = function() return {cardId = 101, pos = 0} end
      local invalid_board_move = ask('AskForMoveCardInBoard', board_data)
      ai.handleAskForMoveCardInBoard = nil

      local cards_data = {
        cards = {101, 102}, disabled = {102}, choices = {'OK'},
        cancel_choices = {}, min = 1, max = 2,
      }
      ai.handleAskForCardsAndChoice = function()
        return {cards = {102}, choice = 'OK'}
      end
      local disabled_cards = ask('AskForCardsAndChoice', cards_data)
      ai.handleAskForCardsAndChoice = function()
        return {cards = {101, 101}, choice = 'OK'}
      end
      local duplicate_cards = ask('AskForCardsAndChoice', cards_data)
      ai.handleAskForCardsAndChoice = nil
      local valid_cards = ask('AskForCardsAndChoice', cards_data)
      cards_data.filter_skel = 'skill_specific_filter'
      local filtered_cards = ask('AskForCardsAndChoice', cards_data)
      cards_data.filter_skel = nil
      cards_data.disabled = {101, 102}
      local no_enabled_cards = ask('AskForCardsAndChoice', cards_data)

      local metrics = ai:getResponseMetrics()
      return {
        valid = valid,
        contextual_valid = contextual_valid,
        valid_metric = valid_metric,
        rejected_active = rejected_active,
        rejected_metric = rejected_metric,
        play_metric_reply = play_metric_reply,
        play_metric = play_metric,
        malformed = malformed,
        invalid = invalid,
        choice = choice,
        missing = missing,
        missing_choice = missing_choice,
        exception = exception,
        metrics = metrics,
        request_reply = request_reply,
        request_reason = RoomInstance:getTag('__request_reason'),
        defense = defense,
        response = response,
        defense_target_count = type(defense) == 'table' and #defense.targets or -1,
        response_target_count = type(response) == 'table' and #response.targets or -1,
        active = active,
        play = play,
        invalid_target = invalid_target,
        trust_response = trust_response,
        trust_malformed = trust_malformed,
        multi_choices = multi_choices,
        strategic_choice = strategic_choice,
        invalid_strategy_choice = invalid_strategy_choice,
        optional_choices = optional_choices,
        ag_card = ag_card,
        board_move = board_move,
        duplicate_choices = duplicate_choices,
        sparse_choices = sparse_choices,
        illegal_cancel = illegal_cancel,
        allowed_cancel = allowed_cancel,
        invalid_ag = invalid_ag,
        invalid_board_move = invalid_board_move,
        disabled_cards = disabled_cards,
        duplicate_cards = duplicate_cards,
        valid_cards = valid_cards,
        filtered_cards = filtered_cards,
        no_enabled_cards = no_enabled_cards,
      }
    `);

    assert.equal(result.valid, 101, 'canonical choose-card prompt should reach the strategy');
    assert.equal(result.valid_metric.reason, 'accepted');
    assert.equal(result.valid_metric.detail, 'none');
    assert.notEqual(result.valid_metric.skill, 'unknown');
    assert.equal(result.rejected_active, '__cancel');
    assert.equal(result.rejected_metric.skill, 'reject_active');
    assert.equal(result.rejected_metric.reason, 'illegal_reply');
    assert.equal(result.rejected_metric.detail, 'feasibility_rejected');
    assert.equal(result.contextual_valid, 101, 'custom display prompts must use preserved skill metadata');
    assert.equal(typeof result.play_metric_reply.card, 'number');
    assert.deepEqual(result.play_metric_reply.targets, [18]);
    assert.equal(result.play_metric.skill, 'play_metric_skill');
    assert.equal(result.play_metric.reason, 'accepted');
    assert.equal(result.play_metric.detail, 'none');
    assert.equal(result.malformed, '__cancel', 'short prompt must cancel safely');
    assert.equal(result.invalid, '__cancel', 'card id outside the request data must be rejected');
    assert.equal(result.choice, 'ok', 'invalid choice strategy reply must use a legal fallback');
    assert.equal(result.missing, '__cancel', 'missing request data must not throw');
    assert.equal(result.missing_choice, '__cancel', 'missing choice data must not throw');
    assert.equal(result.exception, '__cancel', 'handler exceptions must become a safe cancel');
    assert.equal(result.request_reply, '__cancel', 'Request must not retain an AI exception as nil');
    assert.equal(result.request_reason, 'ai_exception');
    assert.equal(result.defense.card, result.response.card);
    assert.equal(result.defense_target_count, 0, JSON.stringify(result));
    assert.equal(result.response_target_count, 0, JSON.stringify(result));
    assert.equal(result.active.targets[0], 18, JSON.stringify(result));
    assert.equal(result.play.targets[0], 18, JSON.stringify(result));
    assert.equal(result.invalid_target, '__cancel', 'target outside the room must be rejected');
    assert.equal(typeof result.active.card.skill, 'string');
    assert.equal(result.trust_response.card, result.defense.card);
    assert.equal(result.trust_malformed, '__cancel', 'TrustAI must cancel malformed nullification prompts');
    assert.deepEqual(result.multi_choices, ['left', 'right']);
    assert.deepEqual(result.strategic_choice, ['right']);
    assert.deepEqual(result.invalid_strategy_choice, ['left']);
    assert.deepEqual(result.optional_choices, []);
    assert.equal(result.ag_card, 102, 'AG should select the card with best available value');
    assert.deepEqual(result.board_move, { cardId: 101, pos: 1 });
    assert.equal(result.duplicate_choices, '__cancel', 'repeated selections must be rejected');
    assert.equal(result.sparse_choices, '__cancel', 'sparse choice arrays must be rejected');
    assert.equal(result.illegal_cancel, '__cancel', 'Cancel is invalid for noncancelable options');
    assert.deepEqual(result.allowed_cancel, ['Cancel'], 'cancelable options may use native Cancel');
    assert.equal(result.invalid_ag, '__cancel', 'AG card outside native list must be rejected');
    assert.equal(result.invalid_board_move, '__cancel', 'card position must match native index');
    assert.equal(result.disabled_cards, '__cancel', 'disabled card must be rejected');
    assert.equal(result.duplicate_cards, '__cancel', 'duplicate selected cards must be rejected');
    assert.deepEqual(result.valid_cards, { cards: [101], choice: 'OK' });
    assert.equal(result.filtered_cards, '__cancel', 'custom skill filters require a native-aware strategy');
    assert.equal(result.no_enabled_cards, '__cancel', 'no enabled cards must not produce a forged selection');
    assert.ok(result.metrics.total >= 6);
    assert.ok(result.metrics.processing_ms >= 0);
    assert.ok((result.metrics.fallback_reasons.malformed_prompt ?? 0) >= 1);
    assert.ok((result.metrics.fallback_reasons.invalid_reply ?? 0) >= 1);
    assert.ok((result.metrics.fallback_reasons.malformed_data ?? 0) >= 1);
    assert.ok((result.metrics.fallback_reasons.handler_error ?? 0) >= 1);
    assert.ok(result.metrics.by_command.AskForCardChosen.total >= 3);
    assert.ok(logs.some((message) => message.includes(
      'fallback command=AskForCardChosen reason=malformed_prompt')),
    'malformed prompt fallbacks must retain a bounded reason in telemetry');
    assert.ok(logs.every((message) => !message.includes('secret payload')),
      'AI logs must not contain raw exception/request data');
  } finally {
    runtime.close();
  }
});

test('generic active chooser rejects empty cancelable replies and replays card-dependent targets', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });

  await runtime.start();
  try {
    const result = runtime.eval<{
      cancelableEmpty: boolean;
      cardDependentCards: number[];
      cardDependentTargets: number[];
    }>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')

      local active = Fk.skills.choose_players_skill:getSkeleton().ai_strategies[
        Fk.Ltk.AI.ActiveStrategy][1]
      local chooser = Fk.skills.choose_players_skill:getSkeleton().ai_strategies[
        Fk.Ltk.AI.ChoosePlayersStrategy][1]
      local enemy = { id = 2 }

      local function fake(data, cards)
        local selected_cards, selected_targets = {}, {}
        local ai = { data = data }
        function ai:findStrategyOfSkill(_, name)
          return name == 'choose_players_skill' and chooser or nil
        end
        function ai:getEnabledCards()
          local ret = {}
          for _, id in ipairs(cards) do
            local selected = false
            for _, chosen in ipairs(selected_cards) do
              if chosen == id then selected = true break end
            end
            if not selected then table.insert(ret, id) end
          end
          return ret
        end
        function ai:selectCard(id, selected)
          if selected then table.insert(selected_cards, id) end
        end
        function ai:getEnabledTargets()
          if data[4].pattern ~= '' and #selected_cards == 0 then return {} end
          if #selected_targets > 0 then return {} end
          return { enemy }
        end
        function ai:selectTarget(target, selected)
          if selected then table.insert(selected_targets, target.id) end
        end
        function ai:okButtonEnabled()
          local min_cards = data[4].pattern ~= '' and 1 or 0
          return #selected_cards >= min_cards and #selected_targets >= data[4].min_num
        end
        function ai:unSelectAll()
          selected_cards, selected_targets = {}, {}
        end
        return ai
      end

      local cancelable = active:think(fake({
        'choose_players_skill', '', true,
        { targets = { 2 }, num = 1, min_num = 1, pattern = '', skillName = 'qa_missing' }
      }, {}))

      local cardDependent = active:think(fake({
        'choose_players_skill', '', false,
        { targets = { 2 }, num = 1, min_num = 1, pattern = '.', skillName = 'qa_missing' }
      }, { 101 }))

      return {
        cancelableEmpty = cancelable == nil,
        cardDependentCards = cardDependent and cardDependent[1] or {},
        cardDependentTargets = cardDependent and table.map(cardDependent[2] or {}, Util.IdMapper) or {},
      }
    `);

    assert.equal(result.cancelableEmpty, true,
      'cancelable requests must not serialize an infeasible empty target selection');
    assert.deepEqual(result.cardDependentCards, [101]);
    assert.deepEqual(result.cardDependentTargets, [2],
      'target selection must run after the card-dependent filter is replayed');
  } finally {
    runtime.close();
  }
});

test('generic card choosers reject infeasible empty replies before serialization', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });

  await runtime.start();
  try {
    const result = runtime.eval<{
      cardsCancelableEmpty: boolean;
      cardsValid: number[];
      combinedCancelableEmpty: boolean;
      combinedValidCards: number[];
      combinedValidTargets: number[];
    }>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')

      local cardsActive = Fk.skills.choose_cards_skill:getSkeleton().ai_strategies[
        Fk.Ltk.AI.ActiveStrategy][1]
      local cardsChooser = Fk.skills.choose_cards_skill:getSkeleton().ai_strategies[
        Fk.Ltk.AI.CardsStrategy][1]
      local combinedActive = Fk.skills['ex__choose_skill']:getSkeleton().ai_strategies[
        Fk.Ltk.AI.ActiveStrategy][1]
      local combinedChooser = Fk.skills['ex__choose_skill']:getSkeleton().ai_strategies[
        Fk.Ltk.AI.ChooseCardsAndPlayersStrategy][1]
      local enemy = { id = 2 }

      local function fake(data, mode)
        local selected_cards, selected_targets = {}, {}
        local ai = { data = data }
        function ai:findStrategyOfSkill(kind, name)
          if mode == 'cards' and kind == Fk.Ltk.AI.CardsStrategy and
              name == 'choose_cards_skill' then return cardsChooser end
          if mode == 'combined' and kind == Fk.Ltk.AI.ChooseCardsAndPlayersStrategy and
              name == 'ex__choose_skill' then return combinedChooser end
        end
        function ai:getEnabledCards()
          local ret = {}
          for _, id in ipairs({ 101, 102 }) do
            local selected = false
            for _, chosen in ipairs(selected_cards) do
              if chosen == id then selected = true break end
            end
            if not selected then table.insert(ret, id) end
          end
          return ret
        end
        function ai:getEnabledTargets()
          if #selected_targets > 0 then return {} end
          return { enemy }
        end
        function ai:selectCard(id, selected)
          if selected then table.insert(selected_cards, id) end
        end
        function ai:selectTarget(target, selected)
          if selected then table.insert(selected_targets, target.id) end
        end
        function ai:okButtonEnabled()
          local min_cards = data[4].min_num or data[4].min_c_num or 0
          local min_targets = data[4].min_t_num or 0
          return #selected_cards >= min_cards and #selected_targets >= min_targets
        end
        function ai:unSelectAll()
          selected_cards, selected_targets = {}, {}
        end
        return ai
      end

      local cardsEmpty = cardsActive:think(fake({
        'choose_cards_skill', '', true,
        { skillName = 'qa_missing', min_num = 1, num = 1, pattern = '' }
      }, 'cards'))
      local cardsValid = cardsActive:think(fake({
        'choose_cards_skill', '', false,
        { skillName = 'qa_missing', min_num = 1, num = 1, pattern = '' }
      }, 'cards'))

      local combinedEmpty = combinedActive:think(fake({
        'ex__choose_skill', '', true,
        { skillName = 'qa_missing', min_c_num = 1, max_c_num = 1,
          min_t_num = 1, max_t_num = 1, equal = false }
      }, 'combined'))
      local combinedValid = combinedActive:think(fake({
        'ex__choose_skill', '', false,
        { skillName = 'qa_missing', min_c_num = 1, max_c_num = 1,
          min_t_num = 1, max_t_num = 1, equal = false }
      }, 'combined'))

      return {
        cardsCancelableEmpty = cardsEmpty == nil,
        cardsValid = cardsValid and cardsValid[1] or {},
        combinedCancelableEmpty = combinedEmpty == nil,
        combinedValidCards = combinedValid and combinedValid[1] or {},
        combinedValidTargets = combinedValid and
          table.map(combinedValid[2] or {}, Util.IdMapper) or {},
      }
    `);

    assert.equal(result.cardsCancelableEmpty, true,
      'cancelable card prompts must not serialize an infeasible empty selection');
    assert.equal(result.cardsValid.length, 1);
    assert.ok([101, 102].includes(result.cardsValid[0]));
    assert.equal(result.combinedCancelableEmpty, true,
      'cancelable combined prompts must not serialize an infeasible empty selection');
    assert.equal(result.combinedValidCards.length, 1);
    assert.ok([101, 102].includes(result.combinedValidCards[0]));
    assert.deepEqual(result.combinedValidTargets, [2]);
  } finally {
    runtime.close();
  }
});

test('discard active strategy replays cards through live feasibility before serialization', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });

  await runtime.start();
  try {
    const result = runtime.eval<{
      validCards: number[];
      validSelectedAfterReplay: number;
      rejected: boolean;
      rejectedSelectedAfterReplay: number;
      stale: boolean;
      staleSelectedAfterReplay: number;
    }>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')

      local active = Fk.skills.discard_skill:getSkeleton().ai_strategies[Fk.Ltk.AI.ActiveStrategy][1]
      local selected, strategyCards, feasible = {}, {101, 102}, true
      local strategy = {
        chooseCards = function() return strategyCards, 3 end,
      }

      local function fake()
        local ai = {
          data = {'discard_skill', '', false, {skillName = 'discard_skill', num = 2, min_num = 2}},
        }
        function ai:findStrategyOfSkill(kind, name)
          if kind == Fk.Ltk.AI.DiscardStrategy and name == 'discard_skill' then
            return strategy
          end
        end
        function ai:getEnabledCards()
          return {101, 102}
        end
        function ai:selectCard(id, enabled)
          if enabled then table.insert(selected, id) end
        end
        function ai:okButtonEnabled()
          return feasible
        end
        function ai:unSelectAll()
          selected = {}
        end
        return ai
      end

      local valid = active:think(fake())
      local validCards = valid and valid[1] or {}
      local validSelectedAfterReplay = #selected

      feasible = false
      local rejected = active:think(fake()) == nil
      local rejectedSelectedAfterReplay = #selected

      strategyCards = {999}
      feasible = true
      local stale = active:think(fake()) == nil
      local staleSelectedAfterReplay = #selected

      return {
        validCards = validCards,
        validSelectedAfterReplay = validSelectedAfterReplay,
        rejected = rejected,
        rejectedSelectedAfterReplay = rejectedSelectedAfterReplay,
        stale = stale,
        staleSelectedAfterReplay = staleSelectedAfterReplay,
      }
    `);

    assert.deepEqual(result.validCards, [101, 102]);
    assert.equal(result.validSelectedAfterReplay, 0,
      'live selection must be cleared after a feasible discard reply');
    assert.equal(result.rejected, true,
      'an infeasible discard selection must not be serialized');
    assert.equal(result.rejectedSelectedAfterReplay, 0,
      'live selection must be cleared after a rejected discard reply');
    assert.equal(result.stale, true,
      'a strategy card outside the live enabled set must not be serialized');
    assert.equal(result.staleSelectedAfterReplay, 0,
      'stale-card rejection must clear any partial live selection');
  } finally {
    runtime.close();
  }
});

test('PlayCard treats a strategy nil result as no decision, not an invalid reply', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });

  await runtime.start();
  try {
    const result = runtime.eval<{ replyIsNil: boolean; fallback?: string }>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')

      local bot = SmartAI:new({ id = 17 })
      bot.handler = {}
      bot.getEnabledSkills = function() return {'qa_nil_strategy'} end
      bot.getEnabledCards = function() return {} end
      bot.findStrategyOfSkill = function(_, kind, name)
        if kind == Fk.Ltk.AI.ActiveStrategy and name == 'qa_nil_strategy' then
          return {
            skill_name = name,
            use_priority = 1,
            makeReply = function() return nil, 0 end,
          }
        end
      end
      bot.selectSkill = function() end
      bot.unSelectAll = function() end

      local reply = bot:handlePlayCard()
      return { replyIsNil = reply == nil, fallback = bot._ai_fallback_reason }
    `);

    assert.equal(result.replyIsNil, true);
    assert.equal(result.fallback, undefined,
      'a nil strategy result must flow to Base.AI no_decision handling');
  } finally {
    runtime.close();
  }
});

test('hegemony SmartAI keeps hidden seats uncertain, updates from public actions, and ignores private data', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    const result = runtime.eval<{
      confirmed: { ally: boolean; enemy: boolean; overturned: boolean };
      initial: { state: string; confidence: number; attitude: number; enemy: boolean; friend: boolean };
      attacked: { state: string; attitude: number; confidence: number; wei: number; protection: boolean };
      helped: { state: string; attitude: number; confidence: number; wei: number; protection: boolean };
      revealed: { friend: boolean; enemy: boolean; confidence: number };
      secretA: { attitude: number; probabilities: Record<string, number> };
      secretB: { attitude: number; probabilities: Record<string, number> };
      damage: { before: number; after: number; confirmed: number; legacy: number };
      oldPolicy: number;
      unobserved: number;
      resumed: number;
      reversal: number;
      privateHandCount: number;
      possibleKingdoms: string[];
      unknownAfterReversal: boolean;
      secretDecisionsEqual: boolean;
      privateMoveEstimated: boolean;
      wildGroupEvidence: number;
      otherMode: boolean;
    }>(`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')
      math.randomseed(24680)

      local room = { players = {}, logic = { event_recorder = {} } }
      function room:getSettings(key) return key == 'gameMode' and 'new_heg_mode' end
      function room:getBanner(key)
        if key == 'all_kingdoms' then return { 'wei', 'shu', 'wu', 'qun' } end
      end
      function room:getPlayerById(id)
        for _, p in ipairs(self.players) do if p.id == id then return p end end
      end
      local selfSeat = { id = 1, kingdom = 'unknown', hp = 3, maxHp = 4, shield = 0 }
      function selfSeat:getMark(key)
        assert(key == '__heg_kingdom', 'unexpected private mark access')
        return 'wei'
      end
      function selfSeat:isFriend(target)
        return target.id == self.id or (target.kingdom == 'wei' and not target.gouni)
      end
      local ally = { id = 2, kingdom = 'wei', hp = 3, maxHp = 4, shield = 0 }
      local enemy = { id = 3, kingdom = 'shu', hp = 3, maxHp = 4, shield = 0 }
      local hidden = { id = 4, kingdom = 'unknown', hp = 3, maxHp = 4, shield = 0 }
      local hidden2 = { id = 5, kingdom = 'unknown', hp = 3, maxHp = 4, shield = 0 }
      function hidden:getMark() error('opponent hidden mark accessed') end
      function hidden2:getMark() error('opponent hidden mark accessed') end
      function hidden:getCardIds(area)
        if area == 'h' then error('opponent private hand IDs accessed') end
        return {}
      end
      function hidden:getHandcardNum() return 3 end
      -- Deliberately supply different hidden secrets behind identical public states.
      hidden.privateGeneral, hidden.privateHand = 'secret_wei', { 999 }
      hidden2.privateGeneral, hidden2.privateHand = 'secret_shu', { 1, 2, 3 }
      room.players = { selfSeat, ally, enemy, hidden, hidden2 }

      local bot = SmartAI:new(selfSeat)
      bot.room = room
      local confirmed = { ally = bot:isFriend(ally), enemy = bot:isEnemy(enemy) }
      ally.gouni = true
      confirmed.overturned = bot:isEnemy(ally)
      ally.gouni = nil

      local initialRelation = bot:getFactionRelation(hidden)
      local oldPolicy = selfSeat:isFriend(hidden) and 1 or -1
      local initial = { state = initialRelation.state, confidence = initialRelation.confidence,
        attitude = initialRelation.attitude, enemy = bot:isEnemy(hidden), friend = bot:isFriend(hidden) }
      local possibleKingdoms = {}
      for kingdom in pairs(initialRelation.probabilities) do table.insert(possibleKingdoms, kingdom) end
      table.sort(possibleKingdoms)

      local Logic = require('ltk.server.ai.logic')
      local calculation = Logic:new(bot)
      calculation:setPlayerProperty(hidden, 'hp', 2)
      local damageBefore = calculation.benefit

      local events = {}
      room.logic.event_recorder[GameEvent.UseCard] = events
      local function observe(actor, target, card, status, flags)
        local data = { from = actor, tos = { target }, card = { trueName = card }, noIndicate = flags }
        table.insert(events, { status = status or 'dead', data = data })
      end
      for i = 1, 3 do observe(hidden, ally, 'slash') end
      local attackRelation = bot:getFactionRelation(hidden)
      local attacked = { state = attackRelation.state, attitude = attackRelation.attitude,
        confidence = attackRelation.confidence, wei = attackRelation.probabilities.wei,
        protection = bot:shouldProtect(hidden) }
      calculation = Logic:new(bot)
      calculation:setPlayerProperty(hidden, 'hp', 2)
      local damageAfter = calculation.benefit
      local privateHandCount = bot:needHelp(hidden, 'h')

      -- A separate seat observes four public Peach uses on a revealed Wei seat.
      local helper = { id = 6, kingdom = 'unknown' }
      function helper:getMark() error('helper hidden mark accessed') end
      table.insert(room.players, helper)
      for i = 1, 4 do observe(helper, ally, 'peach') end
      local helpRelation = bot:getFactionRelation(helper)
      local helped = { state = helpRelation.state, attitude = helpRelation.attitude,
        confidence = helpRelation.confidence, wei = helpRelation.probabilities.wei,
        protection = bot:shouldProtect(helper) }

      -- Wild players may have different independent founded kingdoms. Public
      -- aid to one wild seat does not prove membership in a shared wild camp.
      local wild = { id = 7, kingdom = 'wild' }
      table.insert(room.players, wild)
      observe(hidden2, wild, 'peach')
      observe(hidden2, wild, 'peach')
      local wildGroupEvidence = bot:getFactionRelation(hidden2).evidence

      -- A private change is inert. Even a new AI seat with the same public
      -- observation history must make the same seeded choice/estimate.
      local secretA = bot:getFactionRelation(hidden2)
      calculation = Logic:new(bot)
      calculation:setPlayerProperty(hidden2, 'hp', 2)
      local secretDecisionBefore = calculation.benefit
      hidden2.privateGeneral, hidden2.privateHand = 'another_kingdom', { 5, 6, 7, 8 }
      local secretB = bot:getFactionRelation(hidden2)
      local privateA = { attitude = secretA.attitude, probabilities = secretA.probabilities }
      local privateB = { attitude = secretB.attitude, probabilities = secretB.probabilities }

      -- A private mutation must not influence a fixed simulated tactical action.
      calculation = Logic:new(bot)
      calculation:setPlayerProperty(hidden2, 'hp', 2)
      local secretDecisionAfter = calculation.benefit
      local secretDecisionsEqual = secretDecisionBefore == secretDecisionAfter

      -- Scoring a card transfer from another hand must not resolve that
      -- private card's identity (even when the server simulation has its ID).
      local originalGetCardValue = bot.getCardValue
      bot.getCardValue = function(_, id)
        assert(id ~= 999, 'simulator read a secret opponent hand card')
        return 2
      end
      calculation = Logic:new(bot)
      calculation:applyMoveInfo({ from = hidden }, { fromArea = Player.Hand, cardId = 999 })
      local privateMoveEstimated = calculation.benefit ~= 0
      bot.getCardValue = originalGetCardValue

      -- Ignore events whose effects have not yet been publicly announced.
      observe(hidden2, ally, 'peach', 'running')
      local unobserved = bot:getFactionRelation(hidden2).attitude
      events[#events].status = 'dead'
      events[#events].data.noIndicate = true
      assert(bot:getFactionRelation(hidden2).attitude == unobserved)
      observe(hidden2, ally, 'peach')
      local resumed = bot:getFactionRelation(hidden2).attitude

      -- Later public help may overturn an earlier suspicion without ever
      -- upgrading a still-hidden player's state to confirmed ally.
      for i = 1, 6 do observe(hidden, ally, 'peach') end
      local reversedRelation = bot:getFactionRelation(hidden)
      local reversal = reversedRelation.attitude
      local unknownAfterReversal = reversedRelation.state == 'unknown'

      hidden.kingdom = 'wei' -- Newly revealed during the match.
      local revealedRelation = bot:getFactionRelation(hidden)
      local revealed = { friend = bot:isFriend(hidden), enemy = bot:isEnemy(hidden),
        confidence = revealedRelation.confidence }
      calculation = Logic:new(bot)
      calculation:setPlayerProperty(hidden, 'hp', 2)
      local damageConfirmed = calculation.benefit
      room.getSettings = function() return 'aaa_role_mode' end
      local otherMode = bot:isEnemy(hidden2)

      return {
        confirmed = confirmed, initial = initial, attacked = attacked, helped = helped,
        revealed = revealed, secretA = privateA, secretB = privateB,
        damage = { before = damageBefore, after = damageAfter,
          confirmed = damageConfirmed, legacy = oldPolicy * -200 },
        oldPolicy = oldPolicy, unobserved = unobserved, resumed = resumed,
        reversal = reversal, privateHandCount = privateHandCount,
        possibleKingdoms = possibleKingdoms, otherMode = otherMode,
        unknownAfterReversal = unknownAfterReversal,
        secretDecisionsEqual = secretDecisionsEqual,
        privateMoveEstimated = privateMoveEstimated,
        wildGroupEvidence = wildGroupEvidence,
      }
    `);

    assert.deepEqual(result.confirmed, { ally: true, enemy: true, overturned: true });
    assert.deepEqual(result.initial,
      { state: 'unknown', confidence: 0, attitude: 0, enemy: false, friend: false });
    assert.equal(result.oldPolicy, -1, 'previous binary classification on the same seed');
    assert.deepEqual(result.possibleKingdoms, ['other', 'qun', 'shu', 'wei', 'wu'],
      'never eliminate publicly available but unrevealed kingdoms');
    assert.equal(result.attacked.state, 'unknown');
    assert.ok(result.attacked.attitude < 0 && result.attacked.attitude > -1);
    assert.ok(result.attacked.confidence > 0 && result.attacked.confidence < 1);
    assert.ok(result.attacked.wei < 1 / 5);
    assert.equal(result.attacked.protection, false);
    assert.equal(result.helped.state, 'unknown');
    assert.ok(result.helped.attitude > 0);
    assert.ok(result.helped.wei > 0.78);
    assert.equal(result.helped.protection, true);
    assert.deepEqual(result.secretA, result.secretB, 'secret-only mutation must not change result');
    assert.equal(result.unobserved, 0);
    assert.ok(result.resumed > 0, 'later completed public event is observed once');
    assert.ok(result.reversal > 0, 'later public assistance reverses earlier suspicion');
    assert.equal(result.unknownAfterReversal, true);
    assert.equal(result.wildGroupEvidence, 0,
      'aid to an independent wild seat is not proof of a common wild faction');
    assert.ok(result.privateHandCount < 0, 'hand value uses only the public count');
    assert.equal(result.secretDecisionsEqual, true,
      'same seeded tactical calculation must ignore private-only mutations');
    assert.equal(result.privateMoveEstimated, true,
      'unknown opponent card transfer is estimated without resolving its private card');
    assert.deepEqual(result.revealed, { friend: true, enemy: false, confidence: 1 });
    assert.equal(result.damage.before, -25, 'unobserved opponent carries an attack risk');
    assert.ok(result.damage.after > 0, 'attacking a suspected enemy becomes beneficial');
    assert.equal(result.damage.confirmed, -200, 'confirmed ally damage retains exact value');
    assert.equal(result.damage.legacy, 200, 'legacy binary policy favors attacking every hidden seat');
    assert.equal(result.otherMode, true, 'legacy behavior outside new_heg_mode');
  } finally {
    runtime.close();
  }
});

test('illegal_reply reports bounded validator causes with identical dashboard controls across modes', async () => {
  const logs: string[] = [];
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: {
      send() {}, ui() {}, setup() {},
      log: (level, message) => {
        if (level === 'warn' || level === 'error') logs.push(message);
      },
    },
  });
  await runtime.start();
  try {
    const result = runtime.eval<Array<{
      mode: string;
      replies: string[];
      total: number;
      fallback: number;
      details: Record<string, number>;
    }>>(`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')
      local savedGetCardById = Fk.getCardById
      local skill = next(Fk.skills)
      assert(skill ~= nil)
      local results = {}
      for _, gameMode in ipairs({ 'new_heg_mode', 'aaa_role_mode' }) do
        math.randomseed(24680)
        local tags = {}
        local behavior = 'accept'
        local lookupCount = 0
        local dynamicLookup = false
        Fk.getCardById = function(_, id)
          if id == 765432 then
            lookupCount = lookupCount + 1
            return (not dynamicLookup or lookupCount == 1) and { id = id } or nil
          end
          return savedGetCardById(Fk, id)
        end
        local handlerClass = {}
        function handlerClass:new()
          return {
            setup = function() end,
            feasible = function()
              if behavior == 'reject' then return false end
              if behavior == 'throw' then error('private validator fixture text') end
              return true
            end,
          }
        end
        RoomInstance = {
          request_handlers = { AskForUseActiveSkill = handlerClass },
          getSettings = function() return gameMode end,
          getTag = function(_, key) return tags[key] end,
          setTag = function(_, key, val) tags[key] = val end,
        }
        local ai = SmartAI:new({ id = 1 })
        ai.room = RoomInstance
        local response = { card = { skill = skill, subcards = {} }, targets = {} }
        function ai:handleAskForUseActiveSkill() return response end
        local function run()
          ai.command = 'AskForUseActiveSkill'
          ai.data = { 'diagnostic_skill', 'redacted', true, {} }
          return ai:makeReply()
        end
        local replies = {}
        replies[1] = type(run())
        behavior = 'reject'
        replies[2] = run()
        behavior = 'throw'
        replies[3] = run()
        behavior = 'accept'
        response = { card = { skill = skill, subcards = {} },
          targets = {}, special_skill = 'definitely_missing_skill' }
        replies[4] = run()
        RoomInstance.request_handlers.AskForUseActiveSkill = nil
        response = { card = { skill = skill, subcards = {} }, targets = {} }
        replies[5] = run()
        RoomInstance.request_handlers.AskForUseActiveSkill = handlerClass
        dynamicLookup, lookupCount = true, 0
        response = { card = 765432, targets = {} }
        replies[6] = run()
        dynamicLookup = false
        response = { card = { skill = skill, subcards = {} }, targets = {} }
        local originalValidator = ai.validateReply
        ai.validateReply = function() return false, 'illegal_reply' end
        replies[7] = run()
        ai.validateReply = originalValidator
        local metrics = ai:getResponseMetrics()
        results[#results + 1] = {
          mode = gameMode, replies = replies,
          total = metrics.by_command.AskForUseActiveSkill.total,
          fallback = metrics.by_command.AskForUseActiveSkill.fallback,
          details = metrics.by_command.AskForUseActiveSkill.invalid_details,
        }
      end
      Fk.getCardById = savedGetCardById
      return results
    `);

    const details = {
      feasibility_rejected: 1,
      feasibility_exception: 1,
      special_skill_missing: 1,
      missing_handler: 1,
      card_lookup_failed: 1,
      unclassified: 1,
    };
    for (const run of result) {
      assert.equal(run.total, 7);
      assert.equal(run.fallback, 6);
      assert.deepEqual(run.replies,
        ['table', '__cancel', '__cancel', '__cancel', '__cancel', '__cancel', '__cancel']);
      assert.deepEqual(run.details, details);
    }
    assert.deepEqual(result[0]?.replies, result[1]?.replies,
      'identical reply/handler fixtures must have identical legality outcomes in both modes');
    assert.ok(logs.some((message) => message.includes(
      'fallback command=AskForUseActiveSkill reason=illegal_reply detail=feasibility_rejected')),
    'validator rejection must remain distinguishable from an unclassified fallback');
    assert.ok(logs.every((message) => !message.includes('private validator fixture text') &&
      !message.includes('redacted') && !message.includes('765432')),
    'metadata-only illegal_reply logs must not reveal request fields or exception content');
  } finally {
    runtime.close();
  }
});
