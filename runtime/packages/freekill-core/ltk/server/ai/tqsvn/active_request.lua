-- SPDX-License-Identifier: GPL-3.0-or-later

return function(SmartAI, AI, HegemonyTrigger, HegemonyMarks, markFallback, safeCardById)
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
      if self.v3Diagnostics == true and self.mem then
        self.mem.planReason = self.data[3] == false and "mandatory_missing" or "optional_missing"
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
end
