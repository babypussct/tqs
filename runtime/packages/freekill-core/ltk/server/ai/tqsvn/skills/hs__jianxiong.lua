-- SPDX-License-Identifier: GPL-3.0-or-later

local eventData = require "ltk.server.ai.tqsvn.shared.event_data"
local worthTakingDamageCard = require "ltk.server.ai.tqsvn.shared.damage_card_value"

local function choice(ai, choices)
  local damage = eventData(ai, GameEvent.Damage)
  if worthTakingDamageCard(ai, damage and damage.card) then
    local obtain = table.find(choices, function(option)
      return option == "hs__jianxiong-obtain" or
        (type(option) == "string" and option:startsWith("ofl_heg__jianxiong_prey:::"))
    end)
    if obtain then return obtain end
  end
  if table.contains(choices, "draw1") then return "draw1" end
end

local function damagedScore(ai, damage)
  local card = damage.card
  if card and ai.room:getCardArea(card) == Card.Processing and worthTakingDamageCard(ai, card) then
    return 90
  end
  return 0
end

return {
  id = "hs__jianxiong",
  choicePrompt = "#hs__jianxiong",
  contextualChoice = choice,
  damagedScore = damagedScore,
}
