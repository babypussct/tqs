local skill = fk.CreateSkill {
  name = "iron_chain_skill",
}

skill:addEffect("cardskill", {
  prompt = "#iron_chain_skill",
  min_target_num = 1,
  max_target_num = 2,
  mod_target_filter = Util.TrueFunc,
  target_filter = Util.CardTargetFilter,
  on_effect = function(self, room, effect)
    effect.to:setChainState(not effect.to.chained)
  end,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = 3.34,
  use_value = 5.4,
  use_priority = 9.1,

  choose_targets = function(self, ai)
    if not ai:isHegemonyAI() then return Fk.Ltk.AI.CardSkillStrategy.chooseTargets(self, ai) end
    local Logic = require "ltk.server.ai.logic"
    local player, chain = ai.player, ai:getSelectedCard()
    local ids = Card:getIdList(chain)
    local attacks, seen = {}, {}
    local hand = ai.command == "PlayCard" and player.phase == Player.Play and player:getCardIds("h") or {}
    for _, id in ipairs(hand) do
      local card = Fk:getCardById(id)
      if not table.contains(ids, id) and (card.name == "fire__slash" or card.name == "thunder__slash") then
        for _, target in ipairs(ai.room.alive_players) do
          local key = table.concat({card.name, card.color, target.id}, ":")
          if not seen[key] and ai:isEnemy(target) and player:canUseTo(card, target) then
            seen[key] = true
            table.insert(attacks, {target = target, card = card})
          end
        end
      end
    end

    local withoutSetup = 0
    for _, attack in ipairs(attacks) do
      local logic = Logic:new(ai)
      logic:useCard{from = player, tos = {attack.target}, card = attack.card}
      withoutSetup = math.max(withoutSetup, logic.benefit)
    end

    local best, value = {}, -100000
    for targets in self:searchTargetSelections(ai) do
      local projection = Logic:new(ai)
      local safety = -24
      for _, target in ipairs(targets) do
        projection:setPlayerProperty(target, "chained", not target.chained)
        local chained = projection:getProjectedProperty(target, "chained")
        if chained ~= target.chained then
          local attitude = ai:getFactionAttitude(target)
          safety = safety + (chained and (-8 - 28 * math.max(0, attitude)) or 78 * attitude)
        end
      end
      local score = safety
      for _, attack in ipairs(attacks) do
        local logic = Logic:new(ai)
        for _, target in ipairs(targets) do
          logic:setPlayerProperty(target, "chained", projection:getProjectedProperty(target, "chained"))
        end
        local beforeAttack = logic.benefit
        logic:useCard{from = player, tos = {attack.target}, card = attack.card}
        local followup = logic.benefit - beforeAttack
        -- Compare against the best attack already available, not against
        -- the same target alone. Score the full sequence only when it improves it.
        if followup - withoutSetup >= 40 then score = math.max(score, logic.benefit - 24) end
      end
      if score > value then best, value = targets, score end
    end
    return best, value
  end,

  on_effect = function(self, logic, effect)
    logic:setPlayerProperty(effect.to, "chained", not logic:getProjectedProperty(effect.to, "chained"))
  end,
})

return skill
