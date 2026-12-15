-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ofl_heg__jianji",
  activeProfile = {
    score = function(ai, targets)
      local target = targets[1]
      if ai:isFriend(target) then return 110 - 5 * math.min(target:getHandcardNum(), 8) end
      return 0
    end,
  },
}
