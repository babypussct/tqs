-- SPDX-License-Identifier: GPL-3.0-or-later

local Registry = {}
local gainInvoke = require "ltk.server.ai.tqsvn.shared.gain_invoke"
local retaliation = require "ltk.server.ai.tqsvn.shared.retaliation"
local offeredEnemy = require "ltk.server.ai.tqsvn.shared.offered_enemy"
local offeredGain = require "ltk.server.ai.tqsvn.shared.offered_gain"
local offeredUsefulSlash = require "ltk.server.ai.tqsvn.shared.offered_useful_slash"
local offeredFriend = require "ltk.server.ai.tqsvn.shared.offered_friend"
local offeredFenji = require "ltk.server.ai.tqsvn.shared.offered_fenji"

-- Load in an explicit order. Parent facades retain request precedence and
-- the existing Hegemony mode guards. Modules hold no room/player state.
local modules = {
  require("ltk.server.ai.tqsvn.skills.ld__jilix"),
  require("ltk.server.ai.tqsvn.skills.ld__zhidao"),
  require("ltk.server.ai.tqsvn.skills.ex__guicai"),
  require("ltk.server.ai.tqsvn.skills.guidao"),
  require("ltk.server.ai.tqsvn.skills.tiandu"),
  require("ltk.server.ai.tqsvn.skills.hs__jieming"),
  require("ltk.server.ai.tqsvn.skills.hs__jianxiong"),
  require("ltk.server.ai.tqsvn.skills.ofl_heg__jianxiong"),
  require("ltk.server.ai.tqsvn.skills.liuli"),
  require("ltk.server.ai.tqsvn.skills.hs__tianxiang"),
  require("ltk.server.ai.tqsvn.skills.hs__yiji"),
  require("ltk.server.ai.tqsvn.skills.hs__fangzhu"),
  require("ltk.server.ai.tqsvn.skills.hs__shensu"),
  require("ltk.server.ai.tqsvn.skills.fangquan"),
  require("ltk.server.ai.tqsvn.skills.qiaobian"),
  require("ltk.server.ai.tqsvn.skills.jianan__qiaobian"),
  require("ltk.server.ai.tqsvn.skills.ld__zhengbi"),
  require("ltk.server.ai.tqsvn.skills.ld__wenji"),
  require("ltk.server.ai.tqsvn.skills.heg__chengguan"),
  require("ltk.server.ai.tqsvn.skills.heg__shiren"),
  require("ltk.server.ai.tqsvn.skills.heg__beiluan"),
  require("ltk.server.ai.tqsvn.skills.lundao"),
  require("ltk.server.ai.tqsvn.skills.qianhuan"),
  require("ltk.server.ai.tqsvn.skills.heg__jiantong"),
  require("ltk.server.ai.tqsvn.skills.heg__mieyi"),
  require("ltk.server.ai.tqsvn.skills.ld__zhaoxin"),
  require("ltk.server.ai.tqsvn.skills.ziliang"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__jiushi"),
  require("ltk.server.ai.tqsvn.skills.ld__buyi"),
  require("ltk.server.ai.tqsvn.skills.heg__fangzi"),
  require("ltk.server.ai.tqsvn.skills.zhaoran"),
  require("ltk.server.ai.tqsvn.skills.ld__lianpian"),
  require("ltk.server.ai.tqsvn.skills.nos_heg__shenzhi"),
  require("ltk.server.ai.tqsvn.skills.ol__huishi"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__shantong"),
  require("ltk.server.ai.tqsvn.skills.jianchu"),
  require("ltk.server.ai.tqsvn.skills.kuangfu"),
  require("ltk.server.ai.tqsvn.skills.ty_heg__qiao"),
  require("ltk.server.ai.tqsvn.skills.ty_heg__xibing"),
  require("ltk.server.ai.tqsvn.skills.liyu"),
  require("ltk.server.ai.tqsvn.skills.lieren"),
  require("ltk.server.ai.tqsvn.skills.ty_heg__shejian"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__chenggong"),
  require("ltk.server.ai.tqsvn.skills.ld__fengshih"),
  require("ltk.server.ai.tqsvn.skills.ld__qiance"),
  require("ltk.server.ai.tqsvn.skills.wangliec"),
  require("ltk.server.ai.tqsvn.skills.heg__luanchang"),
  require("ltk.server.ai.tqsvn.skills.ld__juejue"),
  require("ltk.server.ai.tqsvn.skills.hengzheng"),
  require("ltk.server.ai.tqsvn.skills.ofl_heg__jianji"),
  require("ltk.server.ai.tqsvn.skills.ty_heg__boyan"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__sanchen"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__zhuanzheng"),
  require("ltk.server.ai.tqsvn.skills.heg__sanchen"),
  require("ltk.server.ai.tqsvn.skills.heg__shunfu"),
  require("ltk.server.ai.tqsvn.skills.ld__qingyin"),
  require("ltk.server.ai.tqsvn.skills.ld__xingzhao"),
  require("ltk.server.ai.tqsvn.skills.m_heg__qiangxi"),
  require("ltk.server.ai.tqsvn.skills.zaoyun"),
  require("ltk.server.ai.tqsvn.skills.ld__zhuwei"),
  require("ltk.server.ai.tqsvn.skills.heg__chengliu"),
  require("ltk.server.ai.tqsvn.skills.ol_heg__suchao"),
  (require("ltk.server.ai.tqsvn.skills.hs__liegong")),
}

local owners, choices, targetScores, obtainReasons, poxiByType = {}, {}, {}, {}, {}
local cards, choicesByPrompt, joints, discards, invokesByPrompt = {}, {}, {}, {}, {}
local function register(entries, key, value)
  assert(type(key) == "string" and key ~= "", "invalid TQSVN registry key")
  assert(entries[key] == nil, "duplicate TQSVN registry key: " .. key)
  entries[key] = value
end

local earlyInvokes = {}
local function registerEarlyInvoke(prompt, handler)
  assert(not (offeredGain(prompt) or offeredEnemy.has(prompt) or offeredUsefulSlash.has(prompt) or invokesByPrompt[prompt]),
    "duplicate TQSVN registry key: " .. prompt)
  register(earlyInvokes, prompt, assert(handler))
end

registerEarlyInvoke(offeredFriend.invokePrompt, offeredFriend.invokeForPrompt)
registerEarlyInvoke(offeredFenji.invokePrompt, offeredFenji.invokeForPrompt)

for _, module in ipairs(modules) do
  register(owners, module.id, module)
  assert(not module.invoke or not (gainInvoke(module.id) or retaliation.has(module.id)), "duplicate TQSVN invoke owner: " .. module.id)
  if module.earlyInvokePrompt then
    registerEarlyInvoke(module.earlyInvokePrompt, module.invokeForPrompt)
  end
  for _, entry in ipairs(module.earlyInvokePrompts or {}) do
    registerEarlyInvoke(entry[1], entry[2])
  end
  if module.invokePrompt then
    assert(not (offeredGain(module.invokePrompt) or offeredEnemy.has(module.invokePrompt) or offeredUsefulSlash.has(module.invokePrompt) or earlyInvokes[module.invokePrompt]), "duplicate TQSVN registry key: " .. module.invokePrompt)
    register(invokesByPrompt, module.invokePrompt, assert(module.invokeForPrompt))
  end
  if module.poxiType then
    register(poxiByType, module.poxiType, assert(module.poxi))
  end
  if module.discard then
    register(discards, module.discardPrompt, module.discard)
  end
  if module.joint then
    register(joints, module.jointPrompt, module.joint)
  end
  if module.cards then
    local prompts = module.cardsPrompts
    if prompts then
      for _, prompt in ipairs(prompts) do
        register(cards, prompt, module.cards)
      end
    else
      register(cards, module.cardsPrompt, module.cards)
    end
  end
  if module.choice then
    register(choices, module.id, module.choice)
  end
  if module.choicePrompt then
    register(choicesByPrompt, module.choicePrompt, assert(module.contextualChoice))
  end
  if module.targetScore then
    register(targetScores, module.targetPrompt, module.targetScore)
  end
  for _, entry in ipairs(module.targetScores or {}) do
    register(targetScores, entry[1], entry[2])
  end
  for _, reason in ipairs(module.obtainReasons or {}) do
    register(obtainReasons, reason, true)
  end
end

function Registry.choice(name)
  return choices[name]
end

function Registry.targetScore(prompt)
  return targetScores[prompt]
end

function Registry.obtainsBoardCard(reason)
  return obtainReasons[reason]
end

function Registry.poxi(kind)
  return poxiByType[kind]
end

function Registry.cards(prompt)
  return cards[prompt]
end

function Registry.revealsAfterCost(name)
  local owner = owners[name]
  return owner and owner.revealAfterCost
end

function Registry.hasGainInvoke(name)
  return gainInvoke(name)
end

function Registry.hasRetaliation(name)
  return retaliation.has(name)
end

function Registry.invokeRetaliation(ai, name)
  return retaliation.invoke(ai, name)
end

function Registry.hasOfferedGain(key)
  return offeredGain(key)
end

function Registry.invokeOfferedEnemy(ai, key, prompt)
  return offeredEnemy.invoke(ai, key, prompt)
end

function Registry.invokeOfferedUsefulSlash(ai, key, prompt)
  return offeredUsefulSlash.invoke(ai, key, prompt)
end

function Registry.invokeEarlyOffer(ai, key, prompt)
  local invoke = earlyInvokes[key]
  if invoke == nil then return nil end
  return invoke(ai, prompt) == true
end

function Registry.invoke(name)
  local owner = owners[name]
  return owner and owner.invoke
end

function Registry.finishJudgeScore(name)
  local owner = owners[name]
  return owner and owner.finishJudgeScore
end

function Registry.damagedScore(name)
  local owner = owners[name]
  return owner and owner.damagedScore
end

function Registry.contextualChoice(name, prompt)
  local owner = owners[name]
  return choicesByPrompt[prompt] or (owner and owner.choiceByName and owner.contextualChoice or nil)
end

function Registry.hasContextualChoiceProfile(name)
  local owner = owners[name]
  return owner ~= nil and owner.choicePrompt ~= nil
end

function Registry.joint(prompt)
  return joints[prompt]
end

function Registry.hasJointProfile(name)
  local owner = owners[name]
  return owner ~= nil and owner.joint ~= nil
end

function Registry.determineDamageInflictedScore(name)
  local owner = owners[name]
  return owner and owner.determineDamageInflictedScore
end

function Registry.discard(prompt)
  return discards[prompt]
end

function Registry.jointForSkill(name)
  local owner = owners[name]
  return owner and owner.jointBySkill
end

function Registry.invokeForPrompt(prompt)
  return invokesByPrompt[prompt]
end

function Registry.activeProfile(name)
  local owner = owners[name]
  return owner and owner.activeProfile
end

return Registry
