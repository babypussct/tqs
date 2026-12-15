-- SPDX-License-Identifier: GPL-3.0-or-later

---@class SmartAI.Memory : { [string]: any }
---@field intentionScore table<SmartAI.Intention, number> 行动意向打分

---@class SmartAI: TrustAI, AIUtil
---@field public mem SmartAI.Memory @ 暂存某些值避免重复计算
local SmartAI = TrustAI:subclass("SmartAI")

local AIUtil = require 'ltk.server.ai.util'
SmartAI:include(AIUtil)

local AIGameLogic, AIGameEvent = require "ltk.server.ai.logic"
local AI = require "ltk.server.ai.strategies"
local FactionInference = require "ltk.server.ai.faction_inference"
local GeneralPair = require "ltk.server.ai.general_pair"
local Equipment = require "ltk.server.ai.equipment"
local HegemonyActive = require "ltk.server.ai.hegemony_active"
local HegemonyViewAs = require "ltk.server.ai.hegemony_view_as"
local HegemonyTrigger = require "ltk.server.ai.hegemony_trigger"
local TQSVNRegistry = require "ltk.server.ai.tqsvn.registry"
local HegemonyRequests = require "ltk.server.ai.hegemony_requests"
local HegemonyMarks = require "ltk.server.ai.hegemony_marks"

-- QA-only baseline switch for Prompt 4 A/B probes. It is deliberately
-- server-config gated and leaves the default candidate behavior unchanged;
-- production configs do not set this key. The switch removes only the
-- selected Prompt 4 strategy registrations from lookup, so the normal
-- default handler/fallback path remains the comparison baseline.
local PROMPT4_BASELINE_SKILLS = {
  tianyi = true, shangyi = true, tiaoxin = true,
  hs__zhiheng = true, hs__kurou = true, hs__qiangxi = true,
  hs__longdan = true, hs__luanji = true, hs__wusheng = true,
  huoji = true, jijiu = true, kanpo = true,
  aocai = true, beizhu = true, dimeng = true,
  choufa = true, cunsi = true, duanfa = true,
}

local function prompt4BaselineEnabled()
  return type(ServerConfig) == "table" and ServerConfig.tqsPrompt4Baseline == true
end

local function markFallback(ai, reason)
  if ai.markFallback then ai:markFallback(reason) end
end

-- A PlayCard strategy may fail while another strategy still returns a usable
-- action. Isolated QA rooms record the failing strategy separately from the
-- final request outcome, with only the 18 allowlisted skill labels retained.
local function recordPrompt4StrategyIssues(ai, failedSkills, recovered)
  if type(ServerConfig) ~= "table" or type(ServerConfig.tqsQa) ~= "table" or
      ServerConfig.tqsQa.enabled ~= true or #failedSkills == 0 then return end
  local room = ai.room
  if not room or type(room.getTag) ~= "function" or
      type(room.setTag) ~= "function" then return end
  local issues = room:getTag("__tqs_prompt4_strategy_issues")
  if type(issues) ~= "table" then issues = {} end
  for _, name in ipairs(failedSkills) do
    local safeName = PROMPT4_BASELINE_SKILLS[name] and name or "other"
    local bucket = issues[safeName] or { total = 0, recovered = 0, unrecovered = 0 }
    bucket.total = bucket.total + 1
    local field = recovered and "recovered" or "unrecovered"
    bucket[field] = bucket[field] + 1
    issues[safeName] = bucket
  end
  room:setTag("__tqs_prompt4_strategy_issues", issues)
end

local function promptParts(prompt)
  if type(prompt) ~= "string" or prompt == "" then return nil end
  return prompt:split(":")
end

local function promptPart(prompt, index)
  local parts = promptParts(prompt)
  if not parts then return nil end
  local value = parts[index]
  return value ~= "" and value or nil
end

-- The pinned server format is #AskForChooseCard:<target>::<skill>.  Keep the
-- fixed position for that known format, but accept a final ASCII skill token
-- for older/custom prompts instead of indexing an unchecked split result.
local function cardChosenReason(prompt)
  local parts = promptParts(prompt)
  if not parts then return nil end
  if parts[1] == "#AskForChooseCard" then
    return parts[4] ~= "" and parts[4] or nil
  end
  -- Beizhu asks for the target's card with a legacy prompt that contains only
  -- the target id.  Keep the mapping local to the request adapter; the Lua
  -- skill still owns the card visibility and discard rules.
  if parts[1] == "#beizhu-throw" then return "beizhu" end
  for i = #parts, 2, -1 do
    if parts[i] ~= "" and parts[i]:match("^[%w_]+$") then
      return parts[i]
    end
  end
  return nil
