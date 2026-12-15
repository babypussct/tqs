-- SPDX-License-Identifier: GPL-3.0-or-later

local function friend(ai, target)
  return target and not target.dead and (target == ai.player or ai:isFriend(target))
end

return friend
