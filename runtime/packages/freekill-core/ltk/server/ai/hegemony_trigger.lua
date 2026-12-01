-- SPDX-License-Identifier: GPL-3.0-or-later

local Trigger = {}

local function eventData(ai, eventType)
  local logic = ai.room.logic
  local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
  if event and eventType and event.findParent then
    event = event:findParent(eventType, true)
  end
  return event and event.data
end

local function promptPlayer(ai, prompt, field)
  local id = tonumber((prompt:split(":"))[field])
  if not id then return end
  return table.find(ai.room.players, function(player) return player.id == id end)
end

local function enemy(ai, target)
  return target and target ~= ai.player and not target.dead and ai:isEnemy(target)
end

local function friend(ai, target)
  return target and not target.dead and (target == ai.player or ai:isFriend(target))
end

local function betterHand(ai, target)
  return target and not target.dead and target:getHandcardNum() > ai.player:getHandcardNum()
end

local gainInvoke = {
  hs__yiji = true, heg__lvxian = true, ld__jihun = true,
  ld__quanji = true, ol_heg__quanji = true,
  guanyue = true, guizhu = true, hs__xunxun = true, ld__xunxun = true, xunxun = true,
  guixiu = true, quanbian = true,
  ld__guanxing = true, guanxing = true, hs__guanxing = true, wuxin = true,
  ld__qiuan = true, ld__jilis = true, ld__lordsunquan_shelie = true,
  ty_heg__jianliang = true, ty_heg__weicheng = true, ty_heg__youyan = true,
  ofl_heg__dujin = true, ofl_heg__tushe = true, ofl_heg__zhengnan = true, ol__qiluan = true,
  jizhan = true, heg__zhuosheng = true, ty_heg__guowu = true,
  duoshi = true, ld__lordsunquan_duoshi = true,
}
local retaliation = { fankui = true, ld__simazhao__fankui = true, ganglie = true }
local revealAfterCost = {
  beige = true, ex__guicai = true, guidao = true, heg__beiluan = true,
  heg__chengguan = true, heg__jiantong = true, heg__mieyi = true,
  heg__shiren = true, hengjiang = true, hs__fangzhu = true, hs__jieming = true,
  hs__wangxi = true, jilei = true, ld__fudi = true, ld__zhaoxin = true,
  lundao = true, ofl_heg__jianxiong = true, ol_heg__jiushi = true,
  ol_heg__zhuosheng = true, qianhuan = true, ty_heg__wanggui = true, ziliang = true,
}
local damageReveal = {
  m_heg__yicong = true, naxiang = true, os__yangshi = true, ty_heg__zhiwei = false,
  m_heg__shiyong = function(ai, damage)
    return ai.player:getMark("m_heg__yaowu-noclear") == 0 or friend(ai, damage and damage.from)
  end,
  ld__enyuan = function(ai, damage) return enemy(ai, damage and damage.from) end,
}

local function weakPlayPhase(ai)
  local player = ai.player
  for _, id in ipairs(player:getCardIds("h")) do
    local card = Fk:getCardById(id)
    if card.type == Card.TypeEquip or card.trueName == "peach" and player:isWounded() then return false end
    if card.is_damage_card and table.find(ai.room.alive_players, function(target)
      return enemy(ai, target) and player:canUseTo(card, target)
    end) then return false end
  end
  return true
end

local function usefulSlash(ai, target, card)
  if not enemy(ai, target) then return end
  card = card or Fk:cloneCard("slash")
  local score = ai:estimatePublicCardEffect({ card = card, from = ai.player, to = target }, target)
  if score and score > 0 then return score end
end

local function wantsExtraTurn(ai, target)
  return target ~= ai.player and friend(ai, target) and target.faceup and target:getHandcardNum() >= 2
end

local function haoshi(ai)
  if ai.player:getHandcardNum() <= 1 then return true end
  local lowest = math.huge
  local ally
  for _, target in ipairs(ai.room.alive_players) do
    if target ~= ai.player and not target.dead and target:getHandcardNum() <= lowest then
      if target:getHandcardNum() < lowest then lowest, ally = target:getHandcardNum(), nil end
      if friend(ai, target) then ally = target end
    end
  end
  return ally ~= nil
end

local function bestDuelKingdom(ai, offered)
  local scores = {}
  local duel = Fk:cloneCard("duel")
  for _, target in ipairs(ai.room.alive_players) do
    local kingdom = target.kingdom
    if target ~= ai.player and not target.dead and kingdom ~= "unknown" and
        (not offered or table.contains(offered, kingdom)) then
      local score = ai:estimatePublicCardEffect({card = duel, from = ai.player, to = target}, target)
      scores[kingdom] = (scores[kingdom] or 0) + (score or 0)
    end
  end
  local best, value = nil, 0
  for kingdom, score in pairs(scores) do
    if score > value or (best and score == value and kingdom < best) then best, value = kingdom, score end
  end
  return best
end

local function phaseTarget(ai)
  return ai.room:getCurrent()
end

