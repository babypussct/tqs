-- SPDX-License-Identifier: GPL-3.0-or-later

local retrial = require "ltk.server.ai.tqsvn.shared.retrial"

return {
  id = "guidao",
  revealAfterCost = true,
  cardsPrompt = "#guidao-ask",
  cards = function(ai) return retrial(ai, true) end,
}
