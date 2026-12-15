-- SPDX-License-Identifier: GPL-3.0-or-later

local function eventData(ai, eventType)
  local logic = ai.room.logic
  local event = logic and logic.getCurrentEvent and logic:getCurrentEvent()
  if event and eventType and event.findParent then
    event = event:findParent(eventType, true)
  end
  return event and event.data
end

return eventData
