-- SPDX-License-Identifier: GPL-3.0-or-later

local retrial = require "ltk.server.ai.tqsvn.shared.retrial"

return {
  id = "ex__guicai",
  revealAfterCost = true,
  cardsPrompt = "#ex__guicai-ask",
  cards = function(ai) return retrial(ai, false) end,
}
