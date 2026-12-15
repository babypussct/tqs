-- SPDX-License-Identifier: GPL-3.0-or-later

local function selectCards(ai, count, allows)
  local cards = ai:getEnabledCards()
  ai:sortCards(cards, "keep_value")
  local selected = 0
  for _, id in ipairs(cards) do
    if (not allows or allows(Fk:getCardById(id))) and table.contains(ai:getEnabledCards(), id) then
      ai:selectCard(id, true)
      selected = selected + 1
      if selected == count then return ai:doOKButton() end
    end
  end
  return ""
end

local function expendable(card)
  return card.trueName ~= "peach" and card.trueName ~= "analeptic" and card.trueName ~= "jink"
end

return {
  selectCards = selectCards,
  expendable = expendable,
}
