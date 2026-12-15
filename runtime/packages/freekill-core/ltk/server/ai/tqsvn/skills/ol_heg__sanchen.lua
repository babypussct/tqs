-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ol_heg__sanchen",
  activeProfile = {
    score = function(ai, targets)
      local target = targets[1]
      if target == ai.player then return 92 end
      if ai:isFriend(target) then return 72 end
      return 0
    end,
  },
}
