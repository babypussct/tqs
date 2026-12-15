-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

local function scoreTarget(ai, target)
  if enemy(ai, target) and #ai.player:getCardIds("e") > 0 then return target:getHandcardNum() end
end

local function exchange(ai, request)
  local data = request.data
  if type(data) ~= "table" or type(data[1]) ~= "table" or type(data[2]) ~= "table" or
      type(data[1][2]) ~= "table" or type(data[2][2]) ~= "table" then return "" end
  local hand, equips = data[1][2], data[2][2]
  local method = Fk.poxi_methods[request.type]
  if not method or #hand == 0 or #equips == 0 then return "" end
  -- Jiantong explicitly reveals these hand cards to the deciding player.
  -- Only use the revealed offers from this request.
  local visible = request.extra_data and request.extra_data.visible_data or {}
  hand = table.filter(hand, function(id) return visible[tostring(id)] ~= false end)
  if #hand == 0 then return "" end
  ai:sortCards(hand, "keep_value", true)
  local available = table.simpleClone(equips)
  local Equipment = require "ltk.server.ai.equipment"
  local equipCost = {}
  for _, id in ipairs(available) do
    equipCost[id] = Equipment.publicLoss(Fk:getCardById(id), ai.player) / 20
  end
  table.sort(available, function(a, b)
    if equipCost[a] == equipCost[b] then return a < b end
    return equipCost[a] < equipCost[b]
  end)
  local reply = { available[1], hand[1] }
  if hand[2] then table.insert(reply, hand[2]) end
  local gain = #reply - 2 - equipCost[available[1]]
  for i = 2, #reply do gain = gain + ai:getCardValue(reply[i], "keep_value") end
  if gain > 0 and method.feasible(reply, data, request.extra_data) then return reply end
  return ""
end

return {
  id = "heg__jiantong",
  revealAfterCost = true,
  targetPrompt = "#heg__jiantong-choose",
  targetScore = scoreTarget,
  poxiType = "heg__jiantong",
  poxi = exchange,
}
