-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

local Retaliation = {}
local members = {
  fankui = true, ld__simazhao__fankui = true,
  ganglie = true, hs__ganglie = true, ld__zhiyu = true,
}

function Retaliation.has(name)
  return members[name] == true
end

function Retaliation.invoke(ai, name)
  if not Retaliation.has(name) then return nil end
  local damage = eventData(ai, GameEvent.Damage)
  local source = damage and damage.from
  if name == "ld__zhiyu" then
    return ai.player:getHandcardNum() <= 1 or enemy(ai, source) == true
  end
  return enemy(ai, source) == true
end

return Retaliation