local specializedInvoke = {
  fangquan = function(ai)
    return ai.player:getHandcardNum() > 0 and weakPlayPhase(ai) and
      table.find(ai.room.alive_players, function(target) return wantsExtraTurn(ai, target) end) ~= nil
  end,
  ld__xishe = function(ai)
    local target = phaseTarget(ai)
    return enemy(ai, target) and target.hp < ai.player.hp and usefulSlash(ai, target) ~= nil
  end,
  danlao = function(ai)
    local effect = eventData(ai, GameEvent.CardEffect) or eventData(ai, GameEvent.UseCard)
    local value = ai:estimatePublicCardEffect(effect, ai.player)
    return value ~= nil and value < 30
  end,
  ty_heg__duannian = function(ai)
    return ai.player:getHandcardNum() + 1 < ai.player.maxHp and
      not table.find(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).trueName == "peach" end)
  end,
  re__qianxi = function(ai)
    return table.find(ai.room.alive_players, function(target)
      return enemy(ai, target) and ai.player:distanceTo(target) == 1
    end) ~= nil
  end,
  haoshi = haoshi,
  ld__lordsunquan_haoshi = haoshi,
  heg__huaiyuan = function(ai) return friend(ai, phaseTarget(ai)) end,
  ofl_heg__kuanggu = function() return true end,
  ofl_heg__shanjia = function(ai)
    return table.find(ai.room.alive_players, function(target)
      return target ~= ai.player and friend(ai, target)
    end) ~= nil or ai.player:getHandcardNum() <= 1
  end,
  qingzhong = function(ai) return ai.player:getHandcardNum() <= 1 or not weakPlayPhase(ai) end,
  ld__zhengbi = function(ai) return ai.player:getHandcardNum() > 1 end,
  heg__duanqiu = function(ai) return bestDuelKingdom(ai) ~= nil end,
  lirang = function(ai)
    return table.find(ai.room.alive_players, function(target)
      return target ~= ai.player and friend(ai, target)
    end) ~= nil
  end,
  ofl_heg__tunchu = function(ai)
    return not table.find(ai.player:getCardIds("h"), function(id)
      return Fk:getCardById(id).trueName == "slash"
    end)
  end,
  m_heg__yaowu = function(ai) return ai.player.hp <= 2 end,
  heg__zhaoran = weakPlayPhase,
  heg__ruilve = function(ai) return friend(ai, phaseTarget(ai)) end,
  hs__jushou = function(ai)
    local kingdoms = {}
    for _, target in ipairs(ai.room.alive_players) do
      local kingdom = target.kingdom
      if kingdom and kingdom ~= "unknown" then
        kingdoms[kingdom == "wild" and target.id or kingdom] = true
      end
    end
    local count = 0
    for _ in pairs(kingdoms) do count = count + 1 end
    return count > 1 and (count <= 3 or not ai.player.faceup)
  end,
  ty_heg__yusui = function(ai)
    local use = eventData(ai, GameEvent.UseCard)
    local source = use and use.from
    return enemy(ai, source) == true and ai.player.hp > 2 and
      (source.hp >= ai.player.hp + 1 or source:getHandcardNum() >= 4)
  end,
  hanzhan = function(ai)
    local data = eventData(ai, GameEvent.Pindian)
    if not data then return false end
    local cost = ai.room.current_cost_skill
    if cost and cost.event == fk.PindianResultConfirmed then return true end
    if data.from ~= ai.player then return enemy(ai, data.from) == true end
    return data.tos and #data.tos > 0 and table.every(data.tos, function(target)
      return enemy(ai, target) == true
    end)
  end,
  yicheng = function(ai)
    local effect = eventData(ai, GameEvent.CardEffect) or eventData(ai, GameEvent.UseCard)
    local target = effect and (effect.to or (effect.tos and #effect.tos == 1 and effect.tos[1]))
    if enemy(ai, target) then return true end
    if not friend(ai, target) or not target:isWounded() or target.hp ~= 1 then return false end
    return table.find(target:getCardIds("e"), function(id)
      local card = target:getVirtualEquip(id) or Fk:getCardById(id)
      return card.name == "silver_lion"
    end) ~= nil
  end,
  hs__tieqi = function(ai)
    local effect = eventData(ai, GameEvent.CardEffect) or eventData(ai, GameEvent.UseCard)
    return effect and enemy(ai, effect.to or (effect.tos and effect.tos[1])) == true
  end,
}
specializedInvoke.xuanhuo__hs__tieqi = specializedInvoke.hs__tieqi

local offeredGain = {
  ["#diaodu-invoke"] = true, ["#yishi-invoke"] = true,
  ["#kangkai-self"] = true, ["#ld__congcha-draw"] = true, ["#ld__tongdu-ask"] = true,
  ["#ofl_heg__kangkai-draw"] = true, ["#ol__wanwei1-invoke"] = true,
  ["#ol_heg__zongpei-invoke"] = true, ["#shilus-invoke"] = true,
  ["#ty_heg__chengshang-invoke"] = true, ["#ty_heg__zhukou"] = true,
}

local offeredEnemy = {
  ["#heg__yidu-invoke"] = 3, ["#ld__liangfan-prey"] = 3, ["#m_heg__kuangfu-invoke"] = 3,
  ["#ol_ex__pojun-invoke"] = 3, ["#ty_heg__deshao-invoke"] = 3,
  ["#ol_heg__caiwang-discard"] = 3, ["#ol_heg__caiwang-prey"] = 3,
}

local function aimData(ai)
  return eventData(ai, GameEvent.CardEffect) or eventData(ai, GameEvent.UseCard)
end

local contextualOffer = {
  ["#heg__fangzi-invoke"] = function(ai)
    return ai.player.deputyGeneral == "anjiang" and ai.player:getHandcardNum() < 2
  end,
  ["#heg__luanchang-invoke"] = function(ai)
    local current = phaseTarget(ai)
    if not enemy(ai, current) then return false end
    local benefit = 0
    for _, target in ipairs(ai.room.alive_players) do
      if not target.dead and target ~= current then
        benefit = benefit - ai:getFactionAttitude(target) * (target.hp <= 1 and 3 or 1)
      end
    end
    return benefit > 1 and current:getHandcardNum() >= 2
  end,
  ["#ld__juejue-invoke"] = function(ai)
    local excess = ai.player:getHandcardNum() - ai.player.hp
    return ai.player.hp > 2 and excess >= 2 and table.find(ai.room.alive_players, function(target)
      return enemy(ai, target) and target.hp < excess
    end) ~= nil
  end,
  ["#ld__juejue-damage"] = function(ai, prompt)
    local n = tonumber((prompt:split(":"))[4]) or 0
    local benefit = 0
    for _, target in ipairs(ai.room.alive_players) do
      if target ~= ai.player and not target.dead and target.hp < n then
        benefit = benefit - ai:getFactionAttitude(target) * (target.hp <= 1 and 3 or 1)
      end
    end
    return benefit > 0
  end,
  ["#liyu-invoke"] = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and ai.player.hp >= 3 and target:getHandcardNum() == 0 and
      #target:getCardIds("e") > 0 and
      #table.filter(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).trueName == "slash" end) >= 2
  end,
  ["#ol_heg__chenggong-invoke"] = function(ai, prompt)
    local actor = promptPlayer(ai, prompt, 2)
    local use = eventData(ai, GameEvent.UseCard)
    return friend(ai, actor) and use and table.find(use.tos or {}, function(target) return enemy(ai, target) end) ~= nil
  end,
  ["#zhaoran-invoke"] = function(ai)
    return ai.player:getHandcardNum() >= 3 and not weakPlayPhase(ai)
  end,
  ["#kangkai-invoke"] = function(ai, prompt)
    return friend(ai, promptPlayer(ai, prompt, 3))
  end,
  ["#m_ex__fenji-invoke"] = function(ai, prompt)
    return ai.player.hp > 2 and friend(ai, promptPlayer(ai, prompt, 3))
  end,
  ["#ld__lianpian-invoke"] = function(ai)
    return ai.player:getHandcardNum() + 1 < ai.player.maxHp
  end,
  ["#nos_heg__shenzhi-invoke"] = function(ai)
    return ai.player:isWounded() and ai.player:getHandcardNum() >= ai.player.hp and weakPlayPhase(ai)
  end,
  ["#ol__huishi-invoke"] = function(_, prompt)
    return (tonumber((prompt:split(":"))[4]) or 0) >= 5
  end,
  ["#hengzheng-invoke"] = function(ai)
    local useful = 0
    for _, target in ipairs(ai.room.alive_players) do
      if enemy(ai, target) and not target:isAllNude() then useful = useful + 1 end
    end
    return useful >= 2
  end,
  ["#jianchu-invoke"] = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 2)
    return enemy(ai, target) and #target:getCardIds("e") > 0
  end,
  ["#kuangfu-invoke"] = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and (target:getHandcardNum() == 0 or ai.player:getHandcardNum() <= 1)
  end,
  ["#ld__buyi-ask"] = function(ai, prompt)
    return friend(ai, promptPlayer(ai, prompt, 2)) and enemy(ai, promptPlayer(ai, prompt, 3))
  end,
  ["#ld__fengshih-invoke"] = function(ai)
    local data = aimData(ai)
    return data and friend(ai, data.from) and enemy(ai, data.to or (data.tos and data.tos[1]))
  end,
  ["#lieren-invoke"] = function(ai, prompt)
    return enemy(ai, promptPlayer(ai, prompt, 3)) and table.find(ai.player:getCardIds("h"), function(id)
      return Fk:getCardById(id).number >= 10
    end) ~= nil
  end,
  ["#m_heg__zhuhai-invoke"] = function(ai, prompt)
    return usefulSlash(ai, promptPlayer(ai, prompt, 3)) ~= nil
  end,
  ["#ty_heg__qiao-invoke"] = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and (ai.player:isNude() or target:getHandcardNum() <= 2)
  end,
  ["#ty_heg__shejian-invoke"] = function(ai, prompt)
    return enemy(ai, promptPlayer(ai, prompt, 3)) and ai.player:getHandcardNum() <= 1 and weakPlayPhase(ai)
  end,
  ["#ty_heg__zhente-invoke"] = function(ai, prompt)
    return enemy(ai, promptPlayer(ai, prompt, 2))
  end,
  ["#ty_heg__xibing-invoke"] = function(ai, prompt)
    local target = promptPlayer(ai, prompt, 3)
    return enemy(ai, target) and target:getHandcardNum() + 1 == math.min(target.hp, 5)
  end,
  ["#ld__tongling-invoke"] = function(ai, prompt)
    return usefulSlash(ai, promptPlayer(ai, prompt, 3)) ~= nil
  end,
  ["#ld__qiance-ask"] = function(ai)
    local use = aimData(ai)
    return use and use.card and use.card.is_damage_card and table.find(use.tos or {}, function(target)
      return enemy(ai, target)
    end) ~= nil
  end,
  ["#ol_heg__shantong-invoke"] = function(ai)
    return table.find(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).is_damage_card end) ~= nil
  end,
  ["#wangliec-invoke"] = function(ai)
    local use = aimData(ai)
    return use and use.card and use.card.is_damage_card and weakPlayPhase(ai) and
      table.find(use.tos or {}, function(target) return enemy(ai, target) and target.hp <= 2 end) ~= nil
  end,
}

