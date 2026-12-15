-- SPDX-License-Identifier: GPL-3.0-or-later

local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"
local eventData = require "ltk.server.ai.tqsvn.shared.event_data"
local friend = require "ltk.server.ai.tqsvn.shared.friend"
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"
local selectCards = CardSelection.selectCards

local function cards(ai, _, prompt)
  if prompt:split(":")[1] == "#qianhuan-dmg" then
    return selectCards(ai, 1, CardSelection.expendable)
  end
  local target = promptPlayer(ai, prompt, 3)
  if not friend(ai, target) then return "" end
  local effect = eventData(ai, GameEvent.CardEffect)
  local value = ai:estimatePublicCardEffect(effect, target)
  if value and value < 0 then return selectCards(ai, 1) end
  -- A delayed trick can also be offered by BeforeCardsMove.
  local cardName = (prompt:split(":"))[4]
  if cardName then
    for _, name in ipairs({ "indulgence", "supply_shortage", "lightning" }) do
      if cardName:find(Fk:translate(name), 1, true) then return selectCards(ai, 1) end
    end
  end
  return ""
end

return {
  id = "qianhuan",
  revealAfterCost = true,
  cardsPrompts = {"#qianhuan-dmg", "#qianhuan-def"},
  cards = cards,
}
