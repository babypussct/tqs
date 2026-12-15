-- SPDX-License-Identifier: GPL-3.0-or-later

local jianxiong = require "ltk.server.ai.tqsvn.skills.hs__jianxiong"

return {
  id = "ofl_heg__jianxiong",
  choiceByName = true,
  contextualChoice = jianxiong.contextualChoice,
  damagedScore = jianxiong.damagedScore,
  revealAfterCost = true,
}