function Trigger.invoke(ai, name, prompt)
  prompt = type(prompt) == "string" and prompt or ""
  local key = prompt:split(":")[1]
  local costSkill = ai.room.current_cost_skill
  local main = costSkill and (costSkill.main_skill or costSkill)
  if prompt == "" and costSkill and costSkill.name == name and ai.player:isFakeSkill(costSkill) then
    if revealAfterCost[main.name] then return true end
    local reveal = damageReveal[main.name]
    if costSkill.event == fk.Damaged and reveal ~= nil then
      if type(reveal) == "function" then return reveal(ai, eventData(ai, GameEvent.Damage)) == true end
      return reveal
    end
  end
  if main and costSkill.name == name then name = main.name end
  if offeredGain[key] then return true end
  if offeredEnemy[key] then return enemy(ai, promptPlayer(ai, prompt, offeredEnemy[key])) == true end
  if contextualOffer[key] then return contextualOffer[key](ai, prompt) == true end
  if name == "ty_heg__gongxiu" and key:startsWith("#ty_heg__gongxiu_") then
    local mark = ai.player:getMark("ty_heg__gongxiu")
    local count = 0
    for _, target in ipairs(ai.room.alive_players) do
      if not target.dead and (mark ~= 1 and friend(ai, target) or mark == 1 and enemy(ai, target) and not target:isNude()) then
        count = count + 1
      end
    end
    return count >= 2
  end
  if gainInvoke[name] then return true end
  if specializedInvoke[name] then return specializedInvoke[name](ai) == true end
  if name == "tiandu" then
    local judge = eventData(ai, GameEvent.Judge)
    return judge and judge.who == ai.player and judge.card and
      ai.room:getCardArea(judge.card) == Card.Processing or false
  end
  if retaliation[name] or name == "hs__ganglie" or name == "ld__zhiyu" then
    local damage = eventData(ai, GameEvent.Damage)
    local source = damage and damage.from
    if name == "ld__zhiyu" then
      return ai.player:getHandcardNum() <= 1 or enemy(ai, source) == true
    end
    return enemy(ai, source) == true
  end
  if name == "fenming" then
    local benefit = ai.player:isNude() and 0 or -1
    for _, target in ipairs(ai.room:getOtherPlayers(ai.player, false)) do
      if target.chained and not target:isNude() then
        benefit = benefit - ai:getFactionAttitude(target)
      end
    end
    return benefit > 0
  end
  if key == "#heg__beiluan-invoke" or key == "#lundao-invoke" then
    return enemy(ai, promptPlayer(ai, prompt, 3)) == true
  end
  if key == "#hs__wangxi-invoke" or key == "#ol_heg__zhuosheng-invoke" then
    return friend(ai, promptPlayer(ai, prompt, 3)) == true
  end
  if key == "#heg__chengguan-invoke" then
    return betterHand(ai, promptPlayer(ai, prompt, 2)) == true
  end
  if key == "#m_heg__jiancai-invoke" then
    return friend(ai, promptPlayer(ai, prompt, 3)) == true
  end
  if key == "#heg__gongzhi-invoke" then return true end
  if key == "#yimie-invoke" then
    local target = promptPlayer(ai, prompt, 3)
    local damage = eventData(ai, GameEvent.Damage)
    return enemy(ai, target) == true and damage ~= nil and ai.player.hp > 2 and
      (target.shield or 0) == 0 and target:getHandcardNum() <= 1 and damage.damage < target.hp
  end
  if key == "#ld__zhiman-invoke" then
    local target = promptPlayer(ai, prompt, 3)
    if friend(ai, target) then return true end
    if not enemy(ai, target) then return false end
    local damage = eventData(ai, GameEvent.Damage)
    if not damage or damage.damage ~= 1 or target.hp <= 1 then return false end
    local _, value = ai:chooseBoardCard(target, "e", true)
    return value ~= nil and value >= 120
  end
  if key == "#ty_heg__anyong-invoke" then
    local target = promptPlayer(ai, prompt, 3)
    local damage = eventData(ai, GameEvent.Damage)
    if not enemy(ai, target) or not damage or ai.player.hp <= 1 then return false end
    local hp = target.hp + (target.shield or 0)
    return damage.damage < hp and damage.damage * 2 >= hp
  end
  if key == "#heg__jianzhi-invoke" then
    local damage = eventData(ai, GameEvent.Damage)
    return damage and enemy(ai, damage.to) == true and ai.player:getHandcardNum() <= 2 and
      not table.find(ai.player:getCardIds("h"), function(id) return Fk:getCardById(id).trueName == "peach" end)
  end
  if key == "#ol_heg__jiushi-invoke" then
    return friend(ai, promptPlayer(ai, prompt, 3)) == true
  end
  if key == "#ol_heg__zhuosheng-draw" or
      key == "#ty_heg__wanggui_draw-invoke" then return true end
  if key == "#ld__zhaoxin-ask" then
    return table.find(ai.room:getOtherPlayers(ai.player, false), function(target)
      return enemy(ai, target) and target:getHandcardNum() == ai.player:getHandcardNum()
    end) ~= nil and ai.player:getHandcardNum() <= 2 and
      not table.find(ai.player:getCardIds("h"), function(id)
        return Fk:getCardById(id).trueName == "peach"
      end)
  end
  if key == "#heg__mieyi-invoke" then
    local card = Fk:cloneCard("befriend_attacking")
    local damageCards = table.filter(ai.player:getCardIds("h"), function(id)
      return Fk:getCardById(id).is_damage_card
    end)
    card:addSubcards(damageCards)
    return #damageCards <= 1 and table.find(ai.room:getOtherPlayers(ai.player, false), function(target)
      return ai.player:canUseTo(card, target)
    end) ~= nil
  end
end

function Trigger.hasProfile(name)
  return Trigger.hasInvokeProfile(name) or revealAfterCost[name] == true or damageReveal[name] ~= nil or
    name == "liuli" or name == "hs__tianxiang" or name == "#fenghuotu" or name == "hs__jianxiong" or name == "ld__enyuan" or name == "ty_heg__zhuihuan"
end

function Trigger.hasInvokeProfile(name)
  return gainInvoke[name] == true or specializedInvoke[name] ~= nil or retaliation[name] == true or
    name == "fenming" or name == "hs__ganglie" or name == "ld__zhiyu" or name == "tiandu"
end

-- Value a known resource in the context of the owner's remaining defence.
local function resourceCost(ai, card)
  if ai.room:getCardArea(card) == Card.PlayerEquip then
    return require("ltk.server.ai.equipment").replacementCost(ai, card)
  end
  local value = math.max(15, 18 * ai:getCardValue(card, "keep_value"))
  if card.trueName == "peach" or card.trueName == "analeptic" then
    if ai.player.hp <= 2 then value = value + 100 end
  elseif card.trueName == "jink" and ai.player.hp <= 2 then
    local count = 0
    for _, id in ipairs(ai.player:getCardIds("h")) do
      if Fk:getCardById(id).trueName == "jink" then count = count + 1 end
    end
    if count <= 1 then value = value + 65 end
  end
  return value
end

