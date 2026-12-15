-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local aimData = require "ltk.server.ai.tqsvn.shared.aim_data"

return {
  id = "ld__fengshih",
  earlyInvokePrompt = "#ld__fengshih-invoke",
  invokeForPrompt = function(ai)
    local data = aimData(ai)
    return data and friend(ai, data.from) and enemy(ai, data.to or (data.tos and data.tos[1]))
  end,
}
