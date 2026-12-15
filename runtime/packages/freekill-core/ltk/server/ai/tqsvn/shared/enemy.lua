-- SPDX-License-Identifier: GPL-3.0-or-later

local function enemy(ai, target)
  return target and target ~= ai.player and not target.dead and ai:isEnemy(target)
end

return enemy
