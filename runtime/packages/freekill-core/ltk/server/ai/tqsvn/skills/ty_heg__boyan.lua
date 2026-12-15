-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ty_heg__boyan",
  activeProfile = {
    score = function(ai, targets)
      local target = targets[1]
      local draws = math.max(0, target.maxHp - target:getHandcardNum())
      -- The mark blocks both using and responding with hand cards this turn.
      if ai:isFriend(target) then return 40 * draws - 45 end
      if ai:isEnemy(target) and target:getHandcardNum() > 0 then
        for _, id in ipairs(ai.player:getCardIds("h")) do
          local card = Fk:getCardById(id)
          if card.trueName == "slash" and ai.player:canUse(card) and ai.player:canUseTo(card, target) then
            return 115 - 65 * draws
          end
        end
      end
      return 0
    end,
  },
}
