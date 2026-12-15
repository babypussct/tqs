-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

return {
  id = "ol_heg__chenggong",
  earlyInvokePrompt = "#ol_heg__chenggong-invoke",
  invokeForPrompt = function(ai, prompt)
    local actor = promptPlayer(ai, prompt, 2)
    local use = eventData(ai, GameEvent.UseCard)
    return friend(ai, actor) and use and table.find(use.tos or {}, function(target) return enemy(ai, target) end) ~= nil
  end,
}
