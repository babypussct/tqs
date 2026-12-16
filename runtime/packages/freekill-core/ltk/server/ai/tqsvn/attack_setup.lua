-- SPDX-License-Identifier: GPL-3.0-or-later
-- Public estimates for ordering legal PlayCard offers. Never issue an attack
-- on the strength of estimated range, hand contents or future equipment.
local Knowledge = require "ltk.server.ai.tqsvn.knowledge"
local Board = require "ltk.server.ai.tqsvn.board_policy"
local Setup = {}
local Horizon = require "ltk.server.ai.tqsvn.horizon"
local Weapons = require "ltk.server.ai.tqsvn.weapon_tactics"
local Logic = require "ltk.server.ai.logic"
local Equipment = require "ltk.server.ai.equipment"

local function shown(p, name)
  return Fk.skills[name] and p.isFakeSkill and not p:isFakeSkill(name) and p:hasSkill(name)
end

-- Heuristic priors, not measured frequencies. Blind removal only changes n.
local function defense(n, diagram)
  local noJink = 0.82 ^ math.min(n, 10)
  return 1 - noJink * (diagram and 0.5 or 1)
end

local function publicRisks(ai, target)
  local nullify = 1
  for _, p in ipairs(ai.room.alive_players) do
    if ai:isEnemy(p) and (p == target or
        (target.kingdom ~= "unknown" and target.kingdom ~= "wild" and p.kingdom == target.kingdom)) then
      local n = math.min(8, p:getHandcardNum())
      local chance = Knowledge.estimate(ai, p, "nullification", 1 - 0.96 ^ n)
      if n > 0 and shown(p, "ld__kanpo") then
        local pool = Knowledge.snapshot(ai)
        local hand = pool and pool.hands[p]
        local black = hand and hand.black and 1 or 1 - 0.5 ^ (hand and hand.unknown or n)
        chance = math.max(chance, black * 0.85)
      end
      nullify = nullify * (1 - chance)
    end
  end
  return math.max(0.4, nullify), Horizon.rescue(ai, target)
end