-- A redirect deals one new point of normal damage, while losing HP bypasses
-- shield and damage triggers. The damage branch also grants compensation.
local function tianxiangChoice(ai, target, choices, material)
  if not target or target == ai.player or target.dead then return end
  local hostile = enemy(ai, target)
  if not hostile and not friend(ai, target) then return end
  local attitude = ai:getFactionAttitude(target)
  local best, value
  for _, choice in ipairs(choices) do
    local score, survives
    if choice == "hs__tianxiang_loseHp" then
      score = ai:getBenefitOfEvents(function(logic)
        logic:loseHp(target, 1, "hs__tianxiang", ai.player)
        survives = logic:getProjectedProperty(target, "hp") > 0
        local compensation = material and math.max(15, 18 * ai:getCardValue(material, "keep_value")) or 65
        logic.benefit = logic.benefit + (survives and compensation or -85) * attitude
      end)
    elseif choice == "hs__tianxiang_damage" then
      score = ai:getBenefitOfEvents(function(logic)
        local damage = eventData(ai, GameEvent.Damage)
        logic:damage{from = damage and damage.from, to = target, damage = 1,
          damageType = fk.NormalDamage, skillName = "hs__tianxiang"}
        local hp = logic:getProjectedProperty(target, "hp")
        survives = hp > 0
        if survives then
          logic.benefit = logic.benefit + 55 * math.max(0, math.min(5, target.maxHp - hp)) * attitude
        else
          logic.benefit = logic.benefit - 85 * attitude
        end
      end)
      -- Spending the damage branch against a hostile shield is usually inefficient.
      if hostile and (target.shield or 0) > 0 then score = score - 25 end
    end
    -- Preserve the shield-bypassing option for later when both branches are equivalent.
    if score and (hostile or survives) and (not value or score > value or
        score == value and choice == "hs__tianxiang_damage") then best, value = choice, score end
  end
  return best, value
end

local function jiemingValue(ai, target)
  if not friend(ai, target) then return 0 end
  local gain = math.min(target.maxHp, 5) - target:getHandcardNum()
  if gain <= 0 then return 0 end
  return gain * 10 + (target.hp <= 2 and 3 or 0) + (target:getHandcardNum() == 0 and 2 or 0) + (target == ai.player and 0.1 or 0)
end

local function worthTakingDamageCard(ai, card)
  return card and (card.trueName == "peach" or card.trueName == "analeptic" or
    ai:getCardValue(card, "keep_value") >= 4)
end

local function triggerOrder(ai, choices)
  local damage = eventData(ai, GameEvent.Damage)
  local judge = eventData(ai, GameEvent.Judge)
  local function inProcessing(card)
    return card and ai.room:getCardArea(card) == Card.Processing
  end
  local best, bestScore
  for _, offered in ipairs(choices) do
    if type(offered) ~= "string" then return end
    local name = offered:match("^#skill_muti_trigger:::(.+):%d+$") or offered
    local skill = Fk.skills[name]
    local skeleton = skill and skill:getSkeleton()
    local id = skeleton and skeleton.name
    local score = 0
    if skill and skill.event == fk.Damaged and damage and damage.to == ai.player then
      if (id == "hs__jianxiong" or id == "ofl_heg__jianxiong") and
          inProcessing(damage.card) and worthTakingDamageCard(ai, damage.card) then
        score = 90
      elseif id == "hs__jieming" then
        local ownGain = jiemingValue(ai, ai.player)
        local bestGain = ownGain
        for _, target in ipairs(ai.room.alive_players) do
          bestGain = math.max(bestGain, jiemingValue(ai, target))
        end
        -- Refill before acquiring other cards when the owner is the best recipient.
        if ownGain > 0 and ownGain >= bestGain then
          score = 100
        elseif bestGain >= 20 then
          score = 60 + bestGain / 10
        end
      elseif id == "hs__yiji" then
        score = 40
      elseif id == "ld__quanji" or id == "ol_heg__quanji" then
        score = 20
      end
    elseif skill and (skill.event == fk.DamageInflicted or skill.event == fk.DetermineDamageInflicted) and
        damage and damage.to == ai.player and damage.damage > 0 and not damage.prevented then
      if skill.event == fk.DamageInflicted and id == "ld__qiuan" and damage.card and
          table.find(Card:getIdList(damage.card), inProcessing) then
        score = 90
      elseif skill.event == fk.DetermineDamageInflicted then
        if id == "m_heg__jiancai" and damage.damage >= ai.player.hp + (ai.player.shield or 0) then score = 80 end
        if id == "hs__tianxiang" then score = 30 end
      end
    elseif skill and skill.event == fk.FinishJudge and judge and
        judge.who == ai.player and inProcessing(judge.card) then
      if id == "tiandu" then score = worthTakingDamageCard(ai, judge.card) and 80 or 40 end
      if id == "tuntian" and judge.reason == "tuntian" then score = 60 end
    end
    if bestScore == nil or score > bestScore then best, bestScore = offered, score end
  end
  return best
end

function Trigger.choice(ai, name, choices, prompt)
  if name == "heg_rule" and (prompt == "#HegRevealGenerals" or prompt == "#HegPrepareConvertLord") and
      ai.player:getMark("ld__yigui_show") == 0 then
    for _, choice in ipairs(choices) do
      local generalName = choice:match("^revealMain:::(.+)$") or choice:match("^revealDeputy:::(.+)$")
      local general = generalName and Fk.generals[generalName]
      if general and table.contains(general:getSkillNameList(), "ld__yigui") then return choice end
    end
  end
  if name == "trigger" and prompt == "#choose-trigger" then return triggerOrder(ai, choices) end
  if name == "hs__tianxiang" and type(prompt) == "string" then
    local effect = eventData(ai, GameEvent.SkillEffect)
    local cost = effect and effect.who == ai.player and effect.skill and
      effect.skill:getSkeleton().name == name and effect.skill_data and effect.skill_data.cost_data
    local id = cost and cost.cards and cost.cards[1]
    return tianxiangChoice(ai, promptPlayer(ai, prompt, 3), choices, id and Fk:getCardById(id))
  end
  if name == "ld__midao" and type(prompt) == "string" then
    local target = promptPlayer(ai, prompt, 3)
    local data = eventData(ai, GameEvent.Damage)
    if enemy(ai, target) and data and data.damage < target.hp + (target.shield or 0) and
        data.damage + 1 >= target.hp + (target.shield or 0) and table.contains(choices, "ld__midao_damage") then
      return "ld__midao_damage"
    end
    if table.contains(choices, "draw2") then return "draw2" end
  end
  if name == "jizhan" and type(prompt) == "string" then
    local rank = tonumber((prompt:split(":"))[4])
    if rank then
      local choice = rank <= 7 and "jizhan_more" or "jizhan_less"
      if table.contains(choices, choice) then return choice end
    end
  end
  if name == "heg__duanqiu" then return bestDuelKingdom(ai, choices) end
  if name == "ld__zhengbi" then
    if table.contains(choices, "zhengbi_useCard") then return "zhengbi_useCard" end
    return table.find(choices, function(choice)
      return type(choice) == "string" and choice:startsWith("zhengbi_nobasic-back:")
    end)
  end
  if (name == "hs__yinghun" or name == "heg_sunce__yinghun") and type(prompt) == "string" then
    local effect = eventData(ai, GameEvent.SkillEffect)
    local targets = effect and effect.skill_data and effect.skill_data.tos
    local target = (targets and targets[1]) or promptPlayer(ai, prompt, 3)
    local prefix = friend(ai, target) and "#hs__yinghun-draw" or "#hs__yinghun-discard"
    if target then
      return table.find(choices, function(choice) return type(choice) == "string" and choice:startsWith(prefix) end)
    end
  end
  if name == "ty_heg__yusui" then
    return table.find(choices, function(choice)
      if type(choice) ~= "string" or not choice:startsWith("ty_heg__yusui_loseHp::") then return false end
      local target = promptPlayer(ai, choice, 3)
      return enemy(ai, target) and target.hp >= ai.player.hp + 2
    end)
  end
  if name == "ty_heg__gongxiu" and prompt == "#ty_heg__gongxiu-choice" then
    return table.find(choices, function(choice)
      return type(choice) == "string" and choice:startsWith("ty_heg__gongxiu_draw")
    end)
  end
  if (name == "ld__zhiman" or name == "ld__xishe") and table.contains(choices, "Cancel") then
    return "Cancel"
  end
  if name == "do_command" and table.contains(choices, "Cancel") then
    local H = require "packages.hegemony.util"
    local data = eventData(ai, H.GameEvent.Command)
    if not data or not friend(ai, data.from) then return "Cancel" end
    local command = choices[1]
    local victim = (data.command_data or {}).tos
    if command == "command1" and victim and enemy(ai, victim[1]) then return command end
    if command == "command2" or command == "command3" and ai.player.hp > 2 or
        command == "command5" and not ai.player.faceup then return command end
    return "Cancel"
  end
  if name == "ofl_heg__jianxiong" or prompt == "#hs__jianxiong" then
    local damage = eventData(ai, GameEvent.Damage)
    local card = damage and damage.card
    if worthTakingDamageCard(ai, card) then
      local obtain = table.find(choices, function(choice)
        return choice == "hs__jianxiong-obtain" or
          (type(choice) == "string" and choice:startsWith("ofl_heg__jianxiong_prey:::"))
      end)
      if obtain then return obtain end
    end
    if table.contains(choices, "draw1") then return "draw1" end
  end
  if name == "jilei" and type(prompt) == "string" and prompt:startsWith("#jilei-invoke:") then
    local choice = enemy(ai, promptPlayer(ai, prompt, 3)) and "basic" or "Cancel"
    if table.contains(choices, choice) then return choice end
  end
  if name == "ty_heg__zhuihuan" then
    return table.find(choices, function(choice)
      return type(choice) == "string" and choice:startsWith("zhuihuan-damage::")
    end)
  end
