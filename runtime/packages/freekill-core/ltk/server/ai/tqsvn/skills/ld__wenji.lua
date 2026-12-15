-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function targetScore(ai, target)
  if enemy(ai, target) then return 2 end
  if friend(ai, target) and target ~= ai.player and target:getHandcardNum() > 2 then return 1 end
end

return {
  id = "ld__wenji",
  targetPrompt = "#ld__wenji-choose",
  targetScore = targetScore,
  cardsPrompt = "#ld__wenji-give",
  cards = function(ai) return CardSelection.selectCards(ai, 1) end,
}
