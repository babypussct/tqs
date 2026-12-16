local skill_name = "discard_skill"

local _skill = fk.CreateSkill{
  name = skill_name,
}

_skill:addEffect('active', {
  card_filter = function(self, player, to_select, selected)
    if #selected >= self.num then
      return false
    end

    if Fk:currentRoom():getCardArea(to_select) == Card.PlayerSpecial then
      local pile = ""
      for p, t in pairs(player.special_cards) do
        if table.contains(t, to_select) then
          pile = p
          break
        end
      end
      if not string.find(self.pattern or "", pile) then return false end
    end

    local checkpoint = true
    local card = Fk:getCardById(to_select)

    local status_skills = Fk:currentRoom().status_skills[ProhibitSkill] or Util.DummyTable
    for _, skill in ipairs(status_skills) do
      if skill:prohibitDiscard(player, card) then
        return false
      end
    end
    if Fk.currentResponseReason == "phase_discard" then
      ---@type MaxCardsSkill[]
      status_skills = Fk:currentRoom().status_skills[MaxCardsSkill] or Util.DummyTable
      for _, sk in ipairs(status_skills) do
        if sk:excludeFrom(player, card) then
          return false
        end
      end
    end

    if not self.include_equip then
      checkpoint = checkpoint and (Fk:currentRoom():getCardArea(to_select) ~= Player.Equip)
    end

    if self.pattern and self.pattern ~= "" then
      checkpoint = checkpoint and (Exppattern:Parse(self.pattern):match(card))
    end
    return checkpoint
  end,
  min_card_num = function(self, player) return self.min_num end,
  max_card_num = function(self, player) return self.num end,
  card_tip = function (self, player, to_select, selected, selected_targets, card, selectable, extra_data)
    if self.cardTipName then
      local cardTip = Fk.card_tips[self.cardTipName]
      assert(cardTip)
      return cardTip.card_tip(self, player, to_select, selected, selected_targets, card, selectable, extra_data)
    end
  end,
})

_skill:addAI(Fk.Ltk.AI.newActiveStrategy {
  think = function(self, ai)
    local data = ai.data[4]
    local skill = Fk.skills[data.skillName] or _skill
    local strategy = ai:findStrategyOfSkill(Fk.Ltk.AI.DiscardStrategy, skill.name)
    local skeleton = skill.getSkeleton and skill:getSkeleton()
    if not strategy and skeleton and skeleton.name ~= skill.name then
      strategy = ai:findStrategyOfSkill(Fk.Ltk.AI.DiscardStrategy, skeleton.name)
    end
    if not strategy then
      strategy = ai:findStrategyOfSkill(Fk.Ltk.AI.DiscardStrategy, _skill.name)
      ---@cast strategy -nil
    end

    local cards, benefit = strategy:chooseCards(ai)
    if type(cards) ~= "table" then return end

    -- Discard requests are serialized directly by SmartAI's active-skill
    -- path, so replay the selection through the live dashboard before
    -- returning it.  The available-card list can differ from the strategy's
    -- snapshot after another effect, and the request's card_filter,
    -- prohibit skills, pattern, and min/max bounds are authoritative here.
    local enabled_cards, seen = {}, {}
    for _, id in ipairs(ai:getEnabledCards()) do enabled_cards[id] = true end
    for _, id in ipairs(cards) do
      if seen[id] or not enabled_cards[id] then
        ai:unSelectAll()
        return
      end
      seen[id] = true
      ai:selectCard(id, true)
    end

    local feasible = ai:okButtonEnabled()
    ai:unSelectAll()
    if feasible then
      return { cards, {} }, type(benefit) == "number" and benefit or 0
    end
  end,
})

_skill:addAI(Fk.Ltk.AI.newDiscardStrategy {
  choose_cards = function(self, ai)
    local data = ai.data[4] -- extra_data
    local available_cards = ai:getEnabledCards()

    local num = data.num
    local min_num = ai.data[3] and 0 or data.min_num

    if ai:isHegemonyAI() and not data.include_equip and min_num > 0 and
        ((ai.player.phase == Player.Discard and data.skillName == "phase_discard")
          or data.skillName == "ld__zhiyu") then
      require("ltk.server.ai.tqsvn.board_policy").discard(ai, available_cards, min_num)
    elseif ai:isHegemonyAI() and data.include_equip and min_num > 0 then
      local Equipment = require "ltk.server.ai.equipment"
      local equipped = ai.player:getCardIds("e")
      local values = {}
      for _, id in ipairs(available_cards) do
        values[id] = ai:getCardValue(id)
        if table.contains(equipped, id) then
          local card = ai.player:getVirtualEquip(id) or Fk:getCardById(id)
          values[id] = Equipment.replacementCost(ai, card) / 22
        end
      end
      table.sort(available_cards, function(a, b)
        return values[a] < values[b] or (values[a] == values[b] and a < b)
      end)
    else
      ai:sortCards(available_cards, "keep_value")
    end
    if ai._debug then
      verbose(0, "[默认弃牌AI] 已完成卡牌的排序，排序后的卡牌为%s", table.concat(
        table.map(available_cards, function(id)
          local cd = Fk:getCardById(id)
          local log = cd:toLogString()
          local v = ai:getCardValue(id)
          return ("%s(id=%s, v=%s)"):format(log, id, v)
        end), ","))
    end
    local cards = table.slice(available_cards, 1, min_num + 1)
    local benefit = -ai:getBenefitOfEvents(function(logic)
      logic:moveCardTo(cards, Card.DiscardPile, nil, fk.ReasonDiscard, ai.data[1], nil, false, ai.player)
    end)
    return cards, benefit
  end,
})

return _skill
