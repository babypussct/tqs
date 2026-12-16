-- SPDX-License-Identifier: GPL-3.0-or-later

local HegemonyActive = {}


local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local materialCost = Damage.materialCost
local damageValue = Damage.damageValue

local profiles = {
  ld__paiyi = {
    materials = "one",
    score = function(ai, targets)
      local target = targets[1]
      local draws = math.min(#ai.player:getPile("ld__zhonghui_power") - 1, 7)
      if draws <= 0 then return 0 end
      local value = 55 * draws * ai:getFactionAttitude(target) - 35
      if target ~= ai.player and target:getHandcardNum() + draws > ai.player:getHandcardNum() then
        value = value + damageValue(ai, target, 1)
      end
      return value
    end,
  },
  hs__chuli = {
    score = function(ai, targets)
      local ownCard, cost = ai:chooseBoardCard(ai.player, "he", false)
      if not ownCard then return 0 end
      local value = cost - 15
      for _, target in ipairs(targets) do
        if not ai:isEnemy(target) then return 0 end
        value = value + ai:estimateBoardCardRemoval(ai.player, target, false)
      end
      return value
    end,
  },
}

local function enemyTarget(ai, targets)
  local target = targets[1]
  return target and ai:isEnemy(target) and target
end

local function friendScore(ai, targets)
  local target = targets[1]
  if not target or not ai:isFriend(target) then return 0 end
  local value = 95 - 4 * math.min(target:getHandcardNum(), 10)
  local function shown(id)
    return not target:isFakeSkill(id) and target:hasSkill(id)
  end
  if target:isKongcheng() and shown("hs__kongcheng") and target.room.current == target then
    value = value - 45
  end
  if shown("hs__paoxiao") or shown("hs__zhiheng") or shown("hs__jizhi") then value = value + 12 end
  if target.hp <= 2 and (shown("hs__longdan") or shown("qingguo")) then value = value + 15 end
  return value
end

local function handPressure(ai, targets)
  local target = enemyTarget(ai, targets)
  return target and 45 + 10 * math.min(target:getHandcardNum(), 5) or 0
end

local function pindianScore(ai, targets, reward, minRank, maxHand)
  local target = enemyTarget(ai, targets)
  if not target or target:getHandcardNum() > maxHand then return 0 end
  local highest, cost = 0, math.huge
  local boost = ai.player:hasSkill("yingyang") and not ai.player:isFakeSkill("yingyang") and 3 or 0
  for _, id in ipairs(ai.player:getCardIds("h")) do
    local rank = math.min(13, Fk:getCardById(id).number + boost)
    if rank >= highest then
      local value = materialCost(ai, id)
      if rank > highest or value < cost then highest, cost = rank, value end
    end
  end
  return highest >= minRank and math.max(0, reward - cost / 2) or 0
end

local function slashOpportunity(ai, target)
  for _, id in ipairs(ai.player:getHandlyIds()) do
    local card = Fk:getCardById(id)
    if card.trueName == "slash" and ai.player:canUse(card) and
        (not target or ai.player:canUseTo(card, target)) then return true end
  end
  return false
end

local function ownHandCost(ai)
  local cost = 0
  for _, id in ipairs(ai.player:getCardIds("h")) do
    cost = cost + math.max(0, materialCost(ai, id))
  end
  return cost
end

local function equipmentValue(player, equipment)
  local total = 0
  local Equipment = require "ltk.server.ai.equipment"
  for _, card in ipairs(equipment) do total = total + Equipment.publicValue(card, player, false) end
  return total
end

local function factionBenefit(ai, score)
  local H = require "packages.hegemony.util"
  local value = 0
  for _, player in ipairs(ai.room.alive_players) do
    if H.compareKingdomWith(ai.player, player) and ai:isFriend(player) then
      value = value + score(player)
    end
  end
  return value
end

local function simulatedCard(ai, name, targets, materials)
  local card = Fk:cloneCard(name)
  card:addSubcards(materials)
  local selected = table.simpleClone(targets)
  return ai:getBenefitOfEvents(function(logic)
    logic:useCard{from = ai.player, tos = selected, card = card}
  end)
end

local function huaiyiColor(ai, choices)
  local cost, count = {}, {}
  for _, choice in ipairs(choices) do cost[choice], count[choice] = 0, 0 end
  for _, id in ipairs(ai.player:getCardIds("h")) do
    local color = Fk:getCardById(id):getColorString()
    if cost[color] then cost[color], count[color] = cost[color] + materialCost(ai, id), count[color] + 1 end
  end
  local seats = 0
  for _, target in ipairs(ai.room.alive_players) do
    if ai:isEnemy(target) and not target:isNude() then seats = seats + 1 end
  end
  local best, bestValue
  for _, choice in ipairs(choices) do
    if count[choice] > 0 then
      local n = math.min(seats, count[choice])
      local value = 115 * n - cost[choice] - (n >= 2 and 105 or 0)
      if not best or value > bestValue then best, bestValue = choice, value end
    end
  end
  return best, bestValue
end

function HegemonyActive.choose(ai, name, choices)
  if name == "ld__huaiyi" then return huaiyiColor(ai, choices) end
  if not table.contains(choices, "Cancel") then return end
  if name == "heg__chengliu" then
    for _, choice in ipairs(choices) do
      local id = tonumber(choice:match("^heg__chengliu_swap::(-?%d+)$"))
      local target = id and ai.room:getPlayerById(id)
      if target and ai:isEnemy(target) then
        local own, theirs = ai.player:getEquipCards(), target:getEquipCards()
        local change = equipmentValue(ai.player, theirs) - equipmentValue(ai.player, own) +
          equipmentValue(target, theirs) - equipmentValue(target, own)
        return change > 0 and choice or "Cancel"
      end
    end
    return "Cancel"
  end
  if name == "ld__qice" and table.contains(choices, "transformDeputy") then
    return ai.player.deputyGeneral:startsWith("blank_") and "transformDeputy" or "Cancel"
  end
  if name == "ty_heg__weimeng" or name == "ty_heg__fenglve" then return "Cancel" end
end

local additionalProfiles = {
  ganlu = { score = function(ai, targets)
    local a, b = targets[1], targets[2]
    local aGear, bGear = a:getEquipCards(), b:getEquipCards()
    return (equipmentValue(a, bGear) - equipmentValue(a, aGear)) * ai:getFactionAttitude(a) +
      (equipmentValue(b, aGear) - equipmentValue(b, bGear)) * ai:getFactionAttitude(b) - 30
  end },
  heg__gouni = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and target.hp <= 2 and slashOpportunity(ai, target) and 75 or 0
  end },
  heg__liaoye = { score = function(ai, targets)
    local value = 0
    for _, target in ipairs(ai.room.alive_players) do
      if target ~= ai.player then
        if not ai:isEnemy(target) then return 0 end
        value = value + damageValue(ai, target, 1)
      end
    end
    return value / 2 - 20
  end },
  ["#heg__liaoye_active"] = { score = function(ai, targets, cards, choice)
    local selected = (ai.handler.extra_data or {}).targets or Util.DummyTable
    local value = 0
    for _, target in ipairs(ai.room.alive_players) do
      if target ~= ai.player and table.contains(selected, target.id) == (choice == "heg__liaoye_chosen") then
        value = value + damageValue(ai, target, 1)
      end
    end
    return value
  end },
  heg__pojing = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    if not target then return 0 end
    local pressure = factionBenefit(ai, function(player)
      if player.general == "anjiang" or player.deputyGeneral == "anjiang" then return 55 end
      return 0
    end)
    return math.min(ai:estimateBoardCardRemoval(ai.player, target, true), pressure + 25) - 10
  end },
  heg__xiejian = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and 75 + (target.hp <= 2 and 35 or 0) or 0
  end },
  hs__lijian = { materials = "one", score = function(ai, targets, cards)
    if not ai:isEnemy(targets[1]) and not ai:isEnemy(targets[2]) then return 0 end
    local card = Fk:cloneCard("duel")
    local value = ai:estimatePublicCardEffect({card = card, from = targets[2], to = targets[1]}, targets[1])
    return (value or 0) - materialCost(ai, cards[1])
  end },
  jianglue = { score = function(ai)
    return factionBenefit(ai, function(player) return player:isWounded() and 130 or 80 end) - 140
  end },
  ld__bushi = { score = function(ai, targets)
    local H = require "packages.hegemony.util"
    local target = enemyTarget(ai, targets)
    if not target then return 0 end
    local draws, receivers = 0, 0
    for _, player in ipairs(ai.room.alive_players) do
      if H.getKingdom(player) == H.getKingdom(target) then
        receivers = receivers + 1
        if not player:isNude() then draws = draws + 1 end
      end
    end
    return receivers >= 2 and 55 * draws - 65 or 0
  end },
  ld__duwu = { score = function(ai)
    if ai.player.hp <= 2 then return 0 end
    local count = 0
    for _, target in ipairs(ai.room.alive_players) do
      if ai:isEnemy(target) and ai.player:inMyAttackRange(target) then count = count + 1 end
    end
    return 130 * count - 210
  end },
  ld__fengying = { score = function(ai)
    return factionBenefit(ai, function(player)
      local hand = player == ai.player and 0 or player:getHandcardNum()
      return 65 * math.max(0, player.maxHp - hand)
    end) - ownHandCost(ai) - 170
  end },
  ld__huaiyi = { score = function(ai)
    local found = {}
    for _, id in ipairs(ai.player:getCardIds("h")) do
      table.insertIfNeed(found, Fk:getCardById(id):getColorString())
    end
    if #found < 2 then return 0 end
    local _, value = huaiyiColor(ai, found)
    return (value or 0) - 30
  end },
  ld__jinfa = { score = function(ai, targets)
    return pindianScore(ai, targets, ai.player.hp >= 2 and 100 or 0, 12, 3)
  end },
  ld__qice = { score = function(ai, targets, cards, choice)
    if not choice then return 0 end
    local hand = ai.player:getCardIds("h")
    return simulatedCard(ai, choice, targets, hand) - ownHandCost(ai) - 45
  end },
  ld__shicai = { materials = "one", score = function(ai, targets, cards)
    local benefit = friendScore(ai, targets)
    if benefit <= 0 then return 0 end
    return benefit + 35 - materialCost(ai, cards[1])
  end },
  ld__weidi = { score = handPressure },
  lianhuan = { materials = "one", score = function(ai, targets, cards)
    if #targets == 0 then return 55 - materialCost(ai, cards[1]) end
    local value = 0
    local follow = table.find(ai.player:getCardIds("h"), function(id)
      if id == cards[1] then return false end
      local card = Fk:getCardById(id)
      return (card.name == "fire_slash" or card.name == "thunder_slash" or card.name == "fire_attack")
        and ai.player:canUse(card) and table.find(targets, function(p)
          return not p.chained and ai:isEnemy(p) and ai.player:canUseTo(card, p)
        end)
    end)
    local exposed = table.find(ai.room.alive_players, function(p)
      return p.chained and ai:isFriend(p) and not table.contains(targets, p)
    end)
    for _, target in ipairs(targets) do
      if target.chained and ai:isFriend(target) then value = value + 85
      elseif not target.chained and ai:isEnemy(target) then
        value = value + (exposed and 12 or follow and 68 or 42)
      else value = value - 90 end
    end
    return value - materialCost(ai, cards[1])
  end },
  mobile__jiaohua = { score = function(ai, targets, cards, choice)
    return choice and friendScore(ai, targets) or 0
  end },
  ofl_heg__hongju = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and target.hp <= 1 and ai.player.hp >= 3 and slashOpportunity(ai, target) and 170 or 0
  end },
  ofl_heg__limu = { materials = "one", score = function(ai, targets, cards)
    if not ai.player:isWounded() then return 0 end
    return (ai.player.hp == 1 and 235 or 125) - materialCost(ai, cards[1]) - 45
  end },
  ofl_heg__qiangwu = { score = function(ai)
    local count = 0
    for _, id in ipairs(ai.player:getHandlyIds()) do
      if Fk:getCardById(id).trueName == "slash" then count = count + 1 end
    end
    return count >= 2 and (62 + 12 * count) or 0
  end },
  ofl_heg__xionghuo = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and slashOpportunity(ai, target) and 82 or 0
  end },
  ofl_heg__ziyuan = { materials = "sum13", score = function(ai, targets, cards)
    local target = targets[1]
    if not ai:isFriend(target) or not target:isWounded() then return 0 end
    local value = target.hp == 1 and 220 or 145
    for _, id in ipairs(cards) do value = value - materialCost(ai, id) / 2 end
    return value
  end },
  ol__xuehen = { materials = "one", score = function(ai, targets, cards)
    if not table.every(targets, function(target) return ai:isEnemy(target) end) then return 0 end
    local value = 0
    for _, target in ipairs(targets) do
      if target.chained then return 0 end
      value = math.max(value, damageValue(ai, target, 1))
    end
    -- A selected ally could receive the fire hit through an existing chain.
    if table.find(ai.room.alive_players, function(p) return p.chained and ai:isFriend(p) end) then return 0 end
    return value + 32 * (#targets - 1) - materialCost(ai, cards[1])
  end },
  qingcheng = { materials = "one", score = function(ai, targets, cards)
    local target = enemyTarget(ai, targets)
    return target and slashOpportunity(ai, target) and (105 - materialCost(ai, cards[1])) or 0
  end },
  quanjin = { materials = "one", score = function(ai, targets, cards)
    if not ai:isFriend(targets[1]) then return 0 end
    local high = 0
    for _, p in ipairs(ai.room.alive_players) do
      high = math.max(high, p:getHandcardNum() + (p == targets[1] and 1 or 0))
    end
    local refill = math.min(5, high - (ai.player:getHandcardNum() - 1))
    return 100 + math.max(0, refill - 1) * 15 - materialCost(ai, cards[1])
  end },
  quhu = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    if not target or ai.player.hp <= 2 or not table.find(ai.room.alive_players, function(p)
      return p ~= target and ai:isEnemy(p) and target:inMyAttackRange(p)
    end) then return 0 end
    return pindianScore(ai, targets, 180, 12, 3)
  end },
  shidu = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    if not target or target:getHandcardNum() <= ai.player:getHandcardNum() then return 0 end
    return pindianScore(ai, targets, 140, 12, 5)
  end },
  ty_heg__daoshu = { score = function(ai, targets, cards, choice)
    local target = enemyTarget(ai, targets)
    return target and choice and 65 + (target.hp <= 2 and 25 or 0) or 0
  end },
  ty_heg__fenglve = { score = function(ai, targets) return pindianScore(ai, targets, 145, 11, 4) end },
  ty_heg__jinghe = { materials = "prefix", limit = 4, score = function(ai, targets)
    return table.every(targets, function(target) return ai:isFriend(target) end) and 85 * #targets or 0
  end },
  ty_heg__mingfa = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and 32 * (ai.player:getHandcardNum() - target:getHandcardNum() - 1) or 0
  end },
  ty_heg__weimeng = { score = function(ai, targets)
    local target = enemyTarget(ai, targets)
    return target and 44 * math.min(ai.player.hp, target:getHandcardNum()) - 30 or 0
  end },
  ty_heg__zhuangrong = { materials = "one", score = function(ai, targets, cards)
    return slashOpportunity(ai) and (116 - materialCost(ai, cards[1])) or 0
  end },
  xiongzhi = { score = function(ai)
    return table.find(ai.room.alive_players, function(target)
      return ai:isEnemy(target) and ai.player:inMyAttackRange(target)
    end) and (ai.player:getHandcardNum() <= 2 and 105 or 48) or 0
  end },
  yanxi = { score = handPressure },
  yongjin = { score = function(ai)
    for _, source in ipairs(ai.room.alive_players) do
      if ai:isEnemy(source) then
        for _, gear in ipairs(source:getEquipCards()) do
          if table.find(ai.room.alive_players, function(target)
            return ai:isFriend(target) and target:hasEmptyEquipSlot(gear.sub_type) and target:canUseTo(gear, target)
          end) then return 155 end
        end
      end
    end
    return 0
  end },
}

for name, profile in pairs(additionalProfiles) do profiles[name] = profile end

return { profiles = profiles, choose = HegemonyActive.choose }
