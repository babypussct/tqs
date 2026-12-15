-- SPDX-License-Identifier: GPL-3.0-or-later

local enemy = require "ltk.server.ai.tqsvn.shared.enemy"

local function selectTarget(ai, score, maximum)
  local selectedCount = 0
  repeat
    local best, value
    for _, target in ipairs(ai:getEnabledTargets()) do
      local v = score(target)
      if v and v > 0 and (not best or v > value or (v == value and target.id < best.id)) then
        best, value = target, v
      end
    end
    if not best then break end
    ai:selectTarget(best, true)
    selectedCount = selectedCount + 1
  until selectedCount >= (maximum or 1)
  if selectedCount == 0 then return "" end
  return ai:doOKButton()
end

local function chooseJoint(ai, score, allow)
  local cards = ai:getEnabledCards()
  ai:sortCards(cards, "keep_value")
  for _, id in ipairs(cards) do
    local card = Fk:getCardById(id)
    if not allow or allow(card) then
      ai:selectCard(id, true)
      local reply = selectTarget(ai, function(target) return score(target, card) end)
      if reply ~= "" then return reply end
      ai:unSelectAll()
    end
  end
  return ""
end

local function enemyByHand(ai, target)
  if enemy(ai, target) then return target:getHandcardNum() end
end

return {
  enemyByHand = enemyByHand,
  selectTarget = selectTarget,
  chooseJoint = chooseJoint,
}
