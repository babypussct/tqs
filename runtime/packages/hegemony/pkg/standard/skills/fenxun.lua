local fenxun = fk.CreateSkill{
  name = "fenxun",
}

Fk:loadTranslationTable{
  ["fenxun"] = "奋迅",
  [":fenxun"] = "出牌阶段限一次，你可以弃置一张牌并选择一名其他角色，令你与其的距离视为1，直到回合结束。",

  ["#fenxun"] = "奋迅：弃一张牌，你与一名角色的距离视为1直到回合结束",

  ["$fenxun1"] = "取封侯爵赏，正在今日！",
  ["$fenxun2"] = "给我拉过来！",
}

fenxun:addEffect("active", {
  anim_type = "offensive",
  card_num = 1,
  target_num = 1,
  prompt = "#fenxun",
  can_use = function(self, player)
    return player:usedSkillTimes(fenxun.name, Player.HistoryPhase) == 0 and not player:isNude()
  end,
  card_filter = function(self, player, to_select, selected)
    return #selected == 0 and not player:prohibitDiscard(Fk:getCardById(to_select))
  end,
  target_filter = function(self, player, to_select, selected, cards)
    return #selected == 0 and to_select ~= player
  end,
  on_use = function(self, room, effect)
    local player = effect.from
    room:addTableMark(player, "fenxun-turn", effect.tos[1].id)
    room:throwCard(effect.cards, fenxun.name, player, player)
  end,
})

fenxun:addEffect("distance", {
  fixed_func = function(self, from, to)
    if table.contains(from:getTableMark("fenxun-turn"), to.id) then
      return 1
    end
  end,
})

fenxun:addAI(Fk.Ltk.AI.newActiveStrategy {
  think = function(self, ai)
    local player = ai.player
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    local slashes = table.filter(player:getCardIds("h"), function(id)
      local card = Fk:getCardById(id)
      return card.trueName == "slash" and player:canUse(card)
    end)
    local best, value = nil, 0
    for _, id in ipairs(cards) do
      ai:selectCard(id, true)
      for _, target in ipairs(ai:getEnabledTargets()) do
        if ai:isEnemy(target) and table.find(slashes, function(slash)
          local card = Fk:getCardById(slash)
          return slash ~= id and not player:canUseTo(card, target)
            and player:canUseTo(card, target, { bypass_distances = true })
        end) then
          ai:selectTarget(target, true)
          local score = (target.hp <= 1 and 155 or 105) - 14 * ai:getCardValue(id)
          if ai:okButtonEnabled() and score > value then
            best, value = { { id }, { target } }, score
          end
          ai:selectTarget(target, false)
        end
      end
      ai:selectCard(id, false)
    end
    return best, value
  end,
})

return fenxun
