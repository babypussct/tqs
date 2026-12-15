-- SPDX-License-Identifier: GPL-3.0-or-later

local qiaobian = require "ltk.server.ai.tqsvn.skills.qiaobian"

return {
  id = "jianan__qiaobian",
  targetPrompt = "#jianan__qiaobian-choose",
  targetScore = qiaobian.targetScore,
  discardPrompt = "#jianan__qiaobian-invoke",
  discard = qiaobian.discard,
}
