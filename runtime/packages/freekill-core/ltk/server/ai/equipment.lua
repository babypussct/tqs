-- SPDX-License-Identifier: GPL-3.0-or-later

local Equipment = {}

-- Values are in the same units as card-use benefit. The card registry
-- provides slot and range; these weights account for the equipment effects.
local effects = {
  amiantus_robe = 72, axe = 40, blood_seal = 59, chitu = 47,
  crossbow = 29, dayuan = 47, dilu = 58, double_swords = 37,
  dragon_phoenix = 60, dunjia_book = 76, eight_diagram = 83, fan = 50,
  ice_sword = 47, iron_armor = 52, jade_seal = 126, jingfan = 48,
  jueying = 58, kylin_bow = 43, liulongcanjia = 95, luminous_pearl = 88,
  nemesis_slayer = 54, nine_tripod_cauldrons = 86, nioh_shield = 67,
  peace_spell = 96, qinggang_sword = 53, sa__blade = 43, sa__breastplate = 48,
  sa__halberd = 53, scaly_wings = 46, serpent_slayer_sword = 54,
  silver_lion = 65, siming_brush = 72, six_swords = 44, spear = 44,
  tianlu = 48, triblade = 46, turban_shell_cup = 75, vine = 57,
  white_kylin = 59, wooden_ox = 62, yan_blood_armor = 62,
  yangsui_spear = 45, zhuahuangfeidian = 58, zixing = 48,
}

function Equipment.hasProfile(name)
  return effects[name] ~= nil
end

-- Other seats' equipment can be evaluated using public state.
function Equipment.publicValue(card, player, equipped)
  local value = effects[card.name] or 48
  if card.name == "sa__breastplate" and player.hp <= 2 then value = value + 50 end
  if card.name == "vine" and (player.chained or player.hp <= 1) then value = value - 28 end
  if card.name == "peace_spell" and player.chained then value = value + 24 end
  if card.name == "wooden_ox" and equipped then
    value = value + 45 * #player:getPile("$sa_carriage")
  end
  return value
end

function Equipment.value(ai, card, equipped)
  local player = ai.player
  local value = Equipment.publicValue(card, player, equipped)
  if card.sub_type == Card.SubtypeWeapon then
    local slashes, fire = 0, false
    for _, id in ipairs(player:getCardIds("h")) do
      local handCard = Fk:getCardById(id)
      if handCard.trueName == "slash" then slashes = slashes + 1 end
      if handCard.name == "fire__slash" or handCard.name == "fire_attack" then fire = true end
    end
    local range = card.name == "scaly_wings" and player:getLostHp() or card:getAttackRange(player)
    value = value + 6 * range
    for _, target in ipairs(ai.room.alive_players) do
      if ai:isEnemy(target) and player:distanceTo(target) <= range then
        value = value + (slashes > 0 and 24 or 8)
        if card.name == "crossbow" and slashes > 1 then
          value = value + 40 * math.min(slashes - 1, 3)
          break
        elseif card.name == "serpent_slayer_sword" and slashes > 0 then
          local general = Fk.generals[target.general]
          if target.kingdom == "wild" or (general and general.trueName:startsWith("lord")) then
            value = value + 72
          elseif player:isWounded() then
            value = value + 28
          end
        elseif card.name == "fan" and not fire and target.chained then
          value = value + 18
        end
      end
    end
  end
  return value
end

function Equipment.publicLoss(card, player)
  local value = Equipment.publicValue(card, player, true)
  if card.name == "silver_lion" and player:isWounded() then
    return value - (player.hp <= 2 and 110 or 75)
  end
  if card.name == "peace_spell" then
    return value + (player.hp == 2 and 70 or 10)
  end
  return value
end

function Equipment.replacementCost(ai, card)
  local cost = Equipment.value(ai, card, true)
  if card.name == "silver_lion" and ai.player:isWounded() then
    cost = cost - (ai.player.hp <= 2 and 110 or 75)
  elseif card.name == "peace_spell" then
    cost = cost + (ai.player.hp == 2 and 70 or 10)
  end
  return cost
