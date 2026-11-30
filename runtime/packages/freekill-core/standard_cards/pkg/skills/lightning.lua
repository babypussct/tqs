local skill = fk.CreateSkill {
  name = "lightning_skill",
}

skill:addEffect("cardskill", {
  prompt = "#lightning_skill",
  mod_target_filter = Util.TrueFunc,
  can_use = Util.CanUseToSelf,
  on_effect = function(self, room, effect)
    local to = effect.to
    local judge = {
      who = to,
      reason = "lightning",
      pattern = ".|2~9|spade",
    }
    room:judge(judge)
    if judge:matchPattern() then
      room:damage{
        to = to,
        damage = 3,
        card = effect.card,
        damageType = Fk:getDamageNature(fk.ThunderDamage) and fk.ThunderDamage or fk.NormalDamage,
        skillName = self.name,
      }

      room:moveCards{
        ids = room:getSubcardsByRule(effect.card, { Card.Processing }),
        toArea = Card.DiscardPile,
        moveReason = fk.ReasonUse,
      }
    else
      self:onNullified(room, effect)
    end
  end,
  on_nullified = function(self, room, effect)
    local to = effect.to
    local nextp = to
    repeat
      nextp = nextp:getNextAlive(true)
      if nextp == to then
        if nextp:isProhibitedTarget(effect.card) then
          room:moveCards{
            ids = room:getSubcardsByRule(effect.card, { Card.Processing }),
            toArea = Card.DiscardPile,
            moveReason = fk.ReasonPut,
          }
          return
        end
        break
      end
    until not nextp:isProhibitedTarget(effect.card)

    local move = { ---@type CardsMoveInfo
      ids = room:getSubcardsByRule(effect.card, { Card.Processing }),
      to = nextp,
      toArea = Card.PlayerJudge,
      moveReason = fk.ReasonPut,
    }

    if effect.card:isVirtual() then
      move.virtualEquip = effect.card
    end

    room:moveCards(move)
  end,
})

skill:addAI(Fk.Ltk.AI.newCardSkillStrategy {
  keep_value = -1,
  use_value = 0,
  use_priority = 0,
  choose_targets = function(self, ai)
    if not ai:isHegemonyAI() then return Fk.Ltk.AI.CardSkillStrategy.chooseTargets(self, ai) end
    local me = ai.player
    if me.hp + me.shield <= 3 or me.chained then return {}, -100000 end
    local enemies, allies = 0, 0
    for _, target in ipairs(ai.room.alive_players) do
      if target ~= me then
        if ai:isEnemy(target) and target.hp <= 3 then enemies = enemies + 1 end
        if ai:isFriend(target) or target.chained then allies = allies + 1 end
      end
    end
    if enemies >= 2 and allies == 0 then
      for targets in self:searchTargetSelections(ai) do
        return targets, 35
      end
    end
    return {}, -100000
  end,
})

return skill
