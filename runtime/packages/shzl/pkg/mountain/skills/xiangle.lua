local xiangle = fk.CreateSkill {
  name = "xiangle",
  tags = {Skill.Compulsory},
}

Fk:loadTranslationTable{
  ["xiangle"] = "享乐",
  [":xiangle"] = "锁定技，当你成为【杀】的目标后，你令使用者选择：1.弃置一张基本牌；2.此【杀】对你无效。",

  ["#xiangle-discard"] = "享乐：你须弃置一张基本牌，否则此【杀】对 %src 无效",

  ["$xiangle1"] = "打打杀杀，真没意思。",
  ["$xiangle2"] = "我爸爸是刘备！",
}

xiangle:addEffect(fk.TargetConfirmed, {
  anim_type = "defensive",
  can_trigger = function(self, event, target, player, data)
    return target == player and player:hasSkill(xiangle.name) and data.card.trueName == "slash"
  end,
  on_use = function(self, event, target, player, data)
    local room = player.room
    if data.from.dead or #room:askToDiscard(data.from, {
      min_num = 1,
      max_num = 1,
      include_equip = false,
      skill_name = xiangle.name,
      cancelable = true,
      pattern = ".|.|.|.|.|basic",
      prompt = "#xiangle-discard:"..player.id,
    }) == 0 then
      data.nullified = true
    end
  end,
})

xiangle:addAI(Fk.Ltk.AI.newDiscardStrategy {
  choose_cards = function(_, ai)
    if not ai:isHegemonyAI() then return end
    local prompt = ai.data[2]
    local id = type(prompt) == "string" and tonumber(prompt:match("^#xiangle%-discard:(-?%d+)$"))
    local target = id and ai.room:getPlayerById(id)
    if not target or ai:shouldProtect(target) then return end
    local logic = ai.room.logic
    local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
    local useEvent = event and event.findParent and event:findParent(GameEvent.UseCard, true)
    local use = useEvent and useEvent.data
    if not use or use.from ~= ai.player or not use.card or use.card.trueName ~= "slash" then return end
    local Xiangle = require "ltk.server.ai.xiangle"
    local payment, cost = Xiangle.cheapestPayment(ai, ai:getEnabledCards(), use.card)
    if not payment then return end
    local nature = use.card.name == "fire__slash" and fk.FireDamage or
      (use.card.name == "thunder__slash" and fk.ThunderDamage or fk.NormalDamage)
    local value = ai:getBenefitOfEvents(function(simulation)
      if simulation:isCardEffectBlocked(use.card, target, ai.player) then return end
      simulation:damage{
        from = ai.player, to = target, card = use.card, damage = 1 + (use.additionalDamage or 0),
        damageType = nature, by_user = true, skillName = xiangle.name,
      }
    end)
    if value > cost then return { payment }, value - cost end
  end,
})

return xiangle
