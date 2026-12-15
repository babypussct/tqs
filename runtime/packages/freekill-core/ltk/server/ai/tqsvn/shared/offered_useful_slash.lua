-- SPDX-License-Identifier: GPL-3.0-or-later

local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local usefulSlash = require("ltk.server.ai.tqsvn.shared.play_policy").usefulSlash

local OfferedUsefulSlash = {}
local prompts = {
  ["#m_heg__zhuhai-invoke"] = true,
  ["#ld__tongling-invoke"] = true,
}

function OfferedUsefulSlash.has(key)
  return prompts[key] == true
end

function OfferedUsefulSlash.invoke(ai, key, prompt)
  if not OfferedUsefulSlash.has(key) then return nil end
  return usefulSlash(ai, promptPlayer(ai, prompt, 3)) ~= nil
end

return OfferedUsefulSlash
