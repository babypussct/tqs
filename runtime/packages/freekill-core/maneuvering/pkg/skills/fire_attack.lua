local skill = fk.CreateSkill {
  name = "fire_attack_skill",
}

skill:addEffect("cardskill", {
  prompt = "#fire_attack_skill",
  target_num = 1,
  mod_target_filter = function(self, _, to_select, _, _, _)
    return not to_select:isKongcheng()
  end,
  target_filter = Util.CardTargetFilter,
  on_effect = function(self, room, effect)
    local from = effect.from
    local to = effect.to
    if to:isKongcheng() then return end

    effect.extra_data = effect.extra_data or {}

    local params = { ---@type AskToCardsParams
      min_num = 1,
      max_num = 1,
      include_equip = false,
      skill_name = skill.name,
      cancelable = false,
      pattern = ".|.|.|hand",
      prompt = "#fire_attack-show:" .. from.id
    }
    local showCard = room:askToCards(to, params)[1]
    to:showCards(showCard)

    effect.extra_data.fire_attack_show = { showCard }

    showCard = Fk:getCardById(showCard)
    params = { ---@type AskToDiscardParams
      min_num = 1,
      max_num = 1,
      include_equip = false,
      skill_name = skill.name,
      cancelable = true,
      pattern = ".|.|" .. showCard:getSuitString(),
      prompt = "#fire_attack-discard:" .. to.id .. "::" .. showCard:getSuitString()
    }

    --火攻特化的特殊效果
    if effect.extra_data.extra_effect then
      local extra_effects = effect.extra_data.extra_effect or {}
      for k, func in pairs(extra_effects) do
        if type(func) == "function" then
          params = func(room, effect, showCard, params)
        end
      end
      if not params.skill_name then
        params.skill_name = skill.name
      end
    end

    local cards = room:askToDiscard(from, params)
    if #cards > 0 and not to.dead then

      effect.extra_data.fire_attack_discard = cards

      room:damage({
        from = from,
        to = to,
        card = effect.card,
        damage = 1,
        damageType = fk.FireDamage,
        skillName = skill.name,
      })
    end
  end,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = 3.3,
  use_value = 4.8,
  use_priority = 4.5,

  on_effect = function(self, logic, effect)
    local startingValue = logic.benefit
    logic:damage({
      from = effect.from,
      to = effect.to,
      card = effect.card,
      damage = 1,
      damageType = fk.FireDamage,
      skillName = skill.name,
    })
    if logic.ai:isHegemonyAI() and effect.from == logic.ai.player then
      local cheapest, count, seen = math.huge, 0, {}
      for _, id in ipairs(effect.from:getCardIds("h")) do
        local card = Fk:getCardById(id)
        if not table.contains(Card:getIdList(effect.card), id) and
            card.suit ~= Card.NoSuit and not effect.from:prohibitDiscard(card) then
          cheapest = math.min(cheapest, logic.ai:getCardValue(card))
          if not seen[card.suit] then
            seen[card.suit], count = true, count + 1
          end
        end
      end
      local net = count > 0 and (logic.benefit - startingValue - 16 * cheapest) * count / 4 or 0
      logic.benefit = startingValue + net - 36
    end
  end,
})

skill:addAI(Fk.Ltk.AI.newDiscardStrategy {
  choose_cards = function(self, ai)
    local data = ai.data[4]
    if data.skillName == skill.name then
      local available_cards = ai:getEnabledCards()
      ai:sortCards(available_cards, "keep_value")
      local first = available_cards[1]
      local prompt = ai.data[2]
      local targetId = type(prompt) == "string" and tonumber(prompt:match("^#fire_attack%-discard:(-?%d+)"))
      local target = targetId and ai.room:getPlayerById(targetId)
      if not first or not target then return end
      local benefit = ai:getBenefitOfEvents(function(logic)
        logic:damage({
          from = ai.player,
          to = target,
          damage = 1,
          damageType = fk.FireDamage,
          skillName = ai.data[1],
          --card = nil,
        })
      end)
      benefit = benefit - 18 * ai:getCardValue(first)
      if benefit > 0 then return { first }, benefit end
    end
  end,
})

return skill
