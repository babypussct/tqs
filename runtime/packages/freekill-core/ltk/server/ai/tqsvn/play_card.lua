-- SPDX-License-Identifier: GPL-3.0-or-later

return function(SmartAI, AI, HegemonyViewAs, HegemonyMarks, markFallback, recordPrompt4StrategyIssues, safePlayerById, safeCardById)
  -- Load while the core package search path is active.
  require "ltk.server.ai.tqsvn.skills.alliance"
  local Board = require "ltk.server.ai.tqsvn.board_policy"
  local TurnPlanner = require "ltk.server.ai.tqsvn.turn_planner"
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
      if budget <= 0 then return end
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
      if budget <= 0 then return end
      local candidates = ai:getEnabledCards()
      if #candidates > 1 then ai:sortCards(candidates, "keep_value") end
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
    local function list(value)
      if type(value) ~= "table" then return false end
      local n = 0
      for key in pairs(value) do
        if type(key) ~= "number" or key < 1 or key % 1 ~= 0 then return false end
        n = n + 1
      end
      return n == #value
    end
    if not list(reply.card.subcards) or reply.targets ~= nil and not list(reply.targets)
        or reply.card_objs ~= nil and not list(reply.card_objs) then return end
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
      local spent = {}
      for _, id in ipairs(reply.card.subcards) do
        if spent[id] or not table.contains(ai:getEnabledCards(), id) then return end
        spent[id] = true
        ai:selectCard(id, true)
      end
      if skill.sub_data then
        if type(reply.card_objs) ~= "table" or not ai:okButtonEnabled() then return end
        ai.handler:doOKButton()
        if not ai.handler.sub_selection_flag then return end
        local selectedObjects = {}
        for _, encoded in ipairs(reply.card_objs) do
          local ok, desired = pcall(function()
            return type(encoded) == "string" and cbor.decode(encoded) or encoded
          end)
          if not ok or not desired or not (type(desired) == "table" and desired.isInstanceOf and
              desired:isInstanceOf(Card)) then return end
          -- The menu is regenerated on confirmation. Compare the card payload
          -- with its new instance ID, and select only from this handler's menu.
          local id = table.find(ai:getEnabledCards(), function(cid)
            if selectedObjects[cid] then return false end
            local offered = table.find(ai.handler.sub_cards, function(card)
              return Fk:currentRoom():getVirtCardId(card) == cid
            end)
            if not offered then return false end
            local oldId = desired.virt_id
            desired.virt_id = offered.virt_id
            local matches = cbor.encode(desired) == cbor.encode(offered)
            desired.virt_id = oldId
            return matches
          end)
          if not id then return end
          selectedObjects[id] = true
          ai:selectCard(id, true)
        end
      end
      local targets = {}
      for _, id in ipairs(reply.targets or Util.DummyTable) do
        local target = safePlayerById(ai.room, id)
        if not target then return end
        table.insert(targets, target)
      end
      local card = ai.command == "PlayCard" and TurnPlanner.modelsConversion(name) and
        not skill.sub_data and ai.handler:getUsingCard() or nil
      return finishViewAs(ai, targets), card
    end
    local ok, canonical, card = pcall(replay)
    if ai.handler.sub_selection_flag then leaveSecondarySelection(ai) end
    ai:unSelectAll()
    if interaction then interaction.data, interaction.spec = previous, previousSpec end
    if not ok then error(canonical, 0) end
    return canonical, card
  end

  -- Optional local diagnostics. Fixed categories only, never a prompt,
  -- identity or reply. The per-request memory is replaced by makeReply.
  local function explain(ai, reason)
    if ai.v3Diagnostics == true and ai.mem then ai.mem.planReason = reason end
  end

  function SmartAI:handlePlayCard()
    if not self.handler then
      explain(self, "missing_handler")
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
    local plan = self.command == "PlayCard" and self:isHegemonyAI() and
      self.player.phase == Player.Play and TurnPlanner.new() or nil
    local tactics = plan and Board.tactics(self.player)
    local invalidStrategySkills = {}
    if self._debug then
      verbose(1, "目前的决策：直接取消(收益%g)", best_val)
    end
    for _, ai in fk.sorted_pairs(active_strategy_list, function(a) return a.use_priority end) do
      self:selectSkill(ai.skill_name, true)

      local gear = plan and self.mem and ai.skill_name == "default_equip_skill"
      local offers
      if gear then
        offers = {}
        self.mem.collectTurnEquipment = function(reply, value)
          offers[#offers + 1] = {reply, value}
        end
      end
      if plan and self.mem then self.mem.slashOptions = plan.slashOptions end
      local ret, real_val = ai:makeReply(self)
      if plan and self.mem then self.mem.slashOptions = nil end
      if gear then self.mem.collectTurnEquipment = nil end
      if self._debug then
        verbose(1, "%s: result_type=%s value_type=%s", ai.skill_name, type(ret), type(real_val))
      end
      real_val = real_val or -100000

      if ret ~= nil and ret ~= "" and type(ret) ~= "table" then
        table.insert(invalidStrategySkills, ai.skill_name)
        ret = ""
        real_val = -100000
      end

      local converted
      if type(ret) == "table" and type(ret.card) == "table" and
          type(ret.card.subcards) == "table" and self:isHegemonyAI() then
        self:unSelectAll()
        ret, converted = replayViewAsCandidate(self, ai.skill_name, ret)
        if not ret then
          table.insert(invalidStrategySkills, ai.skill_name)
          table.insertIfNeed(view_as, ai.skill_name)
          real_val = -100000
        end
      end

      if plan and type(ret) == "table" and type(ret.card) == "table" then
        local spent = 0
        for _, id in ipairs(ret.card.subcards or {}) do
          if table.contains(self.player:getCardIds("h"), id) then spent = spent + 1 end
        end
        real_val = Board.playValue(tactics, real_val, converted, ai.skill_name, spent)
        TurnPlanner.offerSkill(plan, self, ret, real_val, ai.skill_name)
        if converted then TurnPlanner.offerConversion(plan, self, ret, real_val, ai.skill_name, converted) end
      end
      if plan and type(ret) == "table" and type(ret.card) == "number" then
        local card = safeCardById(ret.card)
        real_val = Board.playValue(tactics, real_val, card, ai.skill_name,
          table.contains(self.player:getCardIds("h"), ret.card) and 1 or 0)
        TurnPlanner.offer(plan, self, ret, real_val, ai.skill_name, card)
        for _, pair in ipairs(offers or Util.DummyTable) do
          local reply = pair[1]
          if reply.card ~= ret.card then
            local other = safeCardById(reply.card)
            local value = Board.playValue(tactics, pair[2], other, ai.skill_name,
              table.contains(self.player:getCardIds("h"), reply.card) and 1 or 0)
            TurnPlanner.offer(plan, self, reply, value, ai.skill_name, other)
          end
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
      end
      -- Roll back exactly once per trial, including the comparison limit.
      self:unSelectAll()
      if count > 20 then break end
    end
    if #active_strategy_list == 0 then self:unSelectAll() end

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
        if name == "spear_skill&" then
          local horizon = require "ltk.server.ai.tqsvn.horizon"
          for _, id in ipairs(subcards) do
            if not horizon.material(self, id) then return end
          end
        end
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
        -- A legal Qixi can improve the leading Slash even if its standalone
        -- value is lower. Never promote it without comparing the whole setup.
        local leading = value > math.max(best_val, 0)
        if leading or (plan and name == "qixi" and value > 0) then
          local reply = finishViewAs(self, targets)
          self:unSelectAllTargets()
          if reply then
            if leading then best_ret, best_val, best_skill = reply, value, name end
            if plan then
              TurnPlanner.offerSkill(plan, self, reply, value, name)
              TurnPlanner.offerConversion(plan, self, reply, value, name, card)
            end
          end
        end
      end)
    end

    if plan and best_val < 25 then
      local reload = TurnPlanner.reload(self, plan, 25) or
        TurnPlanner.beforeRecast(plan, self, best_ret, best_val)
      if reload then
        explain(self, "setup_before_recast")
        self._ai_metric_skill = reload.skill
        recordPrompt4StrategyIssues(self, invalidStrategySkills, true)
        return reload.reply
      end
    end
    if best_val < 25 and self:isHegemonyAI() and self.handler.selectSpecialUse then
      -- Only recast offers compete here. Keep the original cost and ID tie-break.
      local cards = table.filter(self:getEnabledCards(), function(id)
        local card = safeCardById(id)
        return card and table.contains(card.special_skills or Util.DummyTable, "recast")
      end)
      if #cards > 1 then self:sortCards(cards, "keep_value") end
      for _, id in ipairs(cards) do
        self:selectCard(id, true)
        local item = self.handler.scene:getAllItems("SpecialSkills")["1"]
        if item and table.contains(item.skills or Util.DummyTable, "recast") then
          self.handler:update("SpecialSkills", "1", "click", "recast")
          local reply = self:doOKButton()
          if reply ~= "" then
            explain(self, "recast")
            self._ai_metric_skill = "recast"
            return reply
          end
        end
        self:unSelectAll()
      end
    end

    local opening = TurnPlanner.skillOpening(plan, self, best_ret) or
      TurnPlanner.chooseConvertedAttack(plan, self, best_ret, best_val) or
      TurnPlanner.choose(plan, self, best_ret, best_val)
    if opening then
      explain(self, opening.reply == best_ret and "unchanged" or
        type(best_ret.card) == "table" and "skill_setup" or "physical_setup")
      best_ret, best_skill = opening.reply, opening.skill
    end
    if best_val >= 0 and best_ret ~= "" then
      if not opening then explain(self, "owner") end
      if self.mem and self.mem.secondaryReplies and self.mem.secondaryReplies[best_ret] then self._last_ai_reply = best_ret end
      self._ai_metric_skill = best_skill or self._ai_metric_skill
      recordPrompt4StrategyIssues(self, invalidStrategySkills, true)
      if self._debug then
        verbose(1, "best PlayCard result_type=%s", type(best_ret))
      end
      return best_ret
    end

    explain(self, #invalidStrategySkills > 0 and "invalid_strategy" or
      (#active_strategy_list == 0 and #view_as == 0) and "no_offer" or "declined")
    recordPrompt4StrategyIssues(self, invalidStrategySkills, false)
    if #invalidStrategySkills > 0 then
      self._ai_metric_skill = invalidStrategySkills[1]
      markFallback(self, "invalid_strategy_reply")
    end

    return ""
  end

  return visitViewAsCards, replayViewAsCandidate
end
