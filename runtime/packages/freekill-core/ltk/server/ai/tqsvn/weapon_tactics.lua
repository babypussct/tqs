-- SPDX-License-Identifier: GPL-3.0-or-later
-- Public estimates only. An actual prompt always supplies the final legal set.
local Knowledge = require "ltk.server.ai.tqsvn.knowledge"
local Weapons = {}
local Horizon = require "ltk.server.ai.tqsvn.horizon"

-- Forecast with our remaining cards, then repeat with the engine's enabled IDs.
function Weapons.payment(ai, ids, count, target, slash, weapon)
  local player, pool, seen = ai.player, {}, {}
  if count ~= 1 and count ~= 2 then return end
  for _, id in ipairs(Card:getIdList(slash)) do seen[id] = true end
  for _, id in ipairs(ids) do
    local card = Fk:getCardById(id)
    if not seen[id] and id ~= weapon and not player:prohibitDiscard(id)
        and card.trueName ~= "peach" and not (player.hp <= 2 and
          (card.trueName == "jink" or card.trueName == "analeptic")) then
      seen[id] = true
      local equipped = ai.room:getCardArea(id) == Card.PlayerEquip
      if not equipped or (card.sub_type ~= Card.SubtypeWeapon and card.sub_type ~= Card.SubtypeArmor
          and card.sub_type ~= Card.SubtypeTreasure) then
        pool[#pool+1] = {id = id, cost = ai:getCardValue(id) + (equipped and 4 or 0)}
      end
    end
  end
  if #pool < count then return end
  table.sort(pool, function(a,b) return a.cost < b.cost or (a.cost == b.cost and a.id < b.id) end)
  if count == 1 then
    if pool[1].cost <= 5 then return {pool[1].id}, 1 end
  elseif pool[1].cost + pool[2].cost <= (target.hp <= 1 and 10 or 7) then
    return {pool[1].id, pool[2].id}, 80
  end
end

-- A single dodge can cancel the entire strike. Charge each extra
-- target for the accumulated value already at risk.
local function extraGain(ai, p, protected)
  if not ai:isEnemy(p) or p:hasSkill("#eight_diagram_skill") then return 0 end
  local n = p:getHandcardNum()
  if n == 0 and Fk.skills.hs__kongcheng and not p:isFakeSkill("hs__kongcheng")
      and p:hasSkill("hs__kongcheng") then return 0 end
  if n == 0 then return 100 end
  if not protected or n > 2 then return 0 end
  local hit = 1 - Knowledge.estimate(ai, p, "jink", 1 - 0.78 ^ n)
  if protected >= 260 then hit = math.min(hit, 0.78 ^ n) end
  local benefit = 65 + (p.hp == 1 and 50 * (1 - Horizon.rescue(ai, p)) or 0)
  return math.max(0, hit * benefit - (1 - hit) * protected - 10)
end

local function stake(ai, p)
  if not p or not ai:isEnemy(p) then return nil end
  return p.hp <= 1 + (ai.player.drank or 0) and 260 or 100
end

function Weapons.halberd(ai)
  local chosen = {}
  local extra = ai.data and ai.data[4]
  local protected
  if extra and extra.orig_tos and #extra.orig_tos == 1 then
    protected = stake(ai, ai.room:getPlayerById(extra.orig_tos[1]))
  end
  while true do
    local best, score = nil, 0
    for _, p in ipairs(ai:getEnabledTargets()) do
      local gain = extraGain(ai, p, protected)
      if gain > 0 and not table.contains(chosen, p) and (gain > score or
          (gain == score and (p.hp < best.hp or (p.hp == best.hp and p.id < best.id)))) then
        best, score = p, gain
      end
    end
    if not best then break end
    ai:selectTarget(best, true)
    if not ai:okButtonEnabled() then ai:selectTarget(best, false); break end
    chosen[#chosen+1] = best
    if protected then protected = protected + stake(ai, best) end
  end
  for i = #chosen, 1, -1 do ai:selectTarget(chosen[i], false) end
  if #chosen > 0 then return { {}, chosen }, 90 end
end

function Weapons.bonus(ai, item, card, target, range)
  local player, name = ai.player, item.name
  local n = target:getHandcardNum()
  if name == "double_swords" then
    if not player:compareGenderWith(target, true) then return 0 end
    local handPressure = n == 1 and 14 or -math.min(12, math.max(0, n - 2) * 2)
    if n == 1 and Fk.skills.hs__kongcheng and not target:isFakeSkill("hs__kongcheng")
        and target:hasSkill("hs__kongcheng") then handPressure = -18 end
    return 45 + handPressure + (target.hp == 1 and 8 or 0)
  elseif name == "dragon_phoenix" then
    local stock = n + #target:getEquipCards()
    if stock == 0 then return 0 end
    return 45 + (stock == 1 and 15 or 0) + (target.hp == 1 and 8 or 0)
  elseif name == "axe" then
    if (n > 0 or target:hasSkill("#eight_diagram_skill")) and
        Weapons.payment(ai, player:getCardIds("he"), 2, target, card, item.id) then
      local dodge = Knowledge.estimate(ai, target, "jink", 1 - 0.82 ^ n)
      return (target.hp <= 1 and 60 or 20) + math.floor(30 * dodge)
    end
  elseif name == "triblade" and target.hp > 1 + (player.drank or 0) then
    local best = 0
    for _, p in ipairs(ai.room.alive_players) do
      if p ~= player and p ~= target and ai:isEnemy(p) and target:distanceTo(p) == 1 and
          Weapons.payment(ai, player:getCardIds("h"), 1, p, card, item.id) then
        local extra = p.hp + (p.shield or 0) == 1 and 30 * (1 - Horizon.rescue(ai, p)) or 0
        best = math.max(best, 65 + extra)
      end
    end
    return best
  elseif name == "sa__halberd" then
    local H = require "packages.hegemony.util"
    local best = 0
    for _, p in ipairs(ai.room.alive_players) do
      if p ~= target and p ~= player and not H.compareKingdomWith(p, target)
          and player:distanceTo(p) <= range and not player:isProhibited(p, card) then
        best = math.max(best, extraGain(ai, p, stake(ai, target)))
      end
    end
    return math.min(75, best)
  elseif name == "sa__blade" then
    if target.general == "anjiang" or target.deputyGeneral == "anjiang" then return 24 end
  elseif name == "scaly_wings" and target.hp == 1 then
    for _, p in ipairs(ai.room.alive_players) do
      if p ~= target and p ~= player and ai:isEnemy(p) and p:getHandcardNum() > 0
          and player:distanceTo(p) <= range then return 36 end
    end
  elseif name == "kylin_bow" then
    if #target:getEquipCards(Card.SubtypeOffensiveRide) + #target:getEquipCards(Card.SubtypeDefensiveRide) > 0 then return 35 end
  elseif name == "ice_sword" and target.hp > 1 and (player.drank or 0) == 0 then
    if #target:getEquipCards() >= 2 then return 28 end
  elseif name == "nemesis_slayer" and target.hp > 1 and
      not target:hasSkill("#eight_diagram_skill") and not target:hasSkill("#silver_lion_skill") then
    return math.max(0, 90 - 25 * n)
  elseif name == "yangsui_spear" and target.hp > 1 and not target.chained and
      not target:hasSkill("#peace_spell_skill") and not target:hasSkill("#amiantus_robe_skill") then
    return 80
  elseif name == "serpent_slayer_sword" then
    local shown = Fk.generals[target.general]
    if target.kingdom == "wild" or (shown and shown.trueName:startsWith("lord")) then return 110 end
    if player:isWounded() then return 65 end
  end
  return 0
end

function Weapons.priority(ai, card, target, item, range)
  local urgency = Horizon.target(ai, target)
  return urgency - math.min(6, target:getHandcardNum()) * 4 +
    (item and Weapons.bonus(ai, item, card, target, range) or 0)
end

return Weapons
