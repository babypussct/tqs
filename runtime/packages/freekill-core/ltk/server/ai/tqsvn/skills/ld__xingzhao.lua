-- SPDX-License-Identifier: GPL-3.0-or-later

local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local damageValue = Damage.damageValue

return {
  id = "ld__xingzhao",
  activeProfile = {
    score = function(ai, targets)
      local target = targets[1]
      if not ai:isEnemy(target) then return 0 end
      local value = damageValue(ai, target, 1)
      if target.hp + target.shield > 1 then
        value = value - 55 * math.min(2, #target:getEquipCards())
      end
      return value
    end,
  },
}
