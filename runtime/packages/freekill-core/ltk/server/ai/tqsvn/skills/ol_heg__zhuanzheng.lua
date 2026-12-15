-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ol_heg__zhuanzheng",
  activeProfile = {
    score = function(ai, targets)
      -- Choosing oneself guarantees a draw and keeps the available deputy.
      return targets[1] == ai.player and 80 or 0
    end,
  },
}
