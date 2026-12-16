-- SPDX-License-Identifier: GPL-3.0-or-later
-- Rebuild from public seats and our own resources at every PlayCard.
-- Scores are discounted estimates, never permission to issue a future reply.
local Knowledge = require "ltk.server.ai.tqsvn.knowledge"
local Horizon = {}

local function shown(p, name)
  return Fk.skills[name] and not p:isFakeSkill(name) and p:hasSkill(name)
end

function Horizon.rescue(ai, target, projectedHp)
  -- Tail probability of receiving enough healing, capped at the missing HP.
  local need = math.max(1, 1 - (projectedHp or target.hp))
  local mass = {[0] = 1}
  local function add(probability)
    for i = math.min(need, #mass + 1), 1, -1 do
      mass[i] = (mass[i] or 0) * (i == need and 1 or 1 - probability)
        + (mass[i-1] or 0) * probability
    end
    mass[0] = mass[0] * (1 - probability)
  end
  local pool = Knowledge.snapshot(ai)
  local H = require "packages.hegemony.util"
  local current = ai.room.current
  -- Wansha in the pinned rules prohibits Peach outside the dying seat
  -- and current player's turn. Only apply the estimate when it is public.
  local wansha = current and shown(current, "wansha")
  for _, p in ipairs(ai.room.alive_players) do
    if not p:isRemoved() and (p == target or H.compareKingdomWith(target, p)) and
        (not wansha or p == target or p == current or p.dying) then
      local rate = p == target and 0.10 or 0.06
      if p ~= ai.room.current and shown(p, "jijiu") then rate = 0.38 end
      local hand = pool and pool.hands[p]
      if p == ai.player then
        -- Own resources are certain. Do not invent a Peach in a known hand.
        local heals = 0
        for _, id in ipairs(p:getCardIds("h")) do
          local card = Fk:getCardById(id)
          if card.trueName == "peach" or p == target and card.trueName == "analeptic"
              or rate == 0.38 and card.color == Card.Red then heals = heals + 1 end
        end
        for i = 1, math.min(need, heals) do add(0.95) end
        hand = {unknown = 0}
      end
      local n = hand and hand.unknown or p:getHandcardNum()
      if hand and p ~= ai.player then
        local known = (hand.peach or 0) + (p == target and hand.analeptic or 0)
        for i = 1, math.min(known, need) do add(0.95) end
        local physical = Knowledge.chance(pool, "peach", 1)
        if p == target then physical = physical + Knowledge.chance(pool, "analeptic", 1) end
        if rate < 0.38 then rate = rate * 0.35 + physical * 0.65 end
      end
      for i = 1, math.min(8, n) do add(rate) end
    end
  end
  return math.min(1, mass[need] or 0)
end

-- Estimate the published reward_punish branch from public survivors.
-- Unknown affiliations and changes of allegiance are deliberately unpriced.
function Horizon.killValue(ai, target, hp)
  local me = ai.player
  if me == target or me.kingdom == "unknown" or target.kingdom == "unknown"
      or target.hp <= 0 or hp > 0 then return 0 end
  local H = require "packages.hegemony.util"
  local rate = 1 - Horizon.rescue(ai, target, hp)
  local reward = 1
  if me.kingdom == "wild" and me:getMark("__heg_construct_wild") == 0 and me:getMark("__heg_join_wild") == 0 then
    reward = 3
  elseif H.compareKingdomWith(me, target) then
    return -rate * math.min(90, 15 * #me:getCardIds("he"))
  else
    for _, p in ipairs(ai.room.alive_players) do
      if p ~= target and p.kingdom ~= "unknown" and H.compareKingdomWith(target, p) then
        reward = reward + 1
      end
    end
  end
  local extra = ai.room.getBanner and ai.room:getBanner("additional_reward")
  if type(extra) == "number" then reward = reward * (1 + extra) end
  return rate * math.min(48, 10 * reward)
end

-- Score a transition into dying on the simulated board. Never ask the
-- victory callback to mutate roles, reveal players or finish the real game.
local function finishBoard(ai, logic)
  local H = require "packages.hegemony.util"
  local me, survivors, dying, unresolved = ai.player, {}, {}, false
  for _, p in ipairs(ai.room.alive_players) do
    local hp = logic:getProjectedProperty(p, "hp")
    -- Use the rule relation, including Gouni, rather than a strategic
    -- counterweight or inferred ally when evaluating the victory condition.
    if p.surrendered then
      unresolved = true
    elseif H.compareKingdomWith(me, p) then
      if hp <= 0 then return -80 end
      survivors[#survivors + 1] = p
    elseif p.kingdom == "unknown" or hp > 0 or p.hp <= 0 then
      unresolved = true
    else
      dying[#dying + 1] = {player = p, hp = hp}
    end
  end
  if me.kingdom == "unknown" or unresolved or #dying == 0 or #survivors == 0 then return 0 end
  if #survivors > 1 then
    -- The surviving public winner must compare as friendly with every
    -- survivor, including when a Gouni relationship breaks transitivity.
    for _, p in ipairs(survivors) do
      if not H.compareKingdomWith(survivors[1], p) then return 0 end
    end
    local counts = H.getKingdomPlayersNum(ai.room, true)
    local size = counts[H.getKingdom(me)]
    local lord = H.getHegLord(ai.room, me)
    if not size or (size > #ai.room.players // 2 and
        (not lord or logic:getProjectedProperty(lord, "hp") <= 0)) then return 0 end
  end
  -- The same rescue resources can be relevant to several dying seats. Use
  -- a conservative union bound instead of multiplying independent odds.
  local rescueRisk = 0
  for _, entry in ipairs(dying) do
    rescueRisk = rescueRisk + Horizon.rescue(ai, entry.player, entry.hp)
  end
  return 65 * math.max(0, 1 - rescueRisk)
end

function Horizon.finish(ai, logic)
  local score = finishBoard(ai, logic)
  local boards = rawget(logic, "redirectBoards")
  if not boards or #boards == 0 then return score end
  score = score * logic.mainWeight
  for _, entry in ipairs(boards) do
    score = score + entry.weight * finishBoard(ai, entry.board)
  end
  return score
end

function Horizon.target(ai, p)
  local me = ai.player
  local lethal = p.hp + (p.shield or 0) <= 1 + (me.drank or 0)
  local score = 0
  if lethal then
    local rescue = Horizon.rescue(ai, p, p.hp - math.max(0, 1 + (me.drank or 0) - (p.shield or 0)))
    local stakes = #ai.room.alive_players == 2 and 105 or 65
    score = stakes * (1 - rescue) + 12 * rescue
  end
  if lethal and p:getHandcardNum() == 0 and #ai.room.alive_players > 2 then score = score + 8 end
  if not lethal and shown(p, "fankui") then score = score - 20 end
  if not lethal and shown(p, "hs__jianxiong") then score = score - 12 end
  if shown(me, "hs__liegong") and p.hp >= me.hp then score = score + 24 end
  if p:inMyAttackRange(me) and p:getHandcardNum() > 0 then
    score = score + (me.hp <= 2 and 14 or 5)
  end
  return score
end

-- Do not spend emergency responses as voluntary spear materials.
function Horizon.material(ai, id)
  local card = Fk:getCardById(id)
  if not card or card.trueName == "peach" or card.trueName == "slash" then return false end
  if card.trueName == "jink" or card.trueName == "analeptic" then return ai.player.hp > 2 end
  return true
end

local function spear(ai, action)
  local me, skill = ai.player, Fk.skills["spear_skill&"]
  if not skill or not me:hasEmptyEquipSlot(Card.SubtypeWeapon) then return 0 end
  local pool = {}
  for _, id in ipairs(me:getCardIds("h")) do
    if id ~= action.card.id and Horizon.material(ai, id) and skill:cardFilter(me, id, {}, {}) then
      pool[#pool+1] = id
    end
  end
  if #pool < 2 then return 0 end
  ai:sortCards(pool, "keep_value")
  local view = require "ltk.server.ai.hegemony_view_as"
  local Logic = require "ltk.server.ai.logic"
  local extra = table.simpleClone(ai.handler.extra_data or {})
  extra.bypass_distances = true
  local best, budget = 0, 8
  for i = 1, math.min(#pool-1, 3) do
    for j = i+1, math.min(#pool, 4) do
      local pair = {pool[i], pool[j]}
      if skill:cardFilter(me, pair[2], {pair[1]}, {}) then
        local slash = skill:viewAs(me, pair)
        if slash then
          local cost = view.cost(ai, skill.name, slash, pair)
          for _, p in ipairs(ai.room.alive_players) do
            if ai:isEnemy(p) and me:distanceTo(p) <= action.card:getAttackRange(me)
                and me:canUseTo(slash, p, extra) then
              local logic = Logic:new(ai)
              logic:useCard{from = me, tos = {p}, card = slash, extra_data = table.simpleClone(extra)}
              if logic.benefit > cost then
                best = math.max(best, logic.benefit - cost + Horizon.target(ai, p))
              end
              budget = budget - 1
              if budget == 0 then return best end
            end
          end
        end
      end
    end
  end
  return best
end

-- Compare keeping the current board with playing each candidate. Walk in
-- seat order twice, consuming the same defense only once. No simulated
-- opponent card identities, future draws or future replies are retained.
local function position(ai)
  local me = ai.player
  local state = {reserve = 0, defense = {}, threats = {}, support = 0, friends = 0, foes = 0}
  local longdan, qingguo = shown(me, "hs__longdan"), shown(me, "qingguo")
  for _, id in ipairs(me:getCardIds("h")) do
    local card = Fk:getCardById(id)
    if card.trueName == "jink" or card.trueName == "peach" or
        (card.trueName == "slash" and longdan) or (card.color == Card.Black and qingguo) then
      state.defense[id] = true
      state.reserve = state.reserve + 1
    end
  end
  local H = require "packages.hegemony.util"
  local p = me.next
  for i = 1, #ai.room.players - 1 do
    if not p or p == me then break end
    if not p.dead and not p:isRemoved() then
      if ai:isEnemy(p) then
        state.foes = state.foes + 1
        if p:inMyAttackRange(me) then
          local pressure = math.min(1, 0.25 + p:getHandcardNum()*0.12)
          if p.faceup == false then pressure = pressure * 0.15 end
          if shown(p, "hs__paoxiao") or p:hasSkill("#crossbow_skill") then pressure = pressure * 1.5 end
          state.threats[#state.threats+1] = {player = p, power = pressure,
            margin = p:getAttackRange() - p:distanceTo(me), pierce = p:hasSkill("#qinggang_sword_skill")}
        end
      elseif ai:isFriend(p) and H.compareKingdomWith(me, p) then
        state.friends = state.friends + 1
        if p:getHandcardNum() > 0 then
          local help = 0
          for _, q in ipairs(ai.room.alive_players) do
            if ai:isEnemy(q) and not p:inMyAttackRange(q) and p:inMyAttackRange(q, 1) then
              help = math.max(help, q.hp == 1 and 55 or 30)
            end
          end
          state.support = state.support + help
          if shown(p, "jijiu") then state.reserve = state.reserve + 0.35 end
        end
      end
    end
    p = p.next
  end
  state.pressure = state.foes > state.friends + 1 and 1.25 or 1
  state.support = math.min(110, state.support * (#ai.room.alive_players <= 4 and 1.2 or 1))
  return state
end

local function exposure(me, state, action)
  local card = action and action.card
  local defense = state.reserve - (card and state.defense[card.id] and 1 or 0)
  local loss, hp = 0, me.hp + (me.shield or 0)
  local armor = card and card.sub_type == Card.SubtypeArmor and me:hasEmptyEquipSlot(Card.SubtypeArmor)
  local ride = card and card.sub_type == Card.SubtypeDefensiveRide and me:hasEmptyEquipSlot(Card.SubtypeDefensiveRide)
  local victim = action and (action.reply.targets or {})[1]
  for round = 1, 2 do
    for _, threat in ipairs(state.threats) do
      local power = threat.power
      if ride and threat.margin >= 0 and threat.margin < (card.name == "white_kylin" and 2 or 1) then
        power = power * 0.2
      elseif armor and not threat.pierce then
        power = power * (card.name == "eight_diagram" and 0.5 or 0.7)
      elseif round == 1 and threat.player.id == victim and threat.player:getHandcardNum() > 0 then
        if card.name == "indulgence" then power = power * 0.35 end
        if card.name == "supply_shortage" then power = power * 0.75 end
      end
      local covered = math.min(defense, power)
      defense = defense - covered
      local damage = power - covered
      loss = loss + damage * (round == 1 and 1 or 0.45) * (hp <= 1 and 115 or 40)
      hp = hp - damage
    end
    defense = defense + 0.35
  end
  return loss * state.pressure
end

function Horizon.outlook(ai)
  local state = position(ai)
  return exposure(ai.player, state), state.support
end

function Horizon.choose(ai, plan, score)
  local me, best = ai.player
  local state = position(ai)
  local baseline = exposure(me, state)
  for _, action in ipairs(plan.development) do
    local card, gain = action.card, 0
    if card.name == "spear" and #plan.attacks == 0 then
      gain = spear(ai, action)
    elseif card.name == "six_swords" then
      gain = state.support
    end
    gain = gain + math.min(160, baseline - exposure(me, state, action))
    local total = action.value + gain
    if gain > 0 and total > score then best, score = action, total end
  end
  return best
end

return Horizon
