-- SPDX-License-Identifier: GPL-3.0-or-later

local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

local function aimData(ai)
  return eventData(ai, GameEvent.CardEffect) or eventData(ai, GameEvent.UseCard)
end

return aimData
