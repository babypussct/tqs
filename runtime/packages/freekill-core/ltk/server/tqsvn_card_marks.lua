-- SPDX-License-Identifier: GPL-3.0-or-later
-- MoveCards omits server marks. Re-project Hợp only after ownership changes.
local M = {}

function M.resend(room, id)
  local marks = room.card_marks and room.card_marks[id]
  if not marks or not next(marks) or room:getSettings("gameMode") ~= "new_heg_mode"
      or room:getCardArea(id) == Card.DrawPile then return end
  local card = Fk:getCardById(id, true)
  -- A temporary grant may coexist with a printed mark. Validate each key
  -- with Card:hasMark so expiry of one cannot hide the remaining grant.
  for key, value in pairs(marks) do
    if type(key) == "string" and key:startsWith("@@alliance") and
        Card.hasMark({ mark = { [key] = value } }, "@@alliance", MarkEnum.CardTempMarkSuffix) then
      room:setCardMark(card, key, value)
    end
  end
end

return M
