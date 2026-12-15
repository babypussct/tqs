-- SPDX-License-Identifier: GPL-3.0-or-later

return function(SmartAI, AIGameLogic, AI, Equipment, HegemonyActive, HegemonyTrigger, HegemonyRequests, HegemonyMarks, markFallback, promptPart, safePlayerById, safeCardById, replayViewAsCandidate)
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

  return tryActiveSkillStrategies
end
