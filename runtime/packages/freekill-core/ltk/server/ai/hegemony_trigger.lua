-- SPDX-License-Identifier: GPL-3.0-or-later

local Board = require "ltk.server.ai.tqsvn.board_policy"
local Trigger = {}
local Registry = require "ltk.server.ai.tqsvn.registry"
local Shensu = require "ltk.server.ai.tqsvn.skills.hs__shensu"
local PlayPolicy = require "ltk.server.ai.tqsvn.shared.play_policy"
local TargetSelection = require "ltk.server.ai.tqsvn.shared.target_selection"
local weakPlayPhase, usefulSlash = PlayPolicy.weakPlayPhase, PlayPolicy.usefulSlash
local selectTarget, chooseJoint = TargetSelection.selectTarget, TargetSelection.chooseJoint
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"
local selectCards, expendable = CardSelection.selectCards, CardSelection.expendable

local worthTakingDamageCard = require "ltk.server.ai.tqsvn.shared.damage_card_value"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

local friend = require "ltk.server.ai.tqsvn.shared.friend"

local revealAfterCost = {
  beige = true,
  hengjiang = true,
  hs__wangxi = true, jilei = true, ld__fudi = true,
  ol_heg__zhuosheng = true, ty_heg__wanggui = true,
}
local damageReveal = {
  m_heg__yicong = true, naxiang = true, os__yangshi = true, ty_heg__zhiwei = false,
  m_heg__shiyong = function(ai, damage)
    return ai.player:getMark("m_heg__yaowu-noclear") == 0 or friend(ai, damage and damage.from)
  end,
  ld__enyuan = function(ai, damage) return enemy(ai, damage and damage.from) end,
}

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

function Trigger.invoke(ai, name, prompt)
  prompt = type(prompt) == "string" and prompt or ""
  local key = prompt:split(":")[1]
  local costSkill = ai.room.current_cost_skill
  local main = costSkill and (costSkill.main_skill or costSkill)
  if prompt == "" and costSkill and costSkill.name == name and ai.player:isFakeSkill(costSkill) then
    if (revealAfterCost[main.name] or Registry.revealsAfterCost(main.name)) then return true end
    local reveal = damageReveal[main.name]
    if costSkill.event == fk.Damaged and reveal ~= nil then
      if type(reveal) == "function" then return reveal(ai, eventData(ai, GameEvent.Damage)) == true end
      return reveal
    end
  end
  if main and costSkill.name == name then name = main.name end
  if Registry.hasOfferedGain(key) then return true end
  local offeredEnemy = Registry.invokeOfferedEnemy(ai, key, prompt)
  if offeredEnemy ~= nil then return offeredEnemy end
  local offeredUsefulSlash = Registry.invokeOfferedUsefulSlash(ai, key, prompt)
  if offeredUsefulSlash ~= nil then return offeredUsefulSlash end
  local earlyOffer = Registry.invokeEarlyOffer(ai, key, prompt)
  if earlyOffer ~= nil then return earlyOffer end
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
  if Registry.hasGainInvoke(name) then return true end
  if specializedInvoke[name] then return specializedInvoke[name](ai) == true end
  local invoke = Registry.invoke(name)
  if invoke then return invoke(ai) end
  local retaliation = Registry.invokeRetaliation(ai, name)
  if retaliation ~= nil then return retaliation end
  if name == "fenming" then
    local benefit = ai.player:isNude() and 0 or -1
    for _, target in ipairs(ai.room:getOtherPlayers(ai.player, false)) do
      if target.chained and not target:isNude() then
        benefit = benefit - ai:getFactionAttitude(target)
      end
    end
    return benefit > 0
  end
  local invokePrompt = Registry.invokeForPrompt(key)
  if invokePrompt then return invokePrompt(ai, prompt) end
  if key == "#hs__wangxi-invoke" or key == "#ol_heg__zhuosheng-invoke" then
    return friend(ai, promptPlayer(ai, prompt, 3)) == true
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
  if key == "#ol_heg__zhuosheng-draw" or
      key == "#ty_heg__wanggui_draw-invoke" then return true end

end

function Trigger.hasProfile(name)
  return Trigger.hasInvokeProfile(name) or (revealAfterCost[name] or Registry.revealsAfterCost(name)) == true or damageReveal[name] ~= nil or
    Registry.hasJointProfile(name) or name == "#fenghuotu" or Registry.hasContextualChoiceProfile(name) or name == "ld__enyuan" or name == "ty_heg__zhuihuan"
end