end

local function nullificationTargetId(prompt)
  if type(prompt) ~= "string" then return nil end
  if prompt:startsWith("#AskForNullificationWithoutTo") then
    return promptPart(prompt, 2)
  end
  return promptPart(prompt, 3)
end

local function peachTargetId(prompt)
  if type(prompt) ~= "string" then return nil end
  return promptPart(prompt, 2)
end

local function safePlayerById(room, id)
  local numeric_id = tonumber(id)
  if not room or numeric_id == nil or type(room.getPlayerById) ~= "function" then return nil end
  local ok, player = pcall(room.getPlayerById, room, numeric_id)
  return ok and player or nil
end

local function safeCardById(id)
  local numeric_id = tonumber(id)
  if numeric_id == nil or not Fk or type(Fk.getCardById) ~= "function" then return nil end
  local ok, card = pcall(Fk.getCardById, Fk, numeric_id)
  return ok and card or nil
end

local function tryPhysicalCardUse(ai, pattern, card_ids)
  if ai.handler and ai.handler.skill_name then return nil end
  local expression = Exppattern:Parse(pattern)
  local tactical = ai:isHegemonyAI() and ai.handler and type(ai.handler.getUsingCard) == "function"
  local best, bestValue
  for _, id in ipairs(card_ids) do
    local card = safeCardById(id)
    if card and expression:match(card) then
      ai:selectCard(id, true)
      local cardSkill = tactical and card:getSkill(ai.player)
      local strategy = cardSkill and ai:findStrategyOfSkill(AI.CardSkillStrategy, cardSkill.name)
      if strategy then
        local targets, score = strategy:chooseTargets(ai)
        ai:unSelectAllTargets()
        local threshold = ai.handler.cancelable == false and -100000 or 0
        if type(score) == "number" and score > threshold and (not best or score > bestValue) then
          best, bestValue = { id = id, targets = targets }, score
        end
      else
        local targets = ai:getEnabledTargets()
        if #targets > 0 then ai:selectTarget(targets[1], true) end
        local reply = ai:doOKButton()
        if reply ~= "" then return reply end
      end
      ai:unSelectAll()
    end
  end
  if best then
    ai:selectCard(best.id, true)
    for _, target in ipairs(best.targets) do ai:selectTarget(target, true) end
    local reply = ai:doOKButton()
    if reply ~= "" then return reply end
    ai:unSelectAll()
  end
end

function SmartAI:initialize(player)
  TrustAI.initialize(self, player)
  self.factionInference = FactionInference.new(self)
end

function SmartAI:makeReply()
  self.mem = setmetatable({}, { __mode = "k" })
  local costSkill = self.room and self.room.current_cost_skill
  if not costSkill or not self:isHegemonyAI() then
    self.acceptedTriggerCost = nil
    return TrustAI.makeReply(self)
  end
  local logic = self.room.logic
  local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
  local reply = TrustAI.makeReply(self)
  self.acceptedTriggerCost = nil
  -- The engine asks a second time before a successful custom cost reveals
  -- a hidden general. Carry only the immediately preceding accepted choice.
  local selected = type(reply) == "table" and next(reply) ~= nil and
    not table.contains(reply, "Cancel") and reply.choice ~= "Cancel"
  if event and (reply == "1" or selected) then
    self.acceptedTriggerCost = { skill = costSkill, event = event }
  end
  return reply
end

-- The initial Hegemony CustomDialog is the only CustomDialog we handle.
-- Unknown mini-games and post-game general dialogs retain server fallback.
function SmartAI:handleCustomDialog(data)
  if self:isHegemonyAI() then
    local utilityReply = HegemonyRequests.utilityDialog(data)
    if utilityReply ~= nil then
      if type(utilityReply) == "table" then HegemonyMarks.rememberViewedSlots(self, data) end
      return utilityReply
    end
  end
  local reply = GeneralPair.choose(data)
  if not reply then
    self:markFallback('no_decision')
    return nil
  end
  return reply
