-- SPDX-License-Identifier: GPL-3.0-or-later

return function(SmartAI, AIGameLogic, AI, Equipment, TQSVNRegistry, markFallback, promptPart, cardChosenReason, safePlayerById, safeCardById)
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
        local obtain = reason == "snatch_skill" or reason == "fankui" or reason == "ld__simazhao__fankui" or
          TQSVNRegistry.obtainsBoardCard(reason) == true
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
end
