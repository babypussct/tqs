-- SPDX-License-Identifier: GPL-3.0-or-later

local eventData = require "ltk.server.ai.tqsvn.shared.event_data"

return {
  id = "tiandu",
  invoke = function(ai)
    local judge = eventData(ai, GameEvent.Judge)
    -- Tuntian can store only a card that reaches the discard pile.
    -- Luoshen collects black judgments itself after its repeat loop.
    if judge and judge.who == ai.player and judge.card then
      if judge.reason == "ld__tuntian" and judge.card.suit ~= Card.Heart
          and ai.player:hasSkill("ld__tuntian") and #ai.player:getPile("ld__dengai_field") == 0
          and judge.card.trueName ~= "peach" and ai.player.hp > 1 then return false end
      if judge.reason == "hs__luoshen" and judge.card.color == Card.Black
          and ai.player:hasSkill("hs__luoshen") then return false end
    end
    return judge and judge.who == ai.player and judge.card and
      ai.room:getCardArea(judge.card) == Card.Processing or false
  end,
  finishJudgeScore = function(ai, judge, worthTakingDamageCard)
    return worthTakingDamageCard(ai, judge.card) and 80 or 40
  end,
}
