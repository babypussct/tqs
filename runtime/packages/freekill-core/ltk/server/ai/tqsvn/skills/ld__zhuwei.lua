-- SPDX-License-Identifier: GPL-3.0-or-later

local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local damageWithCost = Damage.damageWithCost

return {
  id = "ld__zhuwei",
  activeProfile = {
    materials = "prefix", limit = 2,
    score = function(ai, targets, cards)
      local H = require "packages.hegemony.util"
      local target = targets[1]
      if not ai:isEnemy(target) then return 0 end
      local previous, following = target:getLastAlive(), target:getNextAlive()
      if H.compareKingdomWith(previous, following, true) and
          (H.compareKingdomWith(previous:getLastAlive(), following) or
            H.compareKingdomWith(previous, following:getNextAlive())) then
        return damageWithCost(ai, target, cards, 2)
      end
      return 0
    end,
  },
}
