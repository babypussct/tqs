-- SPDX-License-Identifier: GPL-3.0-or-later
-- hegemony/pkg/standard/skills/liegong.lua, TargetSpecified -> AskForChoice.
local promptPlayer = require "ltk.server.ai.tqsvn.shared.prompt_player"

local function choose(ai, choices, prompt)
  if type(prompt) ~= "string" or not prompt:match("^#hs__liegong%-invoke::%-?%d+$") then return end
  local target = promptPlayer(ai, prompt, 3)
  if not target or target.dead then return end
  if not ai:isEnemy(target) then
    if table.contains(choices, "Cancel") then return "Cancel" end
    return
  end
  local deny, damage = "hs__liegong_disresponsive", "hs__liegong_damage"
  local pierce = ai.player:hasSkill("#qinggang_sword_skill")
  local dodge = target:getHandcardNum() > 0 or (not pierce and target:hasSkill("#eight_diagram_skill"))
  local capped = not pierce and target:hasSkill("#silver_lion_skill")
  local lethal = target.hp + (target.shield or 0) <= 1 + (ai.player.drank or 0)
  local multi = ai.player:hasSkill("#sa__halberd_skill")
  local prevent = capped or (dodge and (multi or lethal or target:getHandcardNum() >= 3))
  local preferred = prevent and deny or damage
  if table.contains(choices, preferred) then return preferred end
  if table.contains(choices, deny) then return deny end
  if table.contains(choices, damage) then return damage end
end

return {id = "hs__liegong", choice = choose}
