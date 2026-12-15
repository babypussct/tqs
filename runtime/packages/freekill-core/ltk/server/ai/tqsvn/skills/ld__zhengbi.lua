-- SPDX-License-Identifier: GPL-3.0-or-later

local TargetSelection = require "ltk.server.ai.tqsvn.shared.target_selection"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function choice(ai, choices)
  if table.contains(choices, "zhengbi_useCard") then return "zhengbi_useCard" end
  return table.find(choices, function(choice)
    return type(choice) == "string" and choice:startsWith("zhengbi_nobasic-back:")
  end)
end

return {
  id = "ld__zhengbi",
  invoke = function(ai) return ai.player:getHandcardNum() > 1 end,
  choice = choice,
  targetPrompt = "#ld__zhengbi_choose",
  targetScore = function(ai, target) return 2 - ai:getFactionAttitude(target) end,
  jointBySkill = function(ai)
    return TargetSelection.chooseJoint(ai, function(target) return target:getHandcardNum() + 1 end)
  end,
  cardsPrompts = {"#ld__zhengbi-give1", "#ld__zhengbi-give2"},
  cards = function(ai, extra) return CardSelection.selectCards(ai, extra.min_num) end,
}
