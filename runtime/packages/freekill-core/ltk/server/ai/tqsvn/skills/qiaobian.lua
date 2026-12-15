-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"
local TargetSelection = require "ltk.server.ai.tqsvn.shared.target_selection"
local CardSelection = require "ltk.server.ai.tqsvn.shared.card_selection"

local function discard(ai, extra, prompt)
  local phase = prompt:split(":")[4]
  if phase == Util.PhaseStrMapper(Player.Judge) and #ai.player:getCardIds("j") > 0 or
      phase == Util.PhaseStrMapper(Player.Discard) and ai.player:getHandcardNum() > ai.player.hp + 2 then
    return CardSelection.selectCards(ai, 1, CardSelection.expendable)
  end
  if phase == Util.PhaseStrMapper(Player.Draw) then
    local opponents = table.filter(ai.room.alive_players, function(target)
      return enemy(ai, target) and target:getHandcardNum() > 0
    end)
    if #opponents >= 2 then return CardSelection.selectCards(ai, 1, CardSelection.expendable) end
  end
  return ""
end

return {
  id = "qiaobian",
  targetPrompt = "#qiaobian-choose",
  targetScore = TargetSelection.enemyByHand,
  discardPrompt = "#qiaobian-invoke",
  discard = discard,
}
