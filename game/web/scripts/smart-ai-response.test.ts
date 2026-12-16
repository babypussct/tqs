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

const playFixture = String.raw`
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
        disabled_packs = Fk.game_mode_disabled.new_heg_mode,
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
      -- Count the engine-built deck, including alliance specs and replacements.
      do
        local mode = Fk.game_modes.new_heg_mode
        local rating = require 'ltk.server.ai.equipment'
        local function audit(drawCount, voidCount, kinds, expectedSword)
          local draw, void = mode:buildDrawPile()
          assert(#draw == drawCount and #void == voidCount, 'unexpected deck size')
          local seen, unique = {}, 0
          for _, pile in ipairs({draw, void}) do
            for _, id in ipairs(pile) do
              local c = Fk:getCardById(id)
              assert(ai:findStrategyOfSkill(Fk.Ltk.AI.CardSkillStrategy, c.skill.name), c.name)
              if c.type == Card.TypeEquip then assert(rating.hasProfile(c.name), c.name) end
              if not seen[c.name] then unique = unique + 1 end
              seen[c.name] = pile
            end
          end
          assert(unique == kinds and seen.double_swords == (expectedSword and draw or void))
        end
        audit(215, 6, 82, false)
        local packs = room.disabled_packs
        room.disabled_packs = table.simpleClone(packs)
        table.insert(room.disabled_packs, 'lord_cards')
        audit(211, 1, 73, true)
        room.disabled_packs = packs
      end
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
          local handler = room.request_handlers[command]
          if handler then
            ai.handler = handler:new(me, data)
            ai.handler:setup()
          end
          ai['handle' .. command](ai, data)
        end
        Fk.currentResponsePattern = nil
        assert(ai._ai_last_metric_reason ~= 'handler_error', command .. ' raised a handler error')
        return answer
      end

`;

test('V3 uses only seat-visible resources and respects skill reservations', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const core = path.resolve('../../runtime/packages/freekill-core/ltk/server');
    const prepare = fs.readFileSync(path.join(core, 'gamelogic.lua'), 'utf8')
      .match(/^function GameLogic:prepareDrawPile\(\)[\s\S]*?^end$/m)?.[0];
    const shuffle = fs.readFileSync(path.join(core, 'room.lua'), 'utf8')
      .match(/^function Room:shuffleDrawPile\(\)[\s\S]*?^end$/m)?.[0];
    assert.ok(prepare && shuffle);
    runtime.eval(String.raw`${playFixture}
      do
        local H = require 'packages.hegemony.util'
        local cmd = H.CommandData:new{from = ally, tos = {me}, skillName = 'jianglue',
          command_data = {tos = {enemy}}}
        local saved, hp, face = room.logic.getCurrentEvent, me.hp, me.faceup
        room.logic.getCurrentEvent = function()
          return {event = H.GameEvent.Command, data = cmd, findParent = GameEvent.findParent}
        end
        local function order(n, expected, forced)
          cmd.command = 'command' .. n
          local opts = forced and {cmd.command} or {'Cancel', cmd.command}
          local reply = ask('AskForChoices', {opts, opts, {1,1}, not forced, 'do_command', '', true, true})
          assert(type(reply) == 'table' and reply[1] == (expected and cmd.command or 'Cancel'),
            cmd.skillName .. ' ' .. cmd.command .. ' ' .. tostring(reply[1]))
        end
        me.hp, me.faceup = 3, true
        order(1,true)
        local original = {room.askToChoice, room.askToChoosePlayers, room.doIndicate,
          room.sendLog, room.damage, room.logic.trigger}
        local hits = 0
        function room:askToChoosePlayers() return {enemy} end
        function room:doIndicate() end
        function room:sendLog() end
        function room.logic:trigger() end
        function room:damage(d)
          assert(d.to == enemy and d.from == me and d.damage == 1)
          hits = hits + 1
        end
        function room:askToChoice(player, params)
          assert(player == me and params.cancelable)
          table.insert(params.choices, 'Cancel')
          return ask('AskForChoices', {params.choices,params.choices,{1,1},true,
            params.skill_name,'',params.detailed,true})[1]
        end
        cmd.succeed_list, cmd.forced_list = {}, {}
        H.GameEvent.Command.main({room=room, data=cmd})
        assert(cmd.succeed_list[1] == me and hits == 1)
        room.askToChoice, room.askToChoosePlayers, room.doIndicate,
          room.sendLog, room.damage, room.logic.trigger = table.unpack(original,1,6)
        enemy.dead = true
        order(1,true)
        enemy.dead = false
        order(2,true)
        order(3,true)
        order(4,true)
        put(me, Player.Hand, {black, red, cardId("jink")})
        order(4,false)
        put(me, Player.Hand, {})
        order(5,false)
        me.faceup = false
        order(5,true)
        order(6,true)
        me.hp = 1
        order(3,false)
        cmd.command_data.tos = {me}
        order(1,false)
        cmd.from, cmd.command_data.tos = enemy, {enemy}
        room.current = enemy
        for _, skill in ipairs({'ld__duwu','nos_heg__duwu','heg__xiejian'}) do
          cmd.skillName = skill
          order(1,true)
          order(2,true)
          order(3,false)
          order(4,true)
          order(5,true)
          order(6,true)
        end
        room.current = me
        cmd.skillName = 'start_command'
        cmd.forced_list = {me}
        order(3,true)
        cmd.forced_list = {}
        cmd.command_data.tos = {}
        order(1,false)
        cmd.command_data.tos = {enemy}
        order(1,true)
        order(2,false)
        order(4,false)
        me.faceup = true
        order(5,false)
        local peach, armor = cardId('peach'), cardId('eight_diagram')
        put(me, Player.Hand, {black, red, peach})
        put(me, Player.Equip, {armor})
        order(6,false)
        local keep = ask('AskForUseActiveSkill', {'#command_skill', '#command6-select', false,
          {skillName='command'}})
        assert(type(keep) == 'table' and #keep.card.subcards == 2 and
          table.contains(keep.card.subcards, peach) and table.contains(keep.card.subcards, armor))
        put(me, Player.Hand, {})
        put(me, Player.Equip, {})
        for _, skill in ipairs({'ld__weidi','ld__jieyue','jianan__ld__jieyue',
          'ld__buyi','ofl_heg__hongju','quanjin'}) do
          cmd.skillName = skill
          order(1,true)
          order(3,false)
        end
        cmd.skillName = 'quanjin'
        put(ally, Player.Hand, {black,red,peach})
        order(6,true)
        put(ally, Player.Hand, {})
        order(6,false)
        cmd.skillName = 'ld__buyi'
        cmd.from = ally
        order(6,false)
        cmd.from = enemy
        order(6,true)
        cmd.skillName = 'm_heg__xingshi'
        for n = 1,6 do order(n,true,true) end
        me.hp, me.faceup, room.logic.getCurrentEvent = hp, face, saved
      end
      do
        local before = room.logic.getCurrentEvent
        local d = {from=me, fromCard={number=9}, results={[enemy]={toCard={number=11}}}}
        room.logic.getCurrentEvent = function()
          return {event=GameEvent.Pindian,data=d,findParent=GameEvent.findParent}
        end
        local function boost()
          local opts = {'Cancel','yingyang_sub3','yingyang_plus3'}
          return ask('AskForChoices',{opts,opts,{1,1},false,'yingyang',''})[1]
        end
        assert(boost() == 'yingyang_plus3')
        d.fromCard.number = 12
        assert(boost() == 'Cancel')
        d.from, d.results = enemy, {[me]={toCard={number=9}}}
        assert(boost() == 'yingyang_plus3')
        room.logic.getCurrentEvent = before
      end
      local GameLogic, Room, AbstractRoom = {}, {}, {}
      ${prepare}
      ${shuffle}
      local mode = Fk.game_modes.new_heg_mode
      function room:prepareDrawPile()
        self.draw_pile, self.void = mode:buildDrawPile()
      end
      function room:shuffleTable() end
      function room:doBroadcastNotify() end
      function room.logic:trigger() end
      function AbstractRoom.shuffleDrawPile(r, pile)
        r.draw_pile, r.discard_pile = pile, {}
      end
      for _, lordEnabled in ipairs({true, false}) do
        local packs = room.disabled_packs
        room.disabled_packs = table.simpleClone(packs)
        if not lordEnabled then table.insert(room.disabled_packs, 'lord_cards') end
        GameLogic.prepareDrawPile({room=room})
        local size = 0
        for _, count in pairs(room._hegCardCounts) do size = size + count end
        assert(size == (lordEnabled and 215 or 211))
        for _, id in ipairs(room.draw_pile) do assert(room._hegCardIds[id]) end
        for _, id in ipairs(room.void) do assert(not room._hegCardIds[id]) end
        room.disabled_packs = packs
      end
      local observedId = room.draw_pile[1]
      room.discard_pile, me.card_tracker.discard_pile = {observedId},
        {known_cards={observedId}, uncertain_cards={observedId}}
      Room.shuffleDrawPile(room)
      assert(#me.card_tracker.discard_pile.known_cards == 0)
      assert(#me.card_tracker.discard_pile.uncertain_cards == 0)
      room._hegCardCounts, room._hegCardIds = nil, nil
      local K = require "ltk.server.ai.tqsvn.knowledge"
      local Board = require "ltk.server.ai.tqsvn.board_policy"
      local Planner = require "ltk.server.ai.tqsvn.turn_planner"
      local Horizon = require "ltk.server.ai.tqsvn.horizon"
      assert(K.chance({size=4, counts={peach=2}}, 'peach', 2) > 0.83)
      assert(K.chance({size=0, counts={}}, 'jink', 3) == 0)
      assert(K.chance({size=3, counts={jink=1}}, 'jink', 3) == 1)
      local peach, dodge, wine = cardId('peach'), cardId('jink'), cardId('analeptic')
      put(me, Player.Hand, {black, dodge, wine})
      put(enemy, Player.Hand, {peach})
      room._hegCardCounts = {peach = 3, slash = 12, jink = 6, analeptic = 2}
      room._hegCardIds = {[black]=true, [red]=true, [peach]=true, [dodge]=true, [wine]=true}
      local observed = {}
      me.card_tracker = {player=me, getPlayerKnownCards=function(_, p, area)
        return {known_cards = area == Player.Hand and p == enemy and observed or {}, uncertain_cards = {peach}}
      end}
      ai.mem = {}
      local a = K.snapshot(ai)
      assert(a and a.hands[enemy].unknown == 1 and not a.hands[enemy].peach)
      assert(K.snapshot(ai) == a)
      assert(K.sameColorAfterDraw(ai, enemy) == 0.5)
      put(enemy, Player.Hand, {red, peach})
      observed, ai.mem = {red, peach}, {}
      assert(K.sameColorAfterDraw(ai, enemy) == 0.5)
      local dark = cardId("slash", Card.Black)
      put(me, Player.Hand, {dodge, wine})
      put(enemy, Player.Hand, {red, dark})
      observed, ai.mem = {red, dark}, {}
      assert(K.sameColorAfterDraw(ai, enemy) == 0)
      put(me, Player.Hand, {black, dodge, wine})
      put(enemy, Player.Hand, {peach})
      observed, ai.mem = {}, {}
      a = K.snapshot(ai)
      local memberIds = room._hegCardIds
      room._hegCardIds = nil
      assert(K.snapshot(ai) == nil, 'no population estimate without membership provenance')
      room._hegCardIds = table.simpleClone(memberIds)
      assert(K.snapshot(ai) ~= a, 'cache must bind to deck membership')
      put(enemy, Player.Hand, {red})
      ai.mem = {}
      local b = K.snapshot(ai)
      assert(a.size == b.size and a.counts.peach == b.counts.peach)
      -- Opponent filtered identity is never used by the physical pool.
      Fk.filtered_cards[red] = Fk:cloneCard('peach')
      ai.mem = {}
      assert(K.snapshot(ai).counts.peach == b.counts.peach)
      Fk.filtered_cards[red] = nil
      put(enemy, Player.Hand, {peach})
      observed, ai.mem = {peach}, {}
      local c = K.snapshot(ai)
      assert(c.hands[enemy].peach == 1 and c.hands[enemy].unknown == 0)
      assert(K.estimate(ai, enemy, 'peach', 0.05) == 1)
      assert(Horizon.rescue(ai, enemy) > 0.9)
      enemy.hp = -1
      assert(Horizon.rescue(ai, enemy) == 0)
      enemy.hp = 3
      observed, ai.mem, room.discard_pile = {}, {}, {peach, peach}
      put(enemy, Player.Hand, {})
      assert(K.snapshot(ai).size == c.size + 1, 'raw discard is not seat evidence')
      me.card_tracker.discard_pile = {known_cards = {peach, peach}, uncertain_cards = {red}}
      ai.mem = {}
      assert(K.snapshot(ai).size == c.size, 'do not count the same discard twice')
      me.card_tracker.processing_area = {known_cards = {peach}}
      ai.mem = {}
      assert(K.snapshot(ai).size == c.size, 'do not double-count across zones')
      me.card_tracker.discard_pile, me.card_tracker.processing_area, ai.mem = nil, nil, {}
      assert(K.snapshot(ai).size == c.size + 1, 'forgotten observations return to the pool')
      local outside = assert(table.find(Fk.cards, function(card)
        return card.trueName == 'peach' and card.id ~= peach
      end)).id
      me.card_tracker.discard_pile, ai.mem = {known_cards={outside}}, {}
      assert(K.snapshot(ai).size == c.size + 1, 'known non-member does not deplete the initial deck')
      me.card_tracker.discard_pile, ai.mem = nil, {}
      do
        local risk = require('ltk.server.ai.tqsvn.shared.retaliation').redirectRisk
        local damage = {from=me, to=enemy}
        local spade = assert(table.find(Fk.cards, function(c) return c.suit == Card.Spade and c.id ~= black end)).id
        local oldSkills = enemy.player_skills
        enemy.player_skills = {Fk.skills.hs__tianxiang}
        put(enemy, Player.Hand, {spade})
        observed, ai.mem = {spade}, {}
        assert(risk(ai, damage) == 0)
        enemy.player_skills[2] = Fk.skills.hs__hongyan
        local known, loss, hit = risk(ai, damage)
        assert(known > 0 and loss and hit)
        local Logic = require 'ltk.server.ai.logic'
        local base = Logic:new(ai)
        local redirect = require('ltk.server.ai.tqsvn.shared.retaliation').redirect
        local alive = room.alive_players
        room.alive_players = {me, enemy}
        base.projected[me] = {hp=1, shield=1}
        base.projected[enemy] = {hp=1, chained=true}
        local branch = redirect(base, damage)
        assert(branch.loseHp and branch.board:getProjectedProperty(me, 'hp') == 0)
        assert(branch.board:getProjectedProperty(me, 'shield') == 1)
        assert(branch.board:getProjectedProperty(enemy, 'chained'))
        enemy:setMark("hs__tianxiang_loseHp-turn", 1)
        local shielded = redirect(base, damage)
        assert(not shielded.loseHp and shielded.board:getProjectedProperty(me, 'hp') == 1)
        assert(shielded.board:getProjectedProperty(me, 'shield') == 0)
        assert(base:getProjectedProperty(me, 'shield') == 1 and base:getProjectedProperty(me, 'hp') == 1)
        enemy:setMark("hs__tianxiang_loseHp-turn", 0)
        base:damage{from=me, to=enemy, damage=1}
        assert(rawget(base, "rootRedirect") and Horizon.finish(ai, base) < 0)
        local first = base.redirectBoards[1]
        assert(first and first.board:getProjectedProperty(me, "hp") == 0)
        assert(not redirect(first.board, damage), "one heart cannot pay twice")
        base:damage{from=me, to=ally, damage=1}
        assert(first.board:getProjectedProperty(ally, "hp") == ally.hp, "dying source cannot initiate next attack")
        assert(math.abs(first.weight + base.mainWeight - 1) < 1e-9)
        assert(Horizon.finish(ai, base) < 0, "preserve risk from prior hit")
        local series = Logic:new(ai)
        series:damage{from=me, to=enemy, damage=1}
        local fork = assert(series.redirectBoards[1])
        series:damage{from=me, to=enemy, damage=1}
        assert(fork.board:getProjectedProperty(enemy, "hp") == 2)
        assert(series:getProjectedProperty(enemy, "hp") == 1)
        local mass = series.mainWeight
        for _, entry in ipairs(series.redirectBoards) do mass = mass + entry.weight end
        assert(math.abs(mass - 1) < 1e-9)
        assert(not base.rootRedirect, "previous redirect must not replace a multi-hit board")
        assert(enemy.hp == 3 and me.hp == 3)
        room.alive_players = alive
        observed, ai.mem = {}, {}
        assert(risk(ai, damage) > 0 and risk(ai, damage) < known)
        enemy:setMark("hs__tianxiang_damage-turn", 1)
        enemy:setMark("hs__tianxiang_loseHp-turn", 1)
        assert(risk(ai, damage) == 0)
        enemy:setMark("hs__tianxiang_damage-turn", 0)
        enemy:setMark("hs__tianxiang_loseHp-turn", 0)
        enemy.player_skills = oldSkills
        put(enemy, Player.Hand, {})
        ai.mem = {}
      end
      local originalTracker, old = me.card_tracker, K.snapshot(ai)
      me.card_tracker = {player=me, getPlayerKnownCards=function() return {known_cards={}} end}
      assert(K.snapshot(ai) ~= old, 'cache must bind to the tracker')
      me.card_tracker, ai.mem = originalTracker, {}
      me.hp = 1
      local ids = {dodge, wine, black}
      Board.discard(ai, ids, 1)
      assert(ids[1] == black and #ids == 3, 'reserve defence at one HP')
      me.phase = Player.Discard
      local discarded = ask('AskForUseActiveSkill', {'discard_skill', '', false,
        {num=1, min_num=1, include_equip=false, skillName='phase_discard', pattern='.'}})
      assert(type(discarded) == 'table' and discarded.card.subcards[1] == black, 'phase discard handler')
      me.phase, me.hp = Player.Play, 3
      local slash = Fk:getCardById(black)
      local hit = {card=black, targets={enemy.id}}
      local material = cardId('lightning')
      put(me, Player.Hand, {black, material})
      put(enemy, Player.Equip, {cardId('eight_diagram')})
      enemy.player_skills = {Fk.skills['#eight_diagram_skill']}
      ai.handler = {}
      local function qixi(id)
        local mixed = Planner.new()
        Planner.offer(mixed, ai, hit, 100, slash.skill.name, slash)
        local reply = {card={skill='qixi', subcards={id}}, targets={enemy.id}}
        Planner.offerConversion(mixed, ai, reply, 60, 'qixi', Fk.skills.qixi:viewAs(me, {id}))
        assert(mixed.convertedRemoval[enemy], 'no conversion')
        assert(ai:chooseBoardCard(enemy, "hej", false) == cardId('eight_diagram'), 'wrong armor')
        return Planner.choose(mixed, ai, hit, 100).reply
      end
      assert(qixi(black) == hit, 'the same Slash cannot pay for Qixi')
      assert(qixi(material).card.skill == 'qixi', 'independent Qixi strips Eight Diagram')
      put(enemy, Player.Equip, {})
      enemy.player_skills = {}
      local plan, draw = Planner.new(), cardId('ex_nihilo')
      put(me, Player.Hand, {black, draw})
      local drawCard = Fk:getCardById(draw)
      local drawReply = {card=draw, targets={}}
      Planner.offer(plan, ai, drawReply, 40, drawCard.skill.name, drawCard)
      local function exchange(id)
        local reply = {card={skill='alliance&',subcards={id}},targets={enemy.id}}
        Planner.offerSkill(plan, ai, reply, 42, 'alliance&')
        return Planner.skillOpening(plan, ai, reply)
      end
      assert(not exchange(draw))
      assert(exchange(black).reply == drawReply)
      enemy.kingdom = 'unknown'
      assert(not exchange(black))
      local mount = Fk:getCardById(cardId("tianlu"))
      local function grants(name)
        return table.find(mount:getEquipSkills(me), function(skill) return skill.name == name end)
      end
      me.general, ally.general, enemy.general = "shown", "shown", "anjiang"
      me.kingdom = "qun"
      assert(grants("hongfa"), "Tianlu grants Hongfa without Qun lord")
      ally.kingdom, ally.general = "qun", "lord__zhangjiao"
      assert(not grants("hongfa"), "no duplicate lord skill")
      me.kingdom = "unknown"
      assert(not grants("hongfa"), "hidden kingdom has no lord grant")
      me.kingdom, ally.kingdom, enemy.kingdom = "wei", "wei", "shu"
      ally.general, enemy.general = "shown", "shown"
      put(me, Player.Hand, {})
      ai.v3Diagnostics = true
      local first = ask('PlayCard', {})
      assert(ai.mem.planReason == "no_offer" or ai.mem.planReason == "declined")
      ai.v3Diagnostics = false
      assert(ask('PlayCard', {}) == first and ai.mem.planReason == nil)
      local projected = {getProjectedProperty = function(_, p) return p == enemy and 0 or p.hp end}
      me.hp = 3
      room.alive_players = {me, enemy}
      assert(Horizon.finish(ai, projected) > 0)
      enemy.kingdom = "unknown"
      assert(Horizon.finish(ai, projected) == 0)
      enemy.kingdom = "shu"
      room.alive_players = {me, enemy, ally}
      -- The two survivors cannot win on a majority without their lord.
      assert(Horizon.finish(ai, projected) == 0)
      me.general = 'lord__caocao'
      assert(Horizon.finish(ai, projected) > 0)
      me.general = 'shown'
      local deadSeat = Player:new()
      deadSeat.kingdom, deadSeat.dead = 'wu', true
      table.insert(room.players, deadSeat)
      assert(Horizon.finish(ai, projected) > 0, 'two survivors of four seats do not require a lord')
      deadSeat.kingdom = 'wei'
      assert(Horizon.finish(ai, projected) == 0, 'dead same-faction seat counts toward the lord condition')
      table.remove(room.players)
      -- A projected kill of both opponents can finish a 1v2. Leaving a
      -- different faction alive cannot. Do not trust strategic friendship.
      ally.kingdom = 'wu'
      put(ally, Player.Hand, {})
      local both = {getProjectedProperty = function(_, p) return p == me and p.hp or 0 end}
      assert(Horizon.finish(ai, projected) == 0)
      assert(Horizon.finish(ai, both) > 0)
      ally.kingdom = 'wei'
      assert(Horizon.finish(ai, both) < 0, 'projected friendly loss')
      enemy.kingdom = 'unknown'
      assert(Horizon.finish(ai, both) < 0, 'hidden third party cannot erase projected friendly loss')
      enemy.kingdom = 'shu'
      ally.kingdom = 'shu'
      put(ally, Player.Hand, {peach})
      ai.mem = {}
      assert(Horizon.rescue(ai, enemy, 0) > 0)
      local previousSkills = me.player_skills
      me.player_skills = {assert(Fk.skills.wansha)}
      assert(Horizon.rescue(ai, enemy, 0) == 0, 'public Wansha prohibits third-seat Peach')
      put(ally, Player.Hand, {})
      put(enemy, Player.Hand, {peach})
      observed, ai.mem = {peach}, {}
      assert(Horizon.rescue(ai, enemy, 0) > 0.9, 'dying seat may use its own Peach under Wansha')
      put(enemy, Player.Hand, {})
      put(ally, Player.Hand, {peach})
      observed, ai.mem = {}, {}
      me.player_skills = previousSkills
      assert(Horizon.rescue(ai, enemy, 0) > 0)
      put(ally, Player.Hand, {})
      ally.kingdom = 'wei'
      -- A public ally can follow up only before the target gets its turn.
      room.alive_players = {me, enemy, ally}
      put(ally, Player.Hand, {black})
      me.next, ally.next, enemy.next = ally, enemy, me
      assert(Board.followUp(ai, enemy) > 0, 'reachable ally acts before target')
      local ready = Board.followUp(ai, enemy)
      put(ally, Player.Judge, {cardId('indulgence')})
      assert(Board.followUp(ai, enemy) < ready)
      put(ally, Player.Judge, {})
      ally.faceup = false
      assert(Board.followUp(ai, enemy) == 0, 'face-down ally skips its next turn')
      ally.faceup = true
      me.next, enemy.next, ally.next = enemy, ally, me
      assert(Board.followUp(ai, enemy) == 0, 'target acts before ally')
      me.next, ally.next, enemy.next = ally, enemy, me
      ally.kingdom = 'unknown'
      assert(Board.followUp(ai, enemy) == 0, 'unrevealed ally cannot justify follow-up')
      ally.kingdom = 'wei'
      put(ally, Player.Hand, {})
      assert(Board.followUp(ai, enemy) == 0, 'empty-handed ally has no immediate follow-up')
      me.next, enemy.next, ally.next = enemy, ally, me
      room.alive_players = {me, enemy}
      assert(Board.reveal(ai, {"revealMain:::hs__guanyu", "Cancel"}) == "revealMain:::hs__guanyu")
      return true
    `);
  } finally {
    runtime.close();
  }
});

test('V4 reconstructs tactical context for each legal ordered pair after slot restrictions', async context => {
  const runtime = new LuaRuntime({files: mountRuntimePackages(), callbacks: {send() {}, setup() {}, ui() {}, log() {}}});
  await runtime.start();
  try {
    const report = runtime.eval<{pairs: number; missing: string[]}>(String.raw`${playFixture}
      local Board = require 'ltk.server.ai.tqsvn.board_policy'
      local Pair = require 'ltk.server.ai.general_pair'
      local enabled = {'wei','shu','wu','qun','jin','wild'}
      local pool, slots = {}, {}
      for name,g in pairs(Fk.generals) do
        if g.package and not table.contains(room.disabled_packs, g.package.name) and
            not g.hidden and not g.total_hidden then
          pool[#pool+1] = name
          slots[name] = {{},{}}
          for _, id in ipairs(g:getSkillNameList(true)) do
            local skill = assert(Fk.skills[id])
            if not skill:hasTag(Skill.DeputyPlace) then table.insert(slots[name][1],skill) end
            if not skill:hasTag(Skill.MainPlace) then table.insert(slots[name][2],skill) end
          end
        end
      end
      table.sort(pool)
      local count, hits, missing = 0, {}, {}
      local slash = Fk:getCardById(red)
      put(me, Player.Hand, {black, red})
      for _, a in ipairs(pool) do
        for _, b in ipairs(pool) do
          if a ~= b and Fk:canMatchInHegemony(a,b,enabled) and #Fk:getKingdomInHegemony(a,b,enabled) > 0 then
            me.general, me.deputyGeneral = a,b
            me.player_skills = table.simpleClone(slots[a][1])
            for _, skill in ipairs(slots[b][2]) do
              table.insertIfNeed(me.player_skills,skill)
              for _, first in ipairs(slots[a][1]) do
                local x,y = first.name,skill.name
                hits[x<y and x..'|'..y or y..'|'..x] = true
              end
            end
            local t = Board.tactics(me)
            for _, skill in ipairs(me.player_skills) do
              if me:hasSkill(skill) then assert(t.skills[skill.name], skill.name) end
            end
            local value = Board.playValue(t, 20, slash, '', 1)
            assert(value >= 20 and value <= 55)
            count = count + 1
          end
        end
      end
      for key in pairs(Pair.combinations) do
        if not hits[key] then missing[#missing+1] = key end
      end
      table.sort(missing)
      return {pairs=count,missing=missing}
    `);
    context.diagnostic(JSON.stringify(report));
    assert.equal(report.pairs, 13086);
    assert.deepEqual(report.missing, [], 'every explicit combo must occur across two legal slots');
  } finally { runtime.close(); }
});

