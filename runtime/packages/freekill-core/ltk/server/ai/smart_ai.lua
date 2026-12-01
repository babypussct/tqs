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

function SmartAI:handleAskForUseActiveSkill()
  if not self.handler or not self.handler.skill_name then
    markFallback(self, "malformed_data")
    return ""
  end
  local name = self.handler.skill_name
  self._ai_metric_skill = name
  if self:isHegemonyAI() then
    if name == "choose_players_to_move_card_in_board" then
      return self:chooseBoardMovePair(self.data[4])
    end
    if name == "choose_players_skill" and self.data[2] == "#m_heg__zhangwu-vanguard" then
      HegemonyMarks.selectTarget(self)
      return self:doOKButton()
    end
    local reply = HegemonyTrigger.dashboard(self, name, self.data[4], self.data[2])
    if reply ~= nil then return reply end
  end

  -- Pindian requests use the generic choose_cards_skill dashboard rather than
  -- a registered skill name.  Select the BOT's highest public hand card here;
  -- opponent cards are never inspected.  Returning the handler's own reply
  -- keeps the existing raw-subcard protocol and validation path intact.
  if name == "choose_cards_skill" and type(self.data) == "table" and
      type(self.data[2]) == "string" and self.data[2]:startsWith("#askForPindian") then
    local best_id, best_number
    for _, id in ipairs(self:getEnabledCards()) do
      local card = safeCardById(id)
      if card and type(card.number) == "number" and
          (not best_id or card.number > best_number or
            (card.number == best_number and id < best_id)) then
        best_id, best_number = id, card.number
      end
    end
    if best_id then
      self:selectCard(best_id, true)
      return self:doOKButton()
    end
    markFallback(self, "no_decision")
    return ""
  end

  if name == "choose_cards_skill" and self:isHegemonyAI() and self.data[2] == "#ld__aocai-choose" then
    local cards = self:getEnabledCards()
    self:sortCards(cards, "keep_value")
    for _, id in ipairs(cards) do
      self:selectCard(id, true)
      local reply = self:doOKButton()
      if reply ~= "" then return reply end
      self:selectCard(id, false)
    end
    return ""
  end

  if name == "virtual_viewas" then
    local reply = self:tryOfferedVirtualCard()
    if reply then return reply end
  end

  local ai
  if self:currentSkill() then
    ai = self:findStrategyOfSkill(AI.ActiveStrategy, self:currentSkill().name)
  end
  if not ai then
    ai = self:findStrategyOfSkill(AI.ActiveStrategy, name)
  end
  if not ai then
    if self:isHegemonyAI() then
      local reply = HegemonyTrigger.mandatoryDashboard(self, name, self.data[4])
      if reply and reply ~= "" then return reply end
    end
    markFallback(self, "no_strategy")
    return ""
  end
  local _dbg_skill = ai.skill and ai.skill.name or "unknown"
  if self._debug then
    verbose(1, "正在询问技能：%s", _dbg_skill)
  end
  local ret, real_val = ai:makeReply(self)
  if (ret == nil or ret == "") and ai.skill_name ~= name then
    local dashboardStrategy = self:findStrategyOfSkill(AI.ActiveStrategy, name)
    if dashboardStrategy and dashboardStrategy ~= ai then
      self:unSelectAll()
      ret, real_val = dashboardStrategy:makeReply(self)
    end
  end
  -- A parent trigger can supply the strategy for a different active dashboard.
  -- The reply identifies the skill the request actually selected.
  if ai.skill_name ~= name and type(ret) == "table" and type(ret.card) == "table" and
      type(ret.card.skill) == "string" and ret.card.skill == ai.skill_name then
    ret.card.skill = name
  end
  if (not ret or ret == "") and self:isHegemonyAI() then
    local reply = HegemonyTrigger.mandatoryDashboard(self, name, self.data[4])
    if reply and reply ~= "" then return reply end
  end
  if self._debug then
    verbose(1, "%s: result_type=%s value_type=%s", _dbg_skill, type(ret), type(real_val))
  end
  return ret, real_val
end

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

local ActiveRequest = require "ltk.core.request_type.active_skill"

local function leaveSecondarySelection(ai)
  local handler = ai.handler
  local buffer = handler.selected_buffer
  ActiveRequest.doCancelButton(handler)
  handler:setupInteraction()
  if buffer.interaction ~= nil then
    handler:update("Interaction", "1", "click", buffer.interaction)
  end
  for _, id in ipairs(buffer.cards) do
    if table.contains(ai:getEnabledCards(), id) then ai:selectCard(id, true) end
  end
  for _, id in ipairs(buffer.targets) do
    local target = safePlayerById(ai.room, id)
    if target and table.contains(ai:getEnabledTargets(), target) then ai:selectTarget(target, true) end
  end
end

local function finishViewAs(ai, targets)
  for _, target in ipairs(targets) do
    if not table.contains(ai:getSelectedTargets(), target) then
      if not table.contains(ai:getEnabledTargets(), target) then return end
      ai:selectTarget(target, true)
    end
  end
  if not ai:okButtonEnabled() then return end
  local reply = ai.handler:doOKButton()
  if reply and ai.handler.sub_selection_flag then
    ai.mem.secondaryReplies = ai.mem.secondaryReplies or {}
    ai.mem.secondaryReplies[reply] = true
  end
  return reply
end

-- Walk only the enabled choices in each dashboard stage.
local function isViewAsMenu(name, spec)
  return spec and (spec.type == "cardname" or spec.type == "combo" or
    (spec.type == "custom" and name == "ld__yigui"))
end

