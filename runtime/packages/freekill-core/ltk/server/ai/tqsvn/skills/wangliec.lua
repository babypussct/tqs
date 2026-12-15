-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local aimData = require "ltk.server.ai.tqsvn.shared.aim_data"
local weakPlayPhase = require("ltk.server.ai.tqsvn.shared.play_policy").weakPlayPhase

return {
  id = "wangliec",
  earlyInvokePrompt = "#wangliec-invoke",
  invokeForPrompt = function(ai)
    local use = aimData(ai)
    return use and use.card and use.card.is_damage_card and weakPlayPhase(ai) and
      table.find(use.tos or {}, function(target) return enemy(ai, target) and target.hp <= 2 end) ~= nil
  end,
}