function Trigger.hasInvokeProfile(name)
  return Registry.hasGainInvoke(name) or specializedInvoke[name] ~= nil or Registry.hasRetaliation(name) or
    name == "fenming" or Registry.invoke(name) ~= nil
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
      if id == "ld__quanji" or id == "ol_heg__quanji" then
        score = 20
      else
        local damagedScore = Registry.damagedScore(id)
        if damagedScore then score = damagedScore(ai, damage) end
      end
    elseif skill and (skill.event == fk.DamageInflicted or skill.event == fk.DetermineDamageInflicted) and
        damage and damage.to == ai.player and damage.damage > 0 and not damage.prevented then
      if skill.event == fk.DamageInflicted and id == "ld__qiuan" and damage.card and
          table.find(Card:getIdList(damage.card), inProcessing) then
        score = 90
      elseif skill.event == fk.DetermineDamageInflicted then
        if id == "m_heg__jiancai" and damage.damage >= ai.player.hp + (ai.player.shield or 0) then score = 80 end
        score = Registry.determineDamageInflictedScore(id) or score
      end
    elseif skill and skill.event == fk.FinishJudge and judge and
        judge.who == ai.player and inProcessing(judge.card) then
      local judgeScore = Registry.finishJudgeScore(id)
      if judgeScore then score = judgeScore(ai, judge, worthTakingDamageCard) end
      if id == "tuntian" and judge.reason == "tuntian" then score = 60 end
    end
    if score == 0 and id and not ai.player:isFakeSkill(skill) then
      score = Board.triggerPriority(ai.player, id)
    end
    if bestScore == nil or score > bestScore then best, bestScore = offered, score end
  end
  return best
end

function Trigger.choice(ai, name, choices, prompt)
  local choice = Registry.choice(name)
  if choice then return choice(ai, choices, prompt) end
  if name == "heg_rule" and (prompt == "#HegRevealGenerals" or prompt == "#HegPrepareConvertLord") and
      ai.player:getMark("ld__yigui_show") == 0 then
    for _, choice in ipairs(choices) do
      local generalName = choice:match("^revealMain:::(.+)$") or choice:match("^revealDeputy:::(.+)$")
      local general = generalName and Fk.generals[generalName]
      if general and table.contains(general:getSkillNameList(), "ld__yigui") then return choice end
    end
  end
  if name == "heg_rule" and prompt == "#HegRevealGenerals" then
    local reveal = Board.reveal(ai, choices)
    if reveal then return reveal end
  end
  if name == "trigger" and prompt == "#choose-trigger" then return triggerOrder(ai, choices) end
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
  if name == "yingyang" and table.contains(choices, "yingyang_plus3") then
    -- PindianCardsDisplayed has already made both ranks public. In a
    -- multi-target contest the initiator changes the same card for everyone.
    local duel = eventData(ai, GameEvent.Pindian)
    if duel and duel.fromCard and duel.results and table.contains(choices, "Cancel") then
      local rank = duel.fromCard.number
      if duel.from == ai.player then
        for _, result in pairs(duel.results) do
          if result.toCard and rank <= result.toCard.number and rank + 3 > result.toCard.number
              and result.toCard.number < 13 then return "yingyang_plus3" end
        end
      else
        local own = duel.results[ai.player]
        if own and own.toCard and own.toCard.number <= rank and own.toCard.number + 3 >= rank then
          return "yingyang_plus3"
        end
      end
      return "Cancel"
    end
    return "yingyang_plus3"
  end
  if name == "do_command" then
    local H = require "packages.hegemony.util"
    return Board.command(ai, choices, eventData(ai, H.GameEvent.Command))
  end
  local contextualChoice = Registry.contextualChoice(name, prompt)
  if contextualChoice then
    local reply = contextualChoice(ai, choices)
    if reply ~= nil then return reply end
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

local function pickCommandDamage(ai, target)
  if enemy(ai, target) then return 6 - math.min(target.hp, 5) end
end