local function rangeAfter(player, item)
  if item.sub_type ~= Card.SubtypeWeapon then return player:getAttackRange() end
  local removed = {}
  if not player:hasEmptyEquipSlot(Card.SubtypeWeapon) then
    for _, old in ipairs(player:getEquipCards(Card.SubtypeWeapon)) do
      removed[#removed + 1] = old:getEffectiveId()
    end
  end
  local range = item.name == "scaly_wings" and player:getLostHp() or item:getAttackRange(player)
  return math.max(player:getAttackRange(removed), range or 1)
end

local function distanceAfter(player, target, item)
  local distance = player:distanceTo(target)
  if item.sub_type ~= Card.SubtypeOffensiveRide and item.name ~= "liulongcanjia" then return distance end
  local old = player:getEquipCards(Card.SubtypeOffensiveRide)
  if item.name == "liulongcanjia" or not player:hasEmptyEquipSlot(Card.SubtypeOffensiveRide) then
    for _, ride in ipairs(old) do
      distance = distance + (ride.name == "tianlu" and 3 or 1)
      if item.name ~= "liulongcanjia" then break end
    end
  end
  return math.max(1, distance - (item.name == "tianlu" and 3 or 1))
end

function Setup.keepsRange(player, target, item)
  return distanceAfter(player, target, item) <= rangeAfter(player, item)
end

-- Evaluate only own cards. A Slash disabled by distance can still motivate
-- equipping, but cannot become a reply until the engine offers it again.
local function handSlashes(player)
  local cards = {}
  for _, id in ipairs(player:getCardIds("h")) do
    local c = Fk:getCardById(id)
    if c and c.trueName == "slash" and not player:prohibitUse(c) then
      cards[#cards + 1] = c
    end
  end
  return cards
end

local function strikeValue(ai, attack, armor, convert)
  local logic = Logic:new(ai)
  if armor then logic.removedEquipment[armor] = true end
  local card = attack.card
  if convert then
    card = Fk:cloneCard("fire__slash", card.suit, card.number)
    card.id = attack.card.id
  end
  logic:useCard{from = ai.player, tos = {attack.target}, card = card,
    extra_data = ai.handler.extra_data and table.simpleClone(ai.handler.extra_data)}
  return logic.benefit
end

local function equipmentBonus(ai, item, attack, slashes, diagram, hand)
  local player, target = ai.player, attack.target
  if item.sub_type ~= Card.SubtypeWeapon or not Setup.keepsRange(player, target, item) then return 0 end
  local armor = target:getEquipCards(Card.SubtypeArmor)[1]
  if attack.value > 0 then
    local gain = Weapons.bonus(ai, item, attack.card, target, rangeAfter(player, item))
    if gain > 0 then
      local old = player:getEquipCards(Card.SubtypeWeapon)[1]
      if old and not player:hasEmptyEquipSlot(Card.SubtypeWeapon) then
        if armor and Equipment.bypassesArmor(attack.card, player) then return 0 end
        gain = gain - Weapons.bonus(ai, old, attack.card, target, player:getAttackRange())
      end
      return gain
    end
  end
  if item.name == "qinggang_sword" and armor and not Equipment.bypassesArmor(attack.card, player) then
    local after = strikeValue(ai, attack, armor:getEffectiveId(), false)
    return after * (1 - defense(hand, false)) - attack.value * (1 - defense(hand, diagram))
  elseif item.name == "fan" and attack.card.name == "slash" and armor and armor.name == "vine" then
    return (strikeValue(ai, attack, nil, true) - attack.value) * (1 - defense(hand, diagram))
  elseif item.name == "crossbow" and #slashes > 1 and not player:hasSkill("#crossbow_skill") and not shown(player, "hs__paoxiao") then
    local usable = 0
    for _, card in ipairs(slashes) do
      if player:canUseTo(card, target, ai.handler.extra_data) then usable = usable + 1 end
      if usable >= 4 then break end
    end
    -- Do not trade a working armor bypass for a blocked volley.
    if armor and Equipment.bypassesArmor(attack.card, player) then return 0 end
    local extra = math.min(usable - 1, math.max(0, target.hp - 1) + defense(hand, diagram))
    return math.max(0, extra) * math.min(85, attack.value * 0.45)
  end
  return 0
end

function Setup.choose(ai, plan, attack, floor, removalId)
  local target, player = attack.target, ai.player
  local n = target:getHandcardNum()
  local diagram = not Equipment.bypassesArmor(attack.card, player) and
    Equipment.predictedArmor(Logic:new(ai), target, "eight_diagram")
  local resolves, rescue = publicRisks(ai, target)
  local urgency = target.hp == 1 and 90 * (1 - rescue) or 0
  local best, score = nil, floor
  local function consider(action, improvement)
    local total = attack.value + improvement
    if improvement > 8 and total > score then best, score = action, total end
  end
  local remove = plan.removal[target]
  if remove and removalId == -1 and n > 0 and not (n == 1 and shown(target, "hs__kongcheng")) then
    local delta = defense(n, diagram) - defense(n - 1, diagram)
    local pool = Knowledge.snapshot(ai)
    local hand = pool and pool.hands[target]
    if hand and hand.unknown == 0 then
      local dodges = hand.jink or 0
      if shown(target, "hs__longdan") or shown(target, "xuanhuo__hs__longdan") then
        dodges = dodges + (hand.slash or 0)
      end
      if shown(target, "qingguo") then dodges = math.max(dodges, hand.black or 0) end
      delta = dodges == 1 and (diagram and 0.5 or 1) / n or 0
    end
    local gain = delta * (math.max(0, attack.value) + urgency + Board.followUp(ai, target))
    consider(remove, resolves * (gain + math.min(25, remove.value * 0.45)) - 10)
  elseif remove and diagram and removalId == diagram:getEffectiveId() then
    consider(remove, resolves * (defense(n, true) - defense(n, false)) * (attack.value + urgency) - 12)
  end
  local slashes, followup
  local gear = table.connect(plan.development, plan.swaps)
  for _, action in ipairs(gear) do
    if action.card.name == "crossbow" and Setup.keepsRange(player, target, action.card)
        and not shown(player, "hs__paoxiao") and not player:hasSkill("#crossbow_skill") then
      followup = action
      break
    end
  end
  for _, action in ipairs(gear) do
    local item = action.card
    if item.sub_type == Card.SubtypeWeapon then
      slashes = slashes or handSlashes(player)
      local gain = equipmentBonus(ai, item, attack, slashes, diagram, n)
      -- Reuse only positive, legal single-target simulations from this request.
      -- A weapon can make a different enemy preferable even at identical range.
      local options = plan.slashOptions[attack.card.id]
      if options and player:hasEmptyEquipSlot(Card.SubtypeWeapon) and attack.value > 0 then
        local base = attack.value + Weapons.priority(ai, attack.card, target)
        local range = rangeAfter(player, item)
        for other, value in pairs(options) do
          if other ~= target and player:distanceTo(other) <= range then
            local bonus = Weapons.bonus(ai, item, attack.card, other, range)
            if bonus > 0 then
              gain = math.max(gain, value + Weapons.priority(ai, attack.card, other) + bonus - base)
            end
          end
        end
      end
      -- Compare opening with the sword and switching to the bow later
      -- against immediately equipping the bow. Do not reuse payment cards.
      if gain > 0 and followup and #slashes > 1 and target.hp > 1 and
          (item.name == "double_swords" or item.name == "dragon_phoenix") then
        local volley = equipmentBonus(ai, followup.card, attack, slashes, diagram, n)
        gain = gain + math.max(0, volley - 20 + math.min(0, followup.value))
      end
      -- Reassess after each actual attack. Do not throw away the source of
      -- another Slash until its remaining attacks are spent.
      local old = player:getEquipCards(Card.SubtypeWeapon)[1]
      if old and not player:hasEmptyEquipSlot(Card.SubtypeWeapon) then
        if old.name == "crossbow" and not shown(player, "hs__paoxiao") and
            (#slashes > 1 or player:usedCardTimes("slash", Player.HistoryPhase) > 0) then gain = 0 end
        if item.name == "crossbow" and player:usedCardTimes("slash", Player.HistoryPhase) == 0
            and Weapons.bonus(ai, old, attack.card, target, player:getAttackRange()) > 0 then
          gain = 0
        end
        if old.name == item.name then gain = 0 end
        if gain > 0 and shown(player, "hs__xiaoji") then gain = gain + 25 end
      end
      if gain > 0 then
        local equipment = action.value < 0 and action.value or math.min(18, action.value / 5)
        consider(action, gain + equipment - 8)
      end
    end
  end
  return best, score
end

-- An exhausted Slash quota can leave only a negative standalone swap.
-- Only forecast with bypass_times. Never return the simulated Slash.
function Setup.reload(ai, plan, floor)
  if not plan or #plan.attacks > 0 or ai.player:usedCardTimes("slash", Player.HistoryPhase) == 0
      or ai.player:hasSkill("#crossbow_skill") or shown(ai.player, "hs__paoxiao") then return end
  local player, best, budget = ai.player, nil, 6
  local extra = ai.handler.extra_data or {}
  local forecast = table.simpleClone(extra)
  forecast.bypass_times = true
  for _, action in ipairs(table.connect(plan.development, plan.swaps)) do
    if action.card.name == "crossbow" then
      for _, card in ipairs(handSlashes(player)) do
        for _, p in ipairs(ai.room.alive_players) do
          if ai:isEnemy(p) and Setup.keepsRange(player, p, action.card)
              and not (Equipment.bypassesArmor(card, player) and #p:getEquipCards(Card.SubtypeArmor) > 0)
              and player:canUseTo(card, p, forecast) and not player:canUseTo(card, p, extra) then
            local damage = strikeValue(ai, {target = p, card = card}, nil, false)
            local total = damage * (1 - defense(p:getHandcardNum(), p:hasSkill("#eight_diagram_skill")))
              + math.min(0, action.value) - 10
            if total > floor then best, floor = action, total end
            budget = budget - 1
            if budget == 0 then return best end
          end
        end
      end
    end
  end
  return best
end

function Setup.reach(ai, plan, score)
  local player, best, slashes = ai.player
  local extra = ai.handler and ai.handler.extra_data or {}
  if extra.bypass_distances then return end
  local forecast = table.simpleClone(extra)
  forecast.bypass_distances = true
  local remaining = 6
  for _, action in ipairs(plan.development) do
    local item = action.card
    if item.sub_type == Card.SubtypeWeapon or item.sub_type == Card.SubtypeOffensiveRide or item.name == "liulongcanjia" then
      slashes = slashes or handSlashes(player)
      if #slashes == 0 then return end
      local range = rangeAfter(player, item)
      for _, target in ipairs(ai.room.alive_players) do
        if ai:isEnemy(target) and not player:inMyAttackRange(target) and
            distanceAfter(player, target, item) <= range then
          for i = 1, math.min(3, #slashes) do
            local card = slashes[i]
            if player:canUseTo(card, target, forecast) and
                not player:canUseTo(card, target, extra) then
              remaining = remaining - 1
              local damage = strikeValue(ai, {target = target, card = card}, nil, false)
              local diagram = target:hasSkill("#eight_diagram_skill") and item.name ~= "qinggang_sword"
              local dodge = Knowledge.estimate(ai, target, "jink", defense(target:getHandcardNum(), false))
              local expected = damage * (1 - dodge) * (diagram and 0.5 or 1)
              local total = action.value + math.min(175, expected * 0.65)
              local current = plan.attacks[1]
              if current and current.value > 0 then
                local old = player:getEquipCards(Card.SubtypeWeapon)[1]
                local future = item.sub_type == Card.SubtypeWeapon and item or old
                local currentDodge = Knowledge.estimate(ai, current.target, "jink",
                    defense(current.target:getHandcardNum(), false))
                local advantage = expected + Weapons.priority(ai, card, target, future, range)
                  - current.value * (1 - currentDodge) - Weapons.priority(ai, current.card, current.target, old, player:getAttackRange())
                total = advantage > 0 and current.value + advantage or 0
              end
              if expected > 0 and total > score then best, score = action, total end
              if remaining == 0 then return best, score end
              break
            end
          end
        end
      end
    end
  end
  return best, score
end

return Setup
