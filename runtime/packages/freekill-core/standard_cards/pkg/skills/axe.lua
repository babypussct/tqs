local skill = fk.CreateSkill {
  name = "#axe_skill",
  attached_equip = "axe",
}

skill:addEffect(fk.CardEffectCancelledOut, {
  can_trigger = function(self, event, target, player, data)
    return player:hasSkill(skill.name) and
      data.from == player and data.card.trueName == "slash" and not data.to.dead and
      #player:getCardIds("he") > 1
  end,
  on_cost = function(self, event, target, player, data)
    local room = player.room
    local cards = {}
    for _, id in ipairs(player:getCardIds("he")) do
      if not player:prohibitDiscard(id) and
        not (table.contains(player:getEquipments(Card.SubtypeWeapon), id)
         and (player:getVirtualEquip(id) or Fk:getCardById(id)).name == "axe") then
        table.insert(cards, id)
      end
    end
    cards = room:askToDiscard(player, {
      min_num = 2,
      max_num = 2,
      include_equip = true,
      skill_name = skill.name,
      cancelable = true,
      pattern = tostring(Exppattern{ id = cards }),
      prompt = "#axe-invoke::"..data.to.id, skip = true })
    if #cards > 0 then
      event:setCostData(self, {cards = cards})
      return true
    end
  end,
  on_use = function(self, event, target, player, data)
    player.room:throwCard(event:getCostData(self).cards, skill.name, player, player)
    data.isCancellOut = false
    data.disresponsive = true
  end,
})

skill:addAI(Fk.Ltk.AI.newDiscardStrategy {
  choose_cards = function(_, ai)
    local prompt = ai.data[2]
    local id = type(prompt) == "string" and tonumber(prompt:match("^#axe%-invoke::(-?%d+)$"))
    local target = id and ai.room:getPlayerById(id)
    if not target or not ai:isEnemy(target) then return end
    if ai:isHegemonyAI() then
      return require("ltk.server.ai.tqsvn.weapon_tactics").payment(ai, ai:getEnabledCards(), 2, target)
    end
    local cards = ai:getEnabledCards()
    if #cards < 2 then return end
    ai:sortCards(cards, "keep_value")
    local cost = ai:getCardValue(cards[1]) + ai:getCardValue(cards[2])
    if cost <= (target.hp <= 1 and 10 or 5) then return { cards[1], cards[2] }, 80 end
  end,
})

return skill
