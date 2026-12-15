-- SPDX-License-Identifier: GPL-3.0-or-later

return {
  id = "ol__huishi",
  earlyInvokePrompt = "#ol__huishi-invoke",
  invokeForPrompt = function(_, prompt)
    return (tonumber((prompt:split(":"))[4]) or 0) >= 5
  end,
}
