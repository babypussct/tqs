-- SPDX-License-Identifier: GPL-3.0-or-later

local Marks = {}
Marks.fish = "yinyangfish_skill&"
Marks.vanguard = "vanguard_skill&"
Marks.companion = "companion_skill&"
Marks.wild = "wild_skill&"
Marks.wine = "ol_heg__chunlao_other&"

function Marks.conversionCost(skill, choice)
  if skill == Marks.companion then return 52 end
  if skill == Marks.wild then return 65 end
  if skill == Marks.wine then return choice == "yinyangfish" and 32 or 58 end
end

local function drawValue(player, count)
  local hand = player:getHandcardNum()
  local space = math.max(0, player:getMaxCards() - hand)
  return count * (hand <= 1 and 48 or 36) - math.max(0, count - space) * 12
end

function Marks.healValue(ai)
  local player = ai.player
  if player.hp <= 1 then return 125 end
  if player.hp > 2 then return 40 end
  for _, target in ipairs(ai.room.alive_players) do
    if target ~= player and not ai:shouldProtect(target) and target:getHandcardNum() > 0 and
        target:inMyAttackRange(player) then
      return 83
    end
  end
  return 40
end

function Marks.targetScore(ai, target)
  -- General slots and hand counts here are public. Never resolve a hidden name.
  if target == ai.player or (target.general ~= "anjiang" and target.deputyGeneral ~= "anjiang") then return end
  local relation = ai:getFactionRelation(target)
  local score = relation.state == "unknown" and 4 or 1
  local seen = ai.hegemonySeenSlots and ai.hegemonySeenSlots[target]
  local fresh = not seen or (target.general == "anjiang" and not seen[1]) or
    (target.deputyGeneral == "anjiang" and not seen[2])
  return fresh and score + math.min(target:getHandcardNum(), 5) + (target:inMyAttackRange(ai.player) and 3 or 0) or 0
end

function Marks.selectTarget(ai)
  local selected = ai:getSelectedTargets()[1]
  if selected then return selected end
  local best, score
  for _, target in ipairs(ai:getEnabledTargets()) do
    local value = Marks.targetScore(ai, target)
    if value and (not best or value > score or (value == score and target.id < best.id)) then
      best, score = target, value
    end
  end
  if best then ai:selectTarget(best, true) end
  return best
end

local function vanguardValue(ai, target)
  return drawValue(ai.player, math.max(0, 4 - ai.player:getHandcardNum())) +
    (target and (Marks.targetScore(ai, target) or 0) * 2 or 0)
end

