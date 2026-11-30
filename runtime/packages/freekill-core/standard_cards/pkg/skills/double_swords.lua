local skill = fk.CreateSkill {
  name = "#double_swords_skill",
  attached_equip = "double_swords",
}

skill:addEffect(fk.TargetSpecified, {
  can_trigger = function(self, event, target, player, data)
    return target == player and player:hasSkill(skill.name) and
      data.card and data.card.trueName == "slash" and
      player:compareGenderWith(data.to, true)
  end,
  on_use = function(self, event, target, player, data)
    local room = player.room
    local to = data.to
    if to:isKongcheng() then
      player:drawCards(1, skill.name)
    else
      local result = room:askToDiscard(to, {
        min_num = 1,
        max_num = 1,
        include_equip = false,
        skill_name = skill.name,
        cancelable = true,
        prompt = "#double_swords-invoke:"..player.id,
      })
      if #result == 0 then
        player:drawCards(1, skill.name)
      end
    end
  end,
})

skill:addAI(Fk.Ltk.AI.newInvokeStrategy{
  think = function(_, ai)
    if not ai:isHegemonyAI() then return true end
    local event = ai.room.logic:getCurrentEvent()
    return event and event.data and event.data.to and ai:isEnemy(event.data.to)
  end,
})

skill:addAI(Fk.Ltk.AI.newDiscardStrategy{
  choose_cards = function(_, ai)
    if not ai:isHegemonyAI() then return end
    local prompt = ai:getPrompt()
    local id = type(prompt) == "string" and tonumber(prompt:match("^#double_swords%-invoke:(-?%d+)$"))
    local attacker = id and ai.room:getPlayerById(id)
    if not attacker or not ai:isEnemy(attacker) then return end
    local cards = ai:getEnabledCards()
    ai:sortCards(cards, "keep_value")
    local cardId = cards[1]
    if not cardId then return end
    local card = Fk:getCardById(cardId)
    if card.trueName == "jink" or card.trueName == "peach" then return end
    local keep = ai:getCardValue(cardId)
    if keep <= (attacker:getHandcardNum() == 0 and 4 or 3) then
      return {cardId}, -keep
    end
  end,
})

return skill
