-- SPDX-License-Identifier: GPL-3.0-or-later
-- Rebuild from public seats and our own resources at every PlayCard.
-- Scores are discounted estimates, never permission to issue a future reply.
local Horizon = {}

local function shown(p, name)
  return Fk.skills[name] and not p:isFakeSkill(name) and p:hasSkill(name)
end

function Horizon.rescue(ai, target)
  local miss = 1
  local H = require "packages.hegemony.util"
  for _, p in ipairs(ai.room.alive_players) do
    if p == target or (ai:isEnemy(p) and H.compareKingdomWith(target, p)) then
      local rate = p == target and 0.10 or 0.06
      if p ~= ai.room.current and shown(p, "jijiu") then rate = 0.38 end
      miss = miss * (1 - rate) ^ math.min(8, p:getHandcardNum())
    end
  end
  return 1 - miss
end

function Horizon.target(ai, p)
  local me = ai.player
  local lethal = p.hp + (p.shield or 0) <= 1 + (me.drank or 0)
  local score = lethal and 65 * (1 - Horizon.rescue(ai, p)) or 0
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