end

--- 解析对整个策略的复用，技能和类型由spec指定
---@param spec AIReuseSpec
---@param stack any? 避免循环依赖
---@return AIStrategy?
local function resolveStrategyReuse(spec, stack)
  stack = stack or {}
  if stack[spec] then
    fk.qWarning("AI strategy reuse loop detected (=> %s)", spec._reuse_key)
    return nil
  end
  stack[spec] = true

  local skill = Fk.skills[spec._reuse_key]
  if not skill then return end
  local skel = skill:getSkeleton()
  if not skel then return end

  local resolved
  local reuse_tp = spec._reuse_type
  if not reuse_tp then
    fk.qWarning("reuse: no strategy type specified")
    stack[spec] = nil
    return nil
  end

  local list = skel.ai_strategies[reuse_tp] or Util.DummyTable
  resolved = list[1]
  if not resolved then
    fk.qWarning("reuse: failed to reuse %s (=>%s)", tostring(reuse_tp), spec._reuse_key)
    stack[spec] = nil
    return nil
  end

  local reuse = resolved --[[@as AIReuseSpec]]
  if reuse._reuse then
    resolved = resolveStrategyReuse(reuse, stack) --[[@as AIStrategy]]
    list[1] = resolved
  end

  stack[spec] = nil
  return resolved
end

--- 解析策略的某个字段的复用
---@param spec AIReuseSpec
---@param tp AIStrategy 类型
---@param key string 字段名
---@param stack any? 避免循环依赖
---@return any
local function resolveFieldReuseOfStrategy(spec, tp, key, stack)
  stack = stack or {}
  if stack[spec] then
    fk.qWarning("AI strategy reuse loop detected (=> %s)", spec._reuse_key)
    return nil
  end
  stack[spec] = true

  local skill = Fk.skills[spec._reuse_key]
  if not skill then return end
  local skel = skill:getSkeleton()
  if not skel then return end

  local resolved

  local list = skel.ai_strategies[tp] or Util.DummyTable
  if not list[1] then return end
  resolved = list[1][key]
  if not resolved then
    fk.qWarning("reuse: failed to reuse %s (=>%s)", tostring(tp), spec._reuse_key)
    stack[spec] = nil
    return nil
  end

  local reuse = resolved --[[@as AIReuseSpec]]
  if type(reuse) == "table" and reuse._reuse then
    resolved = resolveFieldReuseOfStrategy(reuse, tp, key, stack) --[[@as AIStrategy]]
    list[1][key] = resolved
  end

  stack[spec] = nil
  return resolved
end

--- 根据给定的类别、技能名，找到符合目前询问上下文的策略。
---
--- 如果有需要的话，会解析复用的策略/方法等。
---@generic T: AIStrategy
---@param tp T
---@param skill_name string
---@return T?
function SmartAI:findStrategyOfSkill(tp, skill_name)
  if prompt4BaselineEnabled() and PROMPT4_BASELINE_SKILLS[skill_name] then return end
  local skill = Fk.skills[skill_name]
  if not skill then return end
  local skel = skill:getSkeleton()
  if not skel then return end
  local list = skel.ai_strategies[tp] or Util.DummyTable

  local ret
  for i = #list, 1, -1 do
    local tmp = list[i] --[[@as AIReuseSpec]]
    local v
    if tmp._reuse then
      local t = resolveStrategyReuse(tmp)
      if t then
        v = t
        list[i] = t
      else
        table.remove(list, i)
      end
    else
      v = list[i]
    end

    if v and v:matchContext(self) then
      ret = v
      break
    end
  end
  if not ret then
    if tp == AI.ActiveStrategy and HegemonyActive.hasProfile(skill_name) and not prompt4BaselineEnabled() and
        self:isHegemonyAI() and skill:isInstanceOf(ActiveSkill) then
      return HegemonyActive.getStrategy(skill_name, AI.newActiveStrategy)
    end
    return nil
  end

  if ret._resolved then return ret end

  -- 确保找到的ret没有复用字段，可以直接拿来用了
  for k in pairs(ret) do
    local tmp = ret[k] --[[@as AIReuseSpec]]
    if type(tmp) == "table" and tmp._reuse then
      ret[k] = resolveFieldReuseOfStrategy(tmp, tp, k)
      -- 如果方法变成nil的话 会自动调这个class的默认方法的
    end
  end

  return ret
