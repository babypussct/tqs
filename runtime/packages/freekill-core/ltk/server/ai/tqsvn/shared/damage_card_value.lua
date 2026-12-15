-- SPDX-License-Identifier: GPL-3.0-or-later

local function worthTakingDamageCard(ai, card)
  return card and (card.trueName == "peach" or card.trueName == "analeptic" or
    ai:getCardValue(card, "keep_value") >= 4)
end

return worthTakingDamageCard