test('V4 pinned request inventory routes to positive and negative Lua reply contracts', async () => {
  const files = mountRuntimePackages();
  const key = 'packages/freekill-core/lua/server/ai.lua';
  const source = Buffer.from(files.get(key)!).toString();
  const start = source.indexOf('local function validateReplyShape(');
  const end = source.indexOf('\nend\n', start);
  assert.ok(start > 0 && end > start);
  // Expose the real private validator in this isolated runtime only.
  files.set(key, Buffer.from(source.slice(0, end + 5) + 'V4Check = validateReplyShape\n' + source.slice(end + 5)));
  const rows = fs.readFileSync(new URL('../../../docs/web-client/SMARTAI_MODULAR_M0_REQUESTS.csv', import.meta.url), 'utf8')
    .trim().split(/\r?\n/).slice(1);
  assert.equal(rows.length, 540);
  const routes = rows.flatMap(line => {
    const [id,,, commands, method] = line.split(',', 5);
    return commands.split('|').map(command => [id, method, command]);
  });
  const runtime = new LuaRuntime({files, callbacks: {send() {}, setup() {}, ui() {}, log() {}}});
  await runtime.start();
  try {
    assert.equal(runtime.eval(String.raw`${playFixture}
      put(me, Player.Hand, {black})
      local function sample(id, method, command)
        if command == 'AskForSkillInvoke' then return {id,''}, '1', '0' end
        if command == 'AskForChoices' then return {{id},{id},{1,1},false,id}, {id}, {'not-offered'} end
        if command == 'AskForCardChosen' then return {me,'h',id}, black, red end
        if command == 'AskForAG' then return {{black}}, black, red end
        if command == 'AskForArrangeCards' then
          return {cards={{black}}, capacities={1}, limits={1}}, {{black}}, {{red}}
        end
        if command == 'AskForPoxi' then
          return {type='AskForCardsChosen',data={{'$Hand',{black}}},extra_data={min=1,max=1}}, {black}, {red}
        end
        if command == 'AskForMoveCardInBoard' then
          return {cards={black},cardsPosition={0}}, {cardId=black,pos=0}, {cardId=black,pos=1}
        end
        if command == 'AskForCardsAndChoice' then
          return {cards={black},choices={'OK'},min=1,max=1}, {cards={black},choice='OK'}, {cards={red},choice='OK'}
        end
        if command == 'CustomDialog' then
          if method == 'askToChooseSkills' then
            return {component={url='packages/utility/qml/ChooseSkillBox.qml',model={
              url='packages/utility/qml/models/ChooseSkillModel.qml',prop={skills={id},min=1,max=1}}}}, {id}, {'absent'}
          end
          return {component={url='packages/utility/qml/ChooseGeneralsAndChoiceBox.qml',model={
            url='packages/utility/qml/models/ChooseGeneralsAndChoiceModel.qml',
            prop={cards={'caocao'},min=1,max=1,ok_options={'OK'}}}}},
            {cards={'caocao'},choice='OK'}, {cards={'guojia'},choice='OK'}
        end
        if command == 'AskForUseActiveSkill' then
          local targets = method == 'askToChoosePlayers'
          local skill = targets and 'choose_players_skill' or 'choose_cards_skill'
          return {skill,'',true,{skillName=id}}, {card={skill=skill,subcards=targets and {} or {black}},
            targets=targets and {enemy.id} or {}}, {card={skill=skill,subcards={black}},targets={enemy.id,enemy.id}}
        end
        assert(command == 'AskForUseCard' or command == 'AskForResponseCard', command)
        return {id,'slash'}, {card=black,targets={}}, {card=black,targets={-999}}
      end
      local count = 0
      for _, row in ipairs({${routes.map(route => '{' + route.map(v => JSON.stringify(v)).join(',') + '}').join(',')}}) do
        local data, good, bad = sample(table.unpack(row))
        assert(V4Check(ai,row[3],data,good), row[1] .. ' ' .. row[3])
        assert(not V4Check(ai,row[3],data,bad), row[1] .. ' bad ' .. row[3])
        count = count + 1
      end
      return count
    `), routes.length);
  } finally { runtime.close(); }
});

test('V4 discard policy preserves the full card set under each registered general skill', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const rows = fs.readFileSync(new URL('../../../docs/web-client/SMARTAI_MODULAR_M0_SKILLS.csv', import.meta.url), 'utf8')
      .trim().split(/\r?\n/).slice(1);
    const names = rows.map(row => row.split(',')[0]);
    assert.equal(new Set(names).size, 399);
    assert.ok(names.every(name => /^[a-zA-Z_0-9#&-]+$/.test(name)));
    assert.equal(runtime.eval(String.raw`${playFixture}
      local Board = require 'ltk.server.ai.tqsvn.board_policy'
      local pile, void = Fk.game_modes.new_heg_mode:buildDrawPile()
      local seen, hand = {}, {}
      for _, zone in ipairs({pile, void}) do
        for _, id in ipairs(zone) do
          local name = Fk:getCardById(id).name
          if not seen[name] then
            hand[#hand+1], seen[name] = id, true
          end
        end
      end
      assert(#hand == 82)
      put(me, Player.Hand, hand)
      me.player_skills = {Fk.skills.hs__jizhi,Fk.skills.hs__kongcheng}
      local combo = Board.tactics(me)
      local trick = Fk:getCardById(cardId('duel'))
      assert(Board.playValue(combo, 15, trick, '', #hand) == 50)
      me.player_skills = {Fk.skills.hs__jizhi}
      assert(Board.playValue(Board.tactics(me), 15, trick, '', #hand) == 40)
      me.player_skills = {}
      assert(Board.playValue(Board.tactics(me), 15, trick, '', #hand) == 15)
      local expected = table.simpleClone(hand)
      table.sort(expected)
      for _, name in ipairs({${names.map(name => JSON.stringify(name)).join(',')}}) do
        local skill = assert(Fk.skills[name], name)
        me.player_skills = {skill}
        local state = Board.tactics(me)
        assert(state.skills[name], name)
        for _, id in ipairs(hand) do
          local card = Fk:getCardById(id)
          local v = Board.playValue(state, 20, card, name, 1)
          assert(v >= 20 and v <= 55, name)
          assert(Board.playValue(state, -10, card, name, 1) == -10, name)
        end
        local choices = table.simpleClone(hand)
        Board.discard(ai, choices, 2)
        assert(#choices == #hand and choices[1] ~= choices[2], name)
        table.sort(choices)
        for i, id in ipairs(expected) do assert(choices[i] == id, name) end
        me._fake_skills = {skill}
        assert(not Board.tactics(me).skills[name], name)
        local limited = {black}
        Board.discard(ai, limited, 1)
        assert(#limited == 1 and limited[1] == black, name)
        me._fake_skills = {}
      end
      return true
    `), true);
  } finally {
    runtime.close();
  }
});

test('Trí Ngu checks the post-draw hand and forces only the damage source to discard', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const source = fs.readFileSync(path.resolve('../../runtime/packages/freekill-core/ltk/server/room.lua'), 'utf8');
    const discard = source.match(/^function Room:askToDiscard\([\s\S]*?^end$/m)?.[0];
    assert.ok(discard);
    runtime.eval(String.raw`${playFixture}
      local Room = room
      ${discard}
      local manager = require 'ltk.core.room.card_manager'
      local moves = require 'ltk.server.events.movecard'
      room.throwCard = moves[2].throwCard
      room.getCardsByArea, room.setCardArea = manager.getCardsByArea, manager.setCardArea
      local skill = Fk.skills.ld__zhiyu:getSkeleton().effect_spec_list[1][3]
      local peach, jink = cardId('peach', Card.Red), cardId('jink', Card.Red)
      local function check(start, draw, hand, source, expected, prompt, malformed)
        put(enemy, Player.Hand, start)
        put(me, Player.Hand, hand)
        local shown, thrown, asked = false, 0, false
        function enemy:drawCards(n, reason)
          assert(n == 1 and reason == 'ld__zhiyu')
          table.insert(start, draw)
          put(enemy, Player.Hand, start)
        end
        function enemy:showCards(ids)
          assert(#ids == #start and table.contains(ids, draw))
          shown = true
        end
        function room:askToUseActiveSkill(owner, params)
          assert(owner == me and params.skill_name == 'discard_skill' and params.cancelable == false)
          local d = params.extra_data
          assert(d.include_equip == false and d.num == 1 and d.min_num == 1)
          asked = true
          if malformed then return true, {cards = malformed} end
          local reply = ask('AskForUseActiveSkill', {'discard_skill', params.prompt, false, d})
          return true, {cards = reply.card.subcards}
        end
        function room:tableRandomPick(ids, n)
          assert(n == 1 and malformed)
          return {ids[1]}
        end
        local initial = #hand
        room.discard_pile = {}
        room.moveCards = moves[2].moveCards
        room.getCardOwner = require('ltk.core.room.abstract_room').getCardOwner
        for _, id in ipairs(hand) do room.owner_map[id] = me.id end
        room.applyMoveInfo = manager.applyMoveInfo
        local before, after, tracked = 0, 0, 0
        for _, p in ipairs(players) do
          p.card_tracker = {applyMoveDatas = function(_, batch)
            assert(batch[1].from == me and #room.discard_pile == 1)
            tracked = tracked + 1
          end}
        end
        function room.logic:trigger(event)
          if event == fk.BeforeCardsMove then before = before + 1 end
          if event == fk.AfterCardsMove then after = after + 1 end
        end
        function room:notifyMoveCards(_, batch)
          local move = batch[1]
          assert(shown and move.skillName == 'ld__zhiyu' and move.from == me and move.proposer == me)
          assert(move.moveReason == fk.ReasonDiscard and move.toArea == Card.DiscardPile)
          assert(#batch == 1 and #move.moveInfo == 1 and move.moveInfo[1].fromArea == Player.Hand)
          local id = move.moveInfo[1].cardId
          assert(room:getCardArea(id) == Card.DiscardPile and not room:getCardOwner(id))
          thrown = thrown + 1
        end
        -- Only replace the event scheduler. Translate the request and run
        -- MoveCards:main with the production numeric owner map.
        local create = moves[1].create
        moves[1].create = function(_, batch)
          return {exec = function()
            return nil, moves[1].main({room=room, data=batch, id=1})
          end}
        end
        skill.on_use(nil, nil, enemy, enemy, {from = source})
        moves[1].create = create
        assert(before == expected and after == expected and tracked == #players * expected)
        assert(me:getHandcardNum() == initial - expected and #room.discard_pile == expected)
        assert(enemy:getHandcardNum() == #start)
        assert(shown and thrown == expected and asked == prompt)
      end
      check({red}, peach, {black,jink}, me, 1, true)
      check({red}, peach, {black,jink}, me, 1, true, {})
      check({red}, peach, {black,jink}, me, 1, true, {red})
      check({red}, peach, {black,jink}, me, 1, true, {black,black})
      check({red}, black, {jink,peach}, me, 0, false)
      check({}, black, {red}, me, 1, false)
      check({red}, peach, {}, me, 0, false)
      check({red}, peach, {black}, nil, 0, false)
      local cost = require('ltk.server.ai.tqsvn.shared.retaliation').cost
      local planner = require 'ltk.server.ai.tqsvn.turn_planner'
      assert(planner.modelsConversion('xuanhuo__hs__longdan') and planner.modelsConversion('xuanhuo__hs__wusheng'))
      local prev, fake = enemy.hasSkill, enemy.isFakeSkill
      enemy.hasSkill = function(_, id) return id == 'ld__zhiyu' end
      enemy.isFakeSkill = function() return false end
      put(enemy, Player.Hand, {})
      put(me, Player.Hand, {black, peach})
      local damage = {from=me, to=enemy, card=Fk:getCardById(black), damage=1}
      local logic = {ai=ai}
      local weapon = require 'ltk.server.ai.tqsvn.weapon_tactics'
      local virtual = Fk:cloneCard('slash')
      virtual:addSubcard(black)
      assert(not weapon.payment(ai, {black,black}, 1, enemy, virtual, nil))
      local risk = cost(logic, damage, 2)
      logic.setupMaterials = {[peach]=true}
      assert(risk > cost(logic, damage, 2))
      enemy.isFakeSkill = function() return true end
      assert(cost(logic, damage, 2) == 0)
      enemy.hasSkill, enemy.isFakeSkill = prev, fake
      me.dead = true
      check({red}, peach, {black}, me, 0, false)
      return true
    `);
  } finally {
    runtime.close();
  }
});

test('Hợp Tung validates the deck, selection, compensation and SmartAI reply', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    // Use the mounted runtime's actual sender, including the Card Wire variant.
    const source = fs.readFileSync(path.resolve('../../runtime/packages/freekill-core/ltk/server/room.lua'), 'utf8');
    const sender = source.match(/^function Room:setCardMark\([\s\S]*?^end$/m)?.[0];
    assert.ok(sender);
    runtime.eval(String.raw`${playFixture}
      local Room = room
      ${sender}
      local H = require 'packages.hegemony.util'
      local mode = Fk.game_modes.new_heg_mode
      local skill = assert(Fk.skills['alliance&'])
      FileIO.cd('packages/freekill-core')
      GameLogic = GameLogic or require 'ltk.server.gamelogic'
      local marks = require 'ltk.server.tqsvn_card_marks'
      FileIO.cd('../..')
      local logic = mode.logic()
      function room:shuffleTable() end
      function room:doBroadcastNotify() end
      function room:prepareDrawPile()
        self.draw_pile, self.void = mode:buildDrawPile()
        for _, id in ipairs(self.draw_pile) do self.card_place[id] = Card.DrawPile end
        for _, id in ipairs(self.void) do self.card_place[id] = Card.Void end
      end
      local function check(skip, count, kinds, outside)
        room.card_marks = {}
        room.disabled_packs = table.simpleClone(Fk.game_mode_disabled.new_heg_mode)
        if skip then table.insert(room.disabled_packs, skip) end
        logic.prepareDrawPile({room = room})
        local ids, names = {}, {}
        for _, id in ipairs(room.draw_pile) do
          local card = Fk:getCardById(id)
          if card:hasMark('@@alliance') then
            table.insert(ids, id)
            table.insertIfNeed(names, card.name)
          end
        end
        assert(#ids == count and #names == kinds)
        assert(#table.filter(room.void, function(id)
          return Fk:getCardById(id):hasMark('@@alliance')
        end) == outside)
        return ids
      end
      assert(#H.allianceCards == 15)
      check('lord_cards', 15, 9, 0)
      check('strategic_advantage', 0, 0, 0)
      local ids = check(nil, 14, 8, 1)
      local total = 0
      for _, n in pairs(room._hegCardCounts) do total = total + n end
      assert(total == #room.draw_pile and room._hegCardCounts.jingfan == nil)
      local sent = {}
      function room:doBroadcastNotify() error('private mark was broadcast') end
      function room:notifyPrivatePhysical(owner, physical, command, data)
        assert(physical == owner._splayer and command == 'SetCardMark')
        assert(data[1] == ids[1] and data[2] == '@@alliance-public' and data[3] ~= 0)
        assert(self:getCardOwner(data[1]) == owner)
        table.insert(sent, owner)
      end
      me._splayer = { getState = function() return fk.Player_Online end }
      enemy._splayer = { getState = function() return fk.Player_Online end }
      room:setCardMark(Fk:getCardById(ids[1]), '@@alliance-public', 1)
      marks.resend(room, ids[1])
      assert(#sent == 0)
      put(enemy, Player.Hand, {ids[1]})
      marks.resend(room, ids[1])
      put(enemy, Player.Hand, {})
      put(me, Player.Hand, ids)
      marks.resend(room, ids[1])
      assert(#sent == 2 and sent[1] == enemy and sent[2] == me)
      me._splayer, enemy._splayer = nil, nil
      me:addFakeSkill('alliance&')
      local selected = {ids[1], ids[2], ids[3]}
      assert(skill:canUse(me) and skill:feasible(me, {enemy}, selected))
      assert(not skill:cardFilter(me, ids[4], selected, {}))
      assert(not skill:cardFilter(me, ids[1], {ids[1]}, {}))
      assert(not skill:targetFilter(me, me, {}, selected))
      assert(not skill:targetFilter(me, ally, {}, selected))
      local drawn = 0
      function room:moveCardTo(cards, area, target, reason, name, _, visible)
        assert(visible and target == enemy and area == Card.PlayerHand and #cards == 3)
      end
      function me:drawCards(n) drawn = drawn + n end
      enemy.kingdom = 'unknown'
      assert(skill:targetFilter(me, enemy, {}, selected))
      skill:onUse(room, {from = me, tos = {enemy}, cards = selected})
      assert(drawn == 0)
      enemy.kingdom, me.kingdom = 'shu', 'unknown'
      assert(not skill:targetFilter(me, enemy, {}, selected))
      me.kingdom = 'wei'
      skill:onUse(room, {from = me, tos = {enemy}, cards = selected})
      assert(drawn == 3)
      me:addSkillUseHistory('alliance&', 1)
      assert(not skill:canUse(me))
      me:addSkillUseHistory('alliance&', -1)
      ai.command, ai.data = 'PlayCard', {}
      ai.handler = Play:new(me, {})
      ai.handler:setup()
      ai:selectSkill('alliance&', true)
      for _, id in ipairs(selected) do ai:selectCard(id, true) end
      assert(not table.contains(ai:getEnabledCards(), ids[4]))
      ai:selectTarget(enemy, true)
      assert(ai:okButtonEnabled())
      ClientInstance = room
      room.current_request_handler = ai.handler
      local function preview(expected)
        local delta = { _type = 'RoomScene' }
        __host_client:notifyUI('UpdateRequestUI', delta)
        assert(delta._prompt == 'Hợp Tung · Đã chọn 3/3 · Rút bù ' .. expected .. ' lá', delta._prompt)
      end
      preview(3)
      enemy.kingdom = 'unknown'
      preview(0)
      enemy.kingdom, enemy.role = 'wild', 'wei'
      preview(0)
      enemy.role = 'shu'
      preview(3)
      enemy.kingdom = 'shu'
      room.current_request_handler, ClientInstance = nil, nil
      ai:unSelectAll()
      local function marked(name)
        return table.filter(ids, function(id) return Fk:getCardById(id).name == name end)
      end
      local jink = marked('jink')[1]
      put(me, Player.Hand, {jink})
      assert(ask('PlayCard', {}) == '__cancel')
      local spare = marked('thunder__slash')
      local other = table.find(Fk.cards, function(c) return c.name == 'jink' and c.id ~= jink end)
      put(me, Player.Hand, {spare[1], spare[2], jink, other.id, cardId('nullification')})
      put(enemy, Player.Hand, {black, red})
      me:addCardUseHistory('slash', 1)
      local reply = ask('PlayCard', {})
      assert(reply.card.skill == 'alliance&' and reply.targets[1] == enemy.id)
      assert(#reply.card.subcards > 0 and #reply.card.subcards <= 2)
      for _, id in ipairs(reply.card.subcards) do assert(table.contains(spare, id)) end
      return true
    `);
  } finally {
    runtime.close();
  }
});

