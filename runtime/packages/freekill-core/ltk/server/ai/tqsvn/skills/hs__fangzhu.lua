-- SPDX-License-Identifier: GPL-3.0-or-later

local friend = require "ltk.server.ai.tqsvn.shared.friend"
local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function targetScore(ai, target)
  if friend(ai, target) and target.faceup == false then return 10 end
  if enemy(ai, target) and target.faceup and ai.player:getLostHp() <= 2 then
    return 3 - ai.player:getLostHp()
  end
end

local function discard(ai, extra)
  if extra.skillName ~= "hs__fangzhu" then return end
  if not ai.player.faceup or ai.player.hp <= 2 or extra.min_num ~= 1 then return "" end
  return CardSelection.selectCards(ai, 1, CardSelection.expendable)
end

return {
  id = "hs__fangzhu",
  targetPrompt = "#hs__fangzhu-choose",
  targetScore = targetScore,
  discardPrompt = "hs__fangzhu_ask",
  discard = discard,
  revealAfterCost = true,
}
