-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local selectCards = require("ltk.server.ai.tqsvn.shared.card_selection").selectCards

local function cards(ai, _, prompt)
  if not friend(ai, promptPlayer(ai, prompt, 3)) then return "" end
  return selectCards(ai, 1)
end

return {
  id = "ziliang",
  revealAfterCost = true,
  cardsPrompt = "#ziliang-give",
  cards = cards,
}