end

function Equipment.adjustPredictedDamage(data, removed)
  local target, source, card = data.to, data.from, data.card
  if not target.getEquipCards or not target.hasSkill then return data.damage end
  local slash = card and card.trueName == "slash"
  if slash and not data.chain and source and source.hasSkill and source:hasSkill("#qinggang_sword_skill") then
    return data.damage
  end
  local amount = data.damage
  local tag = card and card.name
  local fire = data.damageType == fk.FireDamage
  local elemental = data.damageType ~= fk.NormalDamage
  local capped = false
  for _, armor in ipairs(target:getEquipCards(Card.SubtypeArmor)) do
    local name = armor.name
    if (not removed or not table.contains(Card:getIdList(armor), removed)) and
        target:hasSkill("#" .. name .. "_skill") then
      if (name == "peace_spell" or name == "amiantus_robe") and elemental then return 0 end
      if not data.chain and name == "iron_armor" and
        (tag == "fire__slash" or tag == "burning_camps" or tag == "fire_attack") then return 0 end
      if not data.chain and name == "nioh_shield" and slash and card.color == Card.Black then return 0 end
      if name == "yan_blood_armor" and slash then
        if target:getHandcardNum() == 0 then
          amount = amount + 1
        else
          return 0
        end
      end
      if name == "vine" then
        if not data.chain and (tag == "slash" or tag == "archery_attack" or tag == "savage_assault") then
          return 0
        end
        if fire then amount = amount + 1 end
      elseif name == "silver_lion" then
        capped = true
      end
    end
  end
  return capped and math.min(amount, 1) or amount
end

function Equipment.gain(ai, card, player)
  player = player or ai.player
  local own = player == ai.player
  local function loss(old)
    if own then return Equipment.replacementCost(ai, old) end
    return Equipment.publicLoss(old, player)
  end
  local cost = 0
  if not player:hasEmptyEquipSlot(card.sub_type) then
    cost = math.huge
    for _, old in ipairs(player:getEquipCards(card.sub_type)) do
      cost = math.min(cost, loss(old))
    end
  end
  if card.name == "liulongcanjia" then
    for _, old in ipairs(player:getEquipCards(Card.SubtypeOffensiveRide)) do
      cost = cost + loss(old)
    end
  end
  local value = own and Equipment.value(ai, card, false) or Equipment.publicValue(card, player, false)
  return value - cost - 12
end

function Equipment.discardOffers(ai, taken)
  return table.filter(ai.room.discard_pile or Util.DummyTable, function(id)
    local card = Fk:getCardById(id)
    return not (taken and taken[id]) and card.type == Card.TypeEquip and card.package.name == "nine_variations"
  end)
end

function Equipment.chooseOffer(ai, ids, recipient, direction, preferUsable)
  local best, bestValue, bestGain
  for _, id in ipairs(ids) do
    local card = Fk:getCardById(id)
    if card and card.type == Card.TypeEquip then
      local usable = recipient:canUseTo(card, recipient)
      local gain = usable and Equipment.gain(ai, card, recipient) or 0
      local value = gain * direction + (usable and preferUsable and 1000 or 0)
      if not best or value > bestValue then
        best, bestValue, bestGain = id, value, gain
      end
    end
  end
  return best, bestGain
end

function Equipment.chooseReplacement(ai, choices)
  local roomLogic = ai.room.logic
  local event = roomLogic and roomLogic.getCurrentEvent and roomLogic:getCurrentEvent()
  local card = event and event.data and event.data.card
  if not card or card.type ~= Card.TypeEquip then return end
  local equipped = ai.player:getEquipCards(card.sub_type)
  local best, bestCost
  for _, choice in ipairs(choices) do
    local index = tonumber(choice:match("^#EquipmentChoice:(%d+)::"))
    local old = index and equipped[index]
    if old then
      local cost = Equipment.replacementCost(ai, old)
      if not best or cost < bestCost then best, bestCost = choice, cost end
    end
  end
  return best
end

return Equipment