test('Quốc Chiến SmartAI plays or responds with every enabled card through Lua handlers', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const results = runtime.eval<Record<string, boolean>>(String.raw`
${playFixture}
      -- Planner unit contracts. Scores are controlled, replies use real card IDs.
      do
        FileIO.cd('packages/freekill-core')
        local Planner = require 'ltk.server.ai.tqsvn.turn_planner'
        FileIO.cd('../..')
        local function offer(plan, name, score, targets)
          local card = Fk:getCardById(cardId(name))
          local reply = {card = card.id, targets = targets or {}}
          Planner.offer(plan, ai, reply, score, card.skill.name, card)
          return reply
        end
        local setup = Planner.new()
        local gear = offer(setup, 'crossbow', 100)
        local draw = offer(setup, 'ex_nihilo', 90)
        assert(Planner.choose(setup, ai, gear, 100).reply == draw, 'draw before close equipment choice')
        assert(Planner.choose(setup, ai, gear, 100).reply == draw, 'repeatable planning')
        assert(not Planner.choose(setup, ai, gear, 24), 'preserve recast threshold')
        me.hp = 1
        assert(not Planner.choose(setup, ai, gear, 100), 'do not defer at critical HP')
        me.hp = 3
        assert(not Planner.choose(setup, ai, {card = {skill = 'test'}}, 100), 'virtual owner wins')
        local tie = Planner.new()
        offer(tie, 'ex_nihilo', 30)
        local selected = offer(tie, 'crossbow', 100)
        offer(tie, 'indulgence', 100, {enemy.id})
        assert(Planner.choose(tie, ai, selected, 100).reply == selected, 'incumbent wins ties')
        local firePlan = Planner.new()
        local strip = offer(firePlan, 'dismantlement', 110, {enemy.id})
        local fire = offer(firePlan, 'fire_attack', 95, {enemy.id})
        put(enemy, Player.Hand, {black})
        put(me, Player.Hand, {fire.card, strip.card, red})
        assert(Planner.choose(firePlan, ai, strip, 110).reply == fire, 'preserve fire target hand')
        put(enemy, Player.Hand, {})
        put(me, Player.Hand, {})
        local combined = Planner.new()
        local hit = offer(combined, 'fire__slash', 100, {enemy.id})
        local chain = offer(combined, 'iron_chain', 60, {enemy.id, ally.id})
        local wine = offer(combined, 'analeptic', 70)
        local oldHandler, oldMem = ai.handler, ai.mem
        ai.handler, ai.mem = {}, {}
        put(me, Player.Hand, {hit.card, chain.card, wine.card})
        local choice = Planner.choose(combined, ai, hit, 100)
        assert(choice and choice.reply == wine, 'avoid chaining ally into attack')
        allyIsEnemy = true
        choice = Planner.choose(combined, ai, hit, 100)
        assert(choice and choice.reply == chain, 'chain before drinking against two enemies')
        assert(not enemy.chained and not ally.chained and (me.drank or 0) == 0 and
          me.hp == 3 and enemy.hp == 3 and ally.hp == 3 and not ai.mem.analeptic_consumed,
          'projections must not mutate the room')
        allyIsEnemy = false
        do
          local weak = Planner.new()
          local strike = offer(weak, 'fire__slash', 20, {enemy.id})
          local drink = offer(weak, 'analeptic', 10)
          local link = offer(weak, 'iron_chain', 10, {enemy.id, ally.id})
          put(me, Player.Hand, {strike.card, drink.card, link.card})
          assert(Planner.beforeRecast(weak, ai, strike, 20).reply == drink, 'weak Slash can justify wine before recast')
          allyIsEnemy = true
          assert(Planner.beforeRecast(weak, ai, strike, 20).reply == link, 'weak elemental Slash can justify chain before recast')
          allyIsEnemy = false
          me.hp = 1
          assert(not Planner.beforeRecast(weak, ai, strike, 20), 'no speculative low-value setup at critical HP')
          me.hp = 3
        end
        -- V3 P0-01: a confirmed converted Slash and wine may share a material.
        do
          local mixed = Planner.new()
          local wineReply = offer(mixed, 'analeptic', 70)
          local skill = Fk.skills['spear_skill&']
          local material = cardId('nullification')
          local spare = cardId('lightning')
          local function conversion(ids, secondary)
            local card = skill:viewAs(me, ids)
            local reply = {card = {skill = skill.name, subcards = ids}, targets = {enemy.id}, card_objs = secondary}
            Planner.offerConversion(mixed, ai, reply, 100, skill.name, card)
            return reply, card
          end
          put(me, Player.Hand, {wineReply.card, material, spare})
          local overlap = conversion({wineReply.card, material})
          assert(not Planner.chooseConvertedAttack(mixed, ai, overlap, 100), 'never consume wine twice')
          local distinct, card = conversion({material, spare})
          assert(Planner.chooseConvertedAttack(mixed, ai, distinct, 100).reply == wineReply,
            'prepare a converted Slash with independent wine')
          assert(not Planner.chooseConvertedAttack(mixed, ai, distinct, 24), 'preserve recast threshold')
          me.hp = 1
          assert(not Planner.chooseConvertedAttack(mixed, ai, distinct, 100), 'preserve emergency wine')
          me.hp = 3
          assert(not Planner.materials(ai, {card = distinct.card, card_objs = {}}, card), 'secondary menu remains opaque')
          assert(not Planner.materials(ai, {card = distinct.card, interaction_data = 'choice'}, card))
          assert(not Planner.materials(ai, {card = {skill = skill.name, subcards = {spare, material}}}, card))
          local duplicate = skill:viewAs(me, {material, material})
          assert(not Planner.materials(ai, {card = {skill = skill.name, subcards = {material, material}}}, duplicate))
          put(me, Player.Hand, {wineReply.card, material})
          assert(not Planner.chooseConvertedAttack(mixed, ai, distinct, 100), 'material no longer available')
          put(me, Player.Hand, {})
          assert(not enemy.chained and not ally.chained and (me.drank or 0) == 0 and enemy.hp == 3,
            'mixed projection must not mutate room state')
        end
        local againstTax = Planner.new()
        local taxedHit = offer(againstTax, 'slash', 100, {enemy.id})
        offer(againstTax, 'analeptic', 70)
        local oldSkills = enemy.player_skills
        enemy.player_skills = {Fk.skills.xiangle}
        put(me, Player.Hand, {taxedHit.card, wine.card})
        local taxed = Planner.choose(againstTax, ai, taxedHit, 100)
        assert(taxed and taxed.reply == taxedHit, 'cannot pay Xiangle with consumed wine')
        enemy.player_skills = oldSkills
        -- V2: use the real PlayCard handler, no knowledge of the enemy's hand.
        local dismantle, snatch = cardId('dismantlement'), cardId('snatch')
        local bow, sword, diagram = cardId('crossbow'), cardId('qinggang_sword'), cardId('eight_diagram')
        local function openWith(hand, expected, label)
          put(me, Player.Hand, hand)
          local reply = ask('PlayCard', {})
          assert(type(reply) == 'table' and reply.card == expected, label)
          assert(not ai.mem.collectTurnEquipment and not ai.mem.slashOptions)
        end
        put(enemy, Player.Hand, {cardId('jink')})
        openWith({black, dismantle}, dismantle, 'remove possible Jink first')
        openWith({black, snatch}, snatch, 'obtain possible Jink first')
        enemy.player_skills = {Fk.skills.hs__kongcheng}
        openWith({black, dismantle}, black, 'do not activate Kongcheng')
        enemy.player_skills = oldSkills
        put(enemy, Player.Hand, {})
        put(enemy, Player.Equip, {diagram})
        enemy.player_skills = {Fk.skills['#eight_diagram_skill']}
        openWith({black, sword, bow}, sword, 'bypass Eight Diagram before Slash')
        put(enemy, Player.Equip, {})
        enemy.player_skills = oldSkills
        openWith({black, red, bow}, bow, 'prepare repeated Slash')
        local oldDistance = me.distanceTo
        me.distanceTo = function(_, p) return p == enemy and 2 or 1 end
        openWith({black, sword, diagram}, sword, 'open range before unrelated armor')
        local horse = cardId('chitu')
        openWith({black, horse, diagram}, horse, 'open range with offensive mount')
        me.distanceTo = oldDistance
        do
          local male, female, other = me.gender, enemy.gender, ally.gender
          local twin, axe, tri, hal = cardId('double_swords'), cardId('axe'), cardId('triblade'), cardId('sa__halberd')
          local phoenix, spare, payment = cardId('dragon_phoenix'), cardId('lightning'), cardId('nullification')
          me.gender, enemy.gender = General.Male, General.Female
          openWith({black, twin}, twin, 'opposite genders before Slash')
          do
            local weak = Planner.new()
            local hit = offer(weak, 'slash', 20, {enemy.id})
            local sword = offer(weak, 'double_swords', 5)
            assert(Planner.beforeRecast(weak, ai, hit, 20).reply == sword)
            assert(not Planner.beforeRecast(weak, ai, sword, 5))
            assert(not Planner.beforeRecast(weak, ai, {card = {skill = 'test'}}, 20))
            enemy.gender = General.Male
            assert(not Planner.beforeRecast(weak, ai, hit, 20))
            enemy.gender = General.Female
          end
          local oldEvent = room.logic.getCurrentEvent
          room.logic.getCurrentEvent = function() return {data = {to = enemy}} end
          assert(ask('AskForSkillInvoke', {'#double_swords_skill', ''}) == '1', 'activate twin swords')
          room.logic.getCurrentEvent = oldEvent
          me.gender, enemy.gender = General.Female, General.Male
          openWith({black, twin}, twin, 'reverse genders before Slash')
          me.gender = General.Male
          openWith({black, twin}, black, 'same gender does not enable sword')
          put(enemy, Player.Hand, {cardId('jink')})
          openWith({black, phoenix}, phoenix, 'force discard before Slash')
          openWith({black, axe}, black, 'axe cannot pay with itself and Slash')
          enemy.hp = 1
          openWith({black, axe, spare, payment}, axe, 'axe has two spare cards')
          enemy.hp = 3
          put(enemy, Player.Hand, {})
          allyIsEnemy, ally.kingdom, ally.gender = true, 'wu', General.Female
          put(ally, Player.Hand, {cardId('jink')})
          openWith({black, twin}, twin, 'plan for an alternative target of opposite gender')
          put(ally, Player.Hand, {})
          openWith({black, tri, red}, tri, 'triblade has an adjacent enemy and spare Slash')
          openWith({black, tri}, black, 'triblade needs spare card')
          openWith({black, hal}, hal, 'halberd benefits from distinct factions')
          room.current_cost_skill = Fk.skills['#sa__halberd_skill']
          local function extraVictims()
            return ask('AskForUseActiveSkill', {'#sa__halberd_active', '#sa__halberd-ask', true,
              {orig_tos = {me.id}, targets = {enemy.id, ally.id}}})
          end
          local more = extraVictims()
          assert(type(more) == 'table' and #more.targets == 2 and more.targets[1] ~= more.targets[2],
            'collect both enabled additional factions')
          ally.kingdom = enemy.kingdom
          assert(#extraVictims().targets == 1, 'refresh halberd choices after every selection')
          room.current_cost_skill = nil
          openWith({black, hal}, black, 'halberd cannot add same faction')
          ally.kingdom = 'wu'
          put(me, Player.Hand, {black})
          put(me, Player.Equip, {twin})
          assert(ask('PlayCard', {}).targets[1] == ally.id, 'prefer opposite gender on equal damage')
          put(me, Player.Equip, {})
          me.distanceTo = function(_, p) return p == enemy and 2 or 1 end
          enemy.hp = 1
          for _, name in ipairs({'chitu', 'dayuan', 'zixing', 'jingfan', 'liulongcanjia', 'tianlu'}) do
            local mount = cardId(name)
            openWith({black, mount}, mount, 'reach wounded enemy with ' .. name)
            room.owner_map[mount], room.card_place[mount] = nil, nil
          end
          put(me, Player.Hand, {black})
          put(me, Player.Equip, {horse})
          me.distanceTo = oldDistance
          assert(ask('PlayCard', {}).targets[1] == enemy.id, 'new target after mount')
          put(me, Player.Equip, {})
          enemy.hp, allyIsEnemy, ally.kingdom = 3, false, 'wei'
          me.gender, enemy.gender, ally.gender = male, female, other
          for _, id in ipairs({twin, axe, tri, hal, phoenix, spare, payment}) do
            room.owner_map[id], room.card_place[id] = nil, nil
          end
        end
        do
          local Horizon = require 'ltk.server.ai.tqsvn.horizon'
          local oldSkills, otherSkills = me.player_skills, ally.player_skills
          local origGender, foeGender = me.gender, enemy.gender
          local owners, areas = room.owner_map, room.card_place
          room.owner_map, room.card_place = table.simpleClone(owners), table.simpleClone(areas)
          local spear, spare, payment = cardId('spear'), cardId('lightning'), cardId('nullification')
          local twin, blade = cardId('double_swords'), cardId('ice_sword')
          local dodge, peach = cardId('jink'), cardId('peach')
          me.gender, enemy.gender = General.Male, General.Female
          me.hp = 1
          openWith({black, twin}, twin, 'critical: safe setup before Slash')
          openWith({black, twin, peach}, peach, 'critical: preserve healing')
          assert(not Horizon.material(ai, dodge) and not Horizon.material(ai, peach))
          me.hp = 3
          openWith({black, red, twin, bow}, twin, 'use sword effect before later crossbow')
          put(me, Player.Equip, {twin})
          openWith({black, red, bow}, black, 'spend ordinary Slash before switching weapons')
          me:addCardUseHistory('slash', 1)
          openWith({red, bow}, bow, 'switch to crossbow after using ordinary Slash')
          put(me, Player.Equip, {bow})
          me.player_skills = {Fk.skills['#crossbow_skill']}
          local mods = room.status_skills[TargetModSkill]
          local crossbow = Fk.skills['#crossbow_skill']
          local mod = crossbow:isInstanceOf(TargetModSkill) and crossbow or table.find(
            Fk.related_skills['#crossbow_skill'] or {}, function(skill) return skill:isInstanceOf(TargetModSkill) end)
          room.status_skills[TargetModSkill] = {assert(mod)}
          openWith({red}, red, 'second Slash must come from real enabled targets')
          room.status_skills[TargetModSkill] = mods
          me:addCardUseHistory('slash', -1)
          me.player_skills = oldSkills
          put(me, Player.Equip, {blade})
          openWith({black, twin}, twin, 'upgrade an occupied weapon slot for this strike')
          put(me, Player.Equip, {bow})
          me.player_skills = {Fk.skills['#crossbow_skill']}
          openWith({black, red, twin}, black, 'retain crossbow for second Slash')
          me.player_skills = oldSkills
          put(me, Player.Equip, {})
          openWith({spear, spare, payment, diagram}, spear, 'forecast spear from spare cards')
          put(me, Player.Equip, {spear})
          me.player_skills = {Fk.skills['spear_skill&']}
          put(me, Player.Hand, {spare, payment})
          local attack = ask('PlayCard', {})
          assert(type(attack) == 'table' and type(attack.card) == 'table' and
            attack.card.skill == 'spear_skill&' and #attack.card.subcards == 2 and
            attack.targets[1] == enemy.id, 'execute real spear conversion after equip')
          me.player_skills = oldSkills
          put(me, Player.Equip, {})
          allyIsEnemy, ally.kingdom = true, 'shu'
          put(ally, Player.Hand, {dodge})
          local function liegong(p)
            local options = {'hs__liegong_disresponsive', 'hs__liegong_damage', 'Cancel'}
            return ask('AskForChoice', {options, options, 'hs__liegong', '#hs__liegong-invoke::' .. p.id})
          end
          assert(liegong(enemy) == 'hs__liegong_damage', 'Liegong adds damage against empty hand')
          put(me, Player.Equip, {cardId('sa__halberd')})
          me.player_skills = {Fk.skills['#sa__halberd_skill'], Fk.skills.hs__liegong}
          assert(liegong(ally) == 'hs__liegong_disresponsive', 'protect multi-target strike')
          me.player_skills = oldSkills
          put(me, Player.Equip, {})
          local unaided = Horizon.rescue(ai, enemy)
          ally.player_skills = {Fk.skills.jijiu}
          assert(Horizon.rescue(ai, enemy) > unaided, 'public Jijiu increases rescue risk')
          ally.player_skills = otherSkills
          ally.kingdom = 'wu'
          room.current_cost_skill = Fk.skills['#sa__halberd_skill']
          local function extend()
            return ask('AskForUseActiveSkill', {'#sa__halberd_active', '#sa__halberd-ask', true,
              {orig_tos = {enemy.id}, targets = {ally.id}}})
          end
          local plus = extend()
          assert(type(plus) == 'table' and plus.targets[1] == ally.id, 'take bounded dodge risk')
          enemy.hp = 1
          assert(extend() == '__cancel', 'protect lethal strike from additional dodge risk')
          room.current_cost_skill = nil
          enemy.hp = 3
          put(me, Player.Hand, {})
          local exposed = Horizon.outlook(ai)
          put(me, Player.Hand, {peach, payment})
          assert(Horizon.outlook(ai) < exposed, 'keep defense for counterplay')
          allyIsEnemy, ally.kingdom = false, 'wei'
          assert(liegong(ally) == 'Cancel', 'never enhance friendly damage')
          local dist = ally.distanceTo
          ally.distanceTo = function(_, p) return p == enemy and 2 or 1 end
          local _, help = Horizon.outlook(ai)
          assert(help > 0, 'Six Swords opens a new allied attack')
          ally.distanceTo = dist
          put(ally, Player.Hand, {})
          put(me, Player.Hand, {})
          me.gender, enemy.gender = origGender, foeGender
          room.owner_map, room.card_place = owners, areas
        end
        local vine, fan = cardId('vine'), cardId('fan')
        put(enemy, Player.Equip, {vine})
        enemy.player_skills = {Fk.skills['#vine_skill']}
        openWith({hit.card, dismantle}, hit.card, 'retain Vine for fire damage')
        openWith({black, fan, diagram}, fan, 'equip Fan against Vine')
        put(enemy, Player.Equip, {})
        enemy.player_skills = oldSkills
        for _, id in ipairs({vine, fan, horse, bow, sword, diagram, snatch, dismantle, cardId('jink')}) do
          room.owner_map[id], room.card_place[id] = nil, nil
        end
        ai.handler, ai.mem = oldHandler, oldMem
        put(me, Player.Hand, {})
        for _, id in ipairs({black, red, fire.card, strip.card, hit.card, chain.card, wine.card, taxedHit.card}) do
          room.owner_map[id], room.card_place[id] = nil, nil
        end
      end

      local function hegemonyMarks()
        local fish, vanguard, companion, wild = 'yinyangfish_skill&', 'vanguard_skill&', 'companion_skill&', 'wild_skill&'
        local wine = 'ol_heg__chunlao_other&'
        local effects = {
          [fish] = '@!!yinyangfish', [vanguard] = '@!!vanguard',
          [companion] = '@!!companion', [wild] = '@!!wild',
        }
        local function enable(...)
          me.player_skills = table.map({...}, function(name) return (assert(Fk.skills[name], name)) end)
          for _, counter in pairs(effects) do me.mark[counter] = 0 end
          for _, name in ipairs({...}) do if effects[name] then me.mark[effects[name]] = 1 end end
        end
        local function played(name, option)
          local reply = ask('PlayCard', {})
          assert(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == name
            and reply.interaction_data == option, 'expected ' .. name .. '/' .. tostring(option) ..
            ', got ' .. json.encode(reply) .. ' (' .. tostring(ai._ai_last_metric_reason) .. ')')
          assert(#reply.card.subcards == 0)
          return reply
        end
        put(me, Player.Hand, {})
        local oldEnemy, oldEnemyDeputy = enemy.general, enemy.deputyGeneral
        local oldAlly, oldAllyDeputy = ally.general, ally.deputyGeneral
        enemy.general, ally.general = 'anjiang', 'caocao'
        enemy.deputyGeneral, ally.deputyGeneral = 'anjiang', 'liubei'
        enable(fish, vanguard, companion, wild)
        assert(played(vanguard).targets[1] == enemy.id)
        local slots = {'known_both_main', 'known_both_deputy'}
        local look = '#known_both-choice::' .. enemy.id
        assert(ask('AskForChoice', {slots, slots, vanguard, look}) == 'known_both_main')
        local viewed = ask('CustomDialog', {component = {
          url = 'packages/hegemony/qml/KnownBothBox.qml',
          model = {url = 'packages/utility/qml/models/ChooseGeneralsAndChoiceModel.qml', prop = {
            cards = {'heg__liubei', 'anjiang'}, min = 0, max = 0, ok_options = {'OK'},
            prompt = '#ViewGeneral::' .. enemy.id .. ':' .. vanguard .. ':main',
          }},
        }})
        assert(type(viewed) == 'table' and viewed.choice == 'OK' and #viewed.cards == 0)
        assert(ask('AskForChoice', {slots, slots, vanguard, look}) == 'known_both_deputy')
        enable(wild)
        assert(played(wild, 'wild_vanguard').targets[1] == enemy.id)
        enemy.general, enemy.deputyGeneral = 'liubei', 'guanyu'
        assert(#played(wild, 'wild_vanguard').targets == 0)
        put(me, Player.Hand, {cardId('jink'), cardId('peach'), cardId('nullification')})
        played(wild, 'draw2')
        put(me, Player.Hand, {})
        enable(companion)
        assert(#played(companion, 'draw2').targets == 0)
        me.hp = 1
        played(companion, 'companion_peach')
        enable(fish)
        played(fish)
        enable(fish, companion, wine)
        local function rescue(target, pattern)
          return ask('AskForUseCard', {'peach', pattern, '#AskForPeaches:2::1', true, {
            analepticRecover = true, fix_targets = {target.id}, must_targets = {target.id},
          }})
        end
        local function rescueSkill(target, pattern, expected)
          local reply = rescue(target, pattern)
          assert(type(reply) == 'table' and reply.card.skill == expected,
            'rescue expected ' .. expected .. ', got ' .. json.encode(reply))
          return reply
        end
        assert(rescueSkill(me, 'peach,analeptic', wine).interaction_data == 'yinyangfish')
        me.hp, enemy.hp = 3, 2
        put(me, Player.Hand, {cardId('fire__slash')})
        played(wine, 'yinyangfish')
        put(me, Player.Hand, {})
        enable(companion, wild)
        ally.hp, enemy.hp = 0, 0
        rescueSkill(ally, 'peach', companion)
        assert(rescue(enemy, 'peach') == '__cancel')
        local peach, jink = cardId('peach'), cardId('jink')
        enable(fish, wild)
        me.hp, me.phase = 1, Player.Discard
        put(me, Player.Hand, {peach, jink})
        assert(ask('AskForSkillInvoke', {fish, '#yinyangfish_max-ask'}) == '1')
        me.mark[MarkEnum.AddMaxCardsInTurn] = 2
        assert(ask('AskForSkillInvoke', {wild, '#wild_max-ask'}) == '__cancel')
        me.mark[MarkEnum.AddMaxCardsInTurn] = 0
        put(me, Player.Hand, {})
        assert(ask('AskForChoice', {{'companion', 'vanguard', 'Cancel'}, {}, 'm_heg__zhangwu',
          '#m_heg__zhangwu-invoke'}) == 'vanguard')
        assert(ask('AskForChoice', {{'MaxCards', 'draw1'}, {}, 'm_heg__zhangwu',
          '#m_heg__zhangwu-yinyangfish'}) == 'draw1')
        local loot = {'@!!yinyangfish', 'hand_card', 'Cancel'}
        local weapon = '#mobile__dragon_phoenix_skill'
        assert(ask('AskForChoice', {loot, loot, weapon,
          '#mobile__dragon_phoenix-invoke::' .. enemy.id}) == '@!!yinyangfish')
        assert(ask('AskForChoice', {loot, loot, weapon,
          '#mobile__dragon_phoenix-invoke::' .. ally.id}) == 'Cancel')
        enable()
        ai.hegemonySeenSlots = nil
        me.hp, enemy.hp, ally.hp, me.phase = 3, 3, 3, Player.Play
        enemy.general, enemy.deputyGeneral = oldEnemy, oldEnemyDeputy
        ally.general, ally.deputyGeneral = oldAlly, oldAllyDeputy
      end
      hegemonyMarks()

      local function strategicCoalitions()
        local fixtureRelation = ai.getFactionRelation
        ai.getFactionRelation = SmartAI.getFactionRelation
        local function board(kingdoms)
          while #players > 3 do table.remove(players) end
          for id, kingdom in ipairs(kingdoms) do
            local seat = players[id] or Player:new()
            players[id] = seat
            seat.room, seat.id, seat.seat = room, id, id
            seat.kingdom, seat.hp, seat.maxHp, seat.phase = kingdom, 3, 3, Player.Play
            seat.general, seat.shield, seat.dead = 'anjiang', 0, false
          end
          room.alive_players = players
          for id, seat in ipairs(players) do seat.next = players[id % #players + 1] end
        end
        local function protectsShu()
          return ai:getFactionRelation(enemy).strategic == 'counterweight'
        end
        local peach, nullification = cardId('peach'), cardId('nullification')
        local function counterIndulgence(target)
          local effect = {card = Fk:getCardById(cardId('indulgence')), to = target}
          room.logic.getCurrentEvent = function()
            return {event = GameEvent.CardEffect, findParent = GameEvent.findParent, data = effect}
          end
          put(me, Player.Hand, {nullification})
          local answer = ask('AskForUseCard', {'nullification', 'nullification',
            '#AskForNullification::' .. target.id .. ':indulgence', true, {}})
          room.logic.getCurrentEvent = nil
          return answer
        end
        local function rescueShu()
          return ask('AskForUseCard', {'peach', 'peach', '#AskForPeaches:2::1', true, {
            analepticRecover = true, fix_targets = {enemy.id}, must_targets = {enemy.id},
          }})
        end

        board({'wei', 'shu', 'wu', 'wu', 'wu', 'wu'})
        enemy.hp = 1
        assert(protectsShu() and not ai:isFriend(enemy) and not ai:isEnemy(enemy))
        assert(ai:getFactionRelation(enemy).state == 'enemy' and me:isEnemy(enemy))
        local dominant = players[6]
        assert(ai:getFactionAttitude(dominant) < -1)
        assert(SmartAI:new(dominant):getFactionAttitude(enemy) == -1)
        put(me, Player.Hand, {black})
        local attack = ask('PlayCard', {})
        assert(type(attack) == 'table' and attack.card == black and attack.targets[1] == dominant.id,
          'with Shu and Wu both in Slash range, target the dominant Wu seat')
        local counter = counterIndulgence(enemy)
        assert(type(counter) == 'table' and counter.card == nullification)
        assert(counterIndulgence(dominant) == '__cancel')
        enemy.hp = 0
        put(me, Player.Hand, {peach})
        local rescue = rescueShu()
        assert(type(rescue) == 'table' and rescue.card == peach, 'save Shu with the legal Peach reply')
        me.hp = 1
        assert(rescueShu() == '__cancel', 'reserve Peach when the bot is at one HP')
        me.hp, enemy.hp = 3, -1
        assert(rescueShu() == '__cancel', 'one Peach would not save the temporary ally')

        players[3].dead, players[4].dead = true, true
        room.alive_players = {me, enemy, players[5], players[6]}
        enemy.hp = 0
        put(me, Player.Hand, {peach})
        assert(not protectsShu() and ai:isEnemy(enemy) and rescueShu() == '__cancel')
        assert(counterIndulgence(enemy) == '__cancel')
        enemy.hp = 1
        put(me, Player.Hand, {black})
        local resumed = ask('PlayCard', {})
        assert(type(resumed) == 'table' and resumed.targets[1] == enemy.id,
          'resume ordinary targeting after the Wu majority collapses')

        board({'wei', 'shu', 'wu', 'wu', 'wu', 'wu', 'wei', 'shu'})
        assert(protectsShu(), '4-2-2 can be dominant without an absolute majority')
        players[5].kingdom, players[6].kingdom = 'unknown', 'unknown'
        assert(not protectsShu(), 'do not presume the faction of concealed seats')

        board({'wei', 'shu', 'wu', 'wu', 'wu', 'wu', 'wei', 'qun'})
        assert(protectsShu(), '4-2-1-1 can justify a temporary counterweight')
        assert(not me:isFriend(enemy) and ai:getFactionRelation(enemy).state == 'enemy',
          'counterweight does not change the rule-level relation')
        for index = 3, 6 do
          local seat = players[index]
          seat.hp, seat.shield = 1, 0
          put(seat, Player.Hand, {})
        end
        for _, seat in ipairs({me, players[7]}) do
          seat.hp, seat.shield = 5, 3
        end
        put(me, Player.Hand, {black, red, peach, nullification})
        assert(not protectsShu(), 'depleted plurality does not dominate healthier rivals')
        put(me, Player.Hand, {})

        board({'wei', 'shu', 'wu', 'wu', 'wu', 'wei', 'shu'})
        assert(not protectsShu(), 'ordinary resources on 3-2-2 are insufficient')
        players[3].general = 'ld__lordsunquan'
        assert(protectsShu(), 'a public lord can tip a borderline position')
        local Logic = require 'ltk.server.ai.logic'
        local lord, regular = players[3], players[4]
        lord.hp, regular.hp = 1, 1
        lord.shield, regular.shield = 3, 3
        local strikeLord, strikeRegular = Logic:new(ai), Logic:new(ai)
        strikeLord:setPlayerProperty(lord, 'hp', 0)
        strikeRegular:setPlayerProperty(regular, 'hp', 0)
        assert(strikeLord.benefit > strikeRegular.benefit, 'forcing a dominant lord into dying is more valuable')
        lord.hp, regular.hp, lord.shield, regular.shield = 3, 3, 0, 0
        players[3].general = 'anjiang'
        for index = 3, 5 do players[index].shield = 2 end
        assert(protectsShu(), 'public shields can make a plurality decisive')
        for index = 3, 5 do
          local seat = players[index]
          seat.kingdom, seat.role = 'wild', 'independent' .. index
        end
        assert(not protectsShu(), 'independent wild seats do not form a bloc')

        board({'wei', 'shu', 'wu', 'wu', 'wu', 'wu', 'wei', 'wei', 'shu', 'wu'})
        put(me, Player.Hand, {black})
        enemy.hp = 1
        assert(#room.alive_players == 10 and protectsShu(), '5-3-2 favors a coalition at ten seats')
        local tenSeatAttack = ask('PlayCard', {})
        assert(type(tenSeatAttack) == 'table' and tenSeatAttack.card == black
          and tenSeatAttack.targets[1] == players[10].id, 'Slash Wu across the ten-seat ring')
        players[9].kingdom = 'unknown'
        assert(not protectsShu(), 'a hidden tenth participant can prevent a confident plurality')
        players[9].kingdom = 'shu'
        players[3].kingdom = 'wei'
        assert(#room.alive_players == 10 and not protectsShu() and ai:isEnemy(enemy),
          'resume ordinary hostility at 4-4-2 while all ten seats remain alive')
        local tenSeatResumed = ask('PlayCard', {})
        assert(type(tenSeatResumed) == 'table' and tenSeatResumed.targets[1] == enemy.id,
          'Slash the vulnerable enemy once the coalition ends at ten seats')

        board({'wei', 'shu', 'wei'})
        ai.getFactionRelation = fixtureRelation
        put(me, Player.Hand, {})
        return true
      end
      local strategicCoalitionsPass = strategicCoalitions()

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
      do
        local hp, ehp, ahp = me.hp, enemy.hp, ally.hp
        me.hp, enemy.hp, ally.hp = 2, 2, 3
        put(me, Player.Equip, {})
        assert(not play('white_kylin'), 'do not strike only an ally with White Kylin')
        enemy.hp, ally.hp = 3, 2
        assert(play('white_kylin'), 'White Kylin punishes a healthier enemy')
        assert(enemy.hp == 3 and ally.hp == 2, 'White Kylin forecast must not change HP')
        me.hp, enemy.hp, ally.hp = hp, ehp, ahp
      end
      do
        local owners, areas, hand = room.owner_map, room.card_place, me:getCardIds('h')
        room.owner_map, room.card_place = table.simpleClone(owners), table.simpleClone(areas)
        put(me, Player.Equip, {cardId('siming_brush')})
        assert(not play('jade_seal'), 'do not replace brush and lose all HP')
        put(me, Player.Equip, {cardId('nine_tripod_cauldrons'), cardId('tianlu'), cardId('amiantus_robe')})
        assert(play('yangsui_spear', {black}), 'complete four relics before attacking')
        put(me, Player.Equip, {})
        put(me, Player.Hand, hand)
        room.owner_map, room.card_place = owners, areas
      end
      local verifiedReplacements = 0
      for index, card in ipairs(equipment) do
        assert(Equipment.hasProfile(card.name), 'missing rating for ' .. card.name)
        put(me, Player.Equip, {})
        assert(play(card.name), 'empty slot rejected ' .. card.name)
        local incumbent = card:clone()
        incumbent.id = -1000 - index
        Fk.printed_cards[incumbent.id] = incumbent
        put(me, Player.Equip, {incumbent.id})
        assert(not play(card.name), 'unnecessary duplicate replacement for ' .. card.name)

        local alternative = table.find(equipment, function(other)
          return other.sub_type == card.sub_type and other.name ~= card.name
        end) or card
        put(me, Player.Equip, {incumbent.id, alternative.id})
        room.logic.getCurrentEvent = function() return {data = {card = card}} end
        local choices = {'#EquipmentChoice:1::incumbent', '#EquipmentChoice:2::alternative'}
        local preferIncumbent = Equipment.replacementCost(ai, incumbent) < Equipment.replacementCost(ai, alternative)
        local offered = {choices[2], choices[1]}
        local replacement = ask('AskForChoice', {offered, offered, 'replace_equip'})
        assert(replacement == choices[preferIncumbent and 1 or 2], 'invalid replacement for ' .. card.name)
        verifiedReplacements = verifiedReplacements + 1
        room.logic.getCurrentEvent = nil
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
      local listEquipmentChoice = ask('AskForChoices',
        {replacementChoices, replacementChoices, {1, 1}, false, 'replace_equip', '#GameRuleReplaceEquipment'})
      assert(type(listEquipmentChoice) == 'table' and listEquipmentChoice[1] == equipmentChoice)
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
          put(me, Player.Equip, {})
          me.player_skills = {}
          local afterLoss = multiResponse('slash', 2, 2)
          checks.spearNeedsTwoSeparatePairs = afterLoss == '__cancel' and short == '__cancel' and type(first) == 'table'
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

        do
          local skill = Fk.skills.qingguo
          local old = {pattern = skill.pattern, viewAs = skill.viewAs, cardFilter = skill.cardFilter,
            enabledAtPlay = skill.enabledAtPlay, feasible = skill.feasible}
          local candidate, stale, playMaterial = 'jink', false, normalJink
          local blackMenuReads = 0
          room.getVirtCardId = require('ltk.core.room.card_manager').getVirtCardId
          room.next_virt_card_id = 10000
          skill.pattern = 'slash,jink'
          skill.enabledAtPlay = Util.TrueFunc
          skill.feasible = function(_, _, _, cards) return #cards == 1 end
          skill.cardFilter = function(_, _, id, selected)
            return #selected == 0 and (id == black or id == red or id == playMaterial)
          end
          skill.sub_data = function(_, _, cards)
            if #cards ~= 1 then return end
            if cards[1] == black and stale then blackMenuReads = blackMenuReads + 1 end
            return {Fk:cloneCard(cards[1] == black and blackMenuReads > 1 and 'peach' or candidate)}
          end
          skill.subCardFilter = function(_, _, _, selected) return #selected == 0 end
          skill.viewAs = function(_, _, cards, options)
            if not options or #options ~= 1 then return end
            local converted = Fk:cloneCard(options[1].name)
            converted:addSubcards(cards)
            return converted
          end
          local function resolved(reply, name, material)
            if type(reply) ~= 'table' or type(reply.card) ~= 'table' or not reply.card_objs then return false end
            local offered = cbor.decode(reply.card_objs[1])
            return reply.card.skill == skill.name and reply.card.subcards[1] == material and offered.name == name
          end

          me.player_skills = {skill}
          put(me, Player.Hand, {red})
          local valid = ask('AskForResponseCard', {'', 'jink', '', true, {}})
          assert(resolved(valid, 'jink', red), 'secondary response: ' .. tostring(ai._ai_last_metric_reason))
          local defense = ask('AskForUseCard', {'', 'jink', '', true, {}})
          assert(resolved(defense, 'jink', red), 'secondary use: ' .. tostring(ai._ai_last_metric_reason))
          candidate = 'slash'
          put(me, Player.Hand, {playMaterial})
          local attack = ask('PlayCard', {})
          assert(resolved(attack, 'slash', playMaterial), 'secondary PlayCard: ' .. tostring(ai._ai_last_metric_reason))
          checks.secondStageUsesLiveDashboard = resolved(valid, 'jink', red) and resolved(defense, 'jink', red)
            and resolved(attack, 'slash', playMaterial) and attack.targets[1] == enemy.id

          candidate = 'jink'
          local proposedMaterial, duplicate = red, nil
          function ai:findStrategyOfSkill(strategyType, name)
            if strategyType == Fk.Ltk.AI.ActiveStrategy and name == skill.name then
              return {makeReply = function()
                local material, option = {proposedMaterial}, {cbor.encode(Fk:cloneCard('jink'))}
                if duplicate == 'cost' then material[2] = proposedMaterial end
                if duplicate == 'object' then option[2] = option[1] end
                if duplicate == 'sparse' then material[3] = proposedMaterial end
                if duplicate == 'metadata' then option.extra = option[1] end
                return {card = {skill = skill.name, subcards = material},
                  card_objs = option, targets = {}}, 10000
              end}
            end
            return makeStrategy(self, strategyType, name)
          end
          put(me, Player.Hand, {red})
          local canonical = ask('AskForResponseCard', {'', 'jink', '', true, {}})
          checks.secondStageUsesLiveDashboard = checks.secondStageUsesLiveDashboard
            and resolved(canonical, 'jink', red) and cbor.decode(canonical.card_objs[1]).virt_id >= 10000
          for _, kind in ipairs({'cost', 'object', 'sparse', 'metadata'}) do
            duplicate = kind
            local clean = ask('AskForResponseCard', {'', 'jink', '', true, {}})
            assert(resolved(clean, 'jink', red) and #clean.card.subcards == 1 and #clean.card_objs == 1,
              'duplicate selection must fall back to a single legal reply: ' .. kind)
          end
          duplicate = nil
          stale, proposedMaterial = true, black
          put(me, Player.Hand, {black, red})
          local fallback = ask('AskForResponseCard', {'', 'jink', '', true, {}})
          put(me, Player.Hand, {black})
          local noFallback = ask('AskForResponseCard', {'', 'jink', '', true, {}})
          checks.secondStageRejectsStaleMenu = blackMenuReads > 1 and resolved(fallback, 'jink', red) and noFallback == '__cancel'
          ai.findStrategyOfSkill = nil
          for key, value in pairs(old) do skill[key] = value end
          skill.sub_data, skill.subCardFilter = nil, nil
        end

        do
          local longdan = Fk.skills.hs__longdan or Fk.skills.longdan
          local H = require 'packages.hegemony.util'
          local effect = assert(table.find(longdan:getSkeleton().effect_spec_list, function(spec)
            return spec[1] == fk.CardResponding
          end))[3]
          local oldLordSkill = H.hasHegLordSkill
          H.hasHegLordSkill = function(_, player, name) return player == me and name == 'shouyue' end
          me.player_skills = {longdan}
          put(me, Player.Hand, {black})
          local first = multiResponse('jink', 1, 3)
          put(me, Player.Hand, {})
          me.drawCards = function(_, n)
            assert(n == 1)
            put(me, Player.Hand, {normalJink, cardId('duel', Card.Black)})
            local granted = me:addSkill(Fk.skills.qingguo, longdan)
            assert(table.contains(granted, Fk.skills.qingguo))
          end
          local responding = {card = longdan:viewAs(me, {black})}
          local draws = effect.can_trigger(nil, nil, me, me, responding)
          if draws then effect.on_use(nil, nil, me, me, responding) end
          local second = multiResponse('jink', 2, 3)
          local gainedMaterial = cardId('duel', Card.Black)
          put(me, Player.Hand, {gainedMaterial})
          local afterGain = multiResponse('jink', 3, 3)
          me:loseSkill(Fk.skills.qingguo, longdan)
          assert(not me:hasSkill(Fk.skills.qingguo))
          local afterSkillLoss = multiResponse('jink', 3, 3)
          put(me, Player.Hand, {})
          local noReuse = multiResponse('jink', 4, 4)
          checks.responseResourcesRefreshed = type(first) == 'table' and first.card.subcards[1] == black and
            draws and type(second) == 'table' and second.card == normalJink and type(afterGain) == 'table' and
            afterGain.card.skill == 'qingguo' and afterGain.card.subcards[1] == gainedMaterial and
            afterSkillLoss == '__cancel' and noReuse == '__cancel'
          me.drawCards = nil
          me.player_skills = {}
          H.hasHegLordSkill = oldLordSkill
        end

        do
          local function skillEffect(name, event)
            return assert(table.find(Fk.skills[name]:getSkeleton().effect_spec_list, function(effect)
              return effect[1] == event
            end))[3]
          end
          local mingshi = skillEffect('mingshi', fk.DamageInflicted)
          local vineEffect = skillEffect('#vine_skill', fk.DamageInflicted)
          local cap = skillEffect('#silver_lion_skill', fk.DetermineDamageInflicted)
          local immune = skillEffect('#peace_spell_skill', fk.DetermineDamageInflicted)
          local oldGeneral = me.general
          me.general = 'anjiang'
          enemy.player_skills = {Fk.skills.mingshi, Fk.skills['#vine_skill'], Fk.skills['#silver_lion_skill']}
          ally.player_skills = {Fk.skills['#peace_spell_skill']}
          put(enemy, Player.Equip, {cardId('silver_lion'), cardId('vine')})
          put(ally, Player.Equip, {cardId('peace_spell')})
          room.sendLog, room.broadcastPlaySound, room.setEmotion = Util.DummyFunc, Util.DummyFunc, Util.DummyFunc

          local function compare(amount, expectedDamage, expectedChain)
            enemy.chained, ally.chained = true, true
            enemy.hp, enemy.shield = 3, 1
            local prediction = AIGameLogic:new(ai)
            prediction:damage{from = me, to = enemy, damage = amount, damageType = fk.FireDamage}

            -- Execute the package's real damage callbacks in their Lua stages.
            local native = DamageData:new{from = me, to = enemy, damage = amount, damageType = fk.FireDamage}
            for _, spec in ipairs({mingshi, vineEffect, cap}) do
              if spec.can_trigger(nil, nil, enemy, enemy, native) then
                spec.on_use(nil, nil, enemy, enemy, native)
              end
              if native.prevented then break end
            end
            if not native.prevented then
              local propagated = DamageData:new{from = me, to = ally, damage = native.damage,
                damageType = fk.FireDamage, chain = true}
              if immune.can_trigger(nil, nil, ally, ally, propagated) then
                immune.on_use(nil, nil, ally, ally, propagated)
              end
              assert(propagated.prevented)
            end

            return native.damage == expectedDamage and prediction:getProjectedProperty(enemy, 'hp') == 3
              and prediction:getProjectedProperty(enemy, 'shield') == 1 - native.damage
              and prediction:getProjectedProperty(enemy, 'chained') == expectedChain
              and prediction:getProjectedProperty(ally, 'chained') and prediction:getProjectedProperty(ally, 'hp') == 3
          end
          checks.damageStageStopsAndCaps = compare(1, 0, true) and compare(3, 1, false)

          local wine, fire = cardId('analeptic'), cardId('fire__slash')
          enemy.chained, ally.chained = false, false
          enemy.player_skills = {Fk.skills['#silver_lion_skill']}
          put(enemy, Player.Equip, {cardId('silver_lion')})
          put(me, Player.Hand, {wine, fire})
          local cappedAttack = ask('PlayCard', {})
          enemy.player_skills = {}
          put(enemy, Player.Equip, {})
          local boosted = ask('PlayCard', {})
          enemy.player_skills = {Fk.skills.xiangle}
          local preservesPayment = ask('PlayCard', {})
          enemy.player_skills = {}
          checks.wineComparesMarginalDamage = type(cappedAttack) == 'table' and cappedAttack.card == fire
            and type(boosted) == 'table' and boosted.card == wine
            and type(preservesPayment) == 'table' and preservesPayment.card == fire

          local fan = cardId('fan')
          put(me, Player.Equip, {fan})
          me.player_skills = {Fk.skills['#fan_skill']}
          room.logic.getCurrentEvent = function()
            return {data = {from = me, tos = {enemy}, card = Fk:getCardById(red), additionalDamage = 1}}
          end
          put(enemy, Player.Equip, {cardId('vine')})
          enemy.player_skills = {Fk.skills['#vine_skill']}
          room.askToSkillInvoke = function(_, owner, params)
            assert(owner == me and params.skill_name == '#fan_skill')
            return ask('AskForSkillInvoke', {params.skill_name, ''}) == '1'
          end
          local fanTrigger = Fk.skills['#fan_skill']
          local againstVine = fanTrigger:cost(nil, me, me, {})
          put(enemy, Player.Equip, {cardId('peace_spell')})
          enemy.player_skills = {Fk.skills['#peace_spell_skill']}
          local againstPeace = fanTrigger:cost(nil, me, me, {})
          checks.fanComparesArmorAtInvoke = againstVine and not againstPeace
          room.logic.getCurrentEvent, room.askToSkillInvoke = nil, nil
          put(me, Player.Equip, {})
          put(enemy, Player.Equip, {})
          me.player_skills, enemy.player_skills = {}, {}
          me.general, enemy.shield = oldGeneral, 0
          ally.player_skills = {}
          put(ally, Player.Equip, {})
          room.sendLog, room.broadcastPlaySound, room.setEmotion = nil, nil, nil
        end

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

          local tribladeArgs = {
            targets = {ally.id, enemy.id}, max_t_num = 1, min_t_num = 1, max_c_num = 1, min_c_num = 1,
            pattern = tostring(Exppattern{id = {supply, normalJink}}), skillName = '#triblade_skill',
          }
          local triblade = ask('AskForUseActiveSkill', {'ex__choose_skill', '#triblade-invoke::3', true, tribladeArgs})
          tribladeArgs.targets = {ally.id}
          local declinesFriendlyTarget = ask('AskForUseActiveSkill',
            {'ex__choose_skill', '#triblade-invoke::3', true, tribladeArgs})
          checks.tribladeChoosesAnEnemyAndAnExpendableCard = type(triblade) == 'table'
            and triblade.card.subcards[1] == supply and triblade.targets[1] == enemy.id
            and declinesFriendlyTarget == '__cancel'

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
          local checksRun, slashCount = 0, 0
          put(me, Player.Equip, {})
          put(enemy, Player.Equip, {})
          put(ally, Player.Equip, {})
          put(enemy, Player.Hand, {})
          put(ally, Player.Hand, {})
          me.player_skills, enemy.player_skills, ally.player_skills = {}, {}, {}
          local function offset(card, material)
            local slash = card.trueName == 'slash'
            local counter = card.trueName == 'nullification'
            local effect = CardEffectData:new{
              card = card, from = enemy, to = not counter and me or nil, tos = counter and {} or {me},
            }
            put(me, Player.Hand, material and {material} or {})
            local requested = false
            room.logic.getCurrentEvent = function()
              return {event = GameEvent.CardEffect, data = effect, findParent = GameEvent.findParent}
            end
            room.askToUseCard = function(_, player, params)
              assert(player == me and params.event_data == effect and params.pattern == 'jink')
              requested = true
              local reply = ask('AskForUseCard', {'jink', params.pattern, params.prompt, params.cancelable, {}})
              if type(reply) == 'table' then
                assert(reply.card == material)
                return {card = Fk:getCardById(reply.card), from = me, responseToEvent = effect}
              end
              assert(reply == '__cancel')
            end
            room.askToNullification = function(_, eligible, params)
              assert(params.event_data == effect and params.pattern == 'nullification')
              local prompt = counter and ('#AskForNullificationWithoutTo:' .. enemy.id .. '::') or
                ('#AskForNullification::' .. me.id .. ':')
              assert(params.prompt == prompt .. card.name)
              assert((eligible[1] == me) == (material ~= nil))
              requested = true
              if #eligible == 0 then return end
              local reply = ask('AskForUseCard',
                {'nullification', params.pattern, params.prompt, params.cancelable, params.extra_data})
              if type(reply) == 'table' then
                assert(reply.card == material)
                return {card = Fk:getCardById(reply.card), from = me}
              end
              assert(reply == '__cancel')
            end
            room.useCard = function(_, use)
              assert(use.responseToEvent == effect)
              if not slash then assert(use.toCard == card) end
              use.card.skill:onEffect(room, use)
            end
            card.skill:preEffect(room, effect)
            room.askToUseCard, room.askToNullification, room.useCard, room.logic.getCurrentEvent = nil, nil, nil, nil
            assert(requested, 'missing offset request for ' .. card.name)
            return effect.isCancellOut
          end
          local names = {}
          for _, card in ipairs(Fk.cards) do
            if not names[card.name] and not table.contains(Fk.game_mode_disabled.new_heg_mode, card.package.name) then
              names[card.name] = true
              if card.type == Card.TypeTrick then
                assert(not offset(card), 'offset without a response for ' .. card.name)
                checksRun = checksRun + 1
              elseif card.trueName == 'slash' then
                assert(not offset(card) and offset(card, normalJink), 'illegal dodge for ' .. card.name)
                slashCount = slashCount + 1
              end
            end
          end
          local countersHarm = offset(Fk:getCardById(cardId('overbearing')), normalNull)
          local keepsHealing = not offset(Fk:getCardById(cardId('god_salvation')), normalNull)
          checks.tricksGoThroughOffset = checksRun == 31 and countersHarm and keepsHealing
          checks.slashVariantsGoThroughOffset = slashCount == 3
        end
        do
          local function invoke(name, prompt)
            return ask('AskForSkillInvoke', {name, prompt}) == '1'
          end
          local function choose(name, choices, prompt)
            return ask('AskForChoice', {choices, choices, name, prompt})
          end
          local function cards(name, reason, amount, pattern, prompt, cancelable, includeEquip)
            local reply = ask('AskForUseActiveSkill', {name, prompt or '', cancelable, {
              num = amount, min_num = amount, skillName = reason, pattern = pattern, include_equip = includeEquip,
            }})
            return type(reply) == 'table' and reply.card.subcards
          end
          local function chosen(target, flag, reason, prompt)
            return ask('AskForCardChosen', {target, flag, prompt or '', reason})
          end

          local feast = {'alliance_feast_draw:::2', 'alliance_feast_recover:::2'}
          local drown = {'sa__drowning_damage:2', 'sa__drowning_throw'}
          me.hp, me.maxHp, me.chained = 3, 3, false
          put(me, Player.Equip, {cardId('fan'), cardId('vine'), cardId('jade_seal')})
          local draws = choose('alliance_feast_skill', feast) == feast[1]
          local takesDamage = choose('sa__drowning', drown) == drown[1]
          me.hp = 1
          checks.feastAndDrowningResolveChoices = draws and takesDamage
            and choose('alliance_feast_skill', feast) == feast[2] and choose('sa__drowning', drown) == drown[2]

          local oldDeputy = me.deputyGeneral
          local transform = {'transformDeputy', 'Cancel'}
          me.deputyGeneral = 'blank_shu'
          local acceptsChange = choose('overbearing_skill', transform) == transform[1]
          me.deputyGeneral = 'zhouyu'
          checks.overbearingComparesDeputy = acceptsChange and choose('overbearing_skill', transform) == transform[2]
          me.deputyGeneral = oldDeputy

          local drawCard, spare = cardId('duel', Card.Black), cardId('fire__slash', Card.Red)
          put(me, Player.Hand, {supply, normalJink, drawCard, spare})
          put(me, Player.Equip, {cardId('jade_seal')})
          local gives = cards('choose_cards_skill', 'part_ways_skill', 3, '.', '#part_ways-give::' .. ally.id, false, true)
          local shows = cards('choose_cards_skill', 'fire_attack_skill', 1, '.|.|.|hand', '#fire_attack-show', false)
          local rider = cards('discard_skill', '#dragon_phoenix_skill', 1, '.', '#dragon_phoenix-invoke', false, true)
          local firePattern = tostring(Exppattern{id = {spare}})
          local pays = cards('discard_skill', 'fire_attack_skill', 1, firePattern, '#fire_attack-discard:' .. enemy.id, true)
          local refuses = cards('discard_skill', 'fire_attack_skill', 1, firePattern, '#fire_attack-discard:' .. ally.id, true)
          checks.mandatoryMaterialRequests = gives and #gives == 3 and not table.contains(gives, cardId('jade_seal'))
            and gives[1] ~= gives[2] and gives[1] ~= gives[3] and gives[2] ~= gives[3] and shows and #shows == 1 and rider and #rider == 1
          checks.fireAttackPaysForEnemyOnly = pays and pays[1] == spare and not refuses

          put(enemy, Player.Hand, {drawCard})
          put(enemy, Player.Equip, {cardId('dilu'), cardId('dunjia_book'), cardId('amiantus_robe')})
          local dr = '#dragon_phoenix_skill'
          checks.dragonPhoenixDyingTargetsEnemy = invoke(dr, '#dragon_phoenix-dying::' .. enemy.id)
            and not invoke(dr, '#dragon_phoenix-dying::' .. ally.id) and chosen(enemy, 'h', dr) == -1
          local ride = cardId('dilu')
          local mount = {card_data = {{'equip', {ride}}}}
          local prey = {card_data = {{'equip', {cardId('dunjia_book'), cardId('amiantus_robe')}}}}
          local rob = '#rob__jink_skill'
          local deniesAlly = not invoke(rob, '#rare_treasure-prey::' .. ally.id)
          checks.equipmentTargetsStayInOfferedZones = chosen(enemy, mount, '#kylin_bow_skill') == ride
            and chosen(enemy, 'e', '#ice_sword_skill') == cardId('dunjia_book')
            and invoke(rob, '#rare_treasure-prey::' .. enemy.id) and deniesAlly
            and table.contains(prey.card_data[1][2], chosen(enemy, prey, rob))

          local view = {'known_both_main', 'known_both_hand'}
          local seesHand = choose('known_both', view, '#known_both-choice::' .. enemy.id) == view[2]
          local ack = ask('AskForCardsAndChoice', {cards = {drawCard}, choices = {'OK'}, disabled = {}, min = 0, max = 0,
            prompt = '#known_both-hand::' .. enemy.id})
          local jade = ask('AskForUseActiveSkill', {'choose_players_skill', '#jade_seal-ask', false, {
            targets = {ally.id, enemy.id}, num = 1, min_num = 1, pattern = '', skillName = '#jade_seal_skill',
          }})
          checks.knownBothAndJadeSealRequests = seesHand and type(ack) == 'table' and ack.choice == 'OK' and #ack.cards == 0
            and type(jade) == 'table' and jade.targets[1] == enemy.id

          put(enemy, Player.Hand, {})
          room.current_cost_skill = Fk.skills['#sa__halberd_skill']
          local extra = {orig_tos = {ally.id}, targets = {enemy.id}}
          local add = ask('AskForUseActiveSkill', {'#sa__halberd_active', '#sa__halberd-ask', true, extra})
          assert(type(add) == 'table' and add.targets[1] == enemy.id, 'Halberd add: ' .. tostring(ai._ai_last_metric_reason))
          put(enemy, Player.Hand, {normalJink})
          local skip = ask('AskForUseActiveSkill', {'#sa__halberd_active', '#sa__halberd-ask', true, extra})
          room.current_cost_skill = nil
          checks.halberdProtectsExistingAttack = type(add) == 'table' and add.targets[1] == enemy.id and skip == '__cancel'

          put(me, Player.Hand, {black})
          local savage = ask('AskForResponseCard', {'savage_assault', 'slash', '#AskForResponseMultiCard:::slash:2:2', true, {}})
          put(me, Player.Hand, {})
          local empty = ask('AskForResponseCard', {'savage_assault', 'slash', '#AskForResponseMultiCard:::slash:2:2', true, {}})
          checks.savageAssaultRespondsOnlyWithSlash = type(savage) == 'table' and savage.card == black and empty == '__cancel'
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
        do
          local function useSkill(name, target, materials, playRequest)
            local skill = assert(Fk.skills[name], name)
            me.player_skills = {skill}
            local command = playRequest and 'PlayCard' or 'AskForUseActiveSkill'
            local reply = ask(command, playRequest and {} or {name, '', true, {}})
            if target == false then
              assert(reply == '__cancel', name .. ' accepted an unprofitable action')
            else
              assert(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == name,
                name .. ': ' .. tostring(ai._ai_last_metric_reason) .. ' ' .. tostring(ai._ai_last_metric_detail))
              assert(reply.targets[1] == (target and target.id), name .. ' selected the wrong target')
              assert(#reply.card.subcards == materials, name .. ' selected the wrong number of materials')
            end
            return reply
          end

          me.hp, me.maxHp, enemy.hp, ally.hp, ally.maxHp = 3, 3, 3, 3, 3
          me.shield, enemy.shield, ally.shield = 0, 0, 0
          me.kingdom, enemy.kingdom, ally.kingdom = 'wei', 'shu', 'wei'
          put(me, Player.Equip, {})
          put(enemy, Player.Equip, {})
          put(ally, Player.Equip, {})
          put(me, Player.Hand, {})
          put(enemy, Player.Hand, {})
          put(ally, Player.Hand, {})
          useSkill('ofl_heg__jianji', ally, 0, true)
          useSkill('ty_heg__boyan', ally, 0)
          put(ally, Player.Hand, {cardId('peach'), red, cardId('duel')})
          useSkill('ty_heg__boyan', false)
          put(me, Player.Hand, {black})
          put(enemy, Player.Hand, {cardId('analeptic'), normalJink, cardId('dismantlement')})
          useSkill('ty_heg__boyan', enemy, 0)
          put(me, Player.Hand, {})
          put(enemy, Player.Hand, {})
          useSkill('ol_heg__sanchen', me, 0)
          room.getBanner = function() return 0 end
          useSkill('ol_heg__zhuanzheng', me, 0)
          room.getBanner = nil
          useSkill('ld__qingyin', false)
          ally.hp = 1
          useSkill('ld__qingyin', nil, 0)
          ally.hp = 3
          useSkill('ld__xingzhao', enemy, 0)

          local weapon = cardId('fan')
          me.hp, enemy.hp = 1, 1
          useSkill('m_heg__qiangxi', false)
          put(me, Player.Hand, {weapon})
          local usedWeapon = useSkill('m_heg__qiangxi', enemy, 1)
          assert(usedWeapon.card.subcards[1] == weapon)
          me.hp, enemy.hp = 3, 3

          local pile = {cardId('peach'), cardId('nullification'), cardId('duel')}
          me.special_cards.ld__zhonghui_power = pile
          useSkill('ld__paiyi', me, 1)
          me.special_cards.ld__zhonghui_power = {pile[1]}
          useSkill('ld__paiyi', false)
          me.special_cards.ld__zhonghui_power = nil

          put(me, Player.Hand, {normalJink, supply})
          me.distanceTo = function(self, target, ...)
            if target == enemy then return 2 end
            return Player.distanceTo(self, target, ...)
          end
          useSkill('zaoyun', enemy, 1)
          -- Isolate scoring from the active search; check the marginal value
          -- of a retained Slash and the cases where no new attack is possible.
          local profile = require("ltk.server.ai.tqsvn.skills.zaoyun").activeProfile
          local damage = require("ltk.server.ai.tqsvn.shared.active_damage")
          local originalCanUseTo, originalEstimate = me.canUseTo, ai.estimatePublicCardEffect
          local alreadyReachable, forbidden, payoff = false, false, 100
          me.canUseTo = function(self, card, target, extra)
            assert(card.trueName == 'slash' and target == enemy)
            return not forbidden and (alreadyReachable or (extra and extra.bypass_distances == true))
          end
          ai.estimatePublicCardEffect = function(self, effect, target)
            assert(effect.from == me and target == enemy)
            return payoff
          end
          put(me, Player.Hand, {normalJink, normalSlash})
          local function marginal(target, materials)
            return profile.score(ai, {target}, materials) - damage.damageWithCost(ai, target, materials, 1)
          end
          local bonus = marginal(enemy, {normalJink})
          assert(math.abs(bonus - 35) < 0.001, 'Zaoyun should value a newly reachable retained Slash: ' .. tostring(bonus) .. ' hp=' .. tostring(enemy.hp) .. ' enemy=' .. tostring(ai:isEnemy(enemy)) .. ' slash=' .. tostring(Fk:getCardById(normalSlash).trueName) .. ' hand=' .. tostring(#me:getCardIds('h')))
          assert(marginal(enemy, {normalSlash}) == 0, 'discarded Slash must not count')
          put(me, Player.Hand, {normalJink})
          assert(marginal(enemy, {normalJink}) == 0, 'no Slash must not count')
          put(me, Player.Hand, {normalJink, normalSlash})
          alreadyReachable = true
          assert(marginal(enemy, {normalJink}) == 0, 'existing reach must not count')
          alreadyReachable, forbidden = false, true
          assert(marginal(enemy, {normalJink}) == 0, 'prohibited Slash must not count')
          forbidden, payoff = false, -10
          assert(marginal(enemy, {normalJink}) == 0, 'negative payoff must not count')
          payoff = 100
          enemy.hp = 1
          assert(marginal(enemy, {normalJink}) == 0, 'conservatively skip potentially lethal first damage')
          enemy.hp = 3
          assert(marginal(ally, {normalJink}) == 0, 'ally must not receive bonus')
          -- Suchao's delayed recovery and retaliation are part of its payoff.
          me.canUseTo, ai.estimatePublicCardEffect = originalCanUseTo, originalEstimate
          local suchao = require("ltk.server.ai.tqsvn.skills.ol_heg__suchao").activeProfile
          local oldEnemyMax = enemy.maxHp
          enemy.hp, enemy.maxHp, enemy.shield = 3, 3, 0
          put(me, Player.Hand, {normalJink})
          put(enemy, Player.Hand, {normalSlash, red, black})
          put(ally, Player.Hand, {})
          assert(suchao.score(ai, {enemy}) <= 0, 'Suchao must discount healed damage and retaliation')
          useSkill('ol_heg__suchao', false)
          enemy.hp = 1
          assert(suchao.score(ai, {enemy}) > 0, 'Suchao should retain potential lethal value')
          do
            local solo = suchao.score(ai, {enemy})
            local support = Player:new()
            support.room, support.kingdom, support.id = room, 'unknown', 4
            support.getHandcardNum = function() return 3 end
            local oldAlive = room.alive_players
            room.alive_players = {me, enemy, ally, support}
            assert(suchao.score(ai, {enemy}) == solo, 'hidden faction must not imply support')
            support.kingdom = enemy.kingdom
            local supported = suchao.score(ai, {enemy})
            assert(supported < solo, 'public rescue resources reduce expected lethal value')
            me.hp = 1
            assert(suchao.score(ai, {enemy}) < supported, 'a rescued target may retaliate')
            me.hp = 3
            room.alive_players = oldAlive
          end
          useSkill('ol_heg__suchao', enemy, 0)
          enemy.hp = 3
          enemy.shield = 1
          local shieldValue = suchao.score(ai, {enemy})
          assert(shieldValue > 0, 'removing a shield can have persistent value')
          me.hp = 1
          assert(suchao.score(ai, {enemy}) < shieldValue, 'retaliation is riskier at one HP')
          me.hp = 3
          assert(suchao.score(ai, {ally}) <= 0 and suchao.score(ai, {enemy, ally}) <= 0, 'Suchao must not include allies')
          local count = enemy:getHandcardNum()
          local originalIds, originalCount = enemy.getCardIds, enemy.getHandcardNum
          enemy.getHandcardNum = function() return count end
          enemy.getCardIds = function(self, area, ...)
            assert(area ~= nil and area ~= Player.Hand and
              (type(area) ~= 'string' or not area:find('h')) and
              (type(area) ~= 'table' or not table.contains(area, Player.Hand)), 'Suchao inspected an opponent hand')
            return originalIds(self, area, ...)
          end
          assert(suchao.score(ai, {enemy}) == shieldValue, 'Suchao should use only the public hand count')
          count = count + 3
          assert(suchao.score(ai, {enemy}) < shieldValue, 'more public hand cards increase retaliation risk')
          enemy.getCardIds, enemy.getHandcardNum = originalIds, originalCount
          enemy.maxHp, enemy.shield = oldEnemyMax, 0
          put(enemy, Player.Hand, {})
          put(me, Player.Hand, {normalJink, supply})
          me.distanceTo = nil
          useSkill('ld__zhuwei', false)
          ally.kingdom = 'wu'
          useSkill('ld__zhuwei', enemy, 2)
          ally.kingdom = 'wei'

          put(me, Player.Hand, {})
          useSkill('hs__chuli', false)
          put(me, Player.Hand, {supply})
          put(enemy, Player.Equip, {cardId('jade_seal')})
          useSkill('hs__chuli', enemy, 0)
          put(enemy, Player.Equip, {})

          local oldConfig = ServerConfig
          ServerConfig = {tqsPrompt4Baseline = true}
          put(me, Player.Hand, {})
          useSkill('ofl_heg__jianji', false, nil, true)
          ServerConfig = oldConfig
          checks.groupedActiveSkillsPass = true
        end
        do
          local function equipSkills(names)
            me.player_skills = table.map(names, function(name) return (assert(Fk.skills[name], name)) end)
          end
          local function converted(reply, skill, material, interaction)
            assert(type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == skill,
              skill .. ' did not produce a playable conversion: ' .. tostring(ai._ai_last_metric_reason))
            if material then assert(reply.card.subcards[1] == material, skill .. ' chose a different material') end
            if interaction then assert(reply.interaction_data == interaction, skill .. ' chose a different option') end
          end
          local function useJink()
            return ask('AskForUseCard', {'', 'jink', '', true, {}})
          end

          me.hp, enemy.hp, ally.hp = 3, 3, 3
          put(me, Player.Equip, {})
          put(enemy, Player.Equip, {})
          put(enemy, Player.Hand, {cardId('peach'), cardId('analeptic')})
          equipSkills{'guose'}
          put(me, Player.Hand, {convertedMaterial})
          converted(ask('PlayCard', {}), 'guose', convertedMaterial)

          local spade = assert(table.find(Fk.cards, function(card)
            return card.name == 'jink' and card.suit == Card.Spade
          end) or Fk.printed_cards[-2001]).id
          equipSkills{'guishu'}
          put(me, Player.Hand, {spade})
          converted(ask('PlayCard', {}), 'guishu', spade, 'befriend_attacking')

          equipSkills{'hs__duanliang'}
          converted(ask('PlayCard', {}), 'hs__duanliang', spade)
          put(me, Player.Hand, {convertedMaterial})
          assert(ask('PlayCard', {}) == '__cancel')

          equipSkills{'hs__shuangxiong'}
          put(enemy, Player.Hand, {})
          me.mark['@hs__shuangxiong-turn'] = 'black'
          put(me, Player.Hand, {convertedMaterial})
          converted(ask('PlayCard', {}), 'hs__shuangxiong', convertedMaterial)
          put(enemy, Player.Hand, {cardId('peach'), cardId('analeptic')})
          put(me, Player.Hand, {red})
          local duel = Fk.skills.hs__shuangxiong:viewAs(me, {red})
          local effect = {card = duel, from = me, to = enemy}
          assert(ai:estimatePublicCardEffect(effect, enemy) < 0, 'Duel reuses its spent Slash')
          put(me, Player.Hand, {red, black})
          assert(ai:estimatePublicCardEffect(effect, enemy) > 0, 'Duel ignores a remaining Slash')
          put(me, Player.Hand, {convertedMaterial})
          me.mark['@hs__shuangxiong-turn'] = 'red'
          assert(ask('PlayCard', {}) == '__cancel')
          me.mark['@hs__shuangxiong-turn'] = nil

          equipSkills{'ld__jixi'}
          local field = cardId('threaten_emperor')
          put(me, Player.Hand, {})
          me.special_cards.ld__dengai_field = {field}
          room.owner_map[field], room.card_place[field] = me, Player.Special
          put(enemy, Player.Equip, {cardId('jade_seal')})
          converted(ask('PlayCard', {}), 'ld__jixi', field)
          me.special_cards.ld__dengai_field = nil
          assert(ask('PlayCard', {}) == '__cancel')

          equipSkills{'qingguo', 'weijing'}
          put(me, Player.Hand, {black})
          converted(useJink(), 'qingguo', black)
          -- Keep the same legal material while raising its estimated value.
          -- The resolver must compare the second skill before returning.
          local cardValue = ai.getCardValue
          function ai:getCardValue(id, key)
            if id == black then return 9 end
            return cardValue(self, id, key)
          end
          converted(useJink(), 'weijing', nil, 'jink')
          ai.getCardValue = nil
          put(me, Player.Hand, {})
          converted(useJink(), 'weijing', nil, 'jink')

          equipSkills{'heg__bingxin'}
          me.hp = 1
          put(me, Player.Hand, {red})
          converted(useJink(), 'heg__bingxin', nil, 'jink')
          me.mark['heg__bingxin-turn'] = {'jink'}
          assert(useJink() == '__cancel')
          me.mark['heg__bingxin-turn'] = nil

          equipSkills{'m_heg__miewu'}
          me.mark['@m_heg__wuku'] = 1
          put(me, Player.Hand, {red})
          converted(useJink(), 'm_heg__miewu', red, 'jink')
          me.mark['@m_heg__wuku'] = nil
          assert(useJink() == '__cancel')

          equipSkills{'heg__yinsha'}
          me.hp = 3
          put(enemy, Player.Equip, {cardId('fan')})
          put(enemy, Player.Hand, {})
          local ViewAs = require 'ltk.server.ai.hegemony_view_as'
          local collateral = Fk:cloneCard('collateral')
          collateral:addSubcard(normalJink)
          local singleCost = ViewAs.cost(ai, 'heg__yinsha', collateral, {})
          assert(singleCost == ViewAs.cost(ai, 'heg__yinsha', collateral, {normalJink}))
          collateral:addSubcard(convertedMaterial)
          assert(ViewAs.cost(ai, 'heg__yinsha', collateral, {}) > singleCost)
          put(me, Player.Hand, {normalJink, convertedMaterial, spade})
          assert(ask('PlayCard', {}) == '__cancel')
          checks.groupedViewAsSkillsPass = true
        end
        do
          local profiles = {'ganlu', 'heg__chengliu', 'heg__gouni', 'heg__liaoye', 'heg__pojing', 'heg__sanchen',
            'heg__shunfu', 'heg__xiejian', 'hs__lijian', 'jianglue', 'ld__bushi', 'ld__duwu', 'ld__fengying',
            'ld__huaiyi', 'ld__jinfa', 'ld__qice', 'ld__shicai', 'ld__weidi', 'lianhuan', 'mobile__jiaohua',
            'ofl_heg__hongju', 'ofl_heg__limu', 'ofl_heg__qiangwu', 'ofl_heg__xionghuo', 'ofl_heg__ziyuan',
            'ol__xuehen', 'ol_heg__suchao', 'qingcheng', 'quanjin', 'quhu', 'shidu', 'ty_heg__daoshu',
            'ty_heg__fenglve', 'ty_heg__jinghe', 'ty_heg__mingfa', 'ty_heg__weimeng', 'ty_heg__zhuangrong',
            'xiongzhi', 'yanxi', 'yongjin'}
          local function use(name, extra, cancelable)
            me.player_skills = {(assert(Fk.skills[name], name))}
            if cancelable == nil then cancelable = true end
            local reply = ask('AskForUseActiveSkill', {name, '', cancelable, extra or {}})
            assert(ai._ai_last_metric_reason ~= 'illegal_reply' and ai._ai_last_metric_reason ~= 'invalid_reply',
              name .. ' produced an illegal reply: ' .. tostring(ai._ai_last_metric_detail))
            if type(reply) == 'table' then
              assert(reply.card.skill == name, name .. ' returned another skill')
            end
            return reply
          end

          me.general, me.deputyGeneral = 'caocao', 'guojia'
          enemy.general, enemy.deputyGeneral = 'zhouyu', 'luxun'
          ally.general, ally.deputyGeneral = 'simayi', 'zhangliao'
          me.hp, me.maxHp, enemy.hp, ally.hp = 3, 4, 3, 2
          enemy.kingdom, ally.kingdom = 'wu', 'wei'
          me.shield, enemy.shield, ally.shield = 0, 0, 0
          room.getBanner = function() end
          put(me, Player.Equip, {cardId('dilu')})
          put(enemy, Player.Equip, {cardId('fan')})
          put(ally, Player.Equip, {})
          put(me, Player.Hand, {black, convertedMaterial, cardId('duel'), cardId('supply_shortage')})
          put(enemy, Player.Hand, {cardId('analeptic'), cardId('dismantlement'), cardId('fire__slash')})
          put(ally, Player.Hand, {})
          ally:setMark('quanjin-phase', 1)

          local accepted = {}
          for _, name in ipairs(profiles) do
            local reply = use(name)
            accepted[name] = type(reply) == 'table' and reply or nil
          end
          for _, name in ipairs({'ganlu', 'heg__xiejian', 'ld__shicai', 'mobile__jiaohua',
              'ty_heg__daoshu', 'ty_heg__weimeng', 'yanxi', 'yongjin'}) do
            assert(accepted[name], name .. ' missed a useful action')
          end
          assert(not accepted.heg__shunfu and not accepted.quhu and not accepted.ofl_heg__hongju)
          me.hp = 1
          assert(type(use('ofl_heg__limu')) == 'table', 'Limu missed emergency healing')
          me.hp = 3

          local function printBasic(suit, rank, id)
            local card = Fk:cloneCard('jink', suit, rank)
            card.id = id
            Fk.printed_cards[id] = card
            return id
          end
          local first, second = printBasic(Card.Heart, 6, -2080), printBasic(Card.Diamond, 7, -2081)
          put(me, Player.Hand, {first, second})
          local gift = use('ofl_heg__ziyuan')
          assert(type(gift) == 'table' and gift.targets[1] == ally.id and #gift.card.subcards == 2)
          put(me, Player.Hand, {first})
          assert(use('ofl_heg__ziyuan') == '__cancel')

          local split = use('#heg__liaoye_active', {targets = {ally.id}}, false)
          assert(type(split) == 'table' and split.interaction_data == 'heg__liaoye_unchosen',
            'Liaoye did not choose the hostile group')
          room.getBanner = nil
          checks.remainingActiveSkillsPass = #profiles == 40
        end
        do
          local function withSkill(name)
            me.player_skills = {(assert(Fk.skills[name], name))}
          end
          local function hasSkillReply(reply, name)
            return type(reply) == 'table' and type(reply.card) == 'table' and reply.card.skill == name
          end
          put(me, Player.Equip, {})
          put(me, Player.Hand, {})
          put(enemy, Player.Hand, {})
          put(ally, Player.Hand, {})
          room.current = enemy
          withSkill('ld__aocai')
          local first = ask('AskForResponseCard', {'', 'jink', '', true, {}})
          assert(hasSkillReply(first, 'ld__aocai') and #first.card.subcards == 0, 'Aocai did not open the follow-up')
          local jinkOnly = tostring(Exppattern{id = {normalJink}})
          local selected = ask('AskForUseActiveSkill', {'choose_cards_skill', '#ld__aocai-choose', true, {
            num = 1, min_num = 1, pattern = jinkOnly, expand_pile = {black, normalJink}, skillName = 'ld__aocai',
          }})
          assert(type(selected) == 'table' and selected.card.subcards[1] == normalJink)
          room.current = me
          assert(ask('AskForResponseCard', {'', 'jink', '', true, {}}) == '__cancel')

          withSkill('ld__yigui')
          local soul = 'zhouyu'
          assert(Fk.generals[soul] and Fk.generals[soul].kingdom == enemy.kingdom)
          me:setMark('@[private]&ld__hun', {value = {soul}})
          me:setMark('ld__yigui_cards', {black})
          room.card_place[black], room.owner_map[black] = Player.Void, nil
          local slash = ask('PlayCard', {})
          assert(hasSkillReply(slash, 'ld__yigui') and slash.interaction_data == soul and
            slash.card.subcards[1] == black and slash.targets[1] == enemy.id, 'Yigui did not replay a soul and template')
          me:setMark('@[private]&ld__hun', 0)
          me:setMark('ld__yigui_cards', 0)
          assert(ask('PlayCard', {}) == '__cancel')

          -- Exercise the real reveal and replenish effects with the universal
          -- no-suit printed templates used by the server, not a hand card.
          local U = require 'packages.utility.utility'
          local ownSoul = 'huatuo'
          local oldKingdom, oldHp = me.kingdom, me.hp
          me.kingdom, me.hp = assert(Fk.generals[ownSoul]).kingdom, 1
          me.player_skills = {Fk.skills.ld__yigui, Fk.skills.ld__jihun}
          local oldProhibits = room.status_skills[ProhibitSkill]
          local prohibit = assert(table.find(Fk.related_skills.ld__yigui or {}, function(skill)
            return skill:isInstanceOf(ProhibitSkill)
          end), 'missing real Yigui target restriction')
          room.status_skills[ProhibitSkill] = {prohibit}
          local templates, templateNames = {}, {}
          for _, name in ipairs(Fk:getAllCardNames('bt')) do
            local card = Fk:cloneCard(name, Card.NoSuit, 0)
            card.id = -3100 - #templates
            Fk.printed_cards[card.id] = card
            room.card_place[card.id] = Card.Void
            templates[#templates + 1] = card.id
            templateNames[card.id] = card.trueName
          end
          assert(#templates > 10)
          local function effect(skill, event)
            return assert(table.find(Fk.skills[skill]:getSkeleton().effect_spec_list, function(entry)
              return entry[1] == event
            end))[3]
          end
          local choice = {'revealMain:::huatuo', 'revealDeputy:::ld__zuoci', 'revealAll', 'Cancel'}
          assert(ask('AskForChoice', {choice, choice, 'heg_rule', '#HegRevealGenerals'}) == choice[2])
          local mainChoice = {'revealMain:::ld__zuoci', 'revealDeputy:::huatuo', 'Cancel'}
          assert(ask('AskForChoice', {mainChoice, mainChoice, 'heg_rule', '#HegRevealGenerals'}) == mainChoice[1])
          room.setPlayerMark = function(_, player, mark, value) player:setMark(mark, value) end
          room.findGenerals = function(_, _, n) return n == 2 and {ownSoul, soul} or {'diaochan'} end
          room.getUniversalCards = function(_, types) assert(types == 'bt'); return templates end
          local revealed = effect('ld__yigui', fk.GeneralRevealed)
          assert(revealed.can_trigger(nil, nil, me, me, {'ld__zuoci'}))
          revealed.on_use(nil, nil, me, me, {'ld__zuoci'})
          assert(#U.getPrivateMark(me, '&ld__hun') == 2 and me:getMark('ld__yigui_show') == 1)
          assert(not revealed.can_trigger(nil, nil, me, me, {'ld__zuoci'}))
          local healing = ask('PlayCard', {})
          assert(hasSkillReply(healing, 'ld__yigui') and templateNames[healing.card.subcards[1]] == 'peach'
            and healing.interaction_data == ownSoul, 'Yigui must use a compatible soul to heal at one HP')
          me.hp = me.maxHp
          me:setMark('ld__yigui_useds-turn', {'peach'})
          local attack = ask('PlayCard', {})
          assert(hasSkillReply(attack, 'ld__yigui') and templateNames[attack.card.subcards[1]] ~= 'peach')
          local used = effect('ld__yigui', fk.PreCardUse)
          local attackCard = Fk:cloneCard(Fk:getCardById(attack.card.subcards[1]).name)
          attackCard.skillName = 'ld__yigui'
          attackCard:setMark('ld__yigui', attack.interaction_data)
          room.notifySkillInvoked, room.sendLog = Util.DummyFunc, Util.DummyFunc
          me.broadcastSkillInvoke = Util.DummyFunc
          room.returnToGeneralPile = function(_, names) assert(names[1] == attack.interaction_data) end
          room.addTableMark = function(_, player, mark, value)
            local values = player:getTableMark(mark)
            table.insertIfNeed(values, value)
            player:setMark(mark, values)
          end
          local use = {card = attackCard}
          assert(used.can_refresh(nil, nil, me, me, use))
          used.on_refresh(nil, nil, me, me, use)
          assert(#U.getPrivateMark(me, '&ld__hun') == 1)
          assert(table.contains(me:getTableMark('ld__yigui_useds-turn'), attackCard.trueName))
          local damaged = effect('ld__jihun', fk.Damaged)
          assert(damaged.can_trigger(nil, nil, me, me, {}))
          assert(ask('AskForSkillInvoke', {'ld__jihun'}) == '1')
          damaged.on_use(nil, nil, me, me, {})
          assert(#U.getPrivateMark(me, '&ld__hun') == 2)
          -- A large menu must still find the highest-priority healing template.
          local souls = {}
          for name, general in pairs(Fk.generals) do
            if general.kingdom == me.kingdom then souls[#souls + 1] = name end
          end
          table.sort(souls)
          assert(#souls >= 16)
          local many = table.slice(souls, 1, math.min(#souls, 48) + 1)
          me:setMark('@[private]&ld__hun', {value = many})
          me:setMark('ld__yigui_useds-turn', {})
          me.hp = 1
          healing = ask('PlayCard', {})
          assert(hasSkillReply(healing, 'ld__yigui') and templateNames[healing.card.subcards[1]] == 'peach',
            'Yigui menu search missed the high-value heal')
          me:setMark('@[private]&ld__hun', {value = {soul}})
          me:setMark('ld__yigui_cards', table.filter(templates, function(id) return templateNames[id] == 'peach' end))
          assert(ask('PlayCard', {}) == '__cancel', 'Yigui must not heal with an incompatible soul')
          assert(ask('AskForResponseCard', {'', 'jink', '', true, {}}) == '__cancel')
          me:setMark('@[private]&ld__hun', 0)
          me:setMark('ld__yigui_cards', 0)
          me:setMark('ld__yigui_show', 0)
          me:setMark('ld__yigui_useds-turn', 0)
          me.kingdom, me.hp = oldKingdom, oldHp
          room.status_skills[ProhibitSkill] = oldProhibits
          room.setPlayerMark, room.findGenerals, room.getUniversalCards = nil, nil, nil
          room.notifySkillInvoked, room.sendLog, room.returnToGeneralPile, room.addTableMark = nil, nil, nil, nil
          me.broadcastSkillInvoke = nil
          for _, id in ipairs(templates) do Fk.printed_cards[id], room.card_place[id] = nil, nil end

          local harm = {from = enemy, to = me, card = Fk:getCardById(cardId('overbearing'))}
          room.logic.getCurrentEvent = function()
            return {event = GameEvent.CardEffect, findParent = GameEvent.findParent, data = harm}
          end
          local spade = assert(table.find(Fk.cards, function(card)
            return card.name == 'slash' and card.suit == Card.Spade
          end)).id
          for _, name in ipairs({'heg__xiace', 'heg__yinfu', 'm_heg__tianfu'}) do
            withSkill(name)
            put(me, Player.Hand, name == 'heg__yinfu' and {} or {spade})
            local counter = ask('AskForUseCard', {'', 'nullification', '#AskForNullification::1:overbearing', true, {}})
            assert(hasSkillReply(counter, name), name .. ' did not counter the hostile trick')
          end
          room.logic.getCurrentEvent = nil

          local redJink = convertedMaterial
          local blackJink = -2001
          assert(Fk:getCardById(redJink).color == Card.Red and Fk:getCardById(blackJink).color == Card.Black)
          withSkill('ol_heg__daohuo')
          put(me, Player.Hand, {redJink, blackJink})
          assert(hasSkillReply(ask('PlayCard', {}), 'ol_heg__daohuo'), 'Daohuo ignored an effective fire Slash')
          put(me, Player.Hand, {redJink})
          assert(ask('PlayCard', {}) == '__cancel')

          withSkill('m_heg__duoshi')
          local redCounter = Fk:cloneCard('nullification', Card.Heart, 8)
          redCounter.id = -2082
          Fk.printed_cards[redCounter.id] = redCounter
          put(me, Player.Hand, {redCounter.id})
          assert(hasSkillReply(ask('PlayCard', {}), 'm_heg__duoshi'), 'Duoshi ignored a cheap red material')
          put(me, Player.Hand, {blackJink})
          assert(ask('PlayCard', {}) == '__cancel')

          withSkill('ld__diaogui')
          put(me, Player.Hand, {redJink, cardId('archery_attack')})
          local remove = ask('AskForUseCard', {'', 'lure_tiger', '', true, {}})
          assert(hasSkillReply(remove, 'ld__diaogui') and remove.targets[1] == ally.id,
            'Diaogui did not protect the ally from the follow-up')

          withSkill('ld__chenglue')
          put(enemy, Player.Hand, {cardId('dismantlement')})
          put(me, Player.Hand, {redJink, blackJink, spade})
          local attack = ask('AskForUseCard', {'', 'fire_attack', '', true, {}})
          assert(hasSkillReply(attack, 'ld__chenglue') and attack.targets[1] == enemy.id,
            'Chenglue ignored fire-attack fuel')
          put(me, Player.Hand, {})
          assert(ask('AskForUseCard', {'', 'fire_attack', '', true, {}}) == '__cancel')

          withSkill('heg__yimie')
          enemy.dying, enemy.hp = true, 0
          put(me, Player.Hand, {cardId('analeptic', Card.Red)})
          local savesEnemy = ask('AskForUseCard', {'', 'peach', '#AskForPeaches:2::1', true, {must_targets = {enemy.id}}})
          assert(savesEnemy == '__cancel')
          enemy.dying, enemy.hp = false, 3

          checks.remainingSpecialViewAsPass = true
        end
        return checks
      end
      local remaining = remainingCardDecisions()
      local function damageAndJudgeTriggers()
        local damage = {from = enemy, to = me, card = Fk:getCardById(black)}
        local damageEvent = {event = GameEvent.Damage, data = damage, findParent = GameEvent.findParent}
        local event = damageEvent
        room.logic.getCurrentEvent = function() return event end
        local function invokes(name, prompt)
          return ask('AskForSkillInvoke', {name, prompt}) == '1'
        end
        me.player_skills = {Fk.skills.hs__yiji, Fk.skills.tiandu}
        me.hp, ally.hp, enemy.hp = 3, 1, 1
        put(me, Player.Hand, {})
        put(ally, Player.Hand, {})
        put(enemy, Player.Hand, {})
        room.askToSkillInvoke = function(_, player, params)
          assert(player == me)
          return invokes(params.skill_name, params.prompt)
        end
        assert(Fk.skills.hs__yiji:cost(nil, me, me, damage))
        room.askToSkillInvoke = nil
        local peach = cardId('peach')
        local moves, offers = {}, 0
        room.getNCards = function(_, n)
          assert(n == 2)
          return {peach, black}
        end
        room.askToChooseCardsAndPlayers = function(_, player, params)
          assert(player == me)
          offers = offers + 1
          local reply = ask('AskForUseActiveSkill', {'ex__choose_skill', params.prompt, true, {
            targets = table.map(params.targets, function(target) return target.id end),
            min_t_num = params.min_num, max_t_num = params.max_num,
            min_c_num = params.min_card_num, max_c_num = params.max_card_num,
            pattern = params.pattern, skillName = params.skill_name, expand_pile = params.expand_pile,
          }})
          if reply == '__cancel' then return {}, {} end
          return table.map(reply.targets, function(id) return players[id] end), reply.card.subcards
        end
        room.moveCardTo = function(_, ids, area, to, _, skill)
          assert(area == Card.PlayerHand and skill == 'hs__yiji')
          moves[#moves + 1] = {ids = table.simpleClone(ids), to = to}
        end
        Fk.skills.hs__yiji:getSkeleton().effect_spec_list[1][3].on_use(nil, nil, me, me, damage)
        assert(offers == 2 and #moves == 2)
        assert(moves[1].to == ally and #moves[1].ids == 1 and moves[1].ids[1] == peach)
        assert(moves[2].to == me and #moves[2].ids == 1 and moves[2].ids[1] == black)
        me.hp, ally.hp = 1, 2
        local defensive = cardId('jink')
        moves, offers = {}, 0
        room.getNCards = function() return {peach, defensive} end
        Fk.skills.hs__yiji:getSkeleton().effect_spec_list[1][3].on_use(nil, nil, me, me, damage)
        assert(offers == 1 and #moves == 1 and moves[1].to == me and #moves[1].ids == 2,
          'Yiji must retain the last rescue and defence at critical HP')
        me.hp, ally.hp = 3, 1
        room.getNCards, room.askToChooseCardsAndPlayers, room.moveCardTo = nil, nil, nil

        local readCards = enemy.getCardIds
        enemy.getCardIds = function(_, areas)
          assert(type(areas) == 'string' and not areas:find('h', 1, true), 'read enemy hand')
          return {}
        end
        local gains = {'heg__lvxian', 'ld__jihun', 'ld__quanji', 'ol_heg__quanji', 'ld__zhiyu'}
        for _, name in ipairs(gains) do assert(invokes(name), name) end
        for _, name in ipairs({'fankui', 'ld__simazhao__fankui', 'ganglie', 'hs__ganglie'}) do
          assert(invokes(name), name)
          damage.from = ally
          assert(not invokes(name), name)
          damage.from = enemy
        end
        enemy.getCardIds = readCards
        assert(invokes('hs__wangxi', '#hs__wangxi-invoke::' .. ally.id))
        assert(not invokes('hs__wangxi', '#hs__wangxi-invoke::' .. enemy.id))
        assert(invokes('heg__beiluan', '#heg__beiluan-invoke::' .. enemy.id))
        assert(not invokes('heg__beiluan', '#heg__beiluan-invoke::' .. ally.id))
        local choices = {'basic', 'trick', 'equip', 'Cancel'}
        local restrict = ask('AskForChoices', {choices, choices, {1, 1}, true, 'jilei',
          '#jilei-invoke::' .. enemy.id, false, true})
        local spare = ask('AskForChoices', {choices, choices, {1, 1}, true, 'jilei',
          '#jilei-invoke::' .. ally.id, false, true})
        assert(type(restrict) == 'table' and restrict[1] == 'basic')
        assert(type(spare) == 'table' and spare[1] == 'Cancel')
        me.maxHp, ally.maxHp = 3, 4
        for _, skillName in ipairs({'hs__jieming', 'jieming'}) do
          local support = ask('AskForUseActiveSkill', {'choose_players_skill', '#jieming-choose', true, {
            targets = {me.id, enemy.id, ally.id}, num = 1, min_num = 1, pattern = '', skillName = skillName,
          }})
          assert(type(support) == 'table' and support.targets[1] == ally.id,
            'Shared Jieming prompt must prefer the ally for ' .. skillName)
        end
        ally.maxHp = 3
        local savedFakeSkill, savedCost = me.isFakeSkill, room.current_cost_skill
        me.isFakeSkill = function() return true end
        local jiemingEffect = Fk.skills.hs__jieming
        assert(jiemingEffect.event == fk.Damaged)
        room.current_cost_skill = jiemingEffect
        assert(invokes(jiemingEffect.name), 'A matching fake Jieming cost effect can reveal')
        local secondQuanji = assert(table.find(Fk.skills.ld__quanji.related_skills, function(skill)
          return skill.event == fk.Damage
        end))
        room.current_cost_skill = secondQuanji
        assert(invokes(secondQuanji.name))
        room.current_cost_skill, me.isFakeSkill = savedCost, savedFakeSkill

        local heart = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'slash' and card.suit == Card.Heart
        end)).id
        local judge = JudgeData:new{who = ally, reason = 'indulgence', pattern = '.|.|^heart',
          card = Fk:getCardById(black), results = {}}
        event = {event = GameEvent.Judge, data = judge, findParent = GameEvent.findParent}
        local function retrial(skill, suitPattern)
          return ask('AskForUseActiveSkill', {'choose_cards_skill',
            '#' .. skill .. '-ask::' .. judge.who.id .. ':' .. judge.reason, true, {
              num = 1, min_num = 1, pattern = suitPattern, skillName = skill,
            }})
        end
        put(me, Player.Hand, {heart, red})
        local replacement = retrial('ex__guicai', '.')
        assert(type(replacement) == 'table' and replacement.card.subcards[1] == heart)
        local heartPeach = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'peach' and card.suit == Card.Heart
        end)).id
        me.hp = 1
        put(me, Player.Hand, {heartPeach})
        assert(retrial('ex__guicai', '.') == '__cancel', 'Keep rescue for a low-impact judgement')
        local lightningHit = assert(table.find(Fk.cards, function(card)
          return card.suit == Card.Spade and card.number >= 2 and card.number <= 9
        end))
        local originalJudge = judge
        judge = JudgeData:new{who = ally, reason = 'lightning', pattern = '.|2~9|spade',
          card = lightningHit, results = {}}
        event.data = judge
        replacement = retrial('ex__guicai', '.')
        assert(type(replacement) == 'table' and replacement.card.subcards[1] == heartPeach,
          'Spend rescue to prevent dangerous lightning on an ally')
        me.hp = 3
        for _, spec in ipairs({
          {ally, 'hs__luoshen', '.|.|spade,club', heart, lightningHit.id},
          {ally, 'ld__tuntian', '.|.|^heart', heart, lightningHit.id},
          {ally, '#eight_diagram_skill', '.|.|red', lightningHit.id, heart},
          {enemy, 'leiji', '.|.|spade', heart, lightningHit.id},
        }) do
          judge = JudgeData:new{who=spec[1], reason=spec[2], pattern=spec[3],
            card=Fk:getCardById(spec[4]), results={}}
          event.data = judge
          put(me, Player.Hand, {spec[5]})
          local r
          if spec[2] == 'leiji' then r = retrial('guidao', '.|.|black')
          else r = retrial('ex__guicai', '.') end
          assert(type(r) == 'table' and r.card.subcards[1] == spec[5], spec[2])
        end
        judge, event.data, me.hp = originalJudge, originalJudge, 3
        put(me, Player.Hand, {heart, red})
        judge.who = enemy
        assert(retrial('ex__guicai', '.') == '__cancel')
        judge.card = Fk:getCardById(heart)
        put(me, Player.Hand, {black})
        replacement = retrial('guidao', '.|.|black')
        assert(type(replacement) == 'table' and replacement.card.subcards[1] == black)
        judge.results = {'bad'}
        assert(retrial('guidao', '.|.|black') == '__cancel')

        room.card_place[heart] = Card.Processing
        assert(not invokes('tiandu'))
        judge.who = me
        assert(invokes('tiandu'))
        do
          local saved, before = me.player_skills, event.data
          me.player_skills = {Fk.skills.tiandu,Fk.skills.ld__tuntian,Fk.skills.hs__luoshen}
          room.card_place[black] = Card.Processing
          for _, reason in ipairs({'hs__luoshen','ld__tuntian'}) do
            event.data = JudgeData:new{who=me, reason=reason, card=Fk:getCardById(black), results={}}
            assert(not invokes('tiandu'),reason)
          end
          event.data, me.player_skills = before, saved
          room.card_place[black] = Player.Hand
        end
        local tiandu = Fk.skills.tiandu:getSkeleton().effect_spec_list[1][3]
        local obtained
        room.obtainCard = function(_, who, card)
          assert(who == me)
          obtained = card.id
          room.card_place[obtained] = Card.PlayerHand
        end
        tiandu.on_use(nil, nil, me, me, judge)
        assert(obtained == heart and judge.results[1] == 'bad' and not invokes('tiandu'))
        room.obtainCard = nil

        local equip = cardId('crossbow')
        local inspect = {type = 'heg__jiantong', data = {{'other', {peach, heart}}, {'self', {equip}}}}
        local exchange = ask('AskForPoxi', inspect)
        assert(type(exchange) == 'table' and #exchange == 3 and exchange[1] == equip)
        inspect.extra_data = {visible_data = {[tostring(heart)] = false, [tostring(peach)] = false}}
        assert(ask('AskForPoxi', inspect) == '__cancel')
        return true
      end
      local function remainingTriggerRequests()
        me.hp, me.maxHp, ally.hp, enemy.hp = 2, 3, 3, 1
        me.player_skills = {Fk.skills.hs__tianxiang, Fk.skills.fangquan}
        local peach = cardId('peach')
        local heart = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'slash' and card.suit == Card.Heart
        end)).id
        local jink = cardId('jink')
        local event = {event = GameEvent.Damage, data = {damage = 2, from = enemy, to = me},
          findParent = GameEvent.findParent}
        room.logic.getCurrentEvent = function() return event end
        put(me, Player.Hand, {heart, peach})
        local args = {targets = {ally.id, enemy.id}, min_t_num = 1, max_t_num = 1, min_c_num = 1, max_c_num = 1,
          pattern = '.|.|heart|hand', will_throw = true, skillName = 'hs__tianxiang'}
        local redirect = ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args})
        assert(type(redirect) == 'table' and redirect.targets[1] == enemy.id and redirect.card.subcards[1] == heart,
          'Tianxiang must offer the expendable heart to the hostile target')
        local originalFakeSkill = me.isFakeSkill
        me.isFakeSkill = function() return true end
        room.current_cost_skill = Fk.skills.hs__tianxiang
        assert(type(ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args})) == 'table')
        assert(ask('AskForSkillInvoke', {'hs__tianxiang'}) == '1', 'accepted custom cost should confirm its reveal')
        room.current_cost_skill, me.isFakeSkill = nil, originalFakeSkill
        args.targets = {ally.id}
        event.data.damage = 1
        assert(ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args}) == '__cancel')
        event.data.damage = 2
        redirect = ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args})
        assert(type(redirect) == 'table' and redirect.targets[1] == ally.id,
          'Tianxiang can save the owner through a healthy ally in a lethal emergency')
        ally.hp = 1
        assert(ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args}) == '__cancel')
        ally.hp = 3
        args.targets = {enemy.id}
        local heartPeach = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'peach' and card.suit == Card.Heart
        end)).id
        event.data.damage = 1
        put(me, Player.Hand, {heartPeach})
        assert(ask('AskForUseActiveSkill', {'ex__choose_skill', '#hs__tianxiang-choose', true, args}) == '__cancel',
          'Tianxiang must conserve rescue for nonlethal damage')
        event.data.damage = 2
        put(me, Player.Hand, {heart, peach})
        local choices = {'hs__tianxiang_loseHp', 'hs__tianxiang_damage'}
        local final = ask('AskForChoices', {choices, choices, {1, 1}, false, 'hs__tianxiang',
          '#hs__tianxiang-choice::' .. enemy.id, false, true})
        assert(type(final) == 'table' and final[1] == 'hs__tianxiang_damage')
        enemy.shield = 1
        final = ask('AskForChoices', {choices, choices, {1, 1}, false, 'hs__tianxiang',
          '#hs__tianxiang-choice::' .. enemy.id, false, true})
        assert(type(final) == 'table' and final[1] == 'hs__tianxiang_loseHp',
          'Tianxiang must bypass the shield when loss of HP is lethal')
        enemy.shield = 0
        me:setMark('hs__tianxiang_damage-turn', 1)
        final = ask('AskForChoices', {{choices[1]}, {choices[1]}, {1, 1}, false, 'hs__tianxiang',
          '#hs__tianxiang-choice::' .. enemy.id, false, true})
        assert(type(final) == 'table' and final[1] == choices[1])
        me:setMark('hs__tianxiang_damage-turn', 0)
        -- Exercise the real skill callbacks through both decisions, then verify the effect contract.
        local effect = Fk.skills.hs__tianxiang:getSkeleton().effect_spec_list[1][3]
        local costData, redirected, discarded, drawn
        local costEvent = {setCostData = function(_, _, value) costData = value end,
          getCostData = function() return costData end}
        event.data.preventDamage = function(data) data.prevented = true end
        room.askToChooseCardsAndPlayers = function(_, player, params)
          assert(player == me and params.skill_name == 'hs__tianxiang')
          local reply = ask('AskForUseActiveSkill', {'ex__choose_skill', params.prompt, true, args})
          assert(type(reply) == 'table')
          return {players[reply.targets[1]]}, reply.card.subcards, true
        end
        room.throwCard = function(_, ids, skill, owner)
          assert(owner == me and skill == 'hs__tianxiang')
          discarded = ids[1]
          put(me, Player.Hand, {peach})
          room.card_place[discarded] = Card.DiscardPile
        end
        room.askToChoice = function(_, player, params)
          assert(player == me)
          local reply = ask('AskForChoices', {params.choices, params.choices, {1, 1}, false,
            params.skill_name, params.prompt, false, true})
          return reply[1]
        end
        local originalSetMark, originalDraw = room.setPlayerMark, enemy.drawCards
        room.setPlayerMark = function(_, player, mark, value) player:setMark(mark, value) end
        room.damage = function(_, data)
          redirected = data
          -- Model the target being rescued during the nested damage event.
          enemy.hp = 1
        end
        enemy.drawCards = function(_, n) drawn = n end
        assert(effect.on_cost(nil, costEvent, me, me, event.data))
        effect.on_use(nil, costEvent, me, me, event.data)
        assert(discarded == heart and event.data.prevented and redirected.to == enemy and redirected.damage == 1
          and redirected.from == enemy and me:getMark('hs__tianxiang_damage-turn') == 1
          and drawn == math.min(enemy:getLostHp(), 5))
        room.askToChooseCardsAndPlayers, room.throwCard, room.askToChoice, room.damage = nil, nil, nil, nil
        room.setPlayerMark, enemy.drawCards = originalSetMark, originalDraw
        enemy.hp = 1
        me:setMark('hs__tianxiang_damage-turn', 0)
        event = {event = GameEvent.UseCard, data = {from = me, tos = {ally}, card = Fk:getCardById(black)},
          findParent = GameEvent.findParent}
        local targetArgs = {targets = {enemy.id, ally.id}, num = 1, min_num = 1, pattern = '', skillName = 'duanbing'}
        local added = ask('AskForUseActiveSkill', {'choose_players_skill', '#duanbing-choose', true, targetArgs})
        assert(type(added) == 'table' and added.targets[1] == enemy.id)
        targetArgs.targets = {ally.id}
        assert(ask('AskForUseActiveSkill', {'choose_players_skill', '#duanbing-choose', true, targetArgs}) == '__cancel')

        put(me, Player.Hand, {jink, black})
        put(ally, Player.Hand, {red, peach})
        ally.faceup = true
        assert(ask('AskForSkillInvoke', {'fangquan'}) == '__cancel', 'Fangquan must keep a live attack phase')
        put(me, Player.Hand, {jink})
        assert(ask('AskForSkillInvoke', {'fangquan'}) == '1', 'Fangquan must consider the weak play phase')
        local arrange = {cards = {{black, red, peach, jink}, {}}, names = {'Bottom', 'Top'}, capacities = {4, 2},
          limits = {0, 2}, pattern = '.', poxi_type = '', is_free = true, prompt = '#xunxun'}
        local arranged = ask('AskForArrangeCards', arrange)
        assert(type(arranged) == 'table' and #arranged[2] == 2 and arranged[2][1] == peach,
          'Xunxun must put the best visible cards in the actual top row')
        assert(ask('AskForSkillInvoke', {'hs__xunxun'}) == '1')
        local validate = require('ltk.server.ai.hegemony_requests')
        assert(not validate.validateArrangement(arrange, {{black, red}, {peach, peach}}))
        local bySuit = {}
        for _, id in ipairs(arrange.cards[1]) do bySuit[Fk:getCardById(id).suit] = true end
        local distinct = 0
        for _ in pairs(bySuit) do distinct = distinct + 1 end
        local shelie = {cards = {arrange.cards[1], {}}, names = {'Before', 'toObtain'}, capacities = {4, 4},
          limits = {0, distinct}, pattern = '.', poxi_type = 'shelie', is_free = false, prompt = '#shelie-choose'}
        local taken = ask('AskForArrangeCards', shelie)
        assert(type(taken) == 'table' and #taken[2] == distinct and table.contains(taken[2], peach))
        local filtered = ask('AskForArrangeCards', {cards = {{heart, black, peach}, {}}, names = {'Top', 'toObtain'},
          capacities = {3, 1}, limits = {0, 0}, pattern = '.|.|club,spade', poxi_type = '', is_free = true})
        assert(type(filtered) == 'table' and filtered[2][1] == black)
        local lightning = cardId('lightning')
        put(me, Player.Judge, {lightning})
        me.phase = Player.Start
        local top = ask('AskForArrangeCards', {
          cards = {{black, red, peach, jink}}, names = {'Top'}, capacities = {4}, limits = {4},
          pattern = '.', poxi_type = '', is_free = true, prompt = '',
        })
        assert(type(top) == 'table' and #top[1] == 4)
        local chosen = Fk:getCardById(top[1][1])
        assert(chosen.suit ~= Card.Spade or chosen.number < 2 or chosen.number > 9)
        local club = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'slash' and card.suit == Card.Club
        end)).id
        local diamond = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'slash' and card.suit == Card.Diamond
        end)).id
        local spade = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'slash' and card.suit == Card.Spade and card.number >= 2 and card.number <= 9
        end)).id
        local indulgence, supply = cardId('indulgence'), cardId('supply_shortage')
        local function guanxing(cards, limits, capacities)
          local data = {cards = {cards, {}}, names = {'Top', 'Bottom'}, capacities = capacities or {#cards, #cards},
            limits = limits or {0, 0}, pattern = '.', poxi_type = '', is_free = true}
          local reply = ask('AskForArrangeCards', data)
          assert(validate.validateArrangement(data, reply), 'Guanxing returned invalid rows')
          return reply
        end
        put(me, Player.Judge, {supply, indulgence, lightning})
        local planned = guanxing({heart, club, diamond, spade, peach})
        assert(planned[1][1] == diamond or planned[1][1] == peach)
        assert(Fk:getCardById(planned[1][2]).suit == Card.Heart and planned[1][3] == club,
          'Guanxing must reserve the heart and club for the subsequent delayed tricks')
        -- All known outcomes are bad; leaving them at the bottom avoids
        -- deliberately forcing an adverse delayed judgment.
        put(me, Player.Judge, {indulgence})
        planned = guanxing({club, spade, diamond})
        assert(#planned[1] == 0 and #planned[2] == 3)
        put(me, Player.Judge, {supply})
        planned = guanxing({club, spade, diamond, heart}, {1, 1}, {3, 3})
        assert(planned[1][1] == club and #planned[1] == 3 and #planned[2] == 1)
        put(me, Player.Judge, {})
        put(me, Player.Equip, {cardId('eight_diagram')})
        planned = guanxing({club, spade, diamond, heart, peach})
        assert(#planned[1] == 3 and #planned[2] == 2 and Fk:getCardById(planned[1][3]).color == Card.Red,
          'Guanxing must preserve a red armor judgment after the two expected draws')
        put(me, Player.Equip, {})
        put(me, Player.Judge, {indulgence})
        local oldSkills = me.player_skills
        me.player_skills = {Fk.skills.hs__hongyan}
        planned = guanxing({club, spade, diamond})
        assert(planned[1][1] == spade, 'Hongyan turns a spade into a favorable heart judgment')
        me.player_skills = oldSkills
        put(me, Player.Judge, {})

        local opaque = 777777
        local gathered = ask('AskForPoxi', {type = 'AskForCardsChosen', cancelable = false,
          data = {{'$Hand', {opaque, 777778}}}, extra_data = {min = 1, max = 1,
            visible_data = {[tostring(opaque)] = false, ['777778'] = false}}})
        assert(type(gathered) == 'table' and gathered[1] == opaque, 'Blind selection must keep opaque request order')
        local dialog = {component = {url = 'packages/utility/qml/ChooseGeneralsAndChoiceBox.qml', model = {
          url = 'packages/utility/qml/models/ChooseGeneralsAndChoiceModel.qml',
          prop = {cards = {'guojia', 'caocao'}, disable_cards = {'guojia'}, min = 1, max = 1, ok_options = {'OK'}},
        }}}
        local general = ask('CustomDialog', dialog)
        assert(type(general) == 'table' and general.cards[1] == 'caocao')
        local alternatives = ask('AskForGeneral', {{'guojia', 'caocao'}, 1, true, false,
          'askForGeneralsChosen', '', {n = 1}})
        assert(type(alternatives) == 'table' and #alternatives == 1 and
          table.contains({'guojia', 'caocao'}, alternatives[1]))
        local obtain = ask('AskForCardsAndChoice', {cards = {heart, peach}, disabled = {}, choices = {'OK'},
          cancel_choices = {'get_all'}, min = 1, max = 2, prompt = '#ol_heg__zongpei-prey'})
        assert(type(obtain) == 'table' and #obtain.cards == 0 and obtain.choice == 'get_all')
        return true
      end
      local function triggerOrderAndPoxi()
        local damaging = cardId('burning_camps')
        local peach = cardId('peach')
        me.maxHp, ally.maxHp, ally.hp = 3, 4, 1
        put(me, Player.Hand, {})
        put(ally, Player.Hand, {})
        local damage = {damage = 1, from = enemy, to = me, card = Fk:getCardById(damaging)}
        local damageEvent = {event = GameEvent.Damage, data = damage, findParent = GameEvent.findParent}
        local current = damageEvent
        room.logic.getCurrentEvent = function() return current end
        local function order(choices)
          local reply = ask('AskForChoices', {choices, choices, {1, 1}, false, 'trigger', '#choose-trigger'})
          assert(type(reply) == 'table')
          return reply[1]
        end
        local repeated = '#skill_muti_trigger:::hs__jianxiong:2'
        room.card_place[damaging] = Card.Processing
        assert(order({'hs__yiji', 'hs__jieming', repeated}) == repeated)
        put(ally, Player.Hand, {peach, black, red})
        assert(order({'hs__yiji', 'hs__jieming', repeated}) == 'hs__jieming',
          'Jieming must refill the owner before gaining cards from other triggers')
        put(ally, Player.Hand, {})
        room.askToChoice = function(_, player, params)
          assert(player == me)
          local reply = ask('AskForChoices', {params.choices, params.choices, {1, 1}, true, '', params.prompt})
          return reply[1]
        end
        room.obtainCard = function(_, player, card)
          assert(player == me and card.id == damaging)
          room.card_place[card.id] = Card.PlayerHand
        end
        Fk.skills.hs__jianxiong:getSkeleton().effect_spec_list[1][3].on_use(nil, nil, me, me, damage)
        room.askToChoice, room.obtainCard = nil, nil
        assert(order({'hs__yiji', 'hs__jieming', repeated}) == 'hs__jieming')
        put(me, Player.Hand, {black, red, cardId('analeptic')})
        put(ally, Player.Hand, {peach, damaging, cardId('jink')})
        assert(order({'hs__yiji', 'hs__jieming', repeated}) == 'hs__yiji')
        local field = assert(table.find(Fk.skills.tuntian.related_skills, function(skill)
          return skill.event == fk.FinishJudge
        end))
        local judgement = JudgeData:new{who = me, reason = 'tuntian', pattern = '.|.|^heart',
          card = Fk:getCardById(black), results = {'good'}}
        current = {event = GameEvent.Judge, data = judgement, parent = damageEvent, findParent = GameEvent.findParent}
        room.card_place[black] = Card.Processing
        assert(order({'tiandu', field.name}) == field.name)
        judgement.card = Fk:getCardById(peach)
        room.card_place[peach] = Card.Processing
        assert(order({field.name, 'tiandu'}) == 'tiandu')

        local opaque = 777777
        local poxi = {type = 'AskForCardsChosen', cancelable = true, data = {{'$Hand', {opaque, black}}},
          extra_data = {skillName = 'heg__yidu', to = enemy.id, min = 1, max = 2,
            visible_data = {[tostring(opaque)] = false}}}
        local one = ask('AskForPoxi', poxi)
        assert(type(one) == 'table' and #one == 1 and one[1] == black)
        poxi.data[1][2] = {black, red, peach}
        local pair = ask('AskForPoxi', poxi)
        assert(type(pair) == 'table' and #pair == 2 and table.contains(pair, red) and table.contains(pair, peach))
        poxi.extra_data.to = ally.id
        assert(ask('AskForPoxi', poxi) == '__cancel')
        local lion = cardId('silver_lion')
        local protect = ask('AskForPoxi', {type = 'AskForCardsChosen', cancelable = false,
          data = {{'$Hand', {peach, opaque}}, {'$Equip', {lion}}},
          extra_data = {skillName = 'yicheng', to = ally.id, min = 1, max = 1,
            visible_data = {[tostring(opaque)] = false}}})
        assert(type(protect) == 'table' and protect[1] == lion)

        local yidu = Fk.skills.heg__yidu
        local effect = assert(table.find(yidu:getSkeleton().effect_spec_list, function(entry)
          return entry[1] == fk.CardUseFinished
        end))[3]
        local selected
        local cost = {setCostData = function(_, _, value) selected = value.tos end}
        put(enemy, Player.Hand, {black})
        room.askToChoosePlayers = function(_, player, params)
          assert(player == me and #params.targets == 2)
          local targets = table.map(params.targets, function(target) return target.id end)
          local reply = ask('AskForUseActiveSkill', {'choose_players_skill', params.prompt, true, {
            targets = targets, min_num = 1, num = 1, pattern = '', skillName = params.skill_name,
          }})
          return type(reply) == 'table' and {players[reply.targets[1]]} or {}
        end
        room.askToSkillInvoke = function(_, player, params)
          assert(player == me)
          return ask('AskForSkillInvoke', {params.skill_name, params.prompt}) == '1'
        end
        assert(effect.on_cost(nil, cost, me, me, {tos = {ally, enemy}}) and selected[1] == enemy)
        assert(effect.on_cost(nil, cost, me, me, {tos = {enemy}}) and selected[1] == enemy)
        assert(not effect.on_cost(nil, cost, me, me, {tos = {enemy}, damageDealt = {[enemy] = 1}}))
        return true
      end
      local function yanBaihuDecisions()
        me.hp, me.maxHp, me.shield = 2, 4, 0
        enemy.hp, ally.hp, enemy.shield, ally.shield = 2, 2, 0, 0
        me.kingdom, enemy.kingdom, ally.kingdom = 'qun', 'shu', 'qun'
        me.player_skills = {Fk.skills.ld__zhidao, Fk.skills.ld__jilix}
        enemy.player_skills, ally.player_skills = {}, {}
        for _, p in ipairs(players) do
          put(p, Player.Hand, {})
          put(p, Player.Equip, {})
          put(p, Player.Judge, {})
        end
        local nioh = cardId('nioh_shield')
        local jink = cardId('jink')
        local secondJink = assert(table.find(Fk.cards, function(card)
          return card.trueName == 'jink' and card.id ~= jink
        end)).id
        put(me, Player.Hand, {black})
        local function chooseTarget(targets)
          local result = ask('AskForUseActiveSkill', {'choose_players_skill', '#ld__zhidao-choose', false, {
            targets = targets, num = 1, min_num = 1, pattern = '', skillName = 'ld__zhidao',
          }})
          assert(type(result) == 'table' and #result.targets == 1)
          return result.targets[1]
        end
        allyIsEnemy = false
        assert(chooseTarget({ally.id, enemy.id}) == enemy.id, 'Zhidao should isolate a hostile seat')
        assert(chooseTarget({ally.id}) == ally.id, 'Zhidao must still satisfy a compulsory single-target request')
        allyIsEnemy = true
        put(enemy, Player.Equip, {nioh})
        enemy.player_skills = {Fk.skills['#nioh_shield_skill']}
        assert(chooseTarget({enemy.id, ally.id}) == ally.id, 'Zhidao should avoid a publicly blocked Slash')
        assert(chooseTarget({ally.id, enemy.id}) == ally.id)
        put(enemy, Player.Equip, {})
        enemy.player_skills = {}
        put(enemy, Player.Hand, {cardId('duel')})
        local originalEnemyCards = enemy.getCardIds
        local originalEnemyCount = enemy.getHandcardNum
        local handCount = enemy:getHandcardNum()
        enemy.getHandcardNum = function() return handCount end
        enemy.getCardIds = function(self, area, ...)
          assert(area ~= 'h' and area ~= Player.Hand, 'Zhidao must not inspect the enemy hand')
          return originalEnemyCards(self, area, ...)
        end
        assert(chooseTarget({enemy.id}) == enemy.id)
        assert(ask('AskForCardChosen', {enemy, 'hej', '', 'ld__zhidao'}) == -1)
        enemy.getCardIds, enemy.getHandcardNum = originalEnemyCards, originalEnemyCount
        allyIsEnemy = false

        local choices = {'ld__jilix_effect', 'ld__jilix_remove'}
        local use = {from = enemy, tos = {me}, card = Fk:getCardById(red)}
        local aim = {from = enemy, to = me, card = use.card, use = use}
        local event = {event = GameEvent.SkillEffect, findParent = GameEvent.findParent,
          data = {who = me, skill = Fk.skills.ld__jilix, skill_data = {trigger_event = {data = aim}}},
          parent = {event = GameEvent.UseCard, data = use, findParent = GameEvent.findParent}}
        room.logic.getCurrentEvent = function() return event end
        local function decision(offered)
          offered = offered or choices
          local result = ask('AskForChoices', {offered, offered, {1, 1}, false, 'ld__jilix', '#ld__jilix-choice', false, true})
          assert(type(result) == 'table' and #result == 1)
          return result[1]
        end
        put(me, Player.Hand, {})
        assert(decision() == choices[2], 'Jilix must avoid a lethal extra Slash')
        put(me, Player.Hand, {jink})
        assert(decision() == choices[1], 'One Jink and two HP can survive the two ordinary resolutions')
        put(me, Player.Hand, {jink, secondJink})
        me.hp = 1
        assert(decision() == choices[1], 'Two Jinks cover both ordinary resolutions')
        aim.fixedResponseTimesList = {[me] = 2}
        assert(decision() == choices[2], 'Each resolution can require two Jinks')
        aim.fixedResponseTimesList = nil
        aim.disresponsive = true
        assert(decision() == choices[2], 'Unresponsive Slash cannot be defended with Jinks')
        aim.disresponsive = nil
        aim.additionalDamage = 1
        me.hp = 2
        put(me, Player.Hand, {jink})
        assert(decision() == choices[2], 'Aim-specific bonus damage changes the survival decision')
        aim.additionalDamage = nil
        local function armour(name)
          put(me, Player.Equip, {cardId(name)})
          me.player_skills = {Fk.skills.ld__zhidao, Fk.skills.ld__jilix, Fk.skills['#' .. name .. '_skill']}
        end
        put(me, Player.Hand, {})
        me.hp = 1
        armour('vine')
        assert(decision() == choices[1], 'Vine blocks both ordinary Slashes')
        use.card = Fk:getCardById(cardId('fire__slash', Card.Red))
        aim.card = use.card
        me.hp = 3
        assert(decision() == choices[2], 'Vine amplifies both Fire Slashes')
        use.card, aim.card = Fk:getCardById(red), Fk:getCardById(red)
        armour('silver_lion')
        aim.additionalDamage = 2
        put(me, Player.Hand, {jink})
        me.hp = 2
        assert(decision() == choices[1], 'Silver Lion caps the undefended bonus-damage Slash')
        aim.additionalDamage = nil
        put(me, Player.Hand, {})
        armour('sa__breastplate')
        me.hp = 1
        assert(decision() == choices[2], 'Breastplate cannot block two lethal hits')
        armour('yan_blood_armor')
        put(me, Player.Hand, {cardId('peach')})
        assert(decision() == choices[2], 'Yan Blood Armor cannot discard the same card twice')
        put(me, Player.Equip, {})
        me.player_skills = {Fk.skills.ld__zhidao, Fk.skills.ld__jilix}
        aim.card = Fk:getCardById(cardId('peach'))
        use.card = aim.card
        use.from = me
        assert(decision() == choices[1], 'Beneficial red Peach should resolve again')
        assert(decision({choices[2]}) == choices[2], 'Only an offered choice may be returned')
        room.logic.getCurrentEvent = nil
        return true
      end
      return {
        strategicCoalitionsPass = strategicCoalitionsPass,
        damageAndJudgeTriggersPass = damageAndJudgeTriggers(),
        remainingTriggerRequestsPass = remainingTriggerRequests(),
        triggerOrderAndPoxiPass = triggerOrderAndPoxi(),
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
        damageStageStopsAndCaps = remaining.damageStageStopsAndCaps,
        fanComparesArmorAtInvoke = remaining.fanComparesArmorAtInvoke,
        wineComparesMarginalDamage = remaining.wineComparesMarginalDamage,
        secondStageUsesLiveDashboard = remaining.secondStageUsesLiveDashboard,
        secondStageRejectsStaleMenu = remaining.secondStageRejectsStaleMenu,
        responseResourcesRefreshed = remaining.responseResourcesRefreshed,
        tricksGoThroughOffset = not not remaining.tricksGoThroughOffset,
        slashVariantsGoThroughOffset = not not remaining.slashVariantsGoThroughOffset,
        feastAndDrowningResolveChoices = not not remaining.feastAndDrowningResolveChoices,
        overbearingComparesDeputy = not not remaining.overbearingComparesDeputy,
        mandatoryMaterialRequests = not not remaining.mandatoryMaterialRequests,
        fireAttackPaysForEnemyOnly = not not remaining.fireAttackPaysForEnemyOnly,
        dragonPhoenixDyingTargetsEnemy = not not remaining.dragonPhoenixDyingTargetsEnemy,
        equipmentTargetsStayInOfferedZones = not not remaining.equipmentTargetsStayInOfferedZones,
        knownBothAndJadeSealRequests = not not remaining.knownBothAndJadeSealRequests,
        halberdProtectsExistingAttack = not not remaining.halberdProtectsExistingAttack,
        savageAssaultRespondsOnlyWithSlash = not not remaining.savageAssaultRespondsOnlyWithSlash,
        groupedActiveSkillsPass = remaining.groupedActiveSkillsPass == true,
        groupedViewAsSkillsPass = remaining.groupedViewAsSkillsPass == true,
        remainingActiveSkillsPass = remaining.remainingActiveSkillsPass == true,
        remainingSpecialViewAsPass = remaining.remainingSpecialViewAsPass == true,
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
        equipmentReplacementAcrossRegistry = verifiedReplacements == 44,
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
        yanBaihuDecisionsPass = yanBaihuDecisions(),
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

test('Hegemony bots visibly weigh play decisions while silent reactions pass immediately', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    const results = runtime.eval<unknown[]>(`
      FileIO.cd('packages/freekill-core')
      local Request = dofile('lua/server/request.lua')
      FileIO.cd('../..')
      local function run(mode, command, reply, think, humanReply, humanOnly, start)
        local clock, waits, timer, decisions, botFocus = start or 0, {}, false, 0, 0
        os.getms = function() return clock end
        local room = {
          timeout = 10, getTag = Util.FalseFunc,
          getSettings = function() return mode end,
          checkNoHuman = function() end,
          notifyMoveFocus = function(_, players, focus, duration)
            if duration ~= 10000 then
              assert(#players == 1 and players[1].id == 1 and focus == 'PlayCard')
              botFocus = duration
            end
          end,
          logic = { trigger = function() end },
          room = {
            setRequestTimer = function(_, ms) assert(ms == 10500); timer = true end,
            destroyRequestTimer = function() timer = false end,
          },
          delay = function(self, ms)
            assert(not timer and not self.current_request and self.last_request)
            waits[#waits + 1] = ms
          end,
          yield = function() error('unexpected wait for a reply') end,
        }
        local function seat(id, state)
          local controller = {
            getState = function() return state end, thinking = function() return false end,
            setThinking = function() end, doRequest = function() end,
            waitForReply = function() return humanReply end,
          }
          return { id = id, room = room, serverplayer = controller, _observers = { controller },
            doNotify = function() end,
            ai = { makeReply = function()
              decisions = decisions + 1
              clock = clock + think * 1000
              return reply
            end },
          }
        end
        local bot, human = seat(1, fk.Player_Robot), seat(2, fk.Player_Online)
        local players = humanOnly and { human } or humanReply and { bot, human } or { bot }
        room.players = players
        local request = Request:new(players, command, 1)
        request.send_encode = false
        request:ask()
        return { wait = waits[1] or 0, focus = botFocus, bot = decisions, replied = #request.winners }
      end
      local heg = 'new_heg_mode'
      return {
        run(heg, 'PlayCard', {card = 1}, 25),
        run(heg, 'AskForResponseCard', {card = 2}, 45),
        run(heg, 'PlayCard', {card = 1}, 1100),
        run(heg, 'PlayCard', {card = 1}, 25, nil, false, 180),
        run(heg, 'PlayCard', '', 4),
        run(heg, 'AskForResponseCard', '__cancel', 4),
        run(heg, 'AskForOptions', {'Cancel'}, 4),
        run(heg, 'AskForChoices', {}, 4),
        run(heg, 'AskForUseCard', {card = 2}, 10, '__cancel'),
        run(heg, 'AskForUseCard', {card = 2}, 10, 'accepted'),
        run(heg, 'PlayCard', {}, 0, 'accepted', true),
        run('aaa_role_mode', 'PlayCard', '', 25),
      }
    `);
    assert.deepEqual(results, [
      { wait: 795, focus: 795, bot: 1, replied: 1 }, { wait: 315, focus: 0, bot: 1, replied: 1 },
      { wait: 0, focus: 0, bot: 1, replied: 1 }, { wait: 975, focus: 975, bot: 1, replied: 1 },
      { wait: 496, focus: 496, bot: 1, replied: 0 }, { wait: 0, focus: 0, bot: 1, replied: 0 },
      { wait: 0, focus: 0, bot: 1, replied: 1 }, { wait: 0, focus: 0, bot: 1, replied: 1 },
      { wait: 350, focus: 0, bot: 1, replied: 1 }, { wait: 0, focus: 0, bot: 0, replied: 1 },
      { wait: 0, focus: 0, bot: 0, replied: 1 }, { wait: 775, focus: 0, bot: 1, replied: 0 },
    ]);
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

test('Distance preserves direction, removed seats and skill modifiers', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    assert.equal(runtime.eval<boolean>(String.raw`
      local seats = {}
      for i=1,7 do
        seats[i] = {mark={}, isRemoved=Player.isRemoved, isInstanceOf=function(_,c) return c==Player end}
      end
      for i,p in ipairs(seats) do p.next=seats[i%7+1] end
      local room = {players=seats, alive_players={}, status_skills={}}
      Fk.currentRoom=function() return room end
      seats[2].dead=true
      for _,p in ipairs(seats) do if not p.dead then table.insert(room.alive_players,p) end end
      seats[6].mark[MarkEnum.PlayerRemoved]=1
      local function distance(mode, ignore)
        return Player.distanceTo(seats[1],seats[5],mode,ignore)
      end
      assert(distance('right')==3 and distance('left')==2 and distance('both')==2)
      assert(distance('right',true)==4 and distance('left',true)==2)
      assert(Player.distanceTo(seats[1],seats[6])==-1)
      seats[6].mark={}
      assert(distance('left')==3)
      room.status_skills[DistanceSkill]={{name='qa',getFixed=function() end,getCorrect=function() return 1 end}}
      assert(distance('right')==4)
      room.status_skills[DistanceSkill][1].getFixed=function() return 2 end
      return distance('right')==2
    `), true);
  } finally {
    runtime.close();
  }
});

test('RoomScene skips only already cleared photos and cards', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    assert.equal(runtime.eval<boolean>(String.raw`
      FileIO.cd('packages/freekill-core')
      local Scene = require 'ui_emu.roomscene'
      FileIO.cd('../..')
      for _,kind in ipairs({'Photo','CardItem'}) do
        local items = {{selected=false},{selected=true},{},{selected=true}}
        local calls = 0
        local scene = {
          getAllItems=function(_,k) assert(k==kind); return items end,
          update=function(_,k,id,data)
            assert(k==kind and data.selected==false and items[id].selected~=false)
            calls=calls+1
            items[id].selected=false
          end,
        }
        local clear = kind=='Photo' and Scene.unselectOtherTargets or Scene.unselectOtherCards
        clear(scene,4)
        clear(scene,4)
        assert(calls==2 and items[4].selected and items[3].selected==false)
        clear(scene)
        assert(calls==3 and items[4].selected==false)
      end
      return true
    `), true);
  } finally {
    runtime.close();
  }
});

test('PlayCard rechecks view-as legality when the target or material changes', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    assert.equal(runtime.eval<boolean>(String.raw`
      FileIO.cd('packages/freekill-core')
      local Play = require 'ltk.core.request_type.play_card'
      FileIO.cd('../..')
      local room = {getPlayerById = function(_,id) return {id=id} end}
      Fk.currentRoom = function() return room end
      local checked, converted, filtered = 0, 0, 0
      local prohibited = false
      local player = {
        id=17, prohibitUse=function() checked=checked+1; return prohibited end,
        canUse=function() return true end,
      }
      local rule = {targetFilter=function(_,_,target,selected)
        filtered=filtered+1
        return target.id==18 and #selected==0
      end}
      local material = {getSkill=function() return rule end}
      Fk.skills.qa_view = {
        isInstanceOf=function(_,class) return class==ViewAsSkill end,
        viewAs=function(_,_,cards)
          converted=converted+1
          if #cards==1 then return material end
        end,
        targetFilter=function() return false end,
      }
      local handler = setmetatable({
        skill_name='qa_view', player=player, pendings={}, selected_targets={},
      }, {__index=Play})
      assert(not handler:targetValidity(18))
      handler.pendings={1}
      assert(handler:targetValidity(18))
      assert(not handler:targetValidity(19))
      prohibited=true
      assert(not handler:targetValidity(18))
      prohibited=false
      handler.selected_targets={19}
      assert(not handler:targetValidity(18))
      handler.selected_targets={}
      assert(handler:targetValidity(18))
      handler.pendings={}
      assert(not handler:targetValidity(18))
      return converted==7 and checked==5 and filtered==4
    `), true);
  } finally {
    runtime.close();
  }
});

test('PlayCard unwinds each exhausted target once and preserves feasible order', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    assert.equal(runtime.eval<boolean>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      local strategy = require("ltk.server.ai.strategies.active")[1]:new()
      FileIO.cd('../..')
      local bot = SmartAI:new({id=17})
      local selected, removed, choices = {}, 0, {{id=1},{id=2}}
      bot.handler = {selected_targets=selected}
      bot.command = "PlayCard"
      bot.isHegemonyAI = function() return true end
      bot.getSelectedTargets = function() return table.simpleClone(selected) end
      bot.getEnabledTargets = function() return #selected == 0 and choices or {} end
      bot.okButtonEnabled = function() return selected[1] == choices[2] end
      bot.selectTarget = function(_, target, on)
        if on then table.insert(selected,target) else
          removed=removed+1
          table.removeOne(selected,target)
        end
      end
      local nextChoice = strategy:searchTargetSelections(bot)
      assert(nextChoice()[1] == choices[2])
      assert(nextChoice() == nil and #selected == 0 and removed == 2)
      removed=0
      bot.okButtonEnabled = function() return false end
      assert(strategy:searchTargetSelections(bot)() == nil and removed == 2 and #selected == 0)

      -- Empty, singleton, and ordered pair keys must remain distinct.
      choices = {{id=-2},{id=12}}
      bot.okButtonEnabled = function() return true end
      bot.getEnabledTargets = function()
        return table.filter(choices, function(p) return not table.contains(selected, p) end)
      end
      local function enumerate(ordered)
        strategy.ordered_targets = ordered
        local result = {}
        for targets in strategy:searchTargetSelections(bot) do
          table.insert(result, table.concat(table.map(targets, Util.IdMapper), '+'))
        end
        assert(#selected == 0)
        return table.concat(result, '|')
      end
      assert(enumerate(false) == '|-2|-2+12|12')
      return enumerate(true) == '|-2|-2+12|12|12+-2'
    `), true);
  } finally {
    runtime.close();
  }
});