local targetScores = {
  ["#qingzhong-choose"] = function(ai, target)
    if friend(ai, target) then return 3 - math.min(target.hp, 2) end
  end,
  ["#heg__zhefu-choose"] = function(ai, target)
    if enemy(ai, target) then return target:getHandcardNum() end
  end,
  ["#duanbing-choose"] = pickUsefulOnUse,
  ["#hs__wushuang-choose"] = pickUsefulOnUse,
  ["#ofl_heg__kuanggu-choose"] = pickUsefulOnUse,
  ["#heg__xunjim-choose"] = pickUsefulOnUse,
  ["#ol_heg__zhuosheng-choose"] = pickToggleOnUse,
  ["#m_heg__shensu1-choose"] = Shensu.beforeJudge,
  ["#m_heg__shensu2-choose"] = Shensu.beforePlay,
  ["#command1-damage"] = pickCommandDamage,
  ["#leiji-choose"] = function(ai, target)
    if not enemy(ai, target) or target:isRemoved() then return end
    if Fk.skills.hs__hongyan and not target:isFakeSkill("hs__hongyan") and target:hasSkill("hs__hongyan") then return end
    local gain = ai:getBenefitOfEvents(function(logic)
      logic:damage{from = ai.player, to = target, damage = 2, damageType = fk.ThunderDamage, skillName = "leiji"}
    end)
    if gain > 0 then return gain end
  end,
  ["#ty_heg__guowu-choose"] = pickUsefulOnUse,
  ["#re__qianxi-choose"] = function(ai, target)
    if enemy(ai, target) then return target:getHandcardNum() + 1 end
  end,
  ["#ld__fudi-choose"] = function(ai, target)
    if enemy(ai, target) then return 10 - math.min(target.hp, 9) end
  end,
  ["#ty_heg__wanggui_damage-choose"] = function(ai, target)
    if enemy(ai, target) then return 10 - math.min(target.hp, 9) end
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
  { enemyInPlay, "#ex__leiji-choose", "#longdan_slash-ask", "#ld__jinxian-choose",
    "#sijian-choose", "#ofl_heg__dianhu-choose", "#shilus-choose", "#yanzhengn-choose" },
  { enemyBoard, "#heg__yidu-choose", "#hs__shuangxiong-choose", "#ol_heg__chenggong-choose", "#xuanlve-discard",
    "#zhaoran-discard", "#m_heg__tanfeng-ask", "#nos_heg__huyuan-discard" },
  { TargetSelection.enemyByHand, "#ex__tuxi-choose", "#heg__xijue_tuxi-choose", "#ol_heg__xijue_tuxi-invoke",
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
  if dashboard == "#command_skill" and key == "#command6-select" then
    for _, area in ipairs({"h", "e"}) do
      local ids = ai.player:getCardIds(area)
      if #ids > 0 then
        local enabled = ai:getEnabledCards()
        local best, score
        for _, id in ipairs(ids) do
          if table.contains(enabled, id) then
            local value = Board.commandKeep(ai, id)
            if not score or value > score or value == score and id < best then
              best, score = id, value
            end
          end
        end
        if not best then return "" end
        ai:selectCard(best, true)
      end
    end
    return ai:doOKButton()
  end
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
  if dashboard == "ex__choose_skill" then
    local joint = Registry.joint(key)
    if joint then
      local reply = joint(ai, extra)
      if reply ~= nil then return reply end
    end
    if key == "#haoshi-give" then
      local cards = ai:getEnabledCards()
      ai:sortCards(cards, "keep_value")
      if #cards < extra.min_c_num then return "" end
      for i = 1, extra.min_c_num do ai:selectCard(cards[i], true) end
      return selectTarget(ai, function(target) return 2 + ai:getFactionAttitude(target) end)
    end
    local jointForSkill = Registry.jointForSkill(extra.skillName)
    if jointForSkill then return jointForSkill(ai, extra) end
  end
  if dashboard == "choose_players_skill" then
    local score = Registry.targetScore(key) or targetScores[key]
    if score then
      return selectTarget(ai, function(target) return score(ai, target, prompt) end, extra.num)
    end
  end
  if dashboard == "choose_players_skill" and extra.skillName == "ty_heg__gongxiu" then
    local draws = ai.player:getMark("ty_heg__gongxiu") == 1
    return selectTarget(ai, function(target)
      if draws and friend(ai, target) then return 6 - math.min(target.hp, 5) end
      if not draws and enemy(ai, target) and not target:isNude() then return 1 end
    end, extra.num)
  end
  if dashboard == "choose_cards_skill" then
    if key == "#hs__jushou-ask" then return selectCards(ai, 1) end
    if key == "#command2-give" then return selectCards(ai, extra.min_num) end
    local cards = Registry.cards(key)
    if cards then return cards(ai, extra, prompt) end
    if key == "#ld__jiahe_damaged" then return "" end
    if key == "#ld__quanji-push" or key == "#ol_heg__quanji-ask" then
      return selectCards(ai, 1)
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
  if dashboard == "discard_skill" then
    local discard = Registry.discard(key)
    if discard then
      local reply = discard(ai, extra, prompt)
      if reply ~= nil then return reply end
    end
  end
  if dashboard == "discard_skill" and extra.skillName == "ganglie" then
    if ai.player.hp <= 2 then return selectCards(ai, 2) end
    return selectCards(ai, 2, expendable)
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
  local function abort()
    ai:unSelectAll()
    return ""
  end
  for _ = 1, minCards do
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    if not cards[1] then return abort() end
    ai:selectCard(cards[1], true)
  end
  for _ = 1, minTargets do
    local targets = ai:getEnabledTargets()
    table.sort(targets, function(a, b) return a.id < b.id end)
    if not targets[1] then return abort() end
    ai:selectTarget(targets[1], true)
  end
  if not ai:okButtonEnabled() then return abort() end
  return ai:doOKButton()
end

function Trigger.poxi(ai, request)
  local handler = type(request) == "table" and Registry.poxi(request.type)
  if handler then return handler(ai, request) end
end

return Trigger
