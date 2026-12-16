-- SPDX-License-Identifier: GPL-3.0-or-later

local eventData = require "ltk.server.ai.tqsvn.shared.event_data"
local resourceCost = require "ltk.server.ai.tqsvn.shared.resource_cost"

-- For these reasons the engine's "good" branch has a known beneficiary.
-- Read the effective runtime patterns to respect changes made at StartJudge.
local judgeBenefit = {
  indulgence = -1, supply_shortage = -1, lightning = -1, leiji = -1,
  ["#eight_diagram_skill"] = 1, eight_diagram_skill = 1, luoshen = 1, hs__luoshen = 1, tuntian = 1, ld__tuntian = 1,
}

local function judgeOutcome(judge, card)
  local outcome, matched = 0, false
  for pattern, results in pairs(judge.pattern) do
    if pattern ~= "else" and card:matchPattern(pattern) then
      matched = true
      if table.contains(results, "good") then outcome = 1 end
    end
  end
  if not matched and table.contains(judge.pattern["else"] or {}, "good") then outcome = 1 end
  return outcome
end

local function judgeValue(ai, judge, card)
  local reason = judge.reason
  local direction = judgeBenefit[reason]
  if direction then
    return ai:getFactionAttitude(judge.who) * direction * judgeOutcome(judge, card)
  end
  if reason == "beige" or reason == "ganglie" or reason == "hs__ganglie" then
    local damage = eventData(ai, GameEvent.Damage)
    local source = damage and damage.from
    local attitude = source and not source.dead and ai:getFactionAttitude(source) or 0
    if reason == "ganglie" then return -attitude * judgeOutcome(judge, card) end
    if reason == "hs__ganglie" then
      if card.color == Card.Red then return -attitude * (source and source.hp <= 1 and 3 or 2) end
      if card.color == Card.Black and source and not source:isNude() then return -attitude end
      return 0
    end
    local recipient = ai:getFactionAttitude(judge.who)
    if card.suit == Card.Heart and judge.who:isWounded() then
      return recipient * (judge.who.hp <= 2 and 3 or 2)
    end
    if card.suit == Card.Diamond then return recipient * 2 end
    if card.suit == Card.Club then return -attitude * 2 end
    if card.suit == Card.Spade then return source and source.faceup == false and attitude * 2 or -attitude * 2 end
    return 0
  end
  if reason == "tieqi" then
    local effect = eventData(ai, GameEvent.CardEffect)
    return effect and effect.to and -ai:getFactionAttitude(effect.to) * judgeOutcome(judge, card)
  end
end

local function retrial(ai, exchange)
  local judge = eventData(ai, GameEvent.Judge)
  if not judge or not judge.card or not judge.who or type(judge.pattern) ~= "table" or
      next(judge.results or {}) then return "" end
  local current = judgeValue(ai, judge, judge.card)
  if not current then return "" end
  local impact = 135
  if judge.reason == "lightning" then impact = 450
  elseif judge.reason == "indulgence" then impact = 90 + 25 * math.min(6, judge.who:getHandcardNum())
  elseif judge.reason == "supply_shortage" then impact = 110
  end
  local credit = exchange and math.max(0, 18 * ai:getCardValue(judge.card, "keep_value")) or 0
  local best, bestScore
  for _, id in ipairs(ai:getEnabledCards()) do
    local original = Fk:getCardById(id, true)
    local card = original
    if card.suit == Card.Spade and (judge.who:hasShownSkill("hongyan") or
        Fk.skills.hs__hongyan and not judge.who:isFakeSkill("hs__hongyan") and judge.who:hasSkill("hs__hongyan")) then
      card = Fk:cloneCard(card.name, Card.Heart, card.number)
    end
    local gain = judgeValue(ai, judge, card) - current
    local score = gain * impact - resourceCost(ai, original) + credit
    if gain >= 0.65 and score > 0 and (not bestScore or score > bestScore or
        score == bestScore and id < best) then best, bestScore = id, score end
  end
  if not best then return "" end
  ai:selectCard(best, true)
  return ai:doOKButton()
end

return retrial