test('PlayCard ranks only recast offers and keeps the lower ID on equal cost', async () => {
  const runtime = new LuaRuntime({
    files: mountRuntimePackages(),
    callbacks: { send() {}, ui() {}, setup() {}, log() {} },
  });
  await runtime.start();
  try {
    assert.equal(runtime.eval<boolean>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      FileIO.cd('../..')
      local bot = SmartAI:new({ id = 17 })
      local offers, ranked, selected = {-7001}, {}, nil
      for i=1,3 do
        local c=Fk:cloneCard('slash')
        c.id=-7000-i
        c.special_skills=i==1 and {} or {'recast'}
        Fk.printed_cards[c.id]=c
      end
      bot.handler = {selectSpecialUse=true, update=function() end,
        scene={getAllItems=function() return {['1']={skills={'recast'}}} end}}
      bot.isHegemonyAI=function() return true end
      bot.getEnabledSkills=function() return {} end
      bot.getEnabledCards=function() return table.simpleClone(offers) end
      bot.findStrategyOfSkill=function() end
      bot.unSelectAll=function() end
      bot.getCardValue=function(_,id) table.insert(ranked,id); return 2 end
      bot.selectCard=function(_,id) selected=id end
      bot.doOKButton=function() return {card=selected} end
      assert(bot:handlePlayCard()=='' and #ranked==0)
      offers={-7001,-7002,-7003}
      local reply=bot:handlePlayCard()
      return reply.card==-7003 and #ranked==2 and not table.contains(ranked,-7001)
    `), true);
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
      -- Missing/replaced history must not retain observations from a prior game.
      room.logic.event_recorder[GameEvent.UseCard] = nil
      assert(bot:getFactionRelation(hidden2).evidence == 0)
      room.logic.event_recorder[GameEvent.UseCard] = events
      assert(bot:getFactionRelation(hidden2).attitude == resumed)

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

test('TQSVN registry preserves dispatch, aliases, load order and isolation', async () => {
  const files = mountRuntimePackages();
  const registrySource = Buffer.from(files.get('packages/freekill-core/ltk/server/ai/tqsvn/registry.lua')!).toString('utf8');
  const runtime = new LuaRuntime({
    files,
    callbacks: { send() {}, setup() {}, ui() {}, log() {} },
  });
  await runtime.start();
  try {
    const result = runtime.eval<boolean>(String.raw`
      FileIO.cd('packages/freekill-core')
      dofile('ltk/server/ai/init.lua')
      local registryName = 'ltk.server.ai.tqsvn.registry'
      local gainName = 'ltk.server.ai.tqsvn.shared.gain_invoke'
      local retaliationName = 'ltk.server.ai.tqsvn.shared.retaliation'
      local offeredEnemyName = 'ltk.server.ai.tqsvn.shared.offered_enemy'
      local offeredGainName = 'ltk.server.ai.tqsvn.shared.offered_gain'
      local offeredUsefulSlashName = 'ltk.server.ai.tqsvn.shared.offered_useful_slash'
      local offeredFriendName = 'ltk.server.ai.tqsvn.shared.offered_friend'
      local offeredFenjiName = 'ltk.server.ai.tqsvn.shared.offered_fenji'
      local firstName = 'ltk.server.ai.tqsvn.skills.ld__jilix'
      local secondName = 'ltk.server.ai.tqsvn.skills.ld__zhidao'
      local registry = require(registryName)
      local first, second = require(firstName), require(secondName)
      local liegong = require 'ltk.server.ai.tqsvn.skills.hs__liegong'
      assert(registry.choice('hs__liegong') == liegong.choice and liegong.choice({}, {}, 'unrelated') == nil)
      for _, id in ipairs({'ex__guicai', 'guidao'}) do
        local skill = require('ltk.server.ai.tqsvn.skills.' .. id)
        assert(registry.cards('#' .. id .. '-ask') == skill.cards)
        assert(registry.revealsAfterCost(id) == true)
        assert(registry.invoke(id) == nil)
        assert(skill.cards({room = {logic = {getCurrentEvent = function() end}}}) == '')
      end
      assert(registry.cards('#unknown-ask') == nil)
      assert(registry.invoke('tiandu')({room = {logic = {getCurrentEvent = function() end}}}) == false)
      assert(registry.invoke('unknown') == nil)
      local standardJianxiong = registry.contextualChoice('', '#hs__jianxiong')
      assert(type(standardJianxiong) == 'function')
      assert(registry.contextualChoice('ofl_heg__jianxiong', '') == standardJianxiong)
      assert(registry.contextualChoice('hs__jianxiong', '') == nil)
      assert(registry.hasContextualChoiceProfile('hs__jianxiong'))
      assert(registry.revealsAfterCost('ofl_heg__jianxiong') == true)
      assert(registry.revealsAfterCost('hs__jianxiong') == nil)
      local withoutDamage = {room = {logic = {getCurrentEvent = function() end}}}
      assert(standardJianxiong(withoutDamage, {'Cancel'}) == nil)
      assert(standardJianxiong(withoutDamage, {'draw1', 'Cancel'}) == 'draw1')
      local liuli = registry.joint('#liuli-target')
      local tianxiang = registry.joint('#hs__tianxiang-choose')
      assert(registry.hasJointProfile('liuli') and registry.hasJointProfile('hs__tianxiang'))
      assert(not registry.hasJointProfile('hs__jianxiong'))
      assert(liuli(withoutDamage, {skillName = 'other'}) == nil)
      assert(liuli(withoutDamage, {skillName = 'liuli'}) == '')
      assert(tianxiang(withoutDamage, {}) == '')
      assert(registry.determineDamageInflictedScore('hs__tianxiang') == 30)
      assert(registry.determineDamageInflictedScore('liuli') == nil)
      local yiji = registry.joint('#yiji-give')
      assert(registry.invoke('hs__yiji')() == true)
      assert(registry.damagedScore('hs__yiji')() == 40)
      assert(yiji(withoutDamage, {skillName = 'other'}) == nil)
      assert(yiji(withoutDamage, {skillName = 'hs__yiji'}) == '')
      local fangzhu = registry.discard('hs__fangzhu_ask')
      assert(type(registry.targetScore('#hs__fangzhu-choose')) == 'function')
      assert(registry.revealsAfterCost('hs__fangzhu') == true)
      assert(registry.cards('hs__fangzhu_ask') == nil)
      assert(fangzhu(withoutDamage, {skillName = 'other'}) == nil)
      assert(fangzhu({player = {hp = 2, faceup = true}}, {skillName = 'hs__fangzhu', min_num = 1}) == '')
      assert(type(registry.targetScore('#hs__shensu1-choose')) == 'function')
      assert(type(registry.targetScore('#hs__shensu3-choose')) == 'function')
      assert(type(registry.joint('#hs__shensu2-choose')) == 'function')
      assert(type(registry.joint('#fangquan-choose')) == 'function')
      local fangquan = registry.invoke('fangquan')
      assert(fangquan({player = {getHandcardNum = function() return 0 end}}) == false)
      local qiaobian = registry.discard('#qiaobian-invoke')
      assert(qiaobian == registry.discard('#jianan__qiaobian-invoke'))
      assert(registry.targetScore('#qiaobian-choose') == registry.targetScore('#jianan__qiaobian-choose'))
      assert(qiaobian({}, {}, '#qiaobian-invoke:::' .. Util.PhaseStrMapper(Player.Play)) == '')
      local zhengbiChoice = registry.choice('ld__zhengbi')
      assert(zhengbiChoice(nil, {'zhengbi_giveCard', 'zhengbi_useCard'}) == 'zhengbi_useCard')
      assert(zhengbiChoice(nil, {'zhengbi_basic-back:1'}) == nil)
      assert(zhengbiChoice(nil, {'zhengbi_basic-back:1', 'zhengbi_nobasic-back:1'}) == 'zhengbi_nobasic-back:1')
      assert(type(registry.jointForSkill('ld__zhengbi')) == 'function')
      assert(registry.jointForSkill('hs__yiji') == nil)
      assert(registry.cards('#ld__zhengbi-give1') == registry.cards('#ld__zhengbi-give2'))
      assert(type(registry.cards('#ld__zhengbi-give2')) == 'function')
      assert(type(registry.targetScore('#ld__wenji-choose')) == 'function')
      assert(type(registry.cards('#ld__wenji-give')) == 'function')
      assert(registry.invoke('ld__wenji') == nil)
      assert(registry.revealsAfterCost('heg__chengguan') == true)
      assert(registry.revealsAfterCost('heg__shiren') == true)
      local hostileInvoke = registry.invokeForPrompt('#heg__beiluan-invoke')
      assert(hostileInvoke == registry.invokeForPrompt('#lundao-invoke'))
      assert(registry.revealsAfterCost('heg__beiluan') == true)
      assert(registry.revealsAfterCost('lundao') == true)
      assert(registry.invoke('lundao') == nil)
      local opponent, ally = {id = 31}, {id = 32}
      local rivalry = {
        player = {}, room = {players = {opponent, ally}},
        isEnemy = function(_, target) return target == opponent end,
      }
      assert(hostileInvoke(rivalry, '#lundao-invoke::31') == true)
      assert(hostileInvoke(rivalry, '#heg__beiluan-invoke::32') == false)
      assert(hostileInvoke(rivalry, '#lundao-invoke::33') == false)
      assert(registry.invoke('heg__chengguan') == nil)
      local chengguan = registry.invokeForPrompt('#heg__chengguan-invoke')
      local counterpart = {id = 27, getHandcardNum = function() return 2 end}
      local acting = {player = {getHandcardNum = function() return 1 end}, room = {players = {counterpart}}}
      assert(chengguan(acting, '#heg__chengguan-invoke:27') == true)
      assert(chengguan(acting, '#heg__chengguan-invoke:28') == false)
      local shiren = registry.cards('#heg__shiren-invoke')
      local offers, selected = {-9031, -9032, -9033}, {}
      for index, name in ipairs({'peach', 'slash', 'slash'}) do
        local card = Fk:cloneCard(name)
        card.id = offers[index]
        Fk.printed_cards[card.id] = card
      end
      acting.shouldProtect = function(_, target) return target == counterpart end
      acting.getEnabledCards = function()
        return table.filter(offers, function(id) return not table.contains(selected, id) end)
      end
      acting.sortCards = function() end
      acting.selectCard = function(_, id) selected[#selected + 1] = id end
      acting.doOKButton = function() return selected end
      assert(shiren(acting, {}, '#heg__shiren-invoke::28') == '' and #selected == 0)
      assert(shiren(acting, {}, '#heg__shiren-invoke::27') == selected)
      assert(#selected == 2 and selected[1] == -9032 and selected[2] == -9033)
      for _, id in ipairs(offers) do Fk.printed_cards[id] = nil end
      local trigger = require('ltk.server.ai.hegemony_trigger')
      local gainNames = {
        'heg__lvxian', 'ld__jihun', 'ld__quanji', 'ol_heg__quanji',
        'guanyue', 'guizhu', 'hs__xunxun', 'ld__xunxun',
        'xunxun', 'guixiu', 'quanbian', 'ld__guanxing',
        'guanxing', 'hs__guanxing', 'wuxin', 'ld__qiuan',
        'ld__jilis', 'ld__lordsunquan_shelie', 'ty_heg__jianliang', 'ty_heg__weicheng',
        'ty_heg__youyan', 'ofl_heg__dujin', 'ofl_heg__tushe', 'ofl_heg__zhengnan',
        'ol__qiluan', 'jizhan', 'heg__zhuosheng', 'ty_heg__guowu',
        'duoshi', 'ld__lordsunquan_duoshi',
      }
      rivalry.player.isFakeSkill = function() return true end
      for _, name in ipairs(gainNames) do
        assert(registry.hasGainInvoke(name) and registry.invoke(name) == nil)
        assert(trigger.hasInvokeProfile(name) and trigger.hasProfile(name))
        assert(trigger.invoke(rivalry, name, '') == true)
        assert(trigger.invoke(rivalry, name, nil) == true)
        -- Offered enemy decisions take priority over the canonical gain policy.
        assert(trigger.invoke(rivalry, name, '#heg__yidu-invoke::32') == false)
        assert(trigger.invoke(rivalry, name, '#heg__yidu-invoke::31') == true)
        -- Engine cost effects resolve to their canonical main skill.
        rivalry.room.current_cost_skill = {name = 'gain_fixture_effect', main_skill = {name = name}}
        assert(trigger.invoke(rivalry, 'gain_fixture_effect', '') == true)
        assert(trigger.invoke(rivalry, 'gain_fixture_effect', '#heg__yidu-invoke::32') == false)
        rivalry.room.current_cost_skill = nil
      end
      local slashEnemy, slashAlly, slashUnknown = {id = 61}, {id = 62}, {id = 63}
      local slashSelf = {id = 64}
      local slashAI = {
        player = slashSelf,
        room = {players = {slashEnemy, slashAlly, slashUnknown, slashSelf}},
        isEnemy = function(_, target) return target == slashEnemy end,
      }
      local slashScore
      local slashCalls = 0
      function slashAI:estimatePublicCardEffect(effect, target)
        assert(effect.card.trueName == 'slash' and effect.from == self.player)
        assert(effect.to == slashEnemy and target == slashEnemy)
        slashCalls = slashCalls + 1
        return slashScore
      end
      local originalRandom = math.random
      math.random = function() error('offered useful slash consumed RNG') end
      for _, entry in ipairs({
        {'m_heg__zhuhai', '#m_heg__zhuhai-invoke', '#m_heg__zhuhai-use'},
        {'ld__tongling', '#ld__tongling-invoke', '#ld__tongling-slash'},
      }) do
        local name, key, followup = table.unpack(entry)
        local before = slashCalls
        assert(registry.invokeOfferedUsefulSlash(slashAI, followup, followup .. '::61') == nil)
        assert(registry.invokeOfferedUsefulSlash(slashAI, key, key .. '::62') == false)
        assert(trigger.invoke(slashAI, name, key .. '::61') == false)
        slashScore = 0
        assert(trigger.invoke(slashAI, name, key .. '::61') == false)
        slashScore = 1
        assert(trigger.invoke(slashAI, name, key .. ':62:61:99') == true)
        assert(trigger.invoke(slashAI, 'unregistered_slash_fixture', key .. '::61') == true)
        assert(trigger.invoke(slashAI, 'guixiu', key .. '::62') == false)
        for _, suffix in ipairs({'::62', '::63', '::64', '::99', '::bad', ':61', '::', ''}) do
          assert(trigger.invoke(slashAI, name, key .. suffix) == false)
        end
        slashEnemy.dead = true
        assert(trigger.invoke(slashAI, name, key .. '::61') == false)
        slashEnemy.dead = false
        assert(trigger.invoke(slashAI, 'unregistered_slash_fixture', key .. '-unknown::61') == nil)
        assert(trigger.invoke(slashAI, 'unregistered_slash_fixture', followup .. '::61') == nil)
        slashAI.room.current_cost_skill = {name = 'slash_fixture_effect', main_skill = {name = 'guixiu'}}
        assert(trigger.invoke(slashAI, 'slash_fixture_effect', key .. '::62') == false)
        assert(trigger.invoke(slashAI, 'slash_fixture_effect', key .. '::61') == true)
        slashAI.room.current_cost_skill = nil
        assert(trigger.invoke(slashAI, name, '#diaodu-invoke::62') == true)
        assert(trigger.invoke(slashAI, name, '#heg__yidu-invoke::62') == false)
        assert(slashCalls == before + 5)
        assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
        slashScore = nil
      end
      math.random = originalRandom
      -- Offered gain depends only on the exact prompt key; both Điều Độ
      -- variants intentionally share the same request.
      local gainOffers = {
        {'diaodu', '#diaodu-invoke'}, {'nos_heg__diaodu', '#diaodu-invoke'},
        {'yishi', '#yishi-invoke'}, {'kangkai', '#kangkai-self'},
        {'ld__congcha', '#ld__congcha-draw'}, {'ld__tongdu', '#ld__tongdu-ask'},
        {'ofl_heg__kangkai', '#ofl_heg__kangkai-draw'}, {'ol__wanwei', '#ol__wanwei1-invoke'},
        {'ol_heg__zongpei', '#ol_heg__zongpei-invoke'}, {'shilus', '#shilus-invoke'},
        {'ty_heg__chengshang', '#ty_heg__chengshang-invoke'}, {'ty_heg__zhukou', '#ty_heg__zhukou'},
      }
      local function unexpectedGainRead() error('offered gain accessed state or RNG') end
      local gainAI = {room = {}, player = setmetatable({}, {__index = unexpectedGainRead})}
      local savedRandom = math.random
      math.random = unexpectedGainRead
      for _, offer in ipairs(gainOffers) do
        local name, key = table.unpack(offer)
        assert(registry.hasOfferedGain(key) == true)
        assert(registry.hasOfferedGain(key .. "-unknown") == false)
        assert(require(offeredGainName)(key) == true)
        for _, suffix in ipairs({'', '::31', ':::3', ':31::2', '::bad'}) do
          assert(trigger.invoke(gainAI, name, key .. suffix) == true, key)
          assert(trigger.invoke(gainAI, 'unregistered_gain_fixture', key .. suffix) == true)
          assert(trigger.invoke(gainAI, 'ty_heg__deshao', key .. suffix) == true)
        end
        assert(trigger.invoke(gainAI, 'unregistered_gain_fixture', key .. '-unknown') == nil)
        assert(trigger.invoke(gainAI, 'unregistered_gain_fixture', 'prefix' .. key) == nil)
        assert(trigger.invoke(gainAI, 'unregistered_gain_fixture', nil) == nil)
        assert(trigger.invoke(gainAI, 'unregistered_gain_fixture', false) == nil)
        gainAI.room.current_cost_skill = {name = 'offered_gain_effect', main_skill = {name = name}}
        assert(trigger.invoke(gainAI, 'offered_gain_effect', key) == true)
        gainAI.room.current_cost_skill = nil
      end
      math.random = savedRandom
      -- The offered-enemy policy is keyed by the exact prompt, before canonical dispatch.
      local enemyOffers = {
        {'heg__yidu', '#heg__yidu-invoke'}, {'ld__liangfan', '#ld__liangfan-prey'},
        {'m_heg__kuangfu', '#m_heg__kuangfu-invoke'}, {'ol_ex__pojun', '#ol_ex__pojun-invoke'},
        {'ty_heg__deshao', '#ty_heg__deshao-invoke'}, {'ol_heg__caiwang', '#ol_heg__caiwang-discard'},
        {'ol_heg__caiwang', '#ol_heg__caiwang-prey'},
      }
      rivalry.player.id = 34
      local unknown = {id = 33}
      rivalry.room.players = {opponent, ally, unknown, rivalry.player}
      opponent.getCardIds = function() error('offered enemy read hidden cards') end
      for _, offer in ipairs(enemyOffers) do
        local name, key = table.unpack(offer)
        assert(registry.invokeOfferedEnemy(rivalry, key, key .. '::31') == true)
        assert(registry.invokeOfferedEnemy(rivalry, key, key .. '::32') == false)
        assert(registry.invokeOfferedEnemy(rivalry, key .. '-unknown', key .. '::31') == nil)
        assert(trigger.invoke(rivalry, name, key .. '::31:5') == true, key)
        for _, suffix in ipairs({'::32', '::33', '::34', '::99', '::bad', ':31', '::', ''}) do
          assert(trigger.invoke(rivalry, name, key .. suffix) == false, key .. suffix)
        end
        opponent.dead = true
        assert(trigger.invoke(rivalry, name, key .. '::31') == false)
        opponent.dead = false
        assert(trigger.invoke(rivalry, 'guixiu', key .. '::32') == false)
        assert(trigger.invoke(rivalry, 'unregistered_gain_fixture', key .. '::31') == true)
        assert(trigger.invoke(rivalry, 'unregistered_gain_fixture', key .. '-unknown::31') == nil)
        rivalry.room.current_cost_skill = {name = 'offered_fixture_effect', main_skill = {name = name}}
        assert(trigger.invoke(rivalry, 'offered_fixture_effect', key .. '::31') == true)
        rivalry.room.current_cost_skill = nil
      end
      opponent.getCardIds = nil
      rivalry.room.players = {opponent, ally}
      assert(trigger.invoke(rivalry, 'unregistered_gain_fixture', '') == nil)
      assert(not trigger.hasInvokeProfile('unregistered_gain_fixture'))
      assert(not registry.hasGainInvoke('unregistered_gain_fixture'))
      -- Relationship offers read the roles encoded by the exact prompt.
      local actingPlayer, offeredFriend, offeredEnemy, neutral = {id=71, hp=3}, {id=72}, {id=73}, {id=74}
      local offersAI = {
        player = actingPlayer,
        room = {players={actingPlayer, offeredFriend, offeredEnemy, neutral}},
        isFriend = function(_, target) return target == offeredFriend end,
        isEnemy = function(_, target) return target == offeredEnemy end,
      }
      local relations = {
        {'kangkai', '#kangkai-invoke', ':73:72', '::73', '::'},
        {'hs__fenji', '#m_ex__fenji-invoke', ':73:72', '::73', '::bad'},
        {'m_ex__fenji', '#m_ex__fenji-invoke', ':73:72', '::74', '::99'},
        {'ld__buyi', '#ld__buyi-ask', ':72:73', ':73:72', '::73'},
        {'ty_heg__zhente', '#ty_heg__zhente-invoke', ':73:72', ':72:73', '::73'},
      }
      local savedRelationRandom = math.random
      math.random = function() error('relationship offer consumed RNG') end
      for _, row in ipairs(relations) do
        local name, key, positive, negative, missing = table.unpack(row)
        assert(trigger.invoke(offersAI, name, key .. positive) == true)
        assert(trigger.invoke(offersAI, 'unregistered_offer_fixture', key .. positive) == true)
        assert(trigger.invoke(offersAI, 'guixiu', key .. negative) == false)
        assert(trigger.invoke(offersAI, name, key .. missing) == false)
        assert(trigger.invoke(offersAI, 'unregistered_offer_fixture', key .. '-unknown' .. positive) == nil)
        assert(trigger.invoke(offersAI, name, '#kangkai-self') == true)
        offersAI.room.current_cost_skill = {name='relation_effect', main_skill={name='guixiu'}}
        assert(trigger.invoke(offersAI, 'relation_effect', key .. negative) == false)
        offersAI.room.current_cost_skill = nil
      end
      actingPlayer.hp = 2
      assert(trigger.invoke(offersAI, 'hs__fenji', '#m_ex__fenji-invoke::72') == false)
      actingPlayer.hp = 3
      assert(trigger.invoke(offersAI, 'hs__fenji', '#m_ex__fenji-invoke::71') == true)
      offeredFriend.dead = true
      assert(trigger.invoke(offersAI, 'kangkai', '#kangkai-invoke::72') == false)
      assert(trigger.invoke(offersAI, 'ld__buyi', '#ld__buyi-ask:72:73') == false)
      offeredEnemy.dead = true
      assert(trigger.invoke(offersAI, 'ty_heg__zhente', '#ty_heg__zhente-invoke:73') == false)
      assert(registry.invokeEarlyOffer(offersAI, '#unregistered-offer', '#unregistered-offer::72') == nil)
      assert(registry.invokeEarlyOffer(offersAI, '#kangkai-invoke', '#kangkai-invoke::72') == false)
      offeredEnemy.dead = false
      assert(registry.invokeOfferedEnemy(offersAI, '#ty_heg__zhente-invoke', '#ty_heg__zhente-invoke:73:72') == true)
      assert(registry.invokeOfferedEnemy(offersAI, '#ty_heg__zhente-invoke', '#ty_heg__zhente-invoke::73') == false)
      math.random = savedRelationRandom
      -- Resource offers evaluate the responding seat and preserve exact prompt fields.
      local resourcePlayer = {deputyGeneral = 'anjiang', hp = 2, maxHp = 4, hand = 1, wounded = true}
      local resourceAI = {player=resourcePlayer, room={alive_players={}}}
      local equipment, slash, jink = Fk:cloneCard('crossbow'), Fk:cloneCard('slash'), Fk:cloneCard('jink')
      for index, card in ipairs({equipment, slash, jink}) do
        card.id = -9060 - index
        Fk.printed_cards[card.id] = card
      end
      function resourcePlayer:getHandcardNum() return self.hand end
      function resourcePlayer:getCardIds() return self.cards end
      function resourcePlayer:isWounded() return self.wounded end
      assert(trigger.invoke(resourceAI, 'unregistered_resource_fixture', '#heg__fangzi-invoke') == true)
      resourcePlayer.deputyGeneral = 'shown'
      assert(trigger.invoke(resourceAI, 'guixiu', '#heg__fangzi-invoke') == false)
      resourcePlayer.deputyGeneral = 'anjiang'
      resourcePlayer.hand = 2
      assert(trigger.invoke(resourceAI, 'heg__fangzi', '#heg__fangzi-invoke') == false)
      assert(trigger.invoke(resourceAI, 'ld__lianpian', '#ld__lianpian-invoke') == true)
      resourcePlayer.hand = 3
      assert(trigger.invoke(resourceAI, 'ld__lianpian', '#ld__lianpian-invoke') == false)
      resourcePlayer.cards = {equipment.id, jink.id, jink.id}
      assert(trigger.invoke(resourceAI, 'zhaoran', '#zhaoran-invoke') == true)
      assert(trigger.invoke(resourceAI, 'nos_heg__shenzhi', '#nos_heg__shenzhi-invoke') == false)
      resourcePlayer.cards = {jink.id, jink.id, jink.id}
      assert(trigger.invoke(resourceAI, 'zhaoran', '#zhaoran-invoke') == false)
      assert(trigger.invoke(resourceAI, 'nos_heg__shenzhi', '#nos_heg__shenzhi-invoke') == true)
      resourcePlayer.wounded = false
      assert(trigger.invoke(resourceAI, 'nos_heg__shenzhi', '#nos_heg__shenzhi-invoke') == false)
      assert(trigger.invoke(resourceAI, 'ol_heg__shantong', '#ol_heg__shantong-invoke') == false)
      resourcePlayer.cards = {slash.id}
      assert(trigger.invoke(resourceAI, 'unrelated_responder', '#ol_heg__shantong-invoke') == true)
      assert(trigger.invoke(resourceAI, 'ol__huishi', '#ol__huishi-invoke:9:9:4') == false)
      assert(trigger.invoke(resourceAI, 'ol__huishi', '#ol__huishi-invoke:4:4:5') == true)
      assert(trigger.invoke(resourceAI, 'ol__huishi', '#ol__huishi-invoke:::bad') == false)
      assert(trigger.invoke(resourceAI, 'ol__huishi', '#ol__huishi-invoke') == false)
      assert(trigger.invoke(resourceAI, 'unregistered_resource_fixture', '#ol__huishi-invoke-extra:::9') == nil)
      assert(trigger.invoke(resourceAI, 'zhaoran', '#kangkai-self') == true)
      assert(registry.invokeEarlyOffer(resourceAI, '#ol__huishi-invoke', '#ol__huishi-invoke:::5') == true)
      assert(registry.invokeEarlyOffer(resourceAI, '#ol__huishi-invoke', '#ol__huishi-invoke:::4') == false)
      assert(registry.invokeEarlyOffer(resourceAI, '#zhaoran-discard', '#zhaoran-discard') == nil)
      for _, name in ipairs({'heg__fangzi', 'zhaoran', 'ld__lianpian', 'nos_heg__shenzhi', 'ol__huishi', 'ol_heg__shantong'}) do
        assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
      end
      for _, card in ipairs({equipment, slash, jink}) do Fk.printed_cards[card.id] = nil end
      local boardEnemy, boardFriend = {id=81, hand=2, hp=3, equips={1}}, {id=82}
      function boardEnemy:getHandcardNum() return self.hand end
      function boardEnemy:getCardIds(area)
        assert(area == 'e', 'board invoke read a non-public card area')
        return self.equips
      end
      local boardPlayer = {id=83, hand=2, nude=false}
      function boardPlayer:getHandcardNum() return self.hand end
      function boardPlayer:isNude() return self.nude end
      local boardAI = {
        player=boardPlayer, room={players={boardEnemy, boardFriend, boardPlayer}},
        isEnemy=function(_, player) return player == boardEnemy end,
      }
      assert(trigger.invoke(boardAI, 'unregistered_board_fixture', '#jianchu-invoke:81:82') == true)
      assert(trigger.invoke(boardAI, 'guixiu', '#jianchu-invoke:82:81') == false)
      boardEnemy.equips = {}
      assert(trigger.invoke(boardAI, 'jianchu', '#jianchu-invoke:81') == false)
      assert(trigger.invoke(boardAI, 'kuangfu', '#kuangfu-invoke:82:81') == false)
      boardPlayer.hand = 1
      assert(trigger.invoke(boardAI, 'kuangfu', '#kuangfu-invoke:82:81') == true)
      boardPlayer.hand, boardEnemy.hand = 2, 0
      assert(trigger.invoke(boardAI, 'kuangfu', '#kuangfu-invoke::81') == true)
      boardEnemy.hand = 2
      assert(trigger.invoke(boardAI, 'ty_heg__qiao', '#ty_heg__qiao-invoke::81') == true)
      boardEnemy.hand = 3
      assert(trigger.invoke(boardAI, 'ty_heg__qiao', '#ty_heg__qiao-invoke::81') == false)
      boardPlayer.nude = true
      assert(trigger.invoke(boardAI, 'ty_heg__qiao', '#ty_heg__qiao-invoke::81') == true)
      assert(trigger.invoke(boardAI, 'ty_heg__qiao', '#ty_heg__qiao-invoke::82') == false)
      boardEnemy.hp, boardEnemy.hand = 7, 4
      assert(trigger.invoke(boardAI, 'ty_heg__xibing', '#ty_heg__xibing-invoke:82:81') == true)
      boardEnemy.hand = 3
      assert(trigger.invoke(boardAI, 'ty_heg__xibing', '#ty_heg__xibing-invoke::81') == false)
      boardEnemy.hp, boardEnemy.hand = 3, 2
      assert(trigger.invoke(boardAI, 'ty_heg__xibing', '#ty_heg__xibing-invoke::81') == true)
      boardEnemy.dead = true
      assert(trigger.invoke(boardAI, 'guixiu', '#ty_heg__xibing-invoke::81') == false)
      assert(trigger.invoke(boardAI, 'guixiu', '#kuangfu-invoke::bad') == false)
      assert(trigger.invoke(boardAI, 'unregistered_board_fixture', '#ty_heg__xibing-invoke-extra::81') == nil)
      assert(registry.invokeEarlyOffer(boardAI, '#kuangfu-invoke', '#kuangfu-invoke::81') == false)
      assert(registry.invokeEarlyOffer(boardAI, '#unknown-board-invoke', '#unknown-board-invoke::81') == nil)
      for _, name in ipairs({'jianchu', 'kuangfu', 'ty_heg__qiao', 'ty_heg__xibing'}) do
        assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
      end
      local tacticalEnemy, tacticalAlly = {id=91, hand=0, equip={1}}, {id=92}
      local tacticalPlayer = {id=93, hp=3}
      local tactical = {
        player=tacticalPlayer, room={players={tacticalEnemy,tacticalAlly,tacticalPlayer},alive_players={}},
        isEnemy=function(_, target) return target == tacticalEnemy end,
      }
      local lowSlash = Fk:cloneCard('slash', Card.Spade, 9)
      local highJink = Fk:cloneCard('jink', Card.Heart, 10)
      local lowJink = Fk:cloneCard('jink', Card.Heart, 9)
      local tacticalEquip = Fk:cloneCard('crossbow')
      for index, card in ipairs({lowSlash, highJink, lowJink, tacticalEquip}) do
        card.id = -9070-index
        Fk.printed_cards[card.id] = card
      end
      function tacticalEnemy:getHandcardNum() return self.hand end
      function tacticalEnemy:getCardIds(area)
        assert(area == 'e', 'tactical invoke read a non-public opponent card area')
        return self.equip
      end
      function tacticalPlayer:getHandcardNum() return #self.cards end
      function tacticalPlayer:getCardIds(area)
        assert(area == 'h')
        return self.cards
      end
      tacticalPlayer.cards = {lowSlash.id, lowSlash.id}
      assert(trigger.invoke(tactical, 'unregistered_tactical_fixture', '#liyu-invoke:92:91') == true)
      tacticalPlayer.hp = 2
      assert(trigger.invoke(tactical, 'liyu', '#liyu-invoke::91') == false)
      tacticalPlayer.hp, tacticalEnemy.hand = 3, 1
      assert(trigger.invoke(tactical, 'liyu', '#liyu-invoke::91') == false)
      tacticalEnemy.hand, tacticalEnemy.equip = 0, {}
      assert(trigger.invoke(tactical, 'liyu', '#liyu-invoke::91') == false)
      tacticalEnemy.equip = {1}
      tacticalPlayer.cards = {lowSlash.id, lowJink.id}
      assert(trigger.invoke(tactical, 'liyu', '#liyu-invoke::91') == false)
      assert(trigger.invoke(tactical, 'lieren', '#lieren-invoke::91') == false)
      tacticalPlayer.cards = {highJink.id}
      assert(trigger.invoke(tactical, 'lieren', '#lieren-invoke::91') == true)
      assert(trigger.invoke(tactical, 'lieren', '#lieren-invoke::92') == false)
      assert(trigger.invoke(tactical, 'ty_heg__shejian', '#ty_heg__shejian-invoke::91') == true)
      tacticalPlayer.cards = {tacticalEquip.id}
      assert(trigger.invoke(tactical, 'ty_heg__shejian', '#ty_heg__shejian-invoke::91') == false)
      tacticalPlayer.cards = {lowJink.id, highJink.id}
      assert(trigger.invoke(tactical, 'ty_heg__shejian', '#ty_heg__shejian-invoke::91') == false)
      assert(trigger.invoke(tactical, 'guixiu', '#lieren-invoke::bad') == false)
      assert(trigger.invoke(tactical, 'unregistered_tactical_fixture', '#liyu-ask:91') == nil)
      assert(registry.invokeEarlyOffer(tactical, '#liyu-ask', '#liyu-ask:91') == nil)
      assert(registry.invokeEarlyOffer(tactical, '#ty_heg__shejian-invoke', '#ty_heg__shejian-invoke::91') == false)
      for _, name in ipairs({'liyu', 'lieren', 'ty_heg__shejian'}) do
        assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
      end
      tactical.isFriend = function(_, target) return target == tacticalAlly end
      tacticalEnemy.hp = 2
      tacticalPlayer.cards = {lowJink.id}
      local useData = {from=tacticalAlly, tos={tacticalEnemy}, card=lowSlash}
      local effectData
      tactical.room.logic = {getCurrentEvent=function()
        return {findParent=function(_, kind, inclusive)
          assert(inclusive)
          local data = kind == GameEvent.CardEffect and effectData or nil
          if kind == GameEvent.UseCard then data = useData end
          return data and {data=data}
        end}
      end}
      assert(trigger.invoke(tactical, 'unregistered_card_event', '#ol_heg__chenggong-invoke:92') == true)
      assert(trigger.invoke(tactical, 'ol_heg__chenggong', '#ol_heg__chenggong-invoke:91') == false)
      assert(trigger.invoke(tactical, 'ld__fengshih', '#ld__fengshih-invoke') == true)
      assert(trigger.invoke(tactical, 'ld__qiance', '#ld__qiance-ask') == true)
      assert(trigger.invoke(tactical, 'wangliec', '#wangliec-invoke') == true)
      effectData = {from=tacticalEnemy, to=tacticalAlly, tos={tacticalAlly}, card=lowSlash}
      assert(trigger.invoke(tactical, 'ol_heg__chenggong', '#ol_heg__chenggong-invoke:92') == true)
      assert(trigger.invoke(tactical, 'ld__fengshih', '#ld__fengshih-invoke') == false)
      assert(trigger.invoke(tactical, 'ld__qiance', '#ld__qiance-ask') == false)
      assert(trigger.invoke(tactical, 'wangliec', '#wangliec-invoke') == false)
      effectData = nil
      tacticalEnemy.hp = 3
      assert(trigger.invoke(tactical, 'wangliec', '#wangliec-invoke') == false)
      tacticalEnemy.hp = 2
      tacticalPlayer.cards = {tacticalEquip.id}
      assert(trigger.invoke(tactical, 'wangliec', '#wangliec-invoke') == false)
      useData = nil
      for _, prompt in ipairs({'#ol_heg__chenggong-invoke', '#ld__fengshih-invoke', '#ld__qiance-ask', '#wangliec-invoke'}) do
        assert(registry.invokeEarlyOffer(tactical, prompt, prompt .. ':92') == false)
      end
      assert(registry.invokeEarlyOffer(tactical, '#ld__qiance-invoke', '#ld__qiance-invoke') == nil)
      for _, name in ipairs({'ol_heg__chenggong', 'ld__fengshih', 'ld__qiance', 'wangliec'}) do
        assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
      end
      for _, card in ipairs({lowSlash, highJink, lowJink, tacticalEquip}) do Fk.printed_cards[card.id] = nil end
      do
        local aggregateSelf = {id=101, hp=3, hand=7, attitude=1}
        local current = {id=102, hp=3, hand=2, attitude=-1, allNude=false}
        local prey = {id=103, hp=1, hand=0, attitude=-1, allNude=false}
        local ally = {id=104, hp=4, attitude=1, allNude=false}
        local dead = {id=105, hp=1, attitude=-1, dead=true, allNude=false}
        for _, target in ipairs({aggregateSelf, current, prey, ally, dead}) do
          function target:getHandcardNum() return self.hand end
          function target:isAllNude() return self.allNude end
          function target:isNude() error('aggregate invoke must use isAllNude') end
        end
        local aggregate = {
          player=aggregateSelf,
          room={alive_players={aggregateSelf,current,prey,ally,dead}, getCurrent=function() return current end},
          isEnemy=function(_, target) return target.attitude < 0 end,
          getFactionAttitude=function(_, target) return target.attitude end,
        }
        local function offer(prompt, expected)
          assert(trigger.invoke(aggregate, 'unregistered_aggregate_fixture', prompt) == expected, prompt)
          assert(registry.invokeEarlyOffer(aggregate, prompt:split(':')[1], prompt) == expected, prompt)
        end
        -- Current player is authoritative; self is included in the benefit sum.
        offer('#heg__luanchang-invoke::104', false)
        aggregateSelf.attitude = 0
        offer('#heg__luanchang-invoke::104', true)
        current.hand = 1
        offer('#heg__luanchang-invoke', false)
        current.hand = 2
        offer('#ld__juejue-invoke', true)
        aggregateSelf.hp = 2
        offer('#ld__juejue-invoke', false)
        aggregateSelf.hp, aggregateSelf.hand = 3, 5
        prey.hp = 2
        offer('#ld__juejue-invoke', false)
        prey.hp = 1
        offer('#ld__juejue-invoke', true)
        aggregateSelf.attitude = 100
        offer('#ld__juejue-damage:::4', true)
        offer('#ld__juejue-damage:::1', false)
        offer('#ld__juejue-damage:::bad', false)
        offer('#ld__juejue-damage', false)
        offer('#hengzheng-invoke', true)
        prey.allNude = true
        offer('#hengzheng-invoke', false)
        for _, prompt in ipairs({'#heg__luanchang-invoke', '#ld__juejue-invoke', '#ld__juejue-damage', '#hengzheng-invoke'}) do
          offer(prompt .. '-extra', nil)
        end
        for _, name in ipairs({'heg__luanchang', 'ld__juejue', 'hengzheng'}) do
          assert(trigger.hasInvokeProfile(name) == false and trigger.hasProfile(name) == false)
        end
      end
      local retaliationNames = {'fankui', 'ld__simazhao__fankui', 'ganglie', 'hs__ganglie', 'ld__zhiyu'}
      local handSize = 2
      rivalry.player.getHandcardNum = function() return handSize end
      opponent.getCardIds = function() error('retaliation read enemy hand') end
      local damage = {from = opponent}
      local parent = {data = damage}
      local event = {findParent = function(_, kind, includeSelf)
        assert(kind == GameEvent.Damage and includeSelf)
        return parent
      end}
      rivalry.room.logic = {getCurrentEvent = function() return event end}
      for _, name in ipairs(retaliationNames) do
        assert(registry.hasRetaliation(name) and registry.invoke(name) == nil)
        assert(not registry.hasGainInvoke(name))
        assert(trigger.hasInvokeProfile(name) and trigger.hasProfile(name))
        assert(trigger.invoke(rivalry, name, '') == true, name)
        for _, source in ipairs({ally, rivalry.player, {id = 33}}) do
          damage.from = source
          assert(trigger.invoke(rivalry, name, '') == false, name)
        end
        damage.from = opponent
        opponent.dead = true
        assert(trigger.invoke(rivalry, name, '') == false, name)
        opponent.dead = false
        damage.from = nil
        assert(trigger.invoke(rivalry, name, '') == false, name)
        parent = nil
        assert(trigger.invoke(rivalry, name, '') == false, name)
        handSize = 1
        assert(trigger.invoke(rivalry, name, '') == (name == 'ld__zhiyu'), name)
        handSize = 2
        parent = {data = damage}
        damage.from = opponent
        rivalry.room.current_cost_skill = {name = 'retaliation_fixture_effect', main_skill = {name = name}}
        assert(trigger.invoke(rivalry, 'retaliation_fixture_effect', nil) == true)
        assert(trigger.invoke(rivalry, 'retaliation_fixture_effect', '#heg__yidu-invoke::32') == false)
        damage.from = ally
        assert(trigger.invoke(rivalry, name, '#heg__yidu-invoke::31') == true)
        assert(trigger.invoke(rivalry, 'retaliation_fixture_effect', '#lundao-invoke::31') == false)
        rivalry.room.current_cost_skill = nil
        damage.from = opponent
      end
      assert(not registry.hasRetaliation('unknown_retaliation'))
      assert(registry.invokeRetaliation(rivalry, 'unknown_retaliation') == nil)
      assert(trigger.invoke(rivalry, 'unknown_retaliation', '') == nil)
      rivalry.room.logic = nil
      rivalry.player.getHandcardNum = nil
      opponent.getCardIds = nil
      for _, name in ipairs({'heg__beiluan', 'lundao'}) do
        rivalry.room.current_cost_skill = {name = 'hidden_fixture_effect', main_skill = {name = name}}
        assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '') == true)
        assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '#' .. name .. '-invoke::32') == false)
      end
      assert(type(registry.poxi('heg__jiantong')) == 'function')
      assert(registry.poxi('AskForCardsChosen') == nil)
      assert(type(registry.targetScore('#heg__jiantong-choose')) == 'function')
      assert(registry.revealsAfterCost('heg__jiantong') == true)
      rivalry.room.current_cost_skill = {name = 'hidden_fixture_effect', main_skill = {name = 'heg__jiantong'}}
      assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '') == true)
      assert(trigger.poxi({}, {type = 'heg__jiantong'}) == '')
      assert(trigger.poxi({}, {type = 'AskForCardsChosen'}) == nil)
      assert(type(registry.invokeForPrompt('#heg__mieyi-invoke')) == 'function')
      assert(registry.invoke('heg__mieyi') == nil)
      assert(registry.revealsAfterCost('heg__mieyi') == true)
      rivalry.room.current_cost_skill = {name = 'hidden_fixture_effect', main_skill = {name = 'heg__mieyi'}}
      assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '') == true)
      assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '#heg__mieyi-use') == nil)
      local usable = false
      local mieyi = {
        player = {
          getCardIds = function() return {} end,
          canUseTo = function(_, card)
            assert(card.trueName == 'befriend_attacking')
            return usable
          end,
        },
        room = {getOtherPlayers = function() return {{id = 44}} end},
      }
      assert(trigger.invoke(mieyi, 'heg__mieyi', '#heg__mieyi-invoke') == false)
      usable = true
      assert(trigger.invoke(mieyi, 'heg__mieyi', '#heg__mieyi-invoke') == true)
      assert(registry.invokeForPrompt('#ld__zhaoxin-ask'))
      assert(registry.targetScore('#ld__zhaoxin-choose'))
      assert(registry.cards('#ziliang-give'))
      assert(registry.cards('#ziliang-unknown') == nil)
      for _, name in ipairs({'ld__zhaoxin', 'ziliang', 'ol_heg__jiushi'}) do
        assert(registry.revealsAfterCost(name) == true)
        rivalry.room.current_cost_skill = {name = 'hidden_fixture_effect', main_skill = {name = name}}
        assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '') == true)
      end
      assert(trigger.dashboard({room = {players = {}}}, 'choose_cards_skill', {}, '#ziliang-give::99') == '')
      local jiushi = registry.invokeForPrompt('#ol_heg__jiushi-invoke')
      local jiushiActor = {id = 77}
      local jiushiAI = {
        player = jiushiActor,
        room = {players = {jiushiActor, opponent, ally}},
        isFriend = function(_, target) return target == ally end,
      }
      assert(jiushi(jiushiAI, '#ol_heg__jiushi-invoke::77') == true)
      assert(trigger.invoke(jiushiAI, 'ol_heg__jiushi', '#ol_heg__jiushi-invoke::32') == true)
      assert(trigger.invoke(jiushiAI, 'ol_heg__jiushi', '#ol_heg__jiushi-invoke::31') == false)
      assert(jiushi(jiushiAI, '#ol_heg__jiushi-invoke::99') == false)
      assert(registry.invoke('ol_heg__jiushi') == nil and trigger.hasProfile('ol_heg__jiushi'))
      local recastOffers, recastSelected = {-9041, -9042, -9043, -9044}, nil
      for i, name in ipairs({'peach', 'analeptic', 'jink', 'slash'}) do
        local card = Fk:cloneCard(name)
        card.id = recastOffers[i]
        Fk.printed_cards[card.id] = card
      end
      local recastAI = {
        getEnabledCards = function() return table.simpleClone(recastOffers) end,
        sortCards = function() end,
        selectCard = function(_, id) recastSelected = id end,
        doOKButton = function() return recastSelected end,
      }
      assert(trigger.dashboard(recastAI, 'choose_cards_skill', {}, '#ol_heg__jiushi-recast') == -9044)
      Fk.printed_cards[-9044] = nil
      table.remove(recastOffers)
      recastSelected = nil
      assert(trigger.dashboard(recastAI, 'choose_cards_skill', {}, '#ol_heg__jiushi-recast') == '')
      assert(recastSelected == nil)
      for _, id in ipairs(recastOffers) do Fk.printed_cards[id] = nil end
      local qianhuan = registry.cards('#qianhuan-dmg')
      assert(qianhuan and qianhuan == registry.cards('#qianhuan-def'))
      assert(registry.revealsAfterCost('qianhuan') == true)
      rivalry.room.current_cost_skill = {name = 'hidden_fixture_effect', main_skill = {name = 'qianhuan'}}
      assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '') == true)
      assert(trigger.invoke(rivalry, 'hidden_fixture_effect', '#qianhuan-def::32') == nil)
      assert(trigger.hasProfile('qianhuan'))
      local defended = {id = 34}
      local publicEffect, estimate
      local picked
      local defenseAI = {
        player = {},
        room = {
          players = {defended},
          logic = {getCurrentEvent = function()
            return {findParent = function(_, eventType, inclusive)
              assert(eventType == GameEvent.CardEffect and inclusive)
              return publicEffect and {data = publicEffect}
            end}
          end},
        },
        isFriend = function(_, target) return target == defended end,
        estimatePublicCardEffect = function(_, effect, target)
          assert(effect == publicEffect and target == defended)
          return estimate
        end,
        getEnabledCards = function() return {12} end,
        sortCards = function() end,
        selectCard = function(_, id) picked = id end,
        doOKButton = function() return picked end,
      }
      local function defend(prompt)
        picked = nil
        return trigger.dashboard(defenseAI, 'choose_cards_skill', {}, prompt)
      end
      assert(defend('#qianhuan-def::99:' .. Fk:translate('indulgence')) == '')
      assert(defend('#qianhuan-def::34:unrelated') == '')
      assert(defend('#qianhuan-def::34:' .. Fk:translate('indulgence')) == 12)
      publicEffect, estimate = {}, -1
      assert(defend('#qianhuan-def::34:unrelated') == 12)
      estimate = 0
      assert(defend('#qianhuan-def::34:unrelated') == '')
      local victim = {id = 2, hp = 1, getHandcardNum = function() return 0 end}
      local selected
      local phaseAI = {
        player = {getCardIds = function() return {} end},
        isEnemy = function(_, target) return target == victim end,
        estimatePublicCardEffect = function() return 10 end,
        getEnabledTargets = function() return {victim} end,
        selectTarget = function(_, target) selected = target end,
        doOKButton = function() return selected.id end,
      }
      for _, key in ipairs({'#hs__shensu1-choose', '#m_heg__shensu1-choose', '#m_heg__shensu2-choose'}) do
        selected = nil
        assert(trigger.dashboard(phaseAI, 'choose_players_skill', {num = 1}, key) == victim.id)
      end
      assert(require(registryName) == registry)
      assert(registry.choice(first.id) == first.choice)
      assert(registry.targetScore(second.targetPrompt) == second.targetScore)
      assert(registry.obtainsBoardCard('ld__zhidao') == true)
      assert(registry.obtainsBoardCard('nos_heg__zhidao') == true)
      assert(registry.targetScore('#nos_heg__zhidao-choose') == nil)
      assert(registry.choice('unknown') == nil and registry.targetScore('unknown') == nil)
      assert(registry.obtainsBoardCard('unknown') == nil)
      local effect, remove = 'ld__jilix_effect', 'ld__jilix_remove'
      local function actor(mode)
        local ai = SmartAI:new({id = 1})
        ai.room = {players = {}, logic = {}, getSettings = function() return mode end}
        ai.findStrategyOfSkill = function()
          return {makeReply = function() return remove end}
        end
        return ai
      end
      local heg, other = actor('new_heg_mode'), actor('role_mode')
      for _, offer in ipairs(gainOffers) do
        local name, key = table.unpack(offer)
        local fallbackCalls = 0
        local function fallback()
          fallbackCalls = fallbackCalls + 1
          return {makeReply = function() return false end}
        end
        heg.findStrategyOfSkill, other.findStrategyOfSkill = fallback, fallback
        assert(heg:handleAskForSkillInvoke({name, key}) == '1' and fallbackCalls == 0)
        assert(other:handleAskForSkillInvoke({name, key}) == '' and fallbackCalls == 1)
        assert(heg:handleAskForSkillInvoke({'unregistered_gain_fixture', key .. '-unknown'}) == '' and fallbackCalls == 2)
      end
      heg.findStrategyOfSkill = function() return {makeReply = function() return remove end} end
      other.findStrategyOfSkill = heg.findStrategyOfSkill
      local offered = {remove, effect}
      local data = {offered, offered, first.id, '#ld__jilix-choice'}
      assert(heg:handleAskForChoice(data) == effect)
      assert(other:handleAskForChoice(data) == remove)
      assert(heg:handleAskForChoice(data) == effect)
      local unknown = {{remove, effect}, offered, 'unknown', ''}
      assert(heg:handleAskForChoice(unknown) == remove)
      assert(first.choice(heg, {'unknown'}) == nil)
      -- Execute the actual registry source in an isolated environment so error
      -- cases cannot mutate the real module cache or a running room.
      local function executeRegistry(require)
        ${registrySource}
      end
      local function loadRegistry(a, b, missing)
        local order = {}
        local function isolatedRequire(name)
          order[#order + 1] = name
          if name == firstName then return a end
          if name == secondName then
            if missing then error('missing pilot module') end
            return b
          end
          return require(name)
        end
        local ok, value = pcall(executeRegistry, isolatedRequire)
        assert(order[1] == gainName and order[2] == retaliationName and order[3] == offeredEnemyName and order[4] == offeredGainName and order[5] == offeredUsefulSlashName and order[6] == offeredFriendName and order[7] == offeredFenjiName and order[8] == firstName and order[9] == secondName)
        return ok, value
      end
      local ok, synthetic = loadRegistry({id='a', choice=function() return false end}, {id='b'})
      assert(ok and synthetic.choice('a')() == false and synthetic.choice('b') == nil)
      local function duplicate(a, b)
        local success, err = loadRegistry(a, b)
        assert(not success and tostring(err):find('duplicate TQSVN registry key', 1, true))
      end
      duplicate({id='a'}, {id='a'})
      for _, offer in ipairs(gainOffers) do
        duplicate({id='a', invokePrompt=offer[2], invokeForPrompt=function() end}, {id='b'})
      end
      for _, offer in ipairs(enemyOffers) do
        duplicate({id='a', invokePrompt=offer[2], invokeForPrompt=function() end}, {id='b'})
      end
      for _, key in ipairs({'#m_heg__zhuhai-invoke', '#ld__tongling-invoke'}) do
        duplicate({id='a', invokePrompt=key, invokeForPrompt=function() end}, {id='b'})
      end
      for _, row in ipairs(relations) do
        duplicate({id='a', invokePrompt=row[2], invokeForPrompt=function() end}, {id='b'})
      end
      duplicate({id='a', earlyInvokePrompt='p', invokeForPrompt=function() end},
        {id='b', invokePrompt='p', invokeForPrompt=function() end})
      duplicate({id='a', invokePrompt='p', invokeForPrompt=function() end},
        {id='b', earlyInvokePrompt='p', invokeForPrompt=function() end})
      for _, name in ipairs({'heg__fangzi', 'zhaoran', 'ld__lianpian', 'nos_heg__shenzhi', 'ol__huishi', 'ol_heg__shantong'}) do
        duplicate({id='a', invokePrompt='#' .. name .. '-invoke', invokeForPrompt=function() end}, {id='b'})
      end
      for _, name in ipairs({'jianchu', 'kuangfu', 'ty_heg__qiao', 'ty_heg__xibing'}) do
        duplicate({id='a', invokePrompt='#' .. name .. '-invoke', invokeForPrompt=function() end}, {id='b'})
      end
      for _, name in ipairs({'liyu', 'lieren', 'ty_heg__shejian'}) do
        duplicate({id='a', invokePrompt='#' .. name .. '-invoke', invokeForPrompt=function() end}, {id='b'})
      end
      for _, prompt in ipairs({'#ol_heg__chenggong-invoke', '#ld__fengshih-invoke', '#ld__qiance-ask', '#wangliec-invoke'}) do
        duplicate({id='a', invokePrompt=prompt, invokeForPrompt=function() end}, {id='b'})
      end
      for _, prompt in ipairs({'#heg__luanchang-invoke', '#ld__juejue-invoke', '#ld__juejue-damage', '#hengzheng-invoke'}) do
        duplicate({id='a', invokePrompt=prompt, invokeForPrompt=function() end}, {id='b'})
        duplicate({id='a', earlyInvokePrompts={{prompt, function() end}}}, {id='b'})
      end
      duplicate({id='a', earlyInvokePrompts={{'p', function() end}, {'p', function() end}}}, {id='b'})
      duplicate({id='a', earlyInvokePrompts={{'p', function() end}}}, {id='b', invokePrompt='p', invokeForPrompt=function() end})
      duplicate({id='a', invokePrompt='p', invokeForPrompt=function() end}, {id='b', earlyInvokePrompts={{'p', function() end}}})
      duplicate({id='a', targetPrompt='p', targetScore=function() end},
        {id='b', targetPrompt='p', targetScore=function() end})
      duplicate({id='a', choicePrompt='#hs__jianxiong', contextualChoice=function() end}, {id='b'})
      duplicate({id='a', jointPrompt='#liuli-target', joint=function() end}, {id='b'})
      duplicate({id='a', discardPrompt='hs__fangzhu_ask', discard=function() end}, {id='b'})
      duplicate({id='a', cardsPrompt='p', cards=function() end},
        {id='b', cardsPrompt='p', cards=function() end})
      duplicate({id='a', poxiType='p', poxi=function() end},
        {id='b', poxiType='p', poxi=function() end})
      duplicate({id='a', obtainReasons={'alias'}}, {id='b', obtainReasons={'alias'}})
      local overlap, overlapError = loadRegistry({id='guixiu', invoke=function() return false end}, {id='b'})
      assert(not overlap and tostring(overlapError):find('duplicate TQSVN invoke owner: guixiu', 1, true))
      for _, id in ipairs(retaliationNames) do
        local collision, collisionError = loadRegistry({id=id, invoke=function() return false end}, {id='b'})
        assert(not collision and tostring(collisionError):find('duplicate TQSVN invoke owner: ' .. id, 1, true))
      end
      local success, err = loadRegistry({id='a'}, {id='b'}, true)
      assert(not success and tostring(err):find('missing pilot module', 1, true))
      assert(require(registryName) == registry and heg:handleAskForChoice(data) == effect)
      return true
    `);
    assert.equal(result, true);
  } finally {
    runtime.close();
  }
});