end

---@type table<string, SkillAI>
fk.ai_skills = {}

---@param key string
---@param spec? SkillAISpec
---@param inherit? string
function SmartAI.static:setSkillAI(key, spec, inherit)
  do return end
end

SmartAI:setSkillAI("__card_skill", {
  choose_targets = function(self, ai)
    -- local targets = ai:getEnabledTargets()
    local logic = AIGameLogic:new(ai)
    local val_func = function(targets)
      logic.benefit = 0
      logic:useCard({
        from = ai.player,
        tos = targets,
        card = ai:getSelectedCard(),
      })
      if self._debug then
        verbose(1, "estimated benefit target_count=%d value=%g", #targets, logic.benefit)
      end
      return logic.benefit
    end
    local best_targets, best_val = nil, -100000
    for targets in self:searchTargetSelections(ai) do
      local val = val_func(targets)
      if (not best_targets) or (best_val < val) then
        best_targets, best_val = targets, val
      end
    end
    return best_targets or {}, best_val
  end,

  think = function(self, ai)
  end,
})

function SmartAI.static:setCardSkillAI(key, spec, key2)
  do return end
end

SmartAI:setCardSkillAI("default_card_skill", {
  on_use = function(self, logic, effect)
    self.skill:onUse(logic, effect)
  end,
  on_effect = function(self, logic, effect)
    self.skill:onEffect(logic, effect)
  end,
})

---@type table<string, TriggerSkillAI>
fk.ai_trigger_skills = {}

function SmartAI.static:setTriggerSkillAI(key, spec)
  do return end
end

require("ltk.server.ai.tqsvn.active_request")(SmartAI, AI, HegemonyTrigger, HegemonyMarks, markFallback, safeCardById)

-- 出牌阶段AI的步骤是：
-- 1. 分析手中的手牌、技能按钮以及局势，判断出本次行动意向：
-- 爆发（获得尽量多的牌）、控制（压制敌方状态）、增强（为友方加进攻buff）、进攻（削减敌人生命）、辅助（为友方加防御buff）
-- 2. 将可用方案按优先级排序，根据之前推测出的趋向，某些优先级会被修正
-- 4. 计算优先级最高的3个方案及其收益
--  * 收益值也会被意向值修正
--  * 如果都为负收益则顺延直到有3个正收益选项
--  * 如果依然全部为负收益则与直接点击取消键的收益进行权衡
-- 5. 返回收益最高者
--
-- 推算的相关中间变量都保存在self.mem中，方便各种和ai相关的函数读取。
-- self.mem在每次思考最开始时自动清空。单独开class方便编辑器补全
--====================

---@alias SmartAI.Intention "burst"|"control"|"strengthen"|"attack"|"support"

-- 行动意向评分表保存在mem中。意向评分受可用技能和局势影响，局势判断可以先写死，而技能需要提供自身的功能倾向
--  e.g.刘备有一张无中生有，队友黄月英，方案1开无中并仁德，方案2直接仁德。无中和集智是burst，仁德是support
-- 考虑最佳策略受到局势影响（刘备是否健康，黄月英能否存活到回合，甚至透视无中和集智摸的牌）。简单做法先burst后support，总是还不错的方案
-- 但也可以把仁德收益写得特别高，这样ai会先考虑给牌。取决于编写者的个人喜好

function SmartAI:initIntentionScore()
  if self.mem.intentionScore then return end
  self.mem.intentionScore = {}
end

local visitViewAsCards, replayViewAsCandidate = require("ltk.server.ai.tqsvn.play_card")(SmartAI, AI, HegemonyViewAs, HegemonyMarks, markFallback, recordPrompt4StrategyIssues, safePlayerById, safeCardById)

require("ltk.server.ai.tqsvn.board_cards")(SmartAI, AIGameLogic, AI, Equipment, TQSVNRegistry, markFallback, promptPart, cardChosenReason, safePlayerById, safeCardById)

local tryActiveSkillStrategies = require("ltk.server.ai.tqsvn.selection_requests")(SmartAI, AIGameLogic, AI, Equipment, HegemonyActive, HegemonyTrigger, HegemonyRequests, HegemonyMarks, markFallback, promptPart, safePlayerById, safeCardById, replayViewAsCandidate)

require("ltk.server.ai.tqsvn.responses")(SmartAI, AIGameLogic, AI, HegemonyViewAs, HegemonyMarks, markFallback, promptPart, nullificationTargetId, peachTargetId, safePlayerById, safeCardById, tryPhysicalCardUse, visitViewAsCards, replayViewAsCandidate, tryActiveSkillStrategies)

-- 敌友判断相关。
-- 目前才开始，做个明身份打牌的就行了。
--========================================

---@param target ServerPlayer
function SmartAI:isFriend(target)
  if not self:isHegemonyAI() then return self.player:isFriend(target) end
  return self:getFactionRelation(target).state == "friend"
end

---@param target ServerPlayer
function SmartAI:isEnemy(target)
  if not self:isHegemonyAI() then return not self.player:isFriend(target) end
  local relation = self:getFactionRelation(target)
  return relation.state == "enemy" and relation.strategic ~= "counterweight"
end

function SmartAI:isHegemonyAI()
  return self.room and type(self.room.getSettings) == "function" and
    self.room:getSettings("gameMode") == "new_heg_mode"
end

--- Rule-backed ternary state plus an explicitly uncertain, seat-local estimate.
function SmartAI:getFactionRelation(target)
  if not self:isHegemonyAI() then
    local friend = target == self.player or self.player:isFriend(target)
    return { state = friend and "friend" or "enemy", confidence = 1,
      probabilities = {}, attitude = friend and 1 or -1 }
  end
  return self.factionInference:relation(target)
end

--- Positive means helping a player is useful; negative means harming them is.
function SmartAI:getFactionAttitude(target)
  return self:getFactionRelation(target).attitude
end

--- Protect allies and temporary partners when doing so advances our position.
function SmartAI:shouldProtect(target, relation)
  relation = relation or self:getFactionRelation(target)
  if relation.state == "friend" or relation.strategic == "counterweight" then return true end
  if relation.state ~= "unknown" or relation.confidence < 0.6 then return false end
  local mine = self.player.kingdom
  if mine == "unknown" and type(self.player.getMark) == "function" then
    mine = self.player:getMark("__heg_kingdom")
  end
  return mine and (relation.probabilities[mine] or 0) >= 0.78 or false
end

-- 排序相关函数。
-- 众所周知AI要排序，再选出尽可能最佳的选项。
-- 这里提供了常见的完整排序和效率更高的不完整排序。
--=================================================

-- sorted_pairs 见 core/util.lua

---@param tab ServerPlayer[]
---@param key "hp"|"handcard"|"handcard_defense"|"value"|"taunt"|"defense"|"threat"
---@param reverse boolean?
function SmartAI:sortPlayers(tab, key, reverse)
end

---@param card integer|Card
---@param key "keep_value"|"use_value"|nil
---@return number
function SmartAI:getCardValue(card, key)
  if type(card) == "number" then
    card = safeCardById(card)
  end
  ---@cast card -integer

  if not card or not card.skill then return 0 end

  local strategy = self:findStrategyOfSkill(AI.CardSkillStrategy, card.skill.name)
  local ret = 0
  if strategy then
    -- TODO: 可能可以是function
    ret = strategy.keep_value or 0
  end

  -- TODO: 可能可以类似状态技一样给Room挂点状态技性质策略
  -- TODO: 这样那些策略会影响某些卡的keep value

  return ret
end

-- 将卡牌id数组按照某种估值从小到大原地排序
---@param ids integer[]
---@param key "keep_value"|"use_value"|"use_priority"
---@param reverse boolean? 是否反过来（从大到小）排序
function SmartAI:sortCards(ids, key, reverse)
  -- value_tab是必须的，因为table.sort每轮比较时都会调用一次fun(a,b)
  -- 太阳神卡慢的点之一就是没有提前计算出结果
  local value_tab = {}
  for _, id in ipairs(ids) do
    value_tab[id] = self:getCardValue(id)
  end

  table.sort(ids, function(a, b)
    local va, vb = value_tab[a], value_tab[b]
    if va == vb then return a < b end
    if reverse then
      return va > vb
    else
      return va < vb
    end
  end)
end

-- 基于事件的收益推理；内置事件
--=================================================

--- 传一个函数，函数里面模拟操作，返回一系列模拟操作后的收益
---@param fn fun(logic: AIGameLogic) 此函数放置想要的事件
function SmartAI:getBenefitOfEvents(fn)
  local logic = AIGameLogic:new(self)
  fn(logic)
  return logic.benefit
end

---------------------------------------------------------------------

-- 封装一些简单策略
-- ========================================

---@class AIAskToChooseCardsParams
---@field cards integer[] @ 被选择的牌
---@field skill_name string @ 请求发动的技能名
---@field data table @ 用moveCardTo的参数表示这些牌即将被用来做什么操作

--- 选牌
---@param params AIAskToChooseCardsParams @ 各种变量
---@return integer[], integer @ 返回本次选牌收益最大的一种情况，选择的卡牌和收益
function SmartAI:askToChooseCards(params)
  local skill_name, data = params.skill_name, params.data
  data.min = data.min or 1
  data.max = data.max or data.min
  local cards = table.simpleClone(params.cards)
  local ret, benefit = { }, -100000
  for _ = data.max, 1, -1 do
    local tmp_id, tmp_benefit = -1, -100000
    for _, id in ipairs(cards) do
      local v = self:getBenefitOfEvents(function(logic)
        logic:moveCardTo(id, data.toArea, data.target, data.reason, skill_name, nil, false, data.proposer)
      end)
      if v > tmp_benefit then
        tmp_id, tmp_benefit = id, v
      end
    end
    table.insertIfNeed(ret, tmp_id)
    benefit = benefit + tmp_benefit
    table.removeOne(cards, tmp_id)
  end
  return ret, benefit
end

---@class AIAskToChoosePlayersParams
---@field benefit_func function @ 计算选这些角色收益的函数
---@field basic_benefit integer? @ 基础收益，默认为0（如“突袭”的基础收益是放弃摸牌）

--- 选角色
---@param params AIAskToChoosePlayersParams @ 各种变量
---@return ServerPlayer[], integer @ 返回本次选角色收益最大的一种情况，选择的角色和收益
function SmartAI:askToChoosePlayers(params)
  params.skill_name = params.skill_name or ""
  if params.cancelable then
    params.min_num = 0
  else
    params.min_num = params.min_num or 1
  end
  params.max_num = params.max_num or params.min_num
  local players = table.simpleClone(params.targets or self:getEnabledTargets())
  local benefits = table.map(players, function(p)
    return { p, self:getBenefitOfEvents(function(logic)
      params.benefit_func(logic, p)
    end) }
  end)
  local total_benefit = params.basic_benefit or 0
  local targets = {}
  table.sort(benefits, function(a, b) return a[2] > b[2] end)
  for i, benefit in ipairs(benefits) do
    local p, val = table.unpack(benefit)
    if val < 0 and i > params.min_num then break end
    table.insert(targets, p)
    total_benefit = total_benefit + val
    if i == params.max_num then break end
  end
  if #targets == 0 then return {}, 0 end
  return targets, total_benefit
end

-- 局势分析
--========================================

-- AI需要“帮助”某玩家的程度
---@param target ServerPlayer
---@param key string?
---@return number
function SmartAI:needHelp(target, key)
  local keys = { "hp", "h", "e" }
  if key then
    keys = string.split(key, "|")
  end
  local n = 0
  if table.contains(keys, "hp") then
    n = n + 200 * (target.maxHp - target.hp - target.shield)
  end
  if table.contains(keys, "h") then
    if self:isHegemonyAI() and target ~= self.player then
      -- Opponents' hand counts are public; their card IDs are private.
      -- Use a neutral card-count estimate for unrevealed hand contents.
      if type(target.getHandcardNum) == "function" then
        n = n + target:getHandcardNum() * 25
      end
    else
      for _, id in ipairs(target:getCardIds("h")) do
        local valueAI = self:isHegemonyAI() and self or target.ai
        n = n + valueAI:getCardValue(id)
      end
    end
  end
  if table.contains(keys, "e") then
    for _, id in ipairs(target:getCardIds("e")) do
      local valueAI = self:isHegemonyAI() and self or target.ai
      n = n + valueAI:getCardValue(id)
    end
  end
  return n * self:getFactionAttitude(target)
end

return SmartAI
