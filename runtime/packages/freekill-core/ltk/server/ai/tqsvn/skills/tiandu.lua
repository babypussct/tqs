-- SPDX-License-Identifier: GPL-3.0-or-later

local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

return {
  id = "tiandu",
  invoke = function(ai)
    local judge = eventData(ai, GameEvent.Judge)
    return judge and judge.who == ai.player and judge.card and
      ai.room:getCardArea(judge.card) == Card.Processing or false
  end,
  finishJudgeScore = function(ai, judge, worthTakingDamageCard)
    return worthTakingDamageCard(ai, judge.card) and 80 or 40
  end,
}
