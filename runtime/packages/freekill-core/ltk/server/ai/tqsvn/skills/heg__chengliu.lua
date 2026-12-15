-- SPDX-License-Identifier: GPL-3.0-or-later

local Damage = require "ltk.server.ai.tqsvn.shared.active_damage"
local damageWithCost = Damage.damageWithCost

return {
  id = "heg__chengliu",
  activeProfile = {
    score = function(ai, targets, cards)
      return damageWithCost(ai, targets[1], cards, 1)
    end,
  },
}
