
local skill = fk.CreateSkill {
  name = "reveal_intention_skill",
}

skill:addEffect("cardskill", {
  prompt = "#reveal_intention_skill",
  target_num = 1,
  mod_target_filter = function(self, player, to_select, selected, card)
    return to_select ~= player
  end,
  target_filter = Util.CardTargetFilter,
  on_effect = function(self, room, effect)
    local player = effect.from
    local target = effect.to
    room:addTableMarkIfNeed(player, "reveal_intention-turn", target)
    room:addSkill(skill.name)
    local cards = table.filter(room.discard_pile, function (id)
      local card = Fk:getCardById(id)
      return card.type == Card.TypeEquip and card.package.name == "nine_variations"
    end)
    if #cards == 0 then return end
    local card = room:askToChooseCard(player, {
      target = player,
      flag = { card_data = {{ skill.name, cards }} },
      skill_name = skill.name,
      prompt = "#reveal_intention-ask::"..target.id,
    })
    if target:canUseTo(Fk:getCardById(card), target) then
      room:useCard{
        from = target,
        tos = { target },
        card = Fk:getCardById(card),
      }
    end
  end,
})

skill:addEffect("atkrange", {
  within_func = function (self, from, to)
    return table.contains(from:getTableMark("reveal_intention-turn"), to)
  end,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = 3.0,
  use_value = 3.5,
  use_priority = 6.0,

  on_effect = function(self, logic, effect)
    if logic.ai:isHegemonyAI() then
      local ai = logic.ai
      local Equipment = require "ltk.server.ai.equipment"
      local actor, target = effect.from, effect.to
      if not actor then return end
      local attack = 0
      local own = actor == ai.player
      local stance = ai:getFactionAttitude(target)
      local sameFaction = require("packages.hegemony.util").compareKingdomWith(actor, target)
      if own and ai:isEnemy(target) and not actor:inMyAttackRange(target) then
        local extra = {bypass_distances = true}
        for _, id in ipairs(actor:getCardIds("h")) do
          local card = Fk:getCardById(id)
          if card.trueName == "slash" and actor:canUse(card) and actor:canUseTo(card, target, extra) then
            attack = math.max(attack, ai:getBenefitOfEvents(function(simulation)
              simulation:useCard{from = actor, tos = {target}, card = card, extra_data = extra}
            end))
          end
        end
      elseif not own and not sameFaction and not actor:inMyAttackRange(target) then
        attack = -18 * math.min(3, actor:getHandcardNum()) * stance
      end
      local direction = own and stance or (sameFaction and 1 or -1)
      local _, gain = Equipment.chooseOffer(ai, Equipment.discardOffers(ai), target, direction, false)
      local cost = own and ai.command == "PlayCard" and 30 or 0
      logic.benefit = logic.benefit - cost + (gain or 0) * stance + math.min(150, attack)
      return
    end
    local cards = table.filter(Fk:currentRoom().discard_pile, function (id)
      local card = Fk:getCardById(id)
      return card.type == Card.TypeEquip and card.package.name == "nine_variations"
    end)
    if #cards == 0 then
      logic:damage({
        to = effect.to,
        damage = 1,
      })
    else
    end
  end,
})

return skill
