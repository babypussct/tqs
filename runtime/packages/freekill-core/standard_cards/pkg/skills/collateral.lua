local skill = fk.CreateSkill {
  name = "collateral_skill",
}

skill:addEffect("cardskill", {
  prompt = function (self, player, selected_cards, selected_targets, extra_data)
    if #selected_targets == 0 then
      return "#collateral_skill"
    elseif #selected_targets == 1 then
      return "#collateral_skill1:"..selected_targets[1].id
    elseif #selected_targets == 2 then
      return "#collateral_skill2:"..selected_targets[1].id..":"..selected_targets[2].id
    end
  end,
  mod_target_filter = function(self, player, to_select, selected, card, extra_data)
    if #selected == 0 then
      return to_select ~= player and #to_select:getEquipments(Card.SubtypeWeapon) > 0
    elseif #selected == 1 then
      return selected[1]:inMyAttackRange(to_select, nil, table.connect(Card:getIdList(card), card.fake_subcards))
    end
  end,
  target_filter = function(self, player, to_select, selected, _, card, extra_data)
    if #selected >= 2 then
      return false
    elseif #selected == 0 then
      return Util.CardTargetFilter(self, player, to_select, selected, _, card, extra_data)
    else
      return selected[1]:inMyAttackRange(to_select, nil, table.connect(Card:getIdList(card), card.fake_subcards))
    end
  end,
  target_num = 2,
  on_use = function(self, room, cardUseEvent)
    local tos = table.simpleClone(cardUseEvent.tos)
    cardUseEvent:removeAllTargets()
    for i = 1, #tos, 2 do
      cardUseEvent:addTarget(tos[i], { tos[i + 1] })
    end
  end,
  on_effect = function(self, room, effect)
    local from = effect.from
    local to = effect.to
    if to.dead then return end

    local giveWeapon = function ()
      if from.dead then return end
      local weapons = to:getEquipments(Card.SubtypeWeapon)
      if #weapons > 0 then
        room:moveCardTo(weapons, Card.PlayerHand, from, fk.ReasonGive, skill.name, nil, true, to)
      end
    end
    if #(effect.subTargets or {}) == 0 then
      giveWeapon()
      return
    end

    local prompt = "#collateral-slash:".. effect.from.id .. ":" .. effect.subTargets[1].id
    if #effect.subTargets > 1 then
      prompt = nil
    end
    local extra_data = {
      must_targets = table.map(effect.subTargets, Util.IdMapper),
      bypass_times = true,
    }
    local use = room:askToUseCard(to, { skill_name = "slash", pattern = "slash", prompt = prompt, cancelable = true, extra_data = extra_data, event_data = effect })
    if use then
      use.extraUse = true
      room:useCard(use)
    else
      giveWeapon()
    end
  end,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = 3.40,
  use_value = 5.8,
  use_priority = 2.75,
  ordered_targets = true,

  on_use = function(_, _, use)
    local targets = table.simpleClone(use.tos)
    use:removeAllTargets()
    for i = 1, #targets, 2 do
      use:addTarget(targets[i], { targets[i + 1] })
    end
  end,
  on_effect = function (self, logic, effect)
    if logic.ai:isHegemonyAI() then
      local victim = effect.subTargets and effect.subTargets[1]
      local weaponHolder = effect.to
      local odds = victim and math.min(0.7, weaponHolder:getHandcardNum() * 0.15) or 0
      if victim and logic.ai:isFriend(victim) then odds = math.min(0.85, odds + 0.15) end
      local seize = (53 * logic.ai:getFactionAttitude(effect.from) -
        70 * logic.ai:getFactionAttitude(weaponHolder)) * (1 - odds)
      local damage = victim and not logic:isKongchengProtecting(Fk.all_card_types.slash, victim) and
        -135 * logic.ai:getFactionAttitude(victim) * odds or 0
      logic.benefit = logic.benefit + seize + damage - 30
      return
    end
    local weapons = effect.to:getEquipments(Card.SubtypeWeapon)
    logic:obtainCard(effect.from, weapons, true, fk.ReasonGive, effect.to, skill.name)
  end
})

return skill
