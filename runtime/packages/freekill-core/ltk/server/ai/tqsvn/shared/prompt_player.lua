-- SPDX-License-Identifier: GPL-3.0-or-later

local function promptPlayer(ai, prompt, field)
  local id = tonumber((prompt:split(":"))[field])
  if not id then return end
  return table.find(ai.room.players, function(player) return player.id == id end)
end

return promptPlayer
