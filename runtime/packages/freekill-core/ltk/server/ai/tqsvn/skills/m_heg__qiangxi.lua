-- SPDX-License-Identifier: GPL-3.0-or-later

local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local damageValue = Damage.damageValue
local damageWithCost = Damage.damageWithCost

return {
  id = "m_heg__qiangxi",
  activeProfile = {
    materials = "one",
    score = function(ai, targets, cards)
      local target = targets[1]
      if not ai:isEnemy(target) then return 0 end
      if #cards > 0 then return damageWithCost(ai, target, cards, 1) end
      if ai.player.hp + ai.player.shield <= 1 then return 0 end
      local value = damageValue(ai, target, 1)
      return value + damageValue(ai, ai.player, 1) - (ai.player.hp <= 2 and 45 or 15)
    end,
  },
}
