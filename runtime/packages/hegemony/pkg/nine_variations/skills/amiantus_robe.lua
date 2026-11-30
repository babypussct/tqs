
local skill = fk.CreateSkill{
  name = "#amiantus_robe_skill",
  attached_equip = "amiantus_robe",
}

skill:addEffect(fk.DetermineDamageInflicted, {
  can_trigger = function(self, event, target, player, data)
    return target == player and player:hasSkill(skill.name) and data.damageType ~= fk.NormalDamage
  end,
  on_cost = Util.TrueFunc,
  on_use = function(self, event, target, player, data)
    data:preventDamage()
  end,
})

skill:addEffect(fk.TargetConfirmed, {
  can_trigger = function(self, event, target, player, data)
    return target == player and player:hasSkill(skill.name) and
      data.card.trueName == "slash" and not data.from.dead and not player:isKongcheng()
  end,
  on_cost = function(self, event, target, player, data)
    local room = player.room
    local card = room:askToDiscard(player, {
      min_num = 1,
      max_num = 1,
      include_equip = false,
      skill_name = skill.name,
      cancelable = true,
      prompt = "#amiantus_robe-invoke::" .. data.from.id,
      skip = true,
    })
    if #card > 0 then
      event:setCostData(self, { tos = { data.from }, cards = card })
      return true
    end
  end,
  on_use = function(self, event, target, player, data)
    local room = player.room
    room:throwCard(event:getCostData(self).cards, skill.name, player, player)
    if data.from.dead then return end
    room:damage{
      from = player,
      to = data.from,
      damage = 1,
      damageType = fk.FireDamage,
      skillName = skill.name,
    }
  end,
})

skill:addAI(Fk.Ltk.AI.newDiscardStrategy {
  choose_cards = function(_, ai)
    local prompt = ai.data[2]
    local id = type(prompt) == "string" and tonumber(prompt:match("^#amiantus_robe%-invoke::(-?%d+)$"))
    local target = id and ai.room:getPlayerById(id)
    if not target or not ai:isEnemy(target) then return end
    if ai:isHegemonyAI() and ai:getBenefitOfEvents(function(logic)
      logic:damage{from = ai.player, to = target, damage = 1, damageType = fk.FireDamage}
    end) <= 0 then return end
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    if cards[1] and ai:getCardValue(cards[1]) <= (target.hp <= 1 and 6 or 4.5) then
      return { cards[1] }, 85
    end
  end,
})

return skill
