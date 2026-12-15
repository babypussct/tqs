-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "heg__shunfu",
  activeProfile = {
    score = function(ai, targets)
      if not table.every(targets, function(target) return ai:isFriend(target) end) then return 0 end
      return #targets * 105 - 175
    end,
  },
}
