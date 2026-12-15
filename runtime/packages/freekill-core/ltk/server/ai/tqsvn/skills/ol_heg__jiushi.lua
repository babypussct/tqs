-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function invokeForPrompt(ai, prompt)
  return friend(ai, promptPlayer(ai, prompt, 3)) == true
end

local function cards(ai)
  return CardSelection.selectCards(ai, 1, CardSelection.expendable)
end

return {
  id = "ol_heg__jiushi",
  revealAfterCost = true,
  invokePrompt = "#ol_heg__jiushi-invoke",
  invokeForPrompt = invokeForPrompt,
  cardsPrompt = "#ol_heg__jiushi-recast",
  cards = cards,
}
