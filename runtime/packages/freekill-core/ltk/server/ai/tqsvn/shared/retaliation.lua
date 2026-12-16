-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

local Retaliation = {}
local members = {
  fankui = true, ld__simazhao__fankui = true,
  ganglie = true, hs__ganglie = true, ld__zhiyu = true,
}

function Retaliation.has(name)
  return members[name] == true
end

function Retaliation.invoke(ai, name)
  if not Retaliation.has(name) then return nil end
  local damage = eventData(ai, GameEvent.Damage)
  local source = damage and damage.from
  if name == "ld__zhiyu" then
    -- With no previous hand, the single drawn card always matches itself.
    if source and source ~= ai.player and not source.dead and ai.player:getHandcardNum() == 0
        and source.hp and source.hp <= 1 and source.kingdom ~= "unknown" and ai:isFriend(source)
        and source:getHandcardNum() == 1 then return false end
    return ai.player:getHandcardNum() <= 1 or enemy(ai, source) == true
  end
  return enemy(ai, source) == true
end

-- Applied only after actual projected HP loss. Cards already paid for
-- an attack, its setup and wine cannot subsequently be discarded.
function Retaliation.cost(logic, data, hp)
  local ai, target = logic.ai, data.to
  local me = ai.player
  if data.from ~= me or target == me or not target.isFakeSkill or not ai:isEnemy(target) then return 0 end
  local function visible(id)
    return Fk.skills[id] and not target:isFakeSkill(id) and target:hasSkill(id)
  end
  local cost = 0
  if visible("ld__zhiyu") then
    local paid = data.card and Card:getIdList(data.card) or {}
    local least
    for _, id in ipairs(me:getCardIds("h")) do
      if id ~= logic.projectedWineId and not (logic.setupMaterials or {})[id]
          and not table.contains(paid, id) and not me:prohibitDiscard(id) then
        local name = Fk:getCardById(id).trueName
        local loss = name == "peach" and 54 or
          (me.hp <= 2 and (name == "jink" or name == "analeptic")) and 38 or 16
        least = math.min(least or loss, loss)
      end
    end
    cost = 14 + (least or 0) * require("ltk.server.ai.tqsvn.knowledge").sameColorAfterDraw(ai, target)
  end
  if visible("hs__ganglie") or visible("ganglie") then cost = cost + (me.hp <= 1 and 65 or 24) end
  if visible("hs__yiji") then cost = cost + 22 * data.damage end
  if visible("hs__jieming") then
    local gap = 0
    for _, p in ipairs(ai.room.alive_players) do
      if p == target or (p.kingdom ~= "unknown" and target.kingdom ~= "unknown" and p:isFriend(target)) then
        gap = math.max(gap, math.min(5, p.maxHp) - p:getHandcardNum())
      end
    end
    cost = cost + 8 * math.min(4, gap) * data.damage
  end
  if visible("ld__simazhao__fankui") and not me:isNude() then cost = cost + 18 end
  if cost > 0 and hp <= 0 then
    cost = cost * require("ltk.server.ai.tqsvn.horizon").rescue(ai, target, hp)
  end
  return cost
end

-- Attacker-side forecast. The actual redirect remains owned by hs__tianxiang.
-- Price only public availability, never select a card on another seat.
function Retaliation.redirectRisk(ai, data)
  local target, me = data.to, ai.player
  if data.from ~= me or target == me or me.dead or data.isVirtualDMG
      or data.skillName == "hs__tianxiang" or not target.isFakeSkill
      or not Fk.skills.hs__tianxiang or target:isFakeSkill("hs__tianxiang")
      or not target:hasSkill("hs__tianxiang") or not ai:isEnemy(target) then return 0 end
  local loss = target:getMark("hs__tianxiang_loseHp-turn") == 0
  local hit = target:getMark("hs__tianxiang_damage-turn") == 0
  local n = target:getHandcardNum()
  if n == 0 or not (loss or hit) then return 0 end
  local hongyan = Fk.skills.hs__hongyan and not target:isFakeSkill("hs__hongyan")
    and target:hasSkill("hs__hongyan")
  local pool = require("ltk.server.ai.tqsvn.knowledge").snapshot(ai)
  local hand = pool and pool.hands[target]
  local known = hand and (hand.hearts or hongyan and hand.spades)
  local chance = known and 1 or 1 - (hongyan and 0.5 or 0.75) ^ (hand and hand.unknown or n)
  return chance * 0.8, loss, hit
end

-- Simulate the choice before the original hit changes HP, shield or chains.
-- Keep the least favourable reply for our seat, not an average over targets.
function Retaliation.redirect(logic, data)
  local ai = logic.ai
  local chance, loss, hit = Retaliation.redirectRisk(ai, data)
  if chance <= 0 then return end
  local paid = rawget(logic, "redirectPaid") and logic.redirectPaid[data.to]
  if paid then
    loss, hit = loss and not paid.loss, hit and not paid.hit
    if not (loss or hit) or data.to:getHandcardNum() <= paid.count then return end
    -- A known heart may have been consumed by the first activation.
    local pool = require("ltk.server.ai.tqsvn.knowledge").snapshot(ai)
    local hand = pool and pool.hands[data.to]
    if hand then
      local hongyan = Fk.skills.hs__hongyan and not data.to:isFakeSkill("hs__hongyan") and data.to:hasSkill("hs__hongyan")
      local known = (hand.hearts or 0) + (hongyan and hand.spades or 0)
      if known <= paid.count then
        chance = 0.8 * (1 - (hongyan and 0.5 or 0.75) ^ math.min(hand.unknown, data.to:getHandcardNum() - paid.count))
      end
    end
    if chance == 0 then return end
  end
  local Logic = require "ltk.server.ai.logic"
  local best
  local function consider(p, lose)
    local branch = Logic:new(ai)
    for seat, state in pairs(logic.projected) do branch.projected[seat] = table.simpleClone(state) end
    branch.removedEquipment = table.simpleClone(logic.removedEquipment)
    branch.setupMaterials, branch.projectedWineId = logic.setupMaterials, logic.projectedWineId
    branch.redirectPaid = table.simpleClone(logic.redirectPaid)
    branch.redirectPaid[data.to] = {count=(paid and paid.count or 0)+1,
      loss=lose or (paid and paid.loss), hit=not lose or (paid and paid.hit)}
    if lose then
      branch:loseHp(p, 1, "hs__tianxiang", data.to)
    else
      branch:damage{from=data.from, to=p, damage=1, damageType=fk.NormalDamage, skillName="hs__tianxiang"}
    end
    local hp = branch:getProjectedProperty(p, "hp")
    local compensation = lose and 1 or math.min(5, math.max(0, p.maxHp - hp))
    if hp > 0 then
      branch.benefit = branch.benefit + 32 * compensation * ai:getFactionAttitude(p)
    else
      branch.benefit = branch.benefit - 85 * ai:getFactionAttitude(p)
    end
    if not best or branch.benefit < best.board.benefit then
      best = {board=branch, chance=chance, target=p, loseHp=lose}
    end
  end
  for _, p in ipairs(ai.room.alive_players) do
    if p ~= data.to and not p:isRemoved() and logic:getProjectedProperty(p, "hp") > 0
        and (p == ai.player or p.kingdom ~= "unknown" and ai:isFriend(p)) then
      if loss then consider(p, true) end
      if hit then consider(p, false) end
    end
  end
  return best
end

return Retaliation
