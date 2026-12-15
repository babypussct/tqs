-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ld__qingyin",
  activeProfile = {
    score = function(ai)
      local H = require "packages.hegemony.util"
      local value = -240
      for _, target in ipairs(ai.room.alive_players) do
        if target:isWounded() and H.compareKingdomWith(target, ai.player) and ai:isFriend(target) then
          value = value + (target.hp <= 1 and 310 or 135)
        end
      end
      return value
    end,
  },
}