end

local function selectCards(ai, count, allows)
  local cards = ai:getEnabledCards()
  ai:sortCards(cards, "keep_value")
  local selected = 0
  for _, id in ipairs(cards) do
    if (not allows or allows(Fk:getCardById(id))) and table.contains(ai:getEnabledCards(), id) then
      ai:selectCard(id, true)
      selected = selected + 1
      if selected == count then return ai:doOKButton() end
    end
  end
  return ""
end

local function selectTarget(ai, score, maximum)
  local selectedCount = 0
  repeat
    local best, value
    for _, target in ipairs(ai:getEnabledTargets()) do
      local v = score(target)
      if v and v > 0 and (not best or v > value or (v == value and target.id < best.id)) then
        best, value = target, v
      end
    end
    if not best then break end
    ai:selectTarget(best, true)
    selectedCount = selectedCount + 1
  until selectedCount >= (maximum or 1)
  if selectedCount == 0 then return "" end
  return ai:doOKButton()
end

local function pickUsefulOnUse(ai, target)
  local use = eventData(ai, GameEvent.UseCard)
  if use and use.card then return usefulSlash(ai, target, use.card) end
end

local function pickToggleOnUse(ai, target)
  local use = eventData(ai, GameEvent.UseCard)
  if not use or not use.card then return end
  local score = ai:estimatePublicCardEffect({card = use.card, from = use.from, to = target}, target)
  if score and use.tos and table.contains(use.tos, target) then return -score end
  return score
end

local function pickEnemyByHand(ai, target)
  if enemy(ai, target) then return target:getHandcardNum() end
end

local function pickShensuBeforeJudge(ai, target)
  if #ai.player:getCardIds("j") > 0 or target.hp <= 1 and target:getHandcardNum() == 0 then
    return usefulSlash(ai, target)
  end
end

local function pickShensuBeforePlay(ai, target)
  if weakPlayPhase(ai) then return usefulSlash(ai, target) end
end

local function pickCommandDamage(ai, target)
  if enemy(ai, target) then return 6 - math.min(target.hp, 5) end
end

local function chooseJoint(ai, score, allow)
  local cards = ai:getEnabledCards()
  ai:sortCards(cards, "keep_value")
  for _, id in ipairs(cards) do
    local card = Fk:getCardById(id)
    if not allow or allow(card) then
      ai:selectCard(id, true)
      local reply = selectTarget(ai, function(target) return score(target, card) end)
      if reply ~= "" then return reply end
      ai:unSelectAll()
    end
  end
  return ""
end

-- Use the live Slash and the legal candidates supplied by the request handler.
local function liuli(ai)
  local use = eventData(ai, GameEvent.UseCard)
  if not use or not use.from or not use.card or use.card.trueName ~= "slash" then return "" end
  local own = ai:estimatePublicCardEffect(use, ai.player)
  if not own or own >= 0 then return "" end
  local damage = 1 + (use.additionalDamage or 0)
  local lethal = damage >= ai.player.hp + (ai.player.shield or 0)
  local canRespond = not table.contains(use.disresponsiveList or Util.DummyTable, ai.player)
  local jink
  if canRespond then
    for _, id in ipairs(ai.player:getCardIds("h")) do
      local card = Fk:getCardById(id)
      if card.trueName == "jink" and not ai.player:prohibitResponse(card) then
        jink = math.min(jink or math.huge, resourceCost(ai, card))
      end
    end
  end
  local prevented = jink and math.min(-own, jink) or -own + (lethal and 200 or 0)
  local bestCard, bestTarget, bestScore
  for _, id in ipairs(ai:getEnabledCards()) do
    local card = Fk:getCardById(id)
    local cost = resourceCost(ai, card)
    ai:selectCard(id, true)
    for _, target in ipairs(ai:getEnabledTargets()) do
      if target ~= ai.player and target ~= use.from and not target.dead and
          not table.contains(use.tos or Util.DummyTable, target) then
        local hostile = enemy(ai, target)
        local emergency = not jink and lethal and friend(ai, target) and
          target.hp + (target.shield or 0) > damage
        if hostile or emergency then
          local value = ai:estimatePublicCardEffect(use, target)
          if value then
            -- A nonempty hostile hand may contain a response. Never inspect it.
            if hostile and value > 0 and target:getHandcardNum() > 0 and
                not table.contains(use.disresponsiveList or Util.DummyTable, target) then
              value = value * 0.55
            end
            local score = prevented + value - cost - 35
            if score > 0 and (not bestScore or score > bestScore or
                score == bestScore and (id < bestCard or id == bestCard and target.id < bestTarget.id)) then
              bestCard, bestTarget, bestScore = id, target, score
            end
          end
        end
      end
    end
    ai:selectCard(id, false)
  end
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