local function visitViewAsCards(ai, name, visit)
  local handler, skill = ai.handler, Fk.skills[name]
  if type(handler.getUsingCard) ~= "function" or not skill or not skill:isInstanceOf(ViewAsSkill)
      or skill.click_count or not ai:isHegemonyAI() then return end
  local interaction = skill.interaction
  local previous, previousSpec
  if interaction then previous, previousSpec = interaction.data, interaction.spec end
  if ai:getSelectedSkill() ~= name then ai:selectSkill(name, true) end
  if ai:getSelectedSkill() ~= name then return end

  local extra = name == "virtual_viewas" and handler.extra_data
  local hasVirtualMenu = extra and (extra.namebox or #extra.all_choices > 1)
  local budget
  local function visitCurrentCard()
    local card = handler:getUsingCard()
    if card then
      local buffer = handler.sub_selection_flag and handler.selected_buffer
      return visit(card, interaction and interaction.data, buffer and buffer.cards or ai:getSelectedCards())
    end
  end
  local function visitSecondary()
    budget = budget - 1
    local result = visitCurrentCard()
    if result then return result end
    local choices = ai:getEnabledCards()
    table.sort(choices)
    for _, id in ipairs(choices) do
      if budget <= 0 then break end
      ai:selectCard(id, true)
      result = visitSecondary()
      if result then return result end
      ai:selectCard(id, false)
    end
  end
  local function search()
    budget = budget - 1
    if skill.sub_data and ai:okButtonEnabled() and budget > 0 then
      handler:doOKButton()
      if handler.sub_selection_flag then
        local result = visitSecondary()
        leaveSecondarySelection(ai)
        if result then return result end
      end
    end
    if hasVirtualMenu then
      local filter = extra.card_filter
      if #ai:getSelectedCards() >= filter.n[1] then
        for _, choice in ipairs(extra.choices) do
          if budget <= 0 then break end
          budget = budget - 1
          interaction.data = choice
          handler:initiateTargets()
          visitCurrentCard()
        end
        interaction.data = nil
        handler:initiateTargets()
      end
    elseif not skill.sub_data then
      local result = visitCurrentCard()
      if result then return result end
    end
    local candidates = ai:getEnabledCards()
    ai:sortCards(candidates, "keep_value")
    for _, id in ipairs(candidates) do
      if budget <= 0 then break end
      ai:selectCard(id, true)
      local result = search()
      if result then return result end
      ai:selectCard(id, false)
    end
  end
  local result
  if interaction and not extra then
    local item = handler.scene:getAllItems("Interaction")["1"]
    local spec = item and item.spec
    if not item and (name == HegemonyMarks.companion or name == HegemonyMarks.wild) then
      budget = 1
      result = search()
    elseif isViewAsMenu(name, spec) and type(spec.choices) == "table" then
      local perChoice = math.max(1, math.min(32, 96 // math.max(#spec.choices, 1)))
      for index, choice in ipairs(spec.choices) do
        if index > 96 then break end
        if type(choice) == "string" then
          handler:update("Interaction", "1", "click", choice)
          if name == "ld__yigui" then
            -- Each soul offers a single universal-card template. The generic
            -- recursive budget can discard legal names when many souls exist.
            local templates = ai:getEnabledCards()
            table.sort(templates)
            for _, id in ipairs(templates) do
              ai:selectCard(id, true)
              result = visitCurrentCard()
              if result then break end
              ai:selectCard(id, false)
            end
          else
            budget = perChoice
            result = search()
          end
          if result then break end
        end
      end
    end
  else
    budget = 64
    result = search()
  end
  ai:unSelectAll()
  if interaction then interaction.data, interaction.spec = previous, previousSpec end
  return result
end

function SmartAI:tryOfferedVirtualCard()
  local handler = self.handler
  local extra = handler.extra_data
  if not extra or type(extra.all_choices) ~= "table" or #extra.all_choices == 0
      or type(extra.choices) ~= "table" or type(extra.card_filter) ~= "table" or
      type(extra.card_filter.n) ~= "table" or
      (extra.fix_user and extra.fix_user ~= self.player.id) then return end
  local best, bestValue = nil, handler.cancelable and 0 or -math.huge
  visitViewAsCards(self, handler.skill_name, function(card, _, subcards)
    local cardSkill = card:getSkill(self.player)
    local strategy = cardSkill and self:findStrategyOfSkill(AI.CardSkillStrategy, cardSkill.name)
    if not strategy then return end
    local targets, value = strategy:chooseTargets(self)
    self:unSelectAllTargets()
    if not targets or value == nil or value == -100000 then return end
    if not extra.card_filter.fake_subcards then
      for _, id in ipairs(subcards) do value = value - 12 * self:getCardValue(id) end
    end
    if value > bestValue then
      local reply = finishViewAs(self, targets)
      self:unSelectAllTargets()
      if reply then best, bestValue = reply, value end
    end
  end)
  if best then self._last_ai_reply = best end
  return best
end

local function replayViewAsCandidate(ai, name, reply)
  local skill = Fk.skills[name]
  if not ai:isHegemonyAI() or not skill or not skill:isInstanceOf(ViewAsSkill)
      or skill.click_count then return reply end
  if reply.card.skill ~= name then return end
  if reply.targets ~= nil and type(reply.targets) ~= "table" then return end
  if not skill.sub_data and reply.card_objs ~= nil then return end
  local interaction = skill.interaction
  local previous, previousSpec
  if interaction then previous, previousSpec = interaction.data, interaction.spec end
  local function replay()
    if ai:getSelectedSkill() ~= name then
      if not table.contains(ai:getEnabledSkills(), name) then return end
      ai:selectSkill(name, true)
    end
    if ai:getSelectedSkill() ~= name then return end
    if interaction then
      local item = ai.handler.scene:getAllItems("Interaction")["1"]
      local spec = item and item.spec
      if not isViewAsMenu(name, spec) then
        return ai:validateReply(ai.command, ai.data, reply) and reply or nil
      end
      if not table.contains(spec.choices or Util.DummyTable, reply.interaction_data) then return end
      ai.handler:update("Interaction", "1", "click", reply.interaction_data)
    end
    for _, id in ipairs(reply.card.subcards) do
      if not table.contains(ai:getEnabledCards(), id) then return end
      ai:selectCard(id, true)
    end
    if skill.sub_data then
      if type(reply.card_objs) ~= "table" or not ai:okButtonEnabled() then return end
      ai.handler:doOKButton()
      if not ai.handler.sub_selection_flag then return end
      for _, encoded in ipairs(reply.card_objs) do
        local ok, desired = pcall(function()
          return type(encoded) == "string" and cbor.decode(encoded) or encoded
        end)
        if not ok or not desired or not (type(desired) == "table" and desired.isInstanceOf and
            desired:isInstanceOf(Card)) then return end
        -- The menu is regenerated on confirmation. Compare the card payload
        -- with its new instance ID, and select only from this handler's menu.
        local id = table.find(ai:getEnabledCards(), function(cid)
          local offered = table.find(ai.handler.sub_cards, function(card)
            return Fk:currentRoom():getVirtCardId(card) == cid
          end)
          local oldId = desired.virt_id
          desired.virt_id = offered.virt_id
          local matches = cbor.encode(desired) == cbor.encode(offered)
          desired.virt_id = oldId
          return matches
        end)
        if not id then return end
        ai:selectCard(id, true)
      end
    end
    local targets = {}
    for _, id in ipairs(reply.targets or Util.DummyTable) do
      local target = safePlayerById(ai.room, id)
      if not target then return end
      table.insert(targets, target)
    end
    return finishViewAs(ai, targets)
  end
  local canonical = replay()
  if ai.handler.sub_selection_flag then leaveSecondarySelection(ai) end
  ai:unSelectAll()
  if interaction then interaction.data, interaction.spec = previous, previousSpec end
  return canonical
end

function SmartAI:handlePlayCard()
  if not self.handler then
    markFallback(self, "malformed_data")
    return ""
  end
  local active_strategy_list = {} ---@type AI.ActiveStrategy[]
  local view_as = {}
  do
    for _, sname in ipairs(self:getEnabledSkills()) do
      local ai = self:findStrategyOfSkill(AI.ActiveStrategy, sname)
      if ai then
        table.insert(active_strategy_list, ai)
      else
        table.insert(view_as, sname)
      end
    end

    local tmp = {}
    for _, id in ipairs(self:getEnabledCards()) do
      local cd = safeCardById(id)
      if cd and cd.skill then tmp[cd.skill.name] = true end
    end

    for sname in pairs(tmp) do
      local ai = self:findStrategyOfSkill(AI.CardSkillStrategy, sname)
      if ai then
        table.insert(active_strategy_list, ai)
      end
    end
  end

  if self._debug then
    verbose(1, "======== PlayCard evaluation started ========")
  end

  local best_ret, best_val, best_skill, count = "", -1, nil, 0
  local invalidStrategySkills = {}
  if self._debug then
    verbose(1, "目前的决策：直接取消(收益%g)", best_val)
  end
  for _, ai in fk.sorted_pairs(active_strategy_list, function(a) return a.use_priority end) do
    self:selectSkill(ai.skill_name, true)

    local ret, real_val = ai:makeReply(self)
    if self._debug then
      verbose(1, "%s: result_type=%s value_type=%s", ai.skill_name, type(ret), type(real_val))
    end
    real_val = real_val or -100000

    if ret ~= nil and ret ~= "" and type(ret) ~= "table" then
      table.insert(invalidStrategySkills, ai.skill_name)
      ret = ""
      real_val = -100000
    end

    if type(ret) == "table" and type(ret.card) == "table" and
        type(ret.card.subcards) == "table" and self:isHegemonyAI() then
      self:unSelectAll()
      ret = replayViewAsCandidate(self, ai.skill_name, ret)
      if not ret then
        table.insert(invalidStrategySkills, ai.skill_name)
        table.insertIfNeed(view_as, ai.skill_name)
        real_val = -100000
      end
    end

    if best_val < real_val then
      if self._debug then
        verbose(1, "candidate replaced value=%g => %g", best_val, real_val)
      end
      best_ret, best_val = ret, real_val
      -- Keep the winning strategy name as bounded metric provenance.  The
      -- serialized PlayCard reply may contain only a numeric card id, so the
      -- base AI cannot recover which skill produced it from the reply alone.
      -- This does not alter the selected reply or any gameplay legality.
      best_skill = ai.skill_name

      --只想20种比较好的决策
      count = count + 1
      if count > 20 then
        break
      end
    end
    self:unSelectAll()
  end

  -- A strategy can exit through the bounded comparison loop above.  Always
  -- clear the temporary UI selection so the next request starts cleanly.
  self:unSelectAll()

  local wineBenefit = 0
  if self:isHegemonyAI() then
    local reply, value, skill = HegemonyMarks.play(self)
    if reply and value > best_val then best_ret, best_val, best_skill = reply, value, skill end
    if table.contains(view_as, HegemonyMarks.wine) then
      local wine = Fk:cloneCard("analeptic")
      local strategy = self:findStrategyOfSkill(AI.CardSkillStrategy, wine:getSkill(self.player).name)
      if strategy and strategy.followUpBenefit then wineBenefit = strategy:followUpBenefit(self) end
    end
  end

  table.sort(view_as)
  for _, name in ipairs(view_as) do
    visitViewAsCards(self, name, function(card, interaction, subcards)
      local cardSkill = card:getSkill(self.player)
      local strategy = cardSkill and self:findStrategyOfSkill(AI.CardSkillStrategy, cardSkill.name)
      if not strategy then return end
      local targets, value = strategy:chooseTargets(self)
      self:unSelectAllTargets()
      if type(value) ~= "number" then return end
      if value == -100000 then return end
      if name == HegemonyMarks.wine then
        if wineBenefit <= 0 then return end
        value = wineBenefit
      end
      value = value - (HegemonyMarks.conversionCost(name, interaction) or HegemonyViewAs.cost(self, name, card, subcards))
      if value > math.max(best_val, 0) then
        local reply = finishViewAs(self, targets)
        self:unSelectAllTargets()
        if reply then best_ret, best_val, best_skill = reply, value, name end
      end
    end)
  end

  if best_val < 25 and self:isHegemonyAI() and self.handler.selectSpecialUse then
    local cards = self:getEnabledCards()
    self:sortCards(cards, "keep_value")
    for _, id in ipairs(cards) do
      local card = safeCardById(id)
      if card and table.contains(card.special_skills or Util.DummyTable, "recast") then
        self:selectCard(id, true)
        local item = self.handler.scene:getAllItems("SpecialSkills")["1"]
        if item and table.contains(item.skills or Util.DummyTable, "recast") then
          self.handler:update("SpecialSkills", "1", "click", "recast")
          local reply = self:doOKButton()
          if reply ~= "" then
            self._ai_metric_skill = "recast"
            return reply
          end
        end
        self:unSelectAll()
      end
    end
  end

  if best_val >= 0 and best_ret ~= "" then
    if self.mem and self.mem.secondaryReplies and self.mem.secondaryReplies[best_ret] then self._last_ai_reply = best_ret end
    self._ai_metric_skill = best_skill or self._ai_metric_skill
    recordPrompt4StrategyIssues(self, invalidStrategySkills, true)
    if self._debug then
      verbose(1, "best PlayCard result_type=%s", type(best_ret))
    end
    return best_ret
  end

  recordPrompt4StrategyIssues(self, invalidStrategySkills, false)
  if #invalidStrategySkills > 0 then
    self._ai_metric_skill = invalidStrategySkills[1]
    markFallback(self, "invalid_strategy_reply")
  end

  return ""
end

---------------------------------------------------------------------

-- 其他交互：不涉及面板而是基于弹窗式的交互
-- SkillAI里面每个command给个方法
-- ========================================

function SmartAI:handleAskForCardChosen(data)
  if type(data) ~= "table" then
    markFallback(self, "malformed_data")
    return ""
  end
  local target, card_data, prompt, skill_name = table.unpack(data)
  local reason = type(skill_name) == "string" and skill_name ~= "" and skill_name or
    cardChosenReason(prompt)
  if not reason then
    markFallback(self, "malformed_prompt")
    return ""
  end
  self._ai_metric_skill = reason
  -- The current strategy registry names this request type ChooseCardStrategy;
  -- accept the historical alias when a runtime provides one.
  local card_strategy_type = AI.CardChosenStrategy or AI.ChooseCardStrategy
  local ai = self:findStrategyOfSkill(card_strategy_type, reason)
  if ai then
    if self._debug then
      verbose(1, "asking skill=%s", ai.skill_name)
    end
    local ret, real_val = ai:makeReply(self)
    if self._debug then
      verbose(1, "%s: result_type=%s value_type=%s", ai.skill_name, type(ret), type(real_val))
    end
    return ret
  end
  if self:isHegemonyAI() then
    if type(card_data) == "string" and type(target) == "table" then
      local obtain = reason == "snatch_skill" or reason == "fankui" or reason == "ld__simazhao__fankui"
      local id = self:chooseBoardCard(target, card_data, obtain)
      if id then return id end
    elseif reason == "#rob__jink_skill" or reason == "#kylin_bow_skill" or
        reason == "unworthy_continuation_skill" or reason == "reveal_intention_skill" then
      local best, value
      local recipient = reason == "reveal_intention_skill" and
        safePlayerById(self.room, promptPart(prompt, 3)) or
        reason == "unworthy_continuation_skill" and self.player or nil
      local groups = type(card_data) == "table" and card_data.card_data or {}
      if recipient then
        local offers = {}
        for _, group in ipairs(groups) do table.insertTable(offers, group[2]) end
        local choice = Equipment.chooseOffer(self, offers, recipient,
          self:getFactionAttitude(recipient), recipient == self.player)
        if choice then return choice end
      end
      for _, group in ipairs(groups) do
        for _, id in ipairs(group[2]) do
          local card = safeCardById(id)
          if card and card.type == Card.TypeEquip then
            local score = Equipment.value(self, card, false)
            if not best or score > value then best, value = id, score end
          end
        end
      end
      if best then return best end
    end
  end
  markFallback(self, "no_strategy")
  return ""
end

-- A blind hand selection is represented by the engine's -1 sentinel.
-- Only the recipient's hand and public zones are scored by physical ID.
local function armorRemovalFollowUp(ai, target, armorId)
  local actor = ai.player
  if ai.room.current ~= actor or actor.phase ~= Player.Play or not ai:isEnemy(target) then return 0 end
  local seen, bestImmediate, bestAfter = {}, 0, 0
  for _, id in ipairs(actor:getCardIds("h")) do
    local slash = Fk:getCardById(id)
    local key = slash.name .. ":" .. slash.color
    if slash.trueName == "slash" and not seen[key] and actor:canUse(slash) then
      seen[key] = true
      for _, victim in ipairs(ai.room.alive_players) do
        if ai:isEnemy(victim) and actor:canUseTo(slash, victim) then
          local before = ai:getBenefitOfEvents(function(logic)
            logic:useCard{from = actor, tos = {victim}, card = slash}
          end)
          bestImmediate = math.max(bestImmediate, before)
          local after = ai:getBenefitOfEvents(function(logic)
            logic.removedEquipment[armorId] = true
            logic:useCard{from = actor, tos = {victim}, card = slash}
          end)
          bestAfter = math.max(bestAfter, after)
        end
      end
    end
  end
  return math.min(150, math.max(0, bestAfter - bestImmediate))
end

function SmartAI:chooseBoardCard(target, areas, obtain)
  if type(target.getHandcardNum) ~= "function" then return end
  local attitude = self:getFactionAttitude(target)
  local pickup = obtain and 32 or 0
  local best, value
  if areas:find("h", 1, true) and target:getHandcardNum() > 0 then
    if target == self.player then
      local hand = target:getCardIds("h")
      self:sortCards(hand, "keep_value")
      best, value = hand[1], -12 * self:getCardValue(hand[1])
    else
      best, value = -1, pickup - 37 * attitude
    end
  end
  if areas:find("e", 1, true) then
    for _, id in ipairs(target:getCardIds("e")) do
      local card = target:getVirtualEquip(id) or Fk:getCardById(id)
      local score = pickup - Equipment.publicLoss(card, target) * attitude
      if card.sub_type == Card.SubtypeArmor and card.name ~= "silver_lion" then
        score = score + armorRemovalFollowUp(self, target, id)
      end
      if not best or score > value then best, value = id, score end
    end
  end
  if areas:find("j", 1, true) then
    for _, id in ipairs(target:getCardIds("j")) do
      local card = target:getVirtualEquip(id) or Fk:getCardById(id)
      local score = AIGameLogic.delayedTrickPressure(card, target) * attitude
      if not best or score > value then best, value = id, score end
    end
  end
  return best, value
end

function SmartAI:estimateBoardCardRemoval(from, target, obtain)
  if from == self.player then
    local _, value = self:chooseBoardCard(target, "hej", obtain)
    return (value or 0) - 22
  end
  local attitude = self:getFactionAttitude(target)
  local actor = self:getFactionAttitude(from)
  if actor * attitude > 0 and #target:getCardIds("j") > 0 then return 90 * attitude end
  return -45 * attitude + (obtain and 32 * actor or 0)
end

-- View-as skills are exposed as SkillButton choices on both AskForUseCard and
-- AskForResponseCard.  The old legacy `fk.ai_skills` table is intentionally
-- empty in the current LTK path, so route registered ActiveStrategy objects
-- through the real request handler instead of falling back to the first raw
-- card.  Keep the candidate set to enabled server-provided skill buttons and
-- replay the winning selection through the handler before returning it.
local function tryActiveSkillStrategies(self, explicit_names)
  -- Some request tests and legacy integrations intentionally provide a
  -- lightweight handler without a dashboard scene.  There is no safe way to
  -- enumerate skill buttons in that shape; let the existing physical-card
  -- fallback handle it instead of turning a valid response into an AI
  -- exception.
  if not self.handler or not self.handler.scene or
      type(self.handler.scene.getAllItems) ~= "function" then
    return nil
  end
  local names = {}
  if type(explicit_names) == "table" then
    for _, name in ipairs(explicit_names) do
      if type(name) == "string" and name ~= "" then table.insertIfNeed(names, name) end
    end
  else
    for _, name in ipairs(self:getEnabledSkills()) do
      table.insertIfNeed(names, name)
    end
  end
  if self.handler and type(self.handler.skill_name) == "string" and self.handler.skill_name ~= "" then
    table.insertIfNeed(names, self.handler.skill_name)
  end
  table.sort(names)

  local best_reply, best_value = nil, -100000
  for _, name in ipairs(names) do
    local strategy = self:findStrategyOfSkill(AI.ActiveStrategy, name)
    if strategy then
      self:unSelectAll()
      if not self.handler.skill_name or self.handler.skill_name ~= name then
        self:selectSkill(name, true)
      end
      local reply, value = strategy:makeReply(self)
      self:unSelectAll()
      value = type(value) == "number" and value or -100000
      if type(reply) == "table" and type(reply.card) == "table" and
          type(reply.card.subcards) == "table" and value > best_value then
        local candidate = replayViewAsCandidate(self, name, reply)
        if candidate then
          best_reply, best_value = candidate, value
        else
          self.mem.rejectedResponseSkills = self.mem.rejectedResponseSkills or {}
          self.mem.rejectedResponseSkills[name] = true
        end
      end
    end
  end

  if self.mem and self.mem.secondaryReplies and self.mem.secondaryReplies[best_reply] then self._last_ai_reply = best_reply end
  return best_reply
end

function SmartAI:handleAskForSkillInvoke(data)
  if type(data) ~= "table" or type(data[1]) ~= "string" then
    markFallback(self, "malformed_data")
    return ""
  end
  local skillName, prompt = data[1], data[2]
  self._ai_metric_skill = skillName
  if self:isHegemonyAI() then
    local accepted = self.acceptedTriggerCost
    local costSkill = self.room.current_cost_skill
    if accepted and (prompt == nil or prompt == "") and costSkill == accepted.skill and
        costSkill.name == skillName and self.room.logic:getCurrentEvent() == accepted.event and
        self.player:isFakeSkill(costSkill) then
      return "1"
    end
    local invoke = HegemonyMarks.invoke(self, skillName, prompt)
    if invoke == nil then invoke = HegemonyTrigger.invoke(self, skillName, prompt) end
    if invoke ~= nil then return invoke and "1" or "" end
  end
  local ai = self:findStrategyOfSkill(AI.InvokeStrategy, skillName)
  if ai then
    if self._debug then
      verbose(1, "asking skill=%s", skillName)
    end
    local ret = ai:makeReply(self)
    if self._debug then
      verbose(1, "%s: result_type=%s", skillName, type(ret))
    end
    return ret == true and "1" or ""
  else
    markFallback(self, "no_strategy")
    return ""
  end
end

function SmartAI:handleAskForChoice(data)
  if type(data) ~= "table" then
    markFallback(self, "malformed_data")
    return ""
  end
  local choices, allChoices, skillName, prompt = table.unpack(data)
  if type(choices) ~= "table" or #choices == 0 or type(skillName) ~= "string" then
    markFallback(self, "malformed_data")
    return ""
  end
  self._ai_metric_skill = skillName
  if self:isHegemonyAI() then
    local choice = HegemonyMarks.choice(self, skillName, choices, promptPart(prompt, 1),
      safePlayerById(self.room, promptPart(prompt, 3))) or HegemonyTrigger.choice(self, skillName, choices, prompt)
    if choice then return choice end
  end
  if skillName == "replace_equip" and self:isHegemonyAI() then
    local choice = Equipment.chooseReplacement(self, choices)
    if choice then return choice end
  end
  local ai = self:findStrategyOfSkill(AI.ChoiceStrategy, skillName)
  local card = Fk.all_card_types[skillName]
  if not ai and card and card.skill then
    ai = self:findStrategyOfSkill(AI.ChoiceStrategy, card.skill.name)
  end
  if not ai and self:isHegemonyAI() then
    local choice = HegemonyActive.choose(self, skillName, choices)
    if choice then return choice end
  end
  if ai then
    if self._debug then
      verbose(1, "asking skill=%s choice_count=%d", ai.skill_name, #choices)
    end
    local ret, real_val = ai:makeReply(self)
    if self._debug then
      verbose(1, "%s: result_type=%s value_type=%s", ai.skill_name, type(ret), type(real_val))
    end
    if type(ret) == "string" and table.contains(choices, ret) then
      return ret
    end
    markFallback(self, ret == nil and "no_decision" or "invalid_strategy_reply")
    return choices[1]
  else
    markFallback(self, "no_strategy")
    return choices[1]
  end
end

function SmartAI:handleAskForPoxi(data)
  if self:isHegemonyAI() then
    local reply = HegemonyTrigger.poxi(self, data)
    if reply == nil then reply = HegemonyRequests.choosePoxi(self, data) end
    if reply ~= nil then
      self._ai_metric_skill = data.type
      return reply
    end
  end
  markFallback(self, "unsupported_command")
  return ""
end

function SmartAI:handleAskForArrangeCards(data)
  if self:isHegemonyAI() then return HegemonyRequests.arrange(self, data) end
  markFallback(self, "unsupported_command")
  return ""
end

function SmartAI:handleAskForGeneral(data)
  if self:isHegemonyAI() then return HegemonyRequests.chooseGenerals(data) end
  markFallback(self, "unsupported_command")
  return ""
end

-- Multi-choice requests use a different wire shape from AskForChoice.  Keep
-- single-choice skill strategies where applicable, then make a conservative
-- selection from the exact options supplied by the server.
local function replyToSelectionList(ai, data)
  if type(data) ~= "table" or type(data[1]) ~= "table" or
    type(data[3]) ~= "table" then
    markFallback(ai, "malformed_data")
    return ""
  end
  local choices, limits = data[1], data[3]
  local min_num, max_num = limits[1], limits[2]
  if type(min_num) ~= "number" or min_num % 1 ~= 0 or min_num < 0 or
    type(max_num) ~= "number" or max_num % 1 ~= 0 or max_num < min_num then
    markFallback(ai, "malformed_data")
    return ""
  end

  if min_num == 1 and max_num == 1 and type(data[5]) == "string" then
    local skillName, prompt = data[5], data[6]
    local hegemony = ai:isHegemonyAI()
    if hegemony then
      local choice = skillName == "replace_equip" and Equipment.chooseReplacement(ai, choices) or
        HegemonyTrigger.choice(ai, skillName, choices, prompt)
      if choice then
        ai._ai_metric_skill = skillName
        return { choice }
      end
    end
    local original = ai.data
    ai.data = { choices, data[2], skillName, prompt }
    local ok, candidate, found = pcall(function()
      if skillName == "" then return end
      local strategy = ai:findStrategyOfSkill(AI.ChoiceStrategy, skillName)
      local card = Fk.all_card_types[skillName]
      if not strategy and card and card.skill then
        strategy = ai:findStrategyOfSkill(AI.ChoiceStrategy, card.skill.name)
      end
      if strategy then return strategy:makeReply(ai), true end
    end)
    ai.data = original
    if ok and found then
      if type(candidate) == "table" and #candidate == 1 then candidate = candidate[1] end
      if type(candidate) == "string" then
        for _, choice in ipairs(choices) do
          if candidate == choice then return { candidate } end
        end
      end
      markFallback(ai, "invalid_strategy_reply")
    elseif not ok then
      markFallback(ai, "invalid_strategy_reply")
    end
    if hegemony then
      local choice = HegemonyActive.choose(ai, skillName, choices)
      if choice then return { choice } end
    end
  end

  local selected, seen = {}, {}
  for _, choice in ipairs(choices) do
    if type(choice) ~= "string" then
      markFallback(ai, "malformed_data")
      return ""
    end
    if not seen[choice] then
      seen[choice] = true
      if #selected < min_num then table.insert(selected, choice) end
    end
  end
  if #selected < min_num then
    if data[4] == true then return {} end
    markFallback(ai, "no_decision")
    return ""
  end
  return selected
end

function SmartAI:handleAskForChoices(data)
  return replyToSelectionList(self, data)
end

function SmartAI:handleAskForOptions(data)
  return replyToSelectionList(self, data)
end

-- AG cards are visible to all players.  Use existing card evaluations when
-- available, otherwise keep the server's order as a deterministic baseline.
function SmartAI:handleAskForAG(data)
  if type(data) ~= "table" or type(data[1]) ~= "table" then
    markFallback(self, "malformed_data")
    return ""
  end
  local best_id, best_value
  local hegemony = self:isHegemonyAI() and type(self.player.getCardIds) == "function"
  local hasDodge = hegemony and table.find(self.player:getCardIds("h"), function(id)
    local card = safeCardById(id)
    return card and card.trueName == "jink"
  end)
  for _, id in ipairs(data[1]) do
    if type(id) ~= "number" or id % 1 ~= 0 then
      markFallback(self, "malformed_data")
      return ""
    end
    local ok, value = pcall(self.getCardValue, self, id, "use_value")
    if not ok or type(value) ~= "number" or value ~= value or
      value == math.huge or value == -math.huge then value = 0 end
    if hegemony then
      local card = safeCardById(id)
      if card and card.type == Card.TypeEquip then
        value = value + math.max(-2, math.min(4, Equipment.gain(self, card) / 30))
      elseif card and card.trueName == "peach" and self.player.hp <= 2 then
        value = value + 3
      elseif card and card.trueName == "jink" and not hasDodge then
        value = value + 1.5
      end
    end
    if not best_id or value > best_value then
      best_id, best_value = id, value
    end
  end
  return best_id or ""
end

-- Each position is paired with a card by its index in the native payload.
-- The base validator checks that pairing again before handing it to Room.
function SmartAI:scoreBoardMove(from, to, id)
  local card = from:getVirtualEquip(id) or safeCardById(id)
  if not card then return 0 end
  if card.type == Card.TypeEquip then
    local gain = Equipment.publicValue(card, to, false)
    if card.name == "wooden_ox" then gain = gain + 45 * #from:getPile("$sa_carriage") end
    return gain * self:getFactionAttitude(to) - Equipment.publicLoss(card, from) * self:getFactionAttitude(from)
  end
  if card.sub_type == Card.SubtypeDelayedTrick then
    local loss = AIGameLogic.delayedTrickPressure(card, from) * self:getFactionAttitude(from)
    if AIGameLogic.trickProtection(card, to) then return loss end
    return loss - AIGameLogic.delayedTrickPressure(card, to) * self:getFactionAttitude(to)
  end
  return 0
end

function SmartAI:chooseBoardMovePair(extra)
  if type(extra) ~= "table" then return "" end
  local sources = self:getEnabledTargets()
  table.sort(sources, function(a, b) return a.id < b.id end)
  local bestFrom, bestTo, bestValue
  for _, from in ipairs(sources) do
    self:selectTarget(from, true)
    local targets = self:getEnabledTargets()
    table.sort(targets, function(a, b) return a.id < b.id end)
    for _, to in ipairs(targets) do
      for _, id in ipairs(from:getCardIds(extra.flag or "ej")) do
        if not table.contains(extra.excludeIds or {}, id) and from:canMoveCardInBoardTo(to, id) then
          local score = self:scoreBoardMove(from, to, id)
          if not bestFrom or score > bestValue then bestFrom, bestTo, bestValue = from, to, score end
        end
      end
    end
    self:selectTarget(from, false)
  end
  if not bestFrom or (self.data[3] and bestValue <= 0) then return "" end
  self:selectTarget(bestFrom, true)
  self:selectTarget(bestTo, true)
  return self:doOKButton()
end

function SmartAI:handleAskForMoveCardInBoard(data)
  if type(data) ~= "table" or type(data.cards) ~= "table" or
    type(data.cardsPosition) ~= "table" or
    #data.cards ~= #data.cardsPosition then
    markFallback(self, "malformed_data")
    return ""
  end
  local players = {}
  if self:isHegemonyAI() and type(data.playerIds) == "table" then
    players[1] = safePlayerById(self.room, data.playerIds[1])
    players[2] = safePlayerById(self.room, data.playerIds[2])
  end
  local best, bestScore
  for i, id in ipairs(data.cards) do
    local pos = data.cardsPosition[i]
    if type(id) == "number" and id % 1 == 0 and (pos == 0 or pos == 1) then
      local from, to = players[pos + 1], players[2 - pos]
      local score = 0
      if from and to and type(from.getVirtualEquip) == "function" then
        score = self:scoreBoardMove(from, to, id)
      end
      if not best or score > bestScore then
        best, bestScore = { cardId = id, pos = pos }, score
      end
    end
  end
  return best or ""
end

-- The first regular choice is always legal for a permitted card selection.
-- Custom rankings can choose other choices through the base rule validator.
function SmartAI:handleAskForCardsAndChoice(data)
  if type(data) ~= "table" or type(data.cards) ~= "table" or
    type(data.choices) ~= "table" or type(data.disabled) ~= "table" then
    markFallback(self, "malformed_data")
    return ""
  end
  if data.filter_skel and data.filter_skel ~= "" then
    local skeleton = Fk.skill_skels[data.filter_skel]
    local filter = skeleton and skeleton.extra and skeleton.extra.choiceFilter
    if not self:isHegemonyAI() or type(filter) ~= "function" then
      markFallback(self, "no_strategy")
      return ""
    end
  end
  local min_num, max_num = data.min, data.max
  if type(min_num) ~= "number" or min_num % 1 ~= 0 or min_num < 0 or
    type(max_num) ~= "number" or max_num % 1 ~= 0 or max_num < min_num then
    markFallback(self, "malformed_data")
    return ""
  end
  local choice = data.choices[1]
  local prompt = type(data.prompt) == "string" and data.prompt or ""
  if self:isHegemonyAI() and prompt == "#ol_heg__zongpei-prey" and
      table.contains(data.cancel_choices or {}, "get_all") then
    return {cards = {}, choice = "get_all"}
  end
  if type(choice) ~= "string" then
    markFallback(self, "no_decision")
    return ""
  end

  -- 尚义's second step has already revealed the target's hand to this seat.
  -- Choose the most valuable legal black card when the optional discard is
  -- available; do not resolve any other hidden hand or alter the server rule.
  if type(data.prompt) == "string" and data.prompt:startsWith("#shangyi_card") then
    local best_id, best_value
    if max_num > 0 then
      for _, id in ipairs(data.cards) do
        if type(id) == "number" and id % 1 == 0 and not table.contains(data.disabled, id) then
          local value = self:getCardValue(id, "keep_value")
          if not best_id or value > best_value or (value == best_value and id < best_id) then
            best_id, best_value = id, value
          end
        end
      end
    end
    return { cards = best_id and { best_id } or {}, choice = choice }
  end

  local cards, seen = {}, {}
  for _, id in ipairs(data.cards) do
    if type(id) == "number" and id % 1 == 0 and not seen[id] then
      seen[id] = true
      if not table.contains(data.disabled, id) then
        table.insert(cards, id)
      end
    end
  end
  if #cards < min_num then
    markFallback(self, "no_decision")
    return ""
  end
  if self:isHegemonyAI() and prompt:startsWith("#guzheng-title:") then
    local target = safePlayerById(self.room, promptPart(prompt, 3))
    self:sortCards(cards, "keep_value", target ~= nil and self:isFriend(target) and target.hp <= 2)
  end
  return { cards = table.slice(cards, 1, min_num + 1), choice = choice }
end

-- Response-card requests can select a ViewAs skill (急救/龙胆/武圣 and
-- similar) through the same dashboard handler.  Prefer a legal strategy
-- reply; retain TrustAI's conservative physical-card fallback for skills that
-- have no bounded strategy yet.
local function tryViewAsResponse(self, pattern, selectTargets)
  if not self:isHegemonyAI() or not self.handler or type(self.handler.getUsingCard) ~= "function" then return end
  local expression = Exppattern:Parse(pattern)
  local names = self:getEnabledSkills()
  local selected = self:getSelectedSkill()
  if selected then table.insertIfNeed(names, selected) end
  table.sort(names)
  local best, bestValue, bestSkill
  for _, name in ipairs(names) do
    local rejected = self.mem and self.mem.rejectedResponseSkills
    local deferredCost = HegemonyViewAs.deferredCost(name)
    if deferredCost and (not best or -deferredCost > bestValue) then
      local skill = Fk.skills[name]
      if skill and skill.pattern and expression:matchExp(skill.pattern) then
        if self:getSelectedSkill() ~= name then self:selectSkill(name, true) end
        if self:getSelectedSkill() == name then
          local reply = self:doOKButton()
          if reply ~= "" then best, bestValue, bestSkill = reply, -deferredCost, name end
        end
        self:unSelectAll()
      end
    elseif not deferredCost and ((rejected and rejected[name]) or not self:findStrategyOfSkill(AI.ActiveStrategy, name)) then
      visitViewAsCards(self, name, function(card, interaction, subcards)
        if not expression:match(card) then return end
        local value = 0
        if selectTargets and not self:okButtonEnabled() then
          local cardSkill = card:getSkill(self.player)
          local strategy = cardSkill and self:findStrategyOfSkill(AI.CardSkillStrategy, cardSkill.name)
          if not strategy then return end
          local targets
          targets, value = strategy:chooseTargets(self)
          self:unSelectAllTargets()
          if value < 0 and self.handler.cancelable ~= false then return end
          for _, target in ipairs(targets) do self:selectTarget(target, true) end
        end
        value = value - (HegemonyMarks.conversionCost(name, interaction) or HegemonyViewAs.cost(self, name, card, subcards))
        if not best or value > bestValue then
          local reply = self:doOKButton()
          if reply ~= "" then best, bestValue, bestSkill = reply, value, name end
        end
        self:unSelectAllTargets()
      end)
    end
  end
  if best then
    self._last_ai_reply = best
    self._ai_metric_skill = bestSkill
  end
  return best
end

local function respondWithPhysicalCard(ai, pattern, rank)
  if ai.handler and ai.handler.skill_name then return end
  local cards = ai:getEnabledCards(pattern)
  local scores = {}
  for _, id in ipairs(cards) do scores[id] = rank(Fk:getCardById(id)) end
  table.sort(cards, function(a, b)
    return scores[a] > scores[b] or (scores[a] == scores[b] and a < b)
  end)
  for _, id in ipairs(cards) do
    ai:selectCard(id, true)
    local reply = ai:doOKButton()
    if reply ~= "" then return reply end
    ai:selectCard(id, false)
  end
end

local function dodgeRewardsEquip(ai, prompt)
  local prefix = promptPart(prompt, 1)
  local from = (prefix == "#slash-jink" or prefix == "#slash-jink-multi") and
    safePlayerById(ai.room, promptPart(prompt, 2))
  return from and ai:isEnemy(from) and table.find(from:getCardIds("e"), function(id)
    local card = safeCardById(id)
    return card and card.package and card.package.name == "nine_variations"
  end)
end

-- These conversions have a fixed cost, no menu, and can be used again on the
-- next response. Leave other conversions to their own runtime policies.
local repeatableResponseMaterials = {
  qingguo = 1, longdan = 1, hs__longdan = 1, wusheng = 1, hs__wusheng = 1, ["spear_skill&"] = 2,
}

-- Count disjoint material sets. A physical response and a conversion may
-- represent the same card, and two Spear responses cannot share material.
local function reserveIncompleteResponse(ai, data)
  if not ai:isHegemonyAI() or not ai.handler or not ai.handler.scene or ai.handler.skill_name then return false end
  local pattern, prompt = data[2], data[3]
  local prefix = promptPart(prompt, 1)
  local index, total
  if prefix == "#slash-jink-multi" then
    index, total = tonumber(promptPart(prompt, 4)), tonumber(promptPart(prompt, 5))
  elseif prefix == "#AskForResponseMultiCard" then
    local expected = promptPart(prompt, 4)
    if expected == "slash" or expected == "jink" then
      index, total = tonumber(promptPart(prompt, 5)), tonumber(promptPart(prompt, 6))
    end
  end
  if not index or not total or index % 1 ~= 0 or total % 1 ~= 0 or index < 1 or index >= total then return false end
  local cards = ai:getEnabledCards(pattern)
  if #cards >= total - index + 1 then return false end
  if prefix == "#slash-jink-multi" and dodgeRewardsEquip(ai, prompt) and table.find(cards, function(id)
    return Fk:getCardById(id).name == "rob__jink"
  end) then return false end
  local expression = Exppattern:Parse(pattern)
  -- Rebuild the plan from this request. A response can change the next
  -- request's hand, weapon or skills before the server asks again.
  local mayChange = false
  for _, skill in ipairs(ai.player:getAllSkills()) do
    local skeleton = skill:getSkeleton()
    for _, effect in ipairs(skeleton and skeleton.effect_spec_list or Util.DummyTable) do
      local event = effect[1]
      if event == fk.CardResponding or event == fk.CardRespondFinished or event == fk.CardUseFinished or
          event == fk.CardUsing or event == fk.AfterCardsMove then
        mayChange = true
      end
    end
  end

  local options = table.map(cards, function(id) return {materials = {id}, cost = ai:getCardValue(id)} end)
  local weapons = {}
  for _, weapon in ipairs(ai.player:getEquipCards(Card.SubtypeWeapon)) do
    if weapon.name == "spear" then table.insert(weapons, weapon:getEffectiveId()) end
  end
  for name in pairs(ai.handler.scene:getAllItems("SkillButton")) do
    local skill = Fk.skills[name]
    if skill and skill:isInstanceOf(ViewAsSkill) and skill.pattern and expression:matchExp(skill.pattern) then
      local size = repeatableResponseMaterials[name]
      if not size or skill.interaction or skill.sub_data or skill.click_count then
        mayChange = true
      elseif table.contains(ai:getEnabledSkills(), name) then
        ai:selectSkill(name, true)
        local initial = #ai:getEnabledCards()
        ai:unSelectAll()
        -- visitViewAsCards gives ordinary skills 64 nodes. These limits fit
        -- the entire selection tree inside that bound for these recipes.
        if initial > (size == 1 and 32 or 6) then return false end
        local seen = {}
        visitViewAsCards(ai, name, function(card)
          if not expression:match(card) or not ai:okButtonEnabled() then return end
          local materials = ai:getSelectedCards()
          local sorted = table.simpleClone(materials)
          table.sort(sorted)
          local key = table.concat(sorted, "+")
          if not seen[key] then
            local cost = 0
            for _, id in ipairs(materials) do cost = cost + ai:getCardValue(id) end
            seen[key] = true
            table.insert(options, {materials = materials, skill = name, cost = cost,
              requires = name == "spear_skill&" and weapons or nil})
          end
        end)
      end
    end
  end

  -- Keep known one-card resources first, then select a conversion that is
  -- part of a complete answer rather than blindly picking the first pair.
  table.sort(options, function(a, b)
    if #a.materials ~= #b.materials then return #a.materials < #b.materials end
    if (a.skill == nil) ~= (b.skill == nil) then return a.skill == nil end
    if a.cost ~= b.cost then return a.cost < b.cost end
    if a.materials[1] ~= b.materials[1] then return a.materials[1] < b.materials[1] end
    if a.materials[2] ~= b.materials[2] then return a.materials[2] < b.materials[2] end
    return (a.skill or "") < (b.skill or "")
  end)
  local used, budget = {}, 512
  local function pack(remaining)
    if remaining == 0 then return true end
    for _, option in ipairs(options) do
      budget = budget - 1
      if budget <= 0 then return false end
      if (not option.requires or table.find(option.requires, function(id) return not used[id] end)) and
          not table.find(option.materials, function(id) return used[id] end) then
        for _, id in ipairs(option.materials) do used[id] = true end
        if pack(remaining - 1) then return true, option end
        for _, id in ipairs(option.materials) do used[id] = nil end
      end
    end
    return false
  end
  local remaining = total - index + 1
  if #options < remaining then return not mayChange end
  local possible, option = pack(remaining)
  if not possible then return not mayChange and budget > 0 end
  if option.skill then
    return false, replayViewAsCandidate(ai, option.skill, {
      card = {skill = option.skill, subcards = option.materials},
      targets = {},
    })
  end
  ai:selectCard(option.materials[1], true)
  local reply = ai:doOKButton()
  ai:unSelectAll()
  return false, reply ~= "" and reply or nil
end

local function currentCardEffect(ai)
  local logic = ai.room and ai.room.logic
  local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
  if not event or type(event.findParent) ~= "function" then return end
  event = event:findParent(GameEvent.CardEffect, true)
  return event and event.data
end

function SmartAI:estimatePublicCardEffect(effect, target)
  if not effect or not effect.card or not target then return end
  if effect.card.sub_type == Card.SubtypeDelayedTrick then
    return -AIGameLogic.delayedTrickPressure(effect.card, target) * self:getFactionAttitude(target)
  end
  local skill = effect.card.skill
  local strategy = skill and self:findStrategyOfSkill(AI.CardSkillStrategy, skill.name)
  if not strategy then return end
  local estimate = table.simpleClone(effect)
  estimate.from, estimate.to, estimate.card = effect.from, target, effect.card
  estimate.extra_data = effect.extra_data and table.simpleClone(effect.extra_data)
  return self:getBenefitOfEvents(function(simulation)
    if not simulation:isCardEffectBlocked(estimate.card, target, estimate.from) then
      simulation:predictCardEffect(strategy, estimate)
    end
  end)
end

function SmartAI:shouldNullifyFaction(effect)
  local current = effect and effect.to
  if not self:isHegemonyAI() or not current or current.kingdom == "unknown" then return false end
  local H = require "packages.hegemony.util"
  local targets = effect.tos or Util.DummyTable
  local position = table.indexOf(targets, current)
  if position < 1 or position >= #targets then return false end
  local alreadyNullified = effect.use and effect.use.nullifiedTargets or Util.DummyTable
  local useful = false
  for index = position + 1, #targets do
    local target = targets[index]
    if not target.dead and not table.contains(alreadyNullified, target) and
        H.compareKingdomWith(target, current) then
      local value = self:estimatePublicCardEffect(effect, target)
      if type(value) ~= "number" or value >= 0 then return false end
      useful = true
    end
  end
  return useful
end

-- Counter-nullifications have no player target. Follow the server's live
-- effect links so the actual trick and its public target decide the sign.
local function liveNullificationBenefit(ai)
  local effect = currentCardEffect(ai)
  local sign, seen, againstTrick = 1, {}, true
  while effect and effect.card and effect.card.trueName == "nullification" do
    if seen[effect] then return end
    seen[effect], sign = true, -sign
    effect = effect.responseToEvent
    againstTrick = false
  end
  if not effect then return end
  local value = ai:estimatePublicCardEffect(effect, effect.to)
  if type(value) == "number" then return sign * value, againstTrick and effect or nil end
end

function SmartAI:handleAskForResponseCard(data)
  if type(data) ~= "table" or type(data[2]) ~= "string" then
    markFallback(self, "malformed_data")
    return ""
  end
  local reserve, planned = reserveIncompleteResponse(self, data)
  if reserve then return "" end
  if planned then return planned end
  local expected = promptPart(data[3], 1) == "#AskForResponseMultiCard" and promptPart(data[3], 4) or data[2]
  if self:isHegemonyAI() and (expected == "slash" or expected == "jink") then
    local reply = respondWithPhysicalCard(self, data[2], function(card)
      return card.name == expected and 1 or 0
    end)
    if reply then return reply end
  end
  local reply = tryActiveSkillStrategies(self)
  if reply then return reply end
  local physical = TrustAI.handleAskForResponseCard(self, data)
  if physical ~= "" then return physical end
  self:unSelectAll()
  return tryViewAsResponse(self, data[2]) or ""
end

function SmartAI:handleAskForUseCard(data)
  if type(data) ~= "table" or type(data[2]) ~= "string" then
    markFallback(self, "malformed_data")
    return ""
  end
  local card_ids = self:getEnabledCards()
  local skill_name, pattern, prompt = data[1], data[2], data[3]
  local extra_data = type(data[5]) == "table" and data[5] or {}
  local hegemony = self:isHegemonyAI()
  local reserve, planned = reserveIncompleteResponse(self, data)
  if reserve then return "" end
  if planned then return planned end
  local rescue = hegemony and (extra_data.analepticRecover == true or
    promptPart(prompt, 1) == "#AskForPeaches" or promptPart(prompt, 1) == "#AskForPeachesSelf")
  if rescue then
    local id = promptPart(prompt, 1) == "#AskForPeachesSelf" and self.player.id or
      (extra_data.must_targets and extra_data.must_targets[1]) or peachTargetId(prompt)
    local target = safePlayerById(self.room, id)
    local relation = target and self:getFactionRelation(target)
    if not relation or not self:shouldProtect(target, relation) then return "" end
    -- Avoid spending a rescue on a temporary partner when we are also
    -- vulnerable or the first Peach alone cannot pull them out of dying.
    if relation.strategic == "counterweight" and (self.player.hp <= 1 or target.hp < 0) then return "" end
    local reply = respondWithPhysicalCard(self, pattern, function(card)
      return target == self.player and card.trueName == "analeptic" and 1 or 0
    end)
    return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
  end
  local prefix = promptPart(prompt, 1)
  if pattern == "jink" or (hegemony and (prefix == "#slash-jink" or prefix == "#slash-jink-multi")) then
    if hegemony then
      local reward = dodgeRewardsEquip(self, prompt)
      local reply = respondWithPhysicalCard(self, pattern, function(card)
        return card.name == "rob__jink" and (reward and 1 or -1) or 0
      end)
      return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
    end
    -- A native BOT may hold non-Jink cards before its reserved Jink.  Filter
    -- through the server-provided pattern before selecting; trying the first
    -- hand card made a legal Jink response look like a no-decision fallback.
    for _, id in ipairs(self:getEnabledCards(pattern)) do
      self:selectCard(id, true) -- 默认按下卡牌后直接可确定 懒得管了
      local reply = self:doOKButton()
      if reply ~= "" then return reply end
      self:selectCard(id, false)
    end
    return tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
  elseif pattern == "nullification" then
    local liveBenefit, effect
    if hegemony then liveBenefit, effect = liveNullificationBenefit(self) end
    if type(liveBenefit) == "number" then
      if liveBenefit >= 0 then return "" end
      local preferFaction = effect ~= nil and self:shouldNullifyFaction(effect)
      local reply = respondWithPhysicalCard(self, pattern, function(candidate)
        local faction = candidate.name == "heg__nullification"
        return faction == preferFaction and 1 or 0
      end)
      return reply or tryActiveSkillStrategies(self) or tryViewAsResponse(self, pattern) or ""
    end
    if hegemony and promptPart(prompt, 1) == "#AskForNullificationWithoutTo" then return "" end
    local from, to, card
    if extra_data.effectFrom then
      from = safePlayerById(self.room, extra_data.effectFrom)
      if extra_data.effectCardId then
        card = safeCardById(extra_data.effectCardId)
      end
    elseif extra_data.effectCardId then
      card = safeCardById(extra_data.effectCardId)
    end
    to = extra_data.effectTo or nullificationTargetId(prompt)
    if to then
      to = safePlayerById(self.room, to)
    end
    if not to then
      markFallback(self, "malformed_prompt")
      return ""
    end
    local should_use = false
    if hegemony and card and card.sub_type == Card.SubtypeDelayedTrick then
      should_use = self:estimatePublicCardEffect({card = card}, to) < 0
    elseif from and card then
      local benefit = self:getBenefitOfEvents(function(logic)
        logic:useCard{
          from = from,
          tos = { to },
          card = card,
        }
      end)
      should_use = benefit < 0
    else
      should_use = to and self:shouldProtect(to) or false
    end
    if should_use then
      local skill_reply = tryActiveSkillStrategies(self)
      if skill_reply then return skill_reply end
      for _, id in ipairs(card_ids) do
        self:selectCard(id, true)
        local reply = self:doOKButton()
        if reply ~= "" then return reply end
        self:selectCard(id, false)
      end
      return tryViewAsResponse(self, pattern) or ""
    end
    return ""
  elseif pattern:startsWith("peach") then
    local to = type(prompt) == "string" and prompt:startsWith("#AskForPeachesSelf")
      and self.player.id or peachTargetId(prompt)
    if to then
      to = safePlayerById(self.room, to)
      if to and self:shouldProtect(to) then
        local skill_reply = tryActiveSkillStrategies(self)
        if skill_reply then return skill_reply end
        for _, cd in ipairs(card_ids) do
          self:selectCard(cd, true)
          local reply = self:doOKButton()
          if reply ~= "" then return reply end
          self:selectCard(cd, false)
        end
        return tryViewAsResponse(self, pattern) or ""
      end
    end
    return ""
  end

  if hegemony and pattern == "slash" then
    local effect = currentCardEffect(self)
    local collateral = promptPart(prompt, 1) == "#collateral-slash" or
      (effect and effect.card and effect.card.name == "collateral")
    if collateral then
      for _, id in ipairs(type(extra_data.must_targets) == "table" and extra_data.must_targets or {}) do
        local target = safePlayerById(self.room, id)
        if target and self:shouldProtect(target) then return "" end
      end
    end
    local physical = tryPhysicalCardUse(self, pattern, card_ids)
    if physical then return physical end
  end

  -- Explicit AskForUseCard requests (not only PlayCard) can expose ViewAs
  -- skills such as 武圣/乱击/火计.  Their registered strategies perform the
  -- target and resource comparison; physical-card candidates below retain
  -- precedence when they already have a dedicated card AI.
  local viewas_reply = tryActiveSkillStrategies(self)
  if viewas_reply then return viewas_reply end

  local skill_ai_list = {}
  for _, id in ipairs(card_ids) do
    local cd = safeCardById(id)
    if cd and cd.skill then
      local ai = fk.ai_skills[cd.skill.name]
      if ai then
        table.insertIfNeed(skill_ai_list, ai)
      end
    end
  end
  for _, sname in ipairs(self:getEnabledSkills()) do
    local ai = fk.ai_skills[sname]
    if ai then
      table.insertIfNeed(skill_ai_list, ai)
    end
  end
  if self._debug then
    verbose(1, "======== use-card evaluation started candidates=%d ========", #skill_ai_list)
  end

  local value_func = function(ai)
    if not ai then return -500 end
    local val = ai:getEstimatedBenefit(self)
    return val or 0
  end

  local best_ret, best_val = "", -100000
  for _, ai, val in fk.sorted_pairs(skill_ai_list, value_func) do
    if self._debug then
      verbose(1, "[*] 考虑 %s (预估收益%g)", ai.skill.name, val)
    end
    self:selectSkill(ai.skill.name, true)
    local ret, real_val = ai:think(self)
    if self._debug then
      verbose(1, "%s: result_type=%s value_type=%s", ai.skill.name, type(ret), type(real_val))
    end
    real_val = real_val or -100000
    if ret ~= nil and ret ~= "" and type(ret) ~= "table" then
      markFallback(self, "invalid_strategy_reply")
      ret = ""
      real_val = -100000
    end
    -- if ret and ret ~= "" then return ret end
    if best_val < real_val then
      if self._debug then
        verbose(1, "candidate replaced value=%g => %g", best_val, real_val)
      end
      best_ret, best_val = ret, real_val
    end
    self:unSelectAll()
  end
  if self._debug then
    verbose(1, "best use-card result_type=%s", type(best_ret))
  end
  if best_ret and best_ret ~= "" then return best_ret end
  -- A parent skill can ask for a normal Slash (or another physical card) in
  -- an AskForUseCard request.  The skill strategy list is intentionally about
  -- ViewAs/active strategies, so finish with the native physical-card path
  -- before classifying the request as no_strategy.
  local physical_reply = (not hegemony or pattern ~= "slash") and
    tryPhysicalCardUse(self, pattern, card_ids)
  if physical_reply then return physical_reply end
  local generic_reply = tryViewAsResponse(self, pattern, true)
  if generic_reply then return generic_reply end
  if #skill_ai_list == 0 then markFallback(self, "no_strategy") end
  return ""
end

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
