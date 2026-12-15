-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "heg__sanchen",
  activeProfile = {
    score = function(ai, targets)
      local target = targets[1]
      if target == ai.player then return 45 end
      return target and ai:isFriend(target) and target:getHandcardNum() >= 2 and 30 or 0
    end,
  },
}
