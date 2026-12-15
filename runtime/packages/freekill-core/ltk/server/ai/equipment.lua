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
  -- Losing the installed brush causes the holder to lose all current HP.
  if equipped and card.name == "siming_brush" then value = value + 600 end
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

function Equipment.predictedArmor(logic, target, name)
  if not target.getEquipCards or not target.hasSkill or not target:hasSkill("#" .. name .. "_skill") then return end
  for _, armor in ipairs(target:getEquipCards(Card.SubtypeArmor)) do
    if armor.name == name and not table.find(Card:getIdList(armor), function(id)
      return logic.removedEquipment[id]
    end) then
      return armor
    end
  end
end

function Equipment.bypassesArmor(card, source)
  return card and card.trueName == "slash" and source and source.hasSkill and source:hasSkill("#qinggang_sword_skill")
end

function Equipment.blocksCardEffect(logic, card, target, source)
  if Equipment.bypassesArmor(card, source) then return false end
  local name = card.name
  return ((name == "fire__slash" or name == "burning_camps" or name == "fire_attack") and
      Equipment.predictedArmor(logic, target, "iron_armor")) or
    (card.trueName == "slash" and card.color == Card.Black and Equipment.predictedArmor(logic, target, "nioh_shield")) or
    ((name == "slash" or name == "archery_attack" or name == "savage_assault") and
      Equipment.predictedArmor(logic, target, "vine"))
end

function Equipment.predictDamageStage(logic, event, data)
  local target, source, card = data.to, data.from, data.card
  local armorBypassed = not data.chain and data.by_user and Equipment.bypassesArmor(card, source)
  local function armor(name)
    if not armorBypassed then return Equipment.predictedArmor(logic, target, name) end
  end

  if event == fk.DamageCaused and source and card and not data.chain then
    if card.trueName == "slash" and data.by_user and source:hasSkill("#guding_blade_skill") and
        target:getHandcardNum() == 0 then
      data.damage = data.damage + 1
    end
    if source.getMark and (card.trueName == "slash" or card.name == "duel") then
      data.damage = data.damage + (source:getMark("@@hs__luoyi") or 0)
    end
  elseif event == fk.DamageInflicted then
    -- Lure Tiger refreshes before trigger skills. Mingshi is a player skill,
    -- so it resolves before same-priority equipment on this seat.
    if target.hasMark and target:hasMark("@@lure_tiger", MarkEnum.TempMarkSuffix) then
      data.damage = 0
      return
    end
    if source and target.isFakeSkill and Fk.skills.mingshi and not target:isFakeSkill("mingshi") and
        target:hasSkill("mingshi") and (source.general == "anjiang" or source.deputyGeneral == "anjiang") then
      data.damage = data.damage - 1
      if data.damage < 1 then return end
    end
    if data.damageType == fk.FireDamage and armor("vine") then data.damage = data.damage + 1 end
    local hp = logic:getProjectedProperty(target, "hp")
    local shield = logic:getProjectedProperty(target, "shield") or 0
    local breastplate = data.damage >= hp + shield and armor("sa__breastplate")
    if breastplate then
      logic.removedEquipment[breastplate:getEffectiveId()] = true
      data.damage = 0
    end
  elseif event == fk.DetermineDamageInflicted then
    if data.damageType ~= fk.NormalDamage and (armor("peace_spell") or armor("amiantus_robe")) then
      data.damage = 0
      return
    end
    if card and card.trueName == "slash" and armor("yan_blood_armor") then
      local hand = logic:getProjectedProperty(target, "handCount") or target:getHandcardNum()
      if hand > 0 then
        -- Use the public count as a proxy for one discardable hand card.
        logic:setPlayerProperty(target, "handCount", hand - 1)
        data.damage = 0
        return
      end
      data.damage = data.damage + 1
    end
    if armor("silver_lion") then data.damage = math.min(data.damage, 1) end
  end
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
  if card.name == "siming_brush" and own then
    value = value + 100 * player:getLostHp() + 25 * math.max(0, 6 - player:getHandcardNum())
  end
  -- Only forecast the fourth relic in an empty slot, without guessing
  -- which incumbent a subsequent replacement prompt would remove.
  if own and card.package and card.package.name == "nine_variations" and
      player:hasEmptyEquipSlot(card.sub_type) and player.kingdom ~= "unknown" then
    local count, cauldron = 1, card.name == "nine_tripod_cauldrons"
    for _, old in ipairs(player:getEquipCards()) do
      if old.package and old.package.name == "nine_variations" then
        count = count + 1
        cauldron = cauldron or old.name == "nine_tripod_cauldrons"
      end
    end
    if cauldron and count >= 4 then value = value + 1000 end
  end
  -- White Kylin resolves before installation. Its thunder damage also hits
  -- our allies and can propagate through chains. Keep the projected state local.
  if card.name == "white_kylin" and own and ai:isHegemonyAI() then
    value = value + ai:getBenefitOfEvents(function(logic)
      for _, target in ipairs(ai.room.alive_players) do
        if target ~= player and logic:getProjectedProperty(target, "hp") >
            logic:getProjectedProperty(player, "hp") then
          logic:damage{from = player, to = target, damage = 1,
            damageType = fk.ThunderDamage, skillName = "#white_kylin_skill"}
        end
      end
    end)
  end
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
