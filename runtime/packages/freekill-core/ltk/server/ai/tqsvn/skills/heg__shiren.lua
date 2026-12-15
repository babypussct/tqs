-- SPDX-License-Identifier: GPL-3.0-or-later

local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function cards(ai, _, prompt)
  local target = promptPlayer(ai, prompt, 3)
  if not target or not ai:shouldProtect(target) then return "" end
  return CardSelection.selectCards(ai, 2, CardSelection.expendable)
end

return {
  id = "heg__shiren",
  revealAfterCost = true,
  cardsPrompt = "#heg__shiren-invoke",
  cards = cards,
}