local function tianxiang(ai)
  local damage = eventData(ai, GameEvent.Damage)
  if not damage or damage.damage < 1 or damage.prevented then return "" end
  local lethal = ai.player.hp + (ai.player.shield or 0) <= damage.damage
  local choices = {}
  if ai.player:getMark("hs__tianxiang_loseHp-turn") == 0 then choices[#choices + 1] = "hs__tianxiang_loseHp" end
  if damage.from and not damage.from.dead and ai.player:getMark("hs__tianxiang_damage-turn") == 0 then
    choices[#choices + 1] = "hs__tianxiang_damage"
  end
  local bestCard, bestTarget, bestScore
  local shield = math.min(ai.player.shield or 0, damage.damage)
  local prevented = 180 * shield + 200 * (damage.damage - shield) + (lethal and 200 or 0)
  for _, id in ipairs(ai:getEnabledCards()) do
    local card = Fk:getCardById(id)
    local cost = resourceCost(ai, card)
    if lethal or card.trueName ~= "peach" and card.trueName ~= "analeptic" then
      ai:selectCard(id, true)
      for _, target in ipairs(ai:getEnabledTargets()) do
        local choice, value
        -- An ally can absorb damage in an emergency if the predicted branch keeps them alive.
        if enemy(ai, target) or (lethal and friend(ai, target) and target.hp > 1) then
          choice, value = tianxiangChoice(ai, target, choices, card)
        end
        if choice then
          local score = prevented + value - cost - 35
          if score > 0 and (not bestScore or score > bestScore or
              score == bestScore and (id < bestCard or id == bestCard and target.id < bestTarget.id)) then
            bestCard, bestTarget, bestScore = id, target, score
          end
        end
      end
      ai:selectCard(id, false)
    end
  end
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

local function giveYiji(ai, extra)
  if type(extra.expand_pile) ~= "table" then return "" end
  local bestCard, bestTarget, bestScore
  local cards = ai:getEnabledCards()
  table.sort(cards)
  local rescue, defence = 0, 0
  local known = table.simpleClone(ai.player:getCardIds("h"))
  for _, id in ipairs(extra.expand_pile) do
    if not table.contains(known, id) then known[#known + 1] = id end
  end
  for _, id in ipairs(known) do
    local card = Fk:getCardById(id)
    if card.trueName == "peach" or card.trueName == "analeptic" then rescue = rescue + 1 end
    if card.trueName == "jink" then defence = defence + 1 end
  end
  for _, id in ipairs(cards) do
    if table.contains(extra.expand_pile, id) then
      local card = Fk:getCardById(id)
      ai:selectCard(id, true)
      for _, target in ipairs(ai:getEnabledTargets()) do
        if target ~= ai.player and friend(ai, target) then
          local hand = target:getHandcardNum()
          local score
          if card.trueName == "peach" then
            if target.hp <= 2 and (target.hp < ai.player.hp or rescue > 1) then
              score = 10 - target.hp
            end
          elseif card.trueName == "jink" then
            if (ai.player.hp > 2 or defence > 1) and target.hp <= 2 and hand == 0 then
              score = 6 - target.hp
            end
          elseif card.trueName ~= "analeptic" and hand + 1 < ai.player:getHandcardNum() then
            score = 2
          end
          if score and (not bestScore or score > bestScore or
              (score == bestScore and id == bestCard and target.id < bestTarget.id)) then
            bestCard, bestTarget, bestScore = id, target, score
          end
        end
      end
      ai:selectCard(id, false)
    end
  end
  -- Cancelling the request gives the remaining cards to the skill owner.
  if not bestCard then return "" end
  ai:selectCard(bestCard, true)
  ai:selectTarget(bestTarget, true)
  return ai:doOKButton()
end

-- For these reasons the engine's "good" branch has a known beneficiary.
-- Read the effective runtime patterns to respect changes made at StartJudge.
local judgeBenefit = {
  indulgence = -1, supply_shortage = -1, lightning = -1, leiji = -1,
  eight_diagram_skill = 1, luoshen = 1, hs__luoshen = 1, tuntian = 1, ld__tuntian = 1,
}

local function judgeOutcome(judge, card)
  local outcome, matched = 0, false
  for pattern, results in pairs(judge.pattern) do
    if pattern ~= "else" and card:matchPattern(pattern) then
      matched = true
      if table.contains(results, "good") then outcome = 1 end
    end
  end
  if not matched and table.contains(judge.pattern["else"] or {}, "good") then outcome = 1 end
  return outcome
end

local function judgeValue(ai, judge, card)
  local reason = judge.reason
  local direction = judgeBenefit[reason]
  if direction then
    return ai:getFactionAttitude(judge.who) * direction * judgeOutcome(judge, card)
  end
  if reason == "beige" or reason == "ganglie" or reason == "hs__ganglie" then
    local damage = eventData(ai, GameEvent.Damage)
    local source = damage and damage.from
    local attitude = source and not source.dead and ai:getFactionAttitude(source) or 0
    if reason == "ganglie" then return -attitude * judgeOutcome(judge, card) end
    if reason == "hs__ganglie" then
      if card.color == Card.Red then return -attitude * (source and source.hp <= 1 and 3 or 2) end
      if card.color == Card.Black and source and not source:isNude() then return -attitude end
      return 0
    end
    local recipient = ai:getFactionAttitude(judge.who)
    if card.suit == Card.Heart and judge.who:isWounded() then
      return recipient * (judge.who.hp <= 2 and 3 or 2)
    end
    if card.suit == Card.Diamond then return recipient * 2 end
    if card.suit == Card.Club then return -attitude * 2 end
    if card.suit == Card.Spade then return source and source.faceup == false and attitude * 2 or -attitude * 2 end
    return 0
  end
  if reason == "tieqi" then
    local effect = eventData(ai, GameEvent.CardEffect)
    return effect and effect.to and -ai:getFactionAttitude(effect.to) * judgeOutcome(judge, card)
  end
end

local function retrial(ai, exchange)
  local judge = eventData(ai, GameEvent.Judge)
  if not judge or not judge.card or not judge.who or type(judge.pattern) ~= "table" or
      next(judge.results or {}) then return "" end
  local current = judgeValue(ai, judge, judge.card)
  if not current then return "" end
  local impact = 135
  if judge.reason == "lightning" then impact = 450
  elseif judge.reason == "indulgence" then impact = 90 + 25 * math.min(6, judge.who:getHandcardNum())
  elseif judge.reason == "supply_shortage" then impact = 110
  end
  local credit = exchange and math.max(0, 18 * ai:getCardValue(judge.card, "keep_value")) or 0
  local best, bestScore
  for _, id in ipairs(ai:getEnabledCards()) do
    local original = Fk:getCardById(id, true)
    local card = original
    if card.suit == Card.Spade and judge.who:hasShownSkill("hongyan") then
      card = Fk:cloneCard(card.name, Card.Heart, card.number)
    end
    local gain = judgeValue(ai, judge, card) - current
    local score = gain * impact - resourceCost(ai, original) + credit
    if gain >= 0.65 and score > 0 and (not bestScore or score > bestScore or
        score == bestScore and id < best) then best, bestScore = id, score end
  end
  if not best then return "" end
  ai:selectCard(best, true)
  return ai:doOKButton()
end

local targetScores = {
  ["#ld__zhengbi_choose"] = function(ai, target)
    return 2 - ai:getFactionAttitude(target)
  end,
  ["#qingzhong-choose"] = function(ai, target)
    if friend(ai, target) then return 3 - math.min(target.hp, 2) end
  end,
  ["#ld__wenji-choose"] = function(ai, target)
    if enemy(ai, target) then return 2 end
    if friend(ai, target) and target ~= ai.player and target:getHandcardNum() > 2 then return 1 end
  end,
  ["#heg__zhefu-choose"] = function(ai, target)
    if enemy(ai, target) then return target:getHandcardNum() end
  end,
  ["#duanbing-choose"] = pickUsefulOnUse,
  ["#hs__wushuang-choose"] = pickUsefulOnUse,
  ["#ofl_heg__kuanggu-choose"] = pickUsefulOnUse,
  ["#heg__xunjim-choose"] = pickUsefulOnUse,
  ["#ol_heg__zhuosheng-choose"] = pickToggleOnUse,
  ["#hs__shensu1-choose"] = pickShensuBeforeJudge,
  ["#m_heg__shensu1-choose"] = pickShensuBeforeJudge,
  ["#m_heg__shensu2-choose"] = pickShensuBeforePlay,
  ["#command1-damage"] = pickCommandDamage,
  ["#ty_heg__guowu-choose"] = pickUsefulOnUse,
  ["#hs__shensu3-choose"] = function(ai, target)
    if ai.player.hp > 2 and ai.player:getHandcardNum() >= ai.player.hp + 2 and target.hp <= 1 then
      return usefulSlash(ai, target)
    end
  end,
  ["#jianan__qiaobian-choose"] = pickEnemyByHand,
  ["#qiaobian-choose"] = pickEnemyByHand,
  ["#re__qianxi-choose"] = function(ai, target)
    if enemy(ai, target) then return target:getHandcardNum() + 1 end
  end,
  ["#heg__chengguan-choose"] = function(ai, target)
    if betterHand(ai, target) and enemy(ai, target) then
      return target:getHandcardNum() - ai.player:getHandcardNum()
    end
  end,
  ["#hs__fangzhu-choose"] = function(ai, target)
    if friend(ai, target) and target.faceup == false then return 10 end
    if enemy(ai, target) and target.faceup and ai.player:getLostHp() <= 2 then
      return 3 - ai.player:getLostHp()
    end
  end,
  ["#jieming-choose"] = jiemingValue,
  ["#ld__zhaoxin-choose"] = function(ai, target)
    if enemy(ai, target) then return target:getHandcardNum() + 1 end
  end,
  ["#ld__fudi-choose"] = function(ai, target)
    if enemy(ai, target) then return 10 - math.min(target.hp, 9) end
  end,
  ["#ty_heg__wanggui_damage-choose"] = function(ai, target)
    if enemy(ai, target) then return 10 - math.min(target.hp, 9) end
  end,
  ["#heg__jiantong-choose"] = function(ai, target)
    if enemy(ai, target) and #ai.player:getCardIds("e") > 0 then return target:getHandcardNum() end
  end,
  ["#ty_heg__zhuihuan-choose"] = function(ai, target)
    if friend(ai, target) then return 5 - math.min(target.hp, 4) end
  end,
  ["#os__zhenxi-ask"] = function(ai, target, prompt)
    local source = promptPlayer(ai, prompt, 2)
    if not source then return end
    local value
    for _, id in ipairs(source:getCardIds("ej")) do
      if source:canMoveCardInBoardTo(target, id) then
        local score = ai:scoreBoardMove(source, target, id)
        if not value or score > value then value = score end
      end
    end
    if value then return 10000 + value end
  end,
}

local function needyAlly(ai, target)
  if friend(ai, target) then return 8 - math.min(target:getHandcardNum(), 7) end
end

local function woundedAlly(ai, target)
  if friend(ai, target) and target:isWounded() then return 7 - math.min(target.hp, 6) end
end

local function enemyInPlay(ai, target)
  if enemy(ai, target) then return 7 - math.min(target.hp, 6) end
end

local function enemyBoard(ai, target)
  if enemy(ai, target) and not target:isAllNude() then return 1 + target:getHandcardNum() end
end

local function goodPindian(ai, target)
  if not enemy(ai, target) then return end
  local best = 0
  for _, id in ipairs(ai.player:getCardIds("h")) do best = math.max(best, Fk:getCardById(id).number) end
  if best >= 10 then return best - math.min(3, target:getHandcardNum()) end
end

local targetGroups = {
  { needyAlly, "#diaodu-give", "#fusong-choose", "#hs__shushen-draw", "#hs__zaiqi-choose", "#ld__keshou",
    "#m_heg__shushen-choose", "#ty_heg__lianyou-choose", "#ol_heg__yaopan-choose", "#ty_heg__zhiwei-choose" },
  { woundedAlly, "#hs__shushen-recover", "#longdan_jink-ask" },
  { enemyInPlay, "#ex__leiji-choose", "#leiji-choose", "#longdan_slash-ask", "#ld__jinxian-choose",
    "#sijian-choose", "#ofl_heg__dianhu-choose", "#shilus-choose", "#yanzhengn-choose" },
  { enemyBoard, "#heg__yidu-choose", "#hs__shuangxiong-choose", "#ol_heg__chenggong-choose", "#xuanlve-discard",
    "#zhaoran-discard", "#m_heg__tanfeng-ask", "#nos_heg__huyuan-discard" },
  { pickEnemyByHand, "#ex__tuxi-choose", "#heg__xijue_tuxi-choose", "#ol_heg__xijue_tuxi-invoke",
    "#heg__yanxi-choose" },
  { goodPindian, "#m_heg__chengzhao-choose", "#shuangren-ask" },
}
for _, group in ipairs(targetGroups) do
  for i = 2, #group do targetScores[group[i]] = group[1] end
end

targetScores["#fenwei-choose"] = function(ai, target)
  local use = eventData(ai, GameEvent.UseCard)
  if not use or not use.card then return end
  local score = ai:estimatePublicCardEffect({card = use.card, from = use.from, to = target}, target)
  if score then return -score end
end

targetScores["#diaodu-choose"] = function(ai, target)
  if not friend(ai, target) then return end
  local _, value = ai:chooseBoardCard(target, "e", true)
  if value and value > 0 then return value end
end

targetScores["#hs__yinghun-choose"] = function(ai, target)
  if ai.player:getLostHp() > 1 then
    if enemy(ai, target) and target:getHandcardNum() >= 2 then return 2 end
    return needyAlly(ai, target)
  end
end

local function expendable(card)
  return card.trueName ~= "peach" and card.trueName ~= "analeptic" and card.trueName ~= "jink"
end

local function worthwhileFudi(ai, source)
  if not enemy(ai, source) then return false end
  local H = require "packages.hegemony.util"
  local highest, safe = ai.player.hp, false
  for _, target in ipairs(ai.room.alive_players) do
    if not target.dead and H.compareKingdomWith(target, source) and target.hp >= highest then
      if target.hp > highest then highest, safe = target.hp, false end
      safe = safe or enemy(ai, target)
    end
  end
  return safe
end

function Trigger.dashboard(ai, dashboard, extra, prompt)
  if type(extra) ~= "table" or type(prompt) ~= "string" then return end
  local key = prompt:split(":")[1]
  if dashboard == "distribution_select_skill" and extra.skillName == "lirang" then
    local target = table.find(ai:getEnabledTargets(), function(player)
      return player ~= ai.player and friend(ai, player)
    end)
    if not target then return "" end
    ai:selectTarget(target, true)
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value", true)
    for _, id in ipairs(cards) do
      if table.contains(ai:getEnabledCards(), id) then ai:selectCard(id, true) end
    end
    return ai:doOKButton()
  end
  if dashboard == "ex__choose_skill" and extra.skillName == "hs__yiji" and key == "#yiji-give" then
    return giveYiji(ai, extra)
  end
  if dashboard == "ex__choose_skill" then
    if key == "#liuli-target" and extra.skillName == "liuli" then return liuli(ai) end
    if key == "#hs__tianxiang-choose" then return tianxiang(ai) end
    if key == "#fangquan-choose" then
      return chooseJoint(ai, function(target)
        if wantsExtraTurn(ai, target) then return target:getHandcardNum() end
      end, expendable)
    end
    if key == "#hs__shensu2-choose" then
      if not weakPlayPhase(ai) then return "" end
      return chooseJoint(ai, function(target) return usefulSlash(ai, target) end, expendable)
    end
    if key == "#haoshi-give" then
      local cards = ai:getEnabledCards()
      ai:sortCards(cards, "keep_value")
      if #cards < extra.min_c_num then return "" end
      for i = 1, extra.min_c_num do ai:selectCard(cards[i], true) end
      return selectTarget(ai, function(target) return 2 + ai:getFactionAttitude(target) end)
    end
    if extra.skillName == "ld__zhengbi" then
      return chooseJoint(ai, function(target) return target:getHandcardNum() + 1 end)
    end
  end
  if dashboard == "choose_players_skill" and targetScores[key] then
    return selectTarget(ai, function(target) return targetScores[key](ai, target, prompt) end, extra.num)
  end
  if dashboard == "choose_players_skill" and extra.skillName == "ty_heg__gongxiu" then
    local draws = ai.player:getMark("ty_heg__gongxiu") == 1
    return selectTarget(ai, function(target)
      if draws and friend(ai, target) then return 6 - math.min(target.hp, 5) end
      if not draws and enemy(ai, target) and not target:isNude() then return 1 end
    end, extra.num)
  end
  if dashboard == "choose_cards_skill" then
    if key == "#ld__wenji-give" then return selectCards(ai, 1) end
    if key == "#hs__jushou-ask" then return selectCards(ai, 1) end
    if key == "#command2-give" then return selectCards(ai, extra.min_num) end
    if key == "#ld__zhengbi-give1" or key == "#ld__zhengbi-give2" then return selectCards(ai, extra.min_num) end
    if key == "#ex__guicai-ask" or key == "#guidao-ask" then return retrial(ai, key == "#guidao-ask") end
    if key == "#ld__jiahe_damaged" then return "" end
    if key == "#ld__quanji-push" or key == "#ol_heg__quanji-ask" then
      return selectCards(ai, 1)
    end
    if key == "#ziliang-give" then
      if not friend(ai, promptPlayer(ai, prompt, 3)) then return "" end
      return selectCards(ai, 1)
    end
    if key == "#heg__shiren-invoke" then
      local target = promptPlayer(ai, prompt, 3)
      if not target or not ai:shouldProtect(target) then return "" end
      return selectCards(ai, 2, expendable)
    end
    if key == "#ol_heg__jiushi-recast" or key == "#qianhuan-dmg" then
      return selectCards(ai, 1, expendable)
    end
    if key == "#qianhuan-def" then
      local target = promptPlayer(ai, prompt, 3)
      if not friend(ai, target) then return "" end
      local effect = eventData(ai, GameEvent.CardEffect)
      local value = ai:estimatePublicCardEffect(effect, target)
      if value and value < 0 then return selectCards(ai, 1) end
      -- A delayed trick can also be offered by BeforeCardsMove.
      local cardName = (prompt:split(":"))[4]
      if cardName then
        for _, name in ipairs({ "indulgence", "supply_shortage", "lightning" }) do
          if cardName:find(Fk:translate(name), 1, true) then return selectCards(ai, 1) end
        end
      end
      return ""
    end
    if key == "#ld__fudi-give" then
      if not worthwhileFudi(ai, promptPlayer(ai, prompt, 2)) then return "" end
      return selectCards(ai, 1, expendable)
    end
    if key == "#ld__enyuan-give" then
      if ai.player.hp > 2 then return "" end
      return selectCards(ai, 1, expendable)
    end
  end
  if dashboard == "discard_skill" and key == "#beige-invoke" then
    local target = promptPlayer(ai, prompt, 3)
    local damage = eventData(ai, GameEvent.Damage)
    if not friend(ai, target) or (target.hp > 2 and not enemy(ai, damage and damage.from)) then return "" end
    return selectCards(ai, 1, expendable)
  end
  if dashboard == "discard_skill" and key == "#ld__xishe" then
    local target = promptPlayer(ai, prompt, 3)
    if not enemy(ai, target) or target.hp >= ai.player.hp or not usefulSlash(ai, target) then return "" end
    local Equipment = require "ltk.server.ai.equipment"
    return selectCards(ai, 1, function(card)
      return Equipment.publicLoss(card, ai.player) <= (target.hp <= 1 and 95 or 50)
    end)
  end
  if dashboard == "discard_skill" and key == "#heg__zhulan-invoke" then
    local target = promptPlayer(ai, prompt, 3)
    local damage = eventData(ai, GameEvent.Damage)
    if not enemy(ai, target) or not damage or damage.damage >= target.hp + (target.shield or 0) then return "" end
    return selectCards(ai, 1, expendable)
  end
  if dashboard == "discard_skill" and (key == "#jianan__qiaobian-invoke" or key == "#qiaobian-invoke") then
    local phase = prompt:split(":")[4]
    if phase == Util.PhaseStrMapper(Player.Judge) and #ai.player:getCardIds("j") > 0 or
        phase == Util.PhaseStrMapper(Player.Discard) and ai.player:getHandcardNum() > ai.player.hp + 2 then
      return selectCards(ai, 1, expendable)
    end
    if phase == Util.PhaseStrMapper(Player.Draw) then
      local opponents = table.filter(ai.room.alive_players, function(target)
        return enemy(ai, target) and target:getHandcardNum() > 0
      end)
      if #opponents >= 2 then return selectCards(ai, 1, expendable) end
    end
    return ""
  end
  if dashboard == "discard_skill" and extra.skillName == "ganglie" then
    if ai.player.hp <= 2 then return selectCards(ai, 2) end
    return selectCards(ai, 2, expendable)
  end
  if dashboard == "discard_skill" and extra.skillName == "hs__fangzhu" and key == "hs__fangzhu_ask" then
    if not ai.player.faceup or ai.player.hp <= 2 or extra.min_num ~= 1 then return "" end
    return selectCards(ai, 1, expendable)
  end
end

function Trigger.mandatoryDashboard(ai, dashboard, extra)
  if type(extra) ~= "table" or ai.data[3] ~= false then return end
  local minCards, minTargets
  if dashboard == "choose_cards_skill" or dashboard == "discard_skill" then
    minCards, minTargets = extra.min_num, 0
  elseif dashboard == "choose_players_skill" then
    minCards, minTargets = extra.pattern and extra.pattern ~= "" and 1 or 0, extra.min_num
  elseif dashboard == "ex__choose_skill" then
    minCards, minTargets = extra.min_c_num, extra.min_t_num
    if extra.equal and type(minCards) == "number" and type(minTargets) == "number" then
      minCards = math.max(minCards, minTargets)
      minTargets = minCards
    end
  else
    return
  end
  if type(minCards) ~= "number" or type(minTargets) ~= "number" or minCards < 0 or minTargets < 0 then return "" end
  ai:unSelectAll()
  for _ = 1, minCards do
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    if not cards[1] then return "" end
    ai:selectCard(cards[1], true)
  end
  for _ = 1, minTargets do
    local targets = ai:getEnabledTargets()
    table.sort(targets, function(a, b) return a.id < b.id end)
    if not targets[1] then return "" end
    ai:selectTarget(targets[1], true)
  end
  return ai:doOKButton()
end

function Trigger.poxi(ai, request)
  if type(request) ~= "table" or request.type ~= "heg__jiantong" then return end
  local data = request.data
  if type(data) ~= "table" or type(data[1]) ~= "table" or type(data[2]) ~= "table" or
      type(data[1][2]) ~= "table" or type(data[2][2]) ~= "table" then return "" end
  local hand, equips = data[1][2], data[2][2]
  local method = Fk.poxi_methods[request.type]
  if not method or #hand == 0 or #equips == 0 then return "" end
  -- Jiantong explicitly reveals these hand cards to the deciding player.
  -- Only use the revealed offers from this request.
  local visible = request.extra_data and request.extra_data.visible_data or {}
  hand = table.filter(hand, function(id) return visible[tostring(id)] ~= false end)
  if #hand == 0 then return "" end
  ai:sortCards(hand, "keep_value", true)
  local available = table.simpleClone(equips)
  local Equipment = require "ltk.server.ai.equipment"
  local equipCost = {}
  for _, id in ipairs(available) do
    equipCost[id] = Equipment.publicLoss(Fk:getCardById(id), ai.player) / 20
  end
  table.sort(available, function(a, b)
    if equipCost[a] == equipCost[b] then return a < b end
    return equipCost[a] < equipCost[b]
  end)
  local reply = { available[1], hand[1] }
  if hand[2] then table.insert(reply, hand[2]) end
  local gain = #reply - 2 - equipCost[available[1]]
  for i = 2, #reply do gain = gain + ai:getCardValue(reply[i], "keep_value") end
  if gain > 0 and method.feasible(reply, data, request.extra_data) then return reply end
  return ""
end

return Trigger
