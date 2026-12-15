-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

local OfferedEnemy = {}
local targetFields = {
  ["#heg__yidu-invoke"] = 3,
  ["#ld__liangfan-prey"] = 3,
  ["#m_heg__kuangfu-invoke"] = 3,
  ["#ol_ex__pojun-invoke"] = 3,
  ["#ty_heg__deshao-invoke"] = 3,
  ["#ol_heg__caiwang-discard"] = 3,
  ["#ol_heg__caiwang-prey"] = 3,
  ["#ty_heg__zhente-invoke"] = 2,
}

function OfferedEnemy.has(prompt)
  return targetFields[prompt] ~= nil
end

function OfferedEnemy.invoke(ai, key, prompt)
  local field = targetFields[key]
  if field == nil then return nil end
  return enemy(ai, promptPlayer(ai, prompt, field)) == true
end

return OfferedEnemy
