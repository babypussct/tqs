local skill = fk.CreateSkill{
  name = "default_equip_skill",
}

skill:addEffect("cardskill", {
  prompt = function(self, player, selected_cards, _)
    if not selected_cards or #selected_cards == 0 then return " " end
    return "#default_equip_skill:::" .. Fk:getCardById(selected_cards[1]).name
  end,
  mod_target_filter = function(self, player, to_select, selected, card, distance_limited)
    return #to_select:getAvailableEquipSlots(card.sub_type) > 0
  end,
  can_use = Util.CanUseToSelf,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = 2.02,
  use_value = 2.04,
  use_priority = 4.1,

  choose_targets = function(self, ai)
    if not ai:isHegemonyAI() then
      return Fk.Ltk.AI.CardSkillStrategy.chooseTargets(self, ai)
    end
    local Equipment = require "ltk.server.ai.equipment"
    local card = ai:getSelectedCard()
    if not card then return {}, -100000 end
    for targets in self:searchTargetSelections(ai) do
      if #targets == 0 or (#targets == 1 and targets[1] == ai.player) then
        return targets, Equipment.gain(ai, card)
      end
    end
    return {}, -100000
  end,

  on_use = function(self, logic, use)
    if not use.tos or #use.tos == 0 then
      use.tos = { use.from }
    end
  end,
})

skill:addTest(function(room, me)
  local spear = room:printCard("spear")

  lu.assertIsTrue(me:canUse(spear))
  FkTest.runInRoom(function()
    room:abortPlayerArea(me, Player.WeaponSlot)
  end)
  lu.assertIsFalse(me:canUse(spear))
end)

return skill