local function savedCardsValue(ai)
  local player = ai.player
  local counted, discardable = 0, {}
  for _, id in ipairs(player:getCardIds("h")) do
    local card = Fk:getCardById(id)
    if table.every(ai.room.status_skills[MaxCardsSkill] or Util.DummyTable, function(skill)
      return not skill:excludeFrom(player, card)
    end) then
      counted = counted + 1
      if not player:prohibitDiscard(card) then
        local value = 8 + 7 * ai:getCardValue(card)
        if card.trueName == "peach" or (card.trueName == "jink" and player.hp <= 2) then
          value = value + 20
        end
        table.insert(discardable, value)
      end
    end
  end
  table.sort(discardable)
  local excess = math.max(0, counted - player:getMaxCards())
  local value = 0
  for i = math.max(1, excess - 1), math.min(excess, #discardable) do value = value + discardable[i] end
  return value
end

function Marks.invoke(ai, skill, prompt)
  if (prompt == "#yinyangfish_max-ask" and skill == Marks.fish) or
      (prompt == "#wild_max-ask" and skill == Marks.wild) then
    local reserve = skill == Marks.wild and (ai.player.hp <= 2 and 85 or 65) or 31
    return savedCardsValue(ai) >= reserve
  end
end

local function bestChoice(choices, scores)
  local best, value
  for _, choice in ipairs(choices) do
    local score = scores[choice]
    if score and (not best or score > value) then best, value = choice, score end
  end
  return best
end

function Marks.choice(ai, skill, choices, key, target)
  if key == "#known_both-choice" and (skill == Marks.vanguard or skill == Marks.wild) then
    local seen = ai.hegemonySeenSlots and ai.hegemonySeenSlots[target]
    return bestChoice(choices, {
      known_both_main = seen and seen[1] and 0 or 2,
      known_both_deputy = seen and seen[2] and 0 or 1,
    })
  end
  if skill == "m_heg__zhangwu" then
    if key == "#m_heg__zhangwu-yinyangfish" then return bestChoice(choices, { draw1 = 1, MaxCards = 0 }) end
    if key == "#m_heg__zhangwu-companion" then
      return bestChoice(choices, { draw2 = drawValue(ai.player, 2), peach = Marks.healValue(ai) })
    end
    if key == "#m_heg__zhangwu-invoke" or key == "#m_heg__zhangwu-wild" then
      local vanguard = vanguardValue(ai)
      for _, candidate in ipairs(ai.room.alive_players) do
        if Marks.targetScore(ai, candidate) then vanguard = math.max(vanguard, vanguardValue(ai, candidate)) end
      end
      local companion = drawValue(ai.player, 2)
      local peach = Fk:cloneCard("peach", Card.NoSuit, 0, Marks.companion)
      if ai.player:canUse(peach) then companion = math.max(companion, Marks.healValue(ai)) end
      local fish = drawValue(ai.player, 1)
      return bestChoice(choices, {
        vanguard = vanguard, yinyangfish = fish, companion = companion,
        wild = math.max(vanguard, companion, fish) + 0.1, Cancel = 0.1,
      })
    end
  end
  if key == "#mobile__dragon_phoenix-invoke" and skill == "#mobile__dragon_phoenix_skill" and target then
    if ai:shouldProtect(target) and table.contains(choices, "Cancel") then return "Cancel" end
    local fish = target:getHandcardNum() >= 3 and 2 or 0
    if ai.player:getHandcardNum() == 0 or target:hasSkill(Marks.wine) then fish = fish + 2 end
    return bestChoice(choices, { ["@!!yinyangfish"] = fish, hand_card = 1 })
  end
end

function Marks.rememberViewedSlots(ai, data)
  local component = data.component
  if component.url ~= "packages/hegemony/qml/KnownBothBox.qml" then return end
  local prop = component.model.prop
  local id, skill = prop.prompt:match("^#ViewGeneral::(-?%d+):([^:]+):")
  if skill ~= Marks.vanguard and skill ~= Marks.wild then return end
  local target = ai.room:getPlayerById(tonumber(id))
  if not target then return end
  ai.hegemonySeenSlots = ai.hegemonySeenSlots or {}
  local seen = ai.hegemonySeenSlots[target] or {}
  for index, public in ipairs({ target.general, target.deputyGeneral }) do
    local offered = prop.cards[index]
    if public == "anjiang" and type(offered) == "string" and offered ~= "anjiang" then
      seen[index] = true
    end
  end
  ai.hegemonySeenSlots[target] = seen
end

-- Evaluate direct-send options using the dashboard's live refresh list.
local function optionReply(ai, skill, option, target)
  local handler = ai.handler
  local interaction = Fk.skills[skill].interaction
  local previous, previousSpec = interaction.data, interaction.spec
  ai:selectSkill(skill, true)
  local reply
  if ai:getSelectedSkill() == skill then
    if target then Marks.selectTarget(ai) end
    handler:refreshInteraction()
    local item = handler.scene:getAllItems("Interaction")["1"]
    if item and table.contains(item.refresh_data or Util.DummyTable, option) then
      handler:update("Interaction", "1", "finish", option)
      reply = handler:doOKButton()
    end
  end
  ai:unSelectAll()
  interaction.data, interaction.spec = previous, previousSpec
  return reply
end

-- These PlayCard options intentionally send without the ordinary OK button.
-- Recheck the same skill callbacks when AI:validateReply replays the reply.
function Marks.directOptionFeasible(ai, skill)
  if skill.name ~= Marks.companion and skill.name ~= Marks.wild then return end
  local option = skill.interaction.data
  if option == nil then return end
  local handler, player = ai.handler, ai.player
  if not skill:enabledAtPlay(player) or #handler.pendings ~= 0 then return false end
  local targets = {}
  for _, id in ipairs(handler.selected_targets) do
    local target = ai.room:getPlayerById(id)
    if option ~= "wild_vanguard" or not target or target.dead or
        not skill:targetFilter(player, target, targets, handler.pendings) then return false end
    targets[#targets + 1] = target
  end
  return table.contains(skill:refresh_interaction(player, handler.pendings, targets) or Util.DummyTable, option)
end

function Marks.play(ai)
  local player = ai.player
  local enabled = ai:getEnabledSkills()
  local best, value, name
  local function consider(reply, score, skill)
    if reply and reply ~= "" and score > (value or 0) then best, value, name = reply, score, skill end
  end
  for _, skill in ipairs({ Marks.vanguard, Marks.fish, Marks.companion, Marks.wild }) do
    if table.contains(enabled, skill) then
      if skill == Marks.vanguard or skill == Marks.fish then
        ai:selectSkill(skill, true)
        local score
        if skill == Marks.vanguard then
          score = vanguardValue(ai, Marks.selectTarget(ai)) - 18
        else
          local reserve = math.max(16, savedCardsValue(ai))
          if table.contains(enabled, Marks.wine) and player.hp <= 2 then reserve = reserve + 15 end
          score = drawValue(player, 1) - reserve
        end
        if ai:getSelectedSkill() == skill and ai:okButtonEnabled() then
          consider(ai.handler:doOKButton(), score, skill)
        end
        ai:unSelectAll()
      else
        local wild = skill == Marks.wild
        local backup = player:getMark(wild and "@!!companion" or "@!!wild") > 0
        local reserve = player.hp <= 2 and not backup and 68 or 22
        if wild then reserve = reserve + 6 end
        consider(optionReply(ai, skill, "draw2"), drawValue(player, 2) - reserve, skill)
        -- A hand above the threshold still benefits from viewing an important slot.
        if wild then
          local target
          for _, candidate in ipairs(ai.room.alive_players) do
            local score = Marks.targetScore(ai, candidate)
            if score and (not target or score > Marks.targetScore(ai, target)) then target = candidate end
          end
          consider(optionReply(ai, skill, "wild_vanguard", true), vanguardValue(ai, target) - reserve, skill)
        end
        consider(optionReply(ai, skill, "companion_peach"), Marks.healValue(ai) - (backup and 8 or 27) -
          (wild and 6 or 0), skill)
      end
    end
  end
  return best, value, name
end

return Marks
