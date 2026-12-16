--- 用于对标room和room.logic的、专用于计算某一轮操作的收益的类。
---
--- 里面提供的方法和room尽可能完全一致，以便自动分析与手工编写简易预测流程。
---@class AIGameLogic: Object
---@field public ai SmartAI
---@field public player ServerPlayer
---@field public benefit integer
local AIGameLogic = class("AIGameLogic")

local GameEventWrappers = require "ltk.server.events"
local Equipment = require "ltk.server.ai.equipment"
local Xiangle = require "ltk.server.ai.xiangle"

---@param ai SmartAI
function AIGameLogic:initialize(ai, base_benefit)
  self.benefit = base_benefit or 0
  self.ai = ai
  self.player = ai.player
  self.players = ai.room.players
  self.logic = self -- 用于处理room.logic 这样真的好么。。

  self.owner_map = ai.room.owner_map
  self.card_place = ai.room.card_place
  self.cardEffect = false
  self.projected = {}
  self.rootRedirect = false
  self.redirectBoards = {}
  self.redirectPaid = {}
  self.mainWeight = 1
  self.removedEquipment = {}
  self.takenEquipmentOffers = {}
  self.projectedWineId = false
  self.setupMaterials = false
  self.xianglePayments = setmetatable({}, { __mode = "k" })
end

function AIGameLogic:__index(_)
  return function() return Util.DummyTable end
end

function AIGameLogic:getPlayerById(id)
  return self.ai.room:getPlayerById(id)
end

function AIGameLogic:getOtherPlayers(p)
  return self.ai.room:getOtherPlayers(p)
end

function AIGameLogic:getSubcardsByRule(card, fromAreas)
  return Card:getIdList(card)
end

function AIGameLogic:getCardOwner(id)
  return self.ai.room:getCardOwner(id)
end

---@param event TriggerEvent
---@param target? ServerPlayer
---@param data? any
---@return boolean?
function AIGameLogic:trigger(event, target, data)
  local ai = self.ai
  local logic = ai.room.logic
  local skills = logic.skill_table[event] or {}
  local _target = ai.room.current -- for iteration
  local player = _target
  local exit

  repeat
    for _, skill in ipairs(skills) do
      local skill_ai = fk.ai_trigger_skills[skill.name]
      if skill_ai then
        exit = skill_ai:getCorrect(self, event, target, player, data)
        if exit then break end
      end
    end
    if exit then break end
    player = player.next
  until player == _target

  return exit
end

function AIGameLogic:getProjectedProperty(player, key)
  local state = self.projected[player]
  if state and state[key] ~= nil then return state[key] end
  return player[key]
end

--- 血条、翻面、铁索等等的收益论（瞎jb乱填版）
function AIGameLogic:setPlayerProperty(player, key, value)
  local orig = self:getProjectedProperty(player, key)
  if self.ai:isHegemonyAI() then
    if orig == value then return end
    if key == "chained" and value and Equipment.predictedArmor(self, player, "iron_armor") and
        require("packages.hegemony.util").isSmallKingdomPlayer(player) then return end
    local state = self.projected[player] or {}
    self.projected[player], state[key] = state, value
  end
  local benefit = 0
  if key == "hp" then
    benefit = (value - orig) * 200
  elseif key == "shield" then
    benefit = (value - orig) * 180
  elseif key == "chained" then
    benefit = value and -80 or 80
  elseif key == "faceup" then
    if value and not orig then
      benefit = 330
    elseif orig and not value then
      benefit = -330
    end
  end
  local relation = self.ai:getFactionRelation(player)
  self.benefit = self.benefit + benefit * relation.attitude
  -- Crossing into dying risks losing a counterweight or breaking the
  -- dominant faction through its lord. Rescue can still change the outcome.
  if key == "hp" and relation.dyingValue then
    local before, after = orig <= 0 and 1 or 0, value <= 0 and 1 or 0
    self.benefit = self.benefit + (after - before) * relation.dyingValue
  end
  -- Unknown allegiance is genuinely uncertain. Avoid selecting an unseen
  -- seat as an arbitrary zero-score target when there is no public evidence.
  -- The penalty fades as observations accumulate and never changes legality.
  if key == "hp" and value < orig and relation.state == "unknown" then
    self.benefit = self.benefit - 25 * (orig - value) * (1 - relation.confidence)
  end
end

function AIGameLogic.delayedTrickPressure(card, target)
  local hand = target:getHandcardNum()
  if card.name == "indulgence" then
    return 65 + 23 * math.min(hand, 6)
  elseif card.name == "supply_shortage" then
    return 80 + 16 * math.max(0, 4 - hand)
  elseif card.name == "lightning" then
    return target.hp <= 3 and 88 or 54
  end
  return 95
end

local function hasPublicSkill(player, skill)
  return Fk.skills[skill] and player.isFakeSkill and not player:isFakeSkill(skill) and player:hasSkill(skill)
end

function AIGameLogic.trickProtection(card, target)
  return card.type == Card.TypeTrick and
    ((card.color == Card.Black and hasPublicSkill(target, "hs__weimu")) or
      ((card.trueName == "snatch" or card.trueName == "indulgence") and hasPublicSkill(target, "hs__qianxun")))
end

--- 牌差收益论：根据moveInfo判断收益
---@param data MoveCardsData
---@param info MoveInfo
function AIGameLogic:applyMoveInfo(data, info)
  local benefit = 0
  local card_value = 100
  local hegemony = self.ai:isHegemonyAI()
  local fromJudge = hegemony and data.from and info.fromArea == Player.Judge
  local toJudge = hegemony and data.to and data.toArea == Player.Judge
  local delayedCard
  if fromJudge or toJudge then
    delayedCard = data.virtualEquip or (fromJudge and data.from:getVirtualEquip(info.cardId))
    if not delayedCard and not (data.from and data.from ~= self.player and info.fromArea == Player.Hand) then
      delayedCard = Fk:getCardById(info.cardId)
    end
  end

  if data.from then
    if info.fromArea == Player.Hand then
      if self.ai:isHegemonyAI() and data.from ~= self.ai.player then
        -- A hidden hand's card ID is unavailable to this seat. Estimate its
        -- value from a fixed public prior without resolving the private ID.
        card_value = 25
      else
        card_value = 25 * self.ai:getCardValue(info.cardId)
      end
      benefit = -(card_value - 10)
    elseif info.fromArea == Player.Equip then
      card_value = 25 * self.ai:getCardValue(info.cardId)
      benefit = -(card_value + 10)
    elseif info.fromArea == Player.Judge then
      benefit = delayedCard and AIGameLogic.delayedTrickPressure(delayedCard, data.from) or card_value
    end

    local from = data.from
    if from then benefit = benefit * self.ai:getFactionAttitude(from) end
    if data.moveReason == fk.ReasonUse then
      -- A zero-effect card should not win because of simulation noise.
      benefit = self.ai:isHegemonyAI() and -1 or (0.5 - math.random())
    end
    self.benefit = self.benefit + benefit
    benefit = 0
  end

  if data.to then
    if data.toArea == Player.Hand then
      benefit = card_value - 10
    elseif data.toArea == Player.Equip then
      benefit = card_value + 10
    elseif data.toArea == Player.Judge then
      if not delayedCard or not AIGameLogic.trickProtection(delayedCard, data.to) then
        benefit = -(delayedCard and AIGameLogic.delayedTrickPressure(delayedCard, data.to) or card_value)
      end
    elseif data.toArea == Player.Special then
      benefit = card_value / 2
    end

    local to = data.to
    if to then benefit = benefit * self.ai:getFactionAttitude(to) end
    self.benefit = self.benefit + benefit
  end
end

--- 阉割版GameEvent: 专用于AI进行简单的收益推理。
---
--- 事件首先需要定义自己对于某某玩家的基础收益值，例如伤害事件对目标造成-200的
--- 收益。事件还要定义自己包含的触发时机列表，根据时机列表考虑相关技能对本次
--- 事件的收益修正，最终获得真正的收益值。
---
--- 事件用于即将选卡/选目标时，或者触发技AI思考自己对某事件影响时构造并计算收益，
--- 因此很容易发生事件嵌套现象。为防止AI思考过久，必须对事件嵌套层数加以限制，
--- 比如限制最多思考到两层嵌套；毕竟没算力只能让AI蠢点了
---@class AIGameEvent: Object
---@field public ai SmartAI
---@field public logic AIGameLogic
---@field public player ServerPlayer
---@field public data any
local AIGameEvent = class("AIGameEvent")

---@param ai_logic AIGameLogic
function AIGameEvent:initialize(ai_logic, ...)
  self.room = ai_logic
  self.logic = ai_logic
  self.ai = ai_logic.ai
  self.player = self.ai.player
  self.data = { ... }
  if #self.data == 1 then self.data = self.data[1] end
end

-- 真正的收益计算函数：子类重写这个
function AIGameEvent:exec()
end

local _depth = 0

-- 用做API的收益计算函数，不要重写
function AIGameEvent:getBenefit()
  local ret = true
  _depth = _depth + 1
  if _depth <= 20 then
    ret = self:exec()
  end
  _depth = _depth - 1
  return ret
end

-- hp.lua
---@class AIGameEvent.ChangeHp : AIGameEvent
---@field public data HpChangedData
local ChangeHp = AIGameEvent:subclass("AIGameEvent.ChangeHp")
function ChangeHp:exec()
  local logic = self.logic
  local data = self.data
  local player = data.who

  local hegemony = self.ai:isHegemonyAI()
  if data.reason == "damage" then
    local damage = data.damageEvent
    if damage and (hegemony or not damage.isVirtualDMG) and Fk:canChain(damage.damageType) and
        logic:getProjectedProperty(player, "chained") then
      logic:setPlayerProperty(player, "chained", false)
      if not damage.chain and not damage.chain_table then
        damage.beginnerOfTheDamage = true
        damage.chain_table = table.filter(self.ai.room:getOtherPlayers(player), function(other)
          return logic:getProjectedProperty(other, "chained")
        end)
      end
    end
    if hegemony then
      local shield = logic:getProjectedProperty(player, "shield") or 0
      data.shield_lost = math.min(shield, math.max(0, -data.num))
      data.num = data.num + data.shield_lost
    end
  end
  logic:trigger(fk.BeforeHpChanged, player, data)
  if data.num == 0 and data.shield_lost == 0 then
    data.prevented = true
  end
  if data.prevented then
    return true
  end

  if hegemony and data.damageEvent and data.damageEvent.isVirtualDMG then
    logic:trigger(fk.HpChanged, player, data)
    return
  end
  if hegemony and data.reason == "damage" and data.shield_lost > 0 then
    logic:setPlayerProperty(player, "shield", (logic:getProjectedProperty(player, "shield") or 0) - data.shield_lost)
  end
  logic:setPlayerProperty(player, "hp", math.min(logic:getProjectedProperty(player, "hp") + data.num, player.maxHp))
  logic:trigger(fk.HpChanged, player, data)
end

function AIGameLogic:changeHp(player, num, reason, skillName, damageData)
  local data = HpChangedData:new{
    who = player,
    num = num,
    reason = reason,
    skillName = skillName,
    damageEvent = damageData
  }
  return not ChangeHp:new(self, data):getBenefit()
end

local Damage = AIGameEvent:subclass("AIGameEvent.Damage")
function Damage:exec()
  local logic = self.logic
  local damageData = self.data
  local hegemony = self.ai:isHegemonyAI()
  if hegemony then
    if not damageData.chain then
      logic.rootRedirect = false
    end
    damageData.last_damage = damageData.damage
    local effect = logic.cardEffect
    if not damageData.chain and effect and damageData.card and damageData.card == effect.card then
      damageData.damage = damageData.damage + (effect.additionalDamage or 0)
      damageData.by_user = damageData.from ~= nil and effect.from == damageData.from
    end
    if damageData.damage < 1 or damageData.to.dead then return true end
    damageData.damageType = damageData.damageType or fk.NormalDamage
    if damageData.from and damageData.from.dead then damageData.from = nil end
  end
  local stages = {}
  if not damageData.isVirtualDMG then
    stages = {
      { fk.PreDamage, "from"},
      { fk.DamageCaused, "from" },
      { fk.DetermineDamageCaused, "from" },
      { fk.DamageInflicted, "to" },
      { fk.DetermineDamageInflicted, "to" },
    }
  end

  for _, struct in ipairs(stages) do
    local event, player = table.unpack(struct)
    if hegemony then
      local before = damageData.damage
      Equipment.predictDamageStage(logic, event, damageData)
      if before ~= damageData.damage then damageData.last_damage = before end
    end
    if not damageData.prevented and damageData.damage > 0 then
      logic:trigger(event, damageData[player], damageData)
    end
    if damageData.prevented or damageData.damage < 1 then
      if hegemony then
        damageData.prevented = true
        logic:trigger(fk.DamageFinished, damageData.to, damageData)
      end
      return true
    end
  end

  local initialBenefit = logic.benefit
  local redirect = hegemony and require("ltk.server.ai.tqsvn.shared.retaliation").redirect(logic, damageData)
  local beforeHp = hegemony and logic:getProjectedProperty(damageData.to, "hp")
  local applied = true
  if hegemony or not damageData.isVirtualDMG then
    applied = logic:changeHp(damageData.to, -damageData.damage, "damage", damageData.skillName, damageData)
  end
  if applied or not hegemony then
    if hegemony and not damageData.isVirtualDMG then
      local hp = logic:getProjectedProperty(damageData.to, "hp")
      if hp < beforeHp then
        logic.benefit = logic.benefit - require("ltk.server.ai.tqsvn.shared.retaliation").cost(logic, damageData, hp)
        if beforeHp > 0 and hp <= 0 and damageData.from == logic.ai.player then
          logic.benefit = logic.benefit + require("ltk.server.ai.tqsvn.horizon").killValue(logic.ai, damageData.to, hp)
        end
      end
    end
    logic:trigger(fk.Damage, damageData.from, damageData)
    logic:trigger(fk.Damaged, damageData.to, damageData)
  end
  logic:trigger(fk.DamageFinished, damageData.to, damageData)

  if damageData.chain_table and #damageData.chain_table > 0 then
    for _, p in ipairs(damageData.chain_table) do
      if not p.dead and logic:getProjectedProperty(p, "chained") then
        local dmg = DamageData:new{
          from = damageData.from,
          to = p,
          damage = damageData.damage,
          damageType = damageData.damageType,
          card = damageData.card,
          skillName = damageData.skillName,
          chain = true,
          parent = damageData,
        }
        Damage:new(logic, dmg):getBenefit()
      end
    end
  end
  if redirect and applied and logic.benefit - initialBenefit > redirect.board.benefit then
    logic.benefit = logic.benefit + redirect.chance * (redirect.board.benefit - (logic.benefit - initialBenefit))
    -- Only a root redirect cancels the entire propagated chain. Never
    -- substitute a partial secondary board for the final turn projection.
    if not damageData.chain then logic.rootRedirect = redirect end
  end
  if not applied then return true end
end

---@param damageData DamageDataSpec
---@return boolean
function AIGameLogic:damage(damageData)
  if not self.ai:isHegemonyAI() then
    return not Damage:new(self, DamageData:new(damageData)):getBenefit()
  end
  local function run(board)
    local spec = table.simpleClone(damageData)
    if spec.chain_table then spec.chain_table = table.simpleClone(spec.chain_table) end
    return not Damage:new(board, DamageData:new(spec)):getBenefit()
  end
  if damageData.chain then return run(self) end

  -- Propagate each previous alternative once. Fresh alternatives already
  -- include this hit and must not be processed again in the same iteration.
  local prior = #self.redirectBoards
  local start, mass = self.benefit, self.mainWeight
  local applied = run(self)
  local total = mass * (self.benefit - start)
  local function split(board, weight)
    local fork = board.rootRedirect
    if not fork or #self.redirectBoards >= 7 then return weight end
    local moved = weight * fork.chance
    self.redirectBoards[#self.redirectBoards+1] = {board=fork.board, weight=moved}
    return weight - moved
  end
  self.mainWeight = split(self, mass)
  for i = 1, prior do
    local entry = self.redirectBoards[i]
    local board = entry.board
    local from = damageData.from
    if board:getProjectedProperty(damageData.to, "hp") > 0 and
        (not from or board:getProjectedProperty(from, "hp") > 0) then
      local before = board.benefit
      board.cardEffect = self.cardEffect
      run(board)
      total = total + entry.weight * (board.benefit - before)
      entry.weight = split(board, entry.weight)
    end
  end
  self.benefit = start + total
  return applied
end

---@param damageData DamageDataSpec
---@param num integer 伤害值改变量
function AIGameLogic:changeDamage(damageData, num)
  if damageData.damage < 1 or damageData.prevented then
    return 0
  end
  if self.ai:isHegemonyAI() then
    damageData.last_damage = damageData.damage
    damageData.damage = math.max(0, damageData.damage + num)
    damageData.prevented = damageData.damage < 1
  else
    self:setPlayerProperty(damageData.to, "hp", damageData.to.hp - num)
  end
end

---@param damageData DamageDataSpec
function AIGameLogic:preventDamage(damageData)
  if damageData.damage < 1 or damageData.prevented then
    return 0
  end
  if self.ai:isHegemonyAI() then
    damageData.last_damage = damageData.damage
    damageData.damage, damageData.prevented = 0, true
  else
    self:setPlayerProperty(damageData.to, "hp", damageData.to.hp + damageData.damage)
  end
end

local LoseHp = AIGameEvent:subclass("AIGameEvent.LoseHp")
function LoseHp:exec()
  local data = self.data
  local room = self.room
  local logic = room.logic

  if data.num == nil then
    data.num = 1
  elseif data.num < 1 then
    return false
  end

  logic:trigger(fk.PreHpLost, data.who, data)
  if data.num < 1 then
    data.prevented = true
  end
  if data.prevented then
    return true
  end

  if not room:changeHp(data.who, -data.num, "loseHp", data.skillName) then
    return true
  end

  logic:trigger(fk.HpLost, data.who, data)
  return true
end

---@param player ServerPlayer
---@param num integer
---@param skillName string
---@param proposer? ServerPlayer
---@return boolean
function AIGameLogic:loseHp(player, num, skillName, proposer)
  local data = HpLostData:new{
    who = player,
    num = num,
    skillName = skillName,
    proposer = proposer or player,
  }
  return not LoseHp:new(self, data):getBenefit()
end

---@class AIGameEvent.Recover : AIGameEvent
---@field public data RecoverData
local Recover = AIGameEvent:subclass("AIGameEvent.Recover")
function Recover:exec()
  local RecoverData = self.data
  local logic = self.logic

  local who = RecoverData.who

  logic:trigger(fk.PreHpRecover, who, RecoverData)
  if RecoverData.num == 0 then
    RecoverData.prevented = true
  end
  if RecoverData.prevented then
    return true
  end

  RecoverData.num = math.min(RecoverData.num, who.maxHp - logic:getProjectedProperty(who, "hp"))

  if RecoverData.num < 1 then
    return true
  end

  if not logic:changeHp(who, RecoverData.num, "recover", RecoverData.skillName) then
    return true
  end

  logic:trigger(fk.HpRecover, who, RecoverData)
end

function AIGameLogic:recover(recoverDataSpec)
  local recoverData = RecoverData:new(recoverDataSpec)
  return not Recover:new(self, recoverData):getBenefit()
end

---@param recoverData RecoverDataSpec
---@param num integer 回复值改变量
function AIGameLogic:changeRecover(recoverData, num)
  if recoverData.num < 1 or recoverData.prevented then
    return 0
  end
  self:setPlayerProperty(recoverData.who, "hp", math.min(recoverData.who.maxHp, recoverData.who.hp + recoverData.num + num))
end

---@param recoverData RecoverDataSpec
function AIGameLogic:preventRecover(recoverData)
  if recoverData.num < 1 or recoverData.prevented then
    return 0
  end
  self:setPlayerProperty(recoverData.who, "hp", recoverData.who.hp - recoverData.num)
end

-- skill.lua

local SkillEffect = AIGameEvent:subclass("AIGameEvent.SkillEffect")
function SkillEffect:exec()
  local logic = self.logic
  local data = self.data
  local effect_cb, player, skill, skill_data = data.skill_cb, data.who, data.skill, data.skill_data
  local main_skill = skill.main_skill and skill.main_skill or skill

  logic:trigger(fk.SkillEffect, player, data)
  effect_cb()
  logic:trigger(fk.AfterSkillEffect, player, data)
end

function AIGameLogic:useSkill(player, skill, effect_cb, skill_data)
  local data = { ---@type SkillEffectDataSpec
    who = player,
    skill = skill,
    skill_cb = effect_cb,
    skill_data = skill_data or Util.DummyTable
  }
  return not SkillEffect:new(self, SkillEffectData:new(data)):getBenefit()
end

-- movecard.lua
local MoveCards = AIGameEvent:subclass("AIGameEvent.MoveCards")
function MoveCards:exec()
  local logic = self.logic
  local moveCardsData = self.data

  logic:trigger(fk.BeforeCardsMove, nil, moveCardsData)

  for _, data in ipairs(moveCardsData) do
    for _, info in ipairs(data.moveInfo or {}) do
      logic:applyMoveInfo(data, info)
    end
  end

  logic:trigger(fk.AfterCardsMove, nil, moveCardsData)
end

function AIGameLogic:getNCards(num, from)
  local cardIds = {}
  for _ = 1, num do
    table.insert(cardIds, 1)
  end
  return cardIds
end

--- 将填入room:moveCards的参数，根据情况转为正确的data（防止非法移动）
---@param self AIGameLogic
---@param ... CardsMoveInfo
---@return MoveCardsData[]
local function moveInfoTranslate(self, ...)
  local logic = self.logic
  local ret = {}
  for _, cardsMoveInfo in ipairs{ ... } do
    if #cardsMoveInfo.ids > 0 then
      ---@type MoveInfo[]
      local infos = {}
      for _, id in ipairs(cardsMoveInfo.ids) do
        table.insert(infos, {
          cardId = id,
          fromArea = self.ai.room:getCardArea(id),
          fromSpecialName = cardsMoveInfo.from and cardsMoveInfo.from:getPileNameOfId(id),
        })
      end
      if #infos > 0 then
        table.insert(ret, MoveCardsData:new {
          moveInfo = infos,
          from = cardsMoveInfo.from,
          to = cardsMoveInfo.to,
          toArea = cardsMoveInfo.toArea,
          moveReason = cardsMoveInfo.moveReason,
          proposer = cardsMoveInfo.proposer,
          skillName = cardsMoveInfo.skillName,
          moveVisible = cardsMoveInfo.moveVisible,
          specialName = cardsMoveInfo.specialName,
          specialVisible = cardsMoveInfo.specialVisible,
          drawPilePosition = cardsMoveInfo.drawPilePosition,
          moveMark = cardsMoveInfo.moveMark,
          visiblePlayers = cardsMoveInfo.visiblePlayers,
          virtualEquip = cardsMoveInfo.virtualEquip,
        })
      end
    end
  end
  return ret
end

function AIGameLogic:moveCards(...)
  local datas = moveInfoTranslate(self, ...)
  if #datas == 0 then
    return false
  end
  return not MoveCards:new(self, datas):getBenefit()
end

AIGameLogic.moveCardTo = GameEventWrappers.moveCardTo
AIGameLogic.obtainCard = GameEventWrappers.obtainCard
AIGameLogic.drawCards = GameEventWrappers.drawCards
AIGameLogic.throwCard = GameEventWrappers.throwCard
function AIGameLogic:recastCard(card_ids, who, skillName)
  if type(card_ids) == "number" then
    card_ids = {card_ids}
  end
  skillName = skillName or "recast"
  self:moveCards({
    ids = card_ids,
    from = who,
    toArea = Card.DiscardPile,
    skillName = skillName,
    moveReason = fk.ReasonRecast,
    proposer = who,
  })
  return self:drawCards(who, #card_ids, skillName)
end

-- usecard.lua

local UseCard = AIGameEvent:subclass("AIGameEvent.UseCard")
function UseCard:exec()
  local logic = self.logic
  local useCardData = self.data

  -- add fix targets to usedata in place of card.skill:onUse
  if #useCardData.tos == 0 then
    local fix_targets = useCardData.card:getFixedTargets(useCardData.from, useCardData.extra_data)
    if fix_targets then
      if useCardData.card:getSkill(useCardData.from) then
        for _, p in ipairs(fix_targets) do
          if useCardData.card:getSkill(useCardData.from):modTargetFilter(useCardData.from, p, {}, useCardData.card, useCardData.extra_data)
            and not useCardData.from:isProhibited(p, useCardData.card) then
            useCardData:addTarget(p)
          end
        end
      end
    end
  end

  if useCardData and useCardData.card and useCardData.card:getSkill(useCardData.from) then
    local skill_ai = self.ai:findStrategyOfSkill(Fk.Ltk.AI.CardSkillStrategy, useCardData.card:getSkill(useCardData.from).name)
    if skill_ai then skill_ai:onUse(logic, useCardData) end
  end

  if self.ai:isHegemonyAI() and useCardData.card.trueName == "slash" then
    local drank = logic:getProjectedProperty(useCardData.from, "drank") or 0
    useCardData.additionalDamage = (useCardData.additionalDamage or 0) + drank
    logic:setPlayerProperty(useCardData.from, "drank", 0)
  end
  logic:trigger(fk.PreCardUse, useCardData.from, useCardData)
  logic:moveCardTo(useCardData.card, Card.Processing, nil, fk.ReasonUse)

  for _, event in ipairs({ fk.AfterCardUseDeclared, fk.AfterCardTargetDeclared, fk.CardUsing }) do
    if not useCardData.toCard and #useCardData.tos == 0 then
      break
    end

    logic:trigger(event, useCardData.from, useCardData)
    if event == fk.CardUsing then
      logic:doCardUseEffect(useCardData)
    end
  end

  logic:trigger(fk.CardUseFinished, useCardData.from, useCardData)
  logic:moveCards{
    fromArea = Card.Processing,
    toArea = Card.DiscardPile,
    ids = Card:getIdList(useCardData.card),
    moveReason = fk.ReasonUse,
  }
end

---@param useCardData UseCardDataSpec
function AIGameLogic:useCard(useCardData)
  if self.ai:isHegemonyAI() then
    useCardData = table.simpleClone(useCardData)
    useCardData.tos = table.simpleClone(useCardData.tos)
  end
  local new_data = UseCardData:new(useCardData)
  return not UseCard:new(self, new_data):getBenefit()
end

---@param players ServerPlayer[]
---@return ServerPlayer[]
function AIGameLogic:deadPlayerFilter(players)
  local newPlayers = {}
  for _, player in ipairs(players) do
    if player:isAlive() then
      table.insert(newPlayers, player)
    end
  end

  return newPlayers
end

AIGameLogic.doCardUseEffect = GameEventWrappers.doCardUseEffect

local CardEffect = AIGameEvent:subclass("AIGameEvent.CardEffect")
function CardEffect:exec()
  local cardEffectData = self.data
  local room = self.room
  local logic = room.logic

  if cardEffectData.card.skill:aboutToEffect(room, cardEffectData) then
    return true
  end
  for _, event in ipairs({ fk.PreCardEffect, fk.BeforeCardEffect, fk.CardEffecting }) do
    local function effectCancellOutCheck(effect)
      if effect.isCancellOut then
        logic:trigger(fk.CardEffectCancelledOut, effect.from, effect)
        if effect.isCancellOut then
          return true
        end
      end

      if
        not effect.toCard and
        (
          not (effect.to and effect.to:isAlive())
          or #room:deadPlayerFilter(effect.tos) == 0
        )
      then
        return true
      end

      if effect:isNullified() then
        return true
      end
    end

    if effectCancellOutCheck(cardEffectData) then
      return true
    end

    if event == fk.PreCardEffect then
      logic:trigger(event, cardEffectData.from, cardEffectData)
    else
      logic:trigger(event, cardEffectData.to, cardEffectData)
    end

    if effectCancellOutCheck(cardEffectData) then
      return true
    end

    room:handleCardEffect(event, cardEffectData)
  end
end

function AIGameLogic:doCardEffect(CardEffectData)
  return not CardEffect:new(self, CardEffectData):getBenefit()
end

function AIGameLogic:isKongchengProtecting(card, target)
  return self.ai:isHegemonyAI() and card and
    (card.trueName == "slash" or card.name == "duel") and target and Fk.skills.hs__kongcheng and
    target.isFakeSkill and not target:isFakeSkill("hs__kongcheng") and target:hasSkill("hs__kongcheng") and
    target:getHandcardNum() == 0
end

function AIGameLogic:isCardEffectBlocked(card, target, source)
  return self:isKongchengProtecting(card, target) or
    (self.ai:isHegemonyAI() and card and target and
      (AIGameLogic.trickProtection(card, target) or Equipment.blocksCardEffect(self, card, target, source)))
end

function AIGameLogic:predictCardEffect(strategy, effect)
  local previous = self.cardEffect
  self.cardEffect = effect
  strategy:onEffect(self, effect)
  self.cardEffect = previous
end

---@param event CardEffectEvent
---@param cardEffectEvent CardEffectData
function AIGameLogic:handleCardEffect(event, cardEffectEvent)
  -- 不考虑闪与无懈 100%生效
  -- 闪和无懈早该重构重构了
  if event == fk.CardEffecting then
    if cardEffectEvent.card.skill then
      if self:isCardEffectBlocked(cardEffectEvent.card, cardEffectEvent.to, cardEffectEvent.from) then return end
      if self.ai:isHegemonyAI() and cardEffectEvent.from == self.player and
          Xiangle.applies(cardEffectEvent.card, cardEffectEvent.to) then
        local use = cardEffectEvent.use
        local reserved = use and self.xianglePayments[use] or {}
        for id in pairs(self.setupMaterials or Util.DummyTable) do reserved[id] = true end
        if self.projectedWineId then reserved[self.projectedWineId] = true end
        if use then self.xianglePayments[use] = reserved end
        local payment, cost = Xiangle.cheapestPayment(self.ai, self.player:getCardIds("h"), cardEffectEvent.card, reserved)
        if not payment then return end
        reserved[payment] = true
        self.benefit = self.benefit - cost
      end
      local data = { ---@type SkillEffectDataSpec
        who = cardEffectEvent.from,
        skill = cardEffectEvent.card.skill,
        skill_cb = function()
          local skill = cardEffectEvent.card.skill
          local ai = self.ai:findStrategyOfSkill(Fk.Ltk.AI.CardSkillStrategy, skill.name)
          if ai then
            self:predictCardEffect(ai, cardEffectEvent)
          end
        end,
        skill_data = Util.DummyTable
      }
      SkillEffect:new(self, SkillEffectData:new(data)):getBenefit()
    end
  end
end

-- judge.lua

local Judge = AIGameEvent:subclass("AIGameEvent.Judge")
function Judge:exec()
  local data = self.data
  local logic = self.logic
  local who = data.who

  data.isJudgeEvent = true
  logic:trigger(fk.StartJudge, who, data)
  if self.ai:isHegemonyAI() then
    -- A supplied future judge card may likewise be a private deck card.
    -- Only trust a supplied card when it is already in public processing.
    local cid = data.card and data.card:getEffectiveId()
    if not cid or type(self.ai.room.getCardArea) ~= "function" or
      self.ai.room:getCardArea(cid) ~= Card.Processing then
      data.card = Fk:getCardById(1) -- stable, deck-independent prior
    end
  else
    data.card = data.card or Fk:getCardById(self.ai.room.draw_pile[1] or 1)
  end

  logic:moveCardTo(data.card, Card.Processing, nil, fk.ReasonJudge)

  logic:trigger(fk.AskForRetrial, who, data)
  logic:trigger(fk.FinishRetrial, who, data)

  if logic:trigger(fk.FinishJudge, who, data) then
    return true
  end

  logic:moveCardTo(data.card, Card.DiscardPile, nil, fk.ReasonJudge)
end

---@param data JudgeDataSpec
function AIGameLogic:judge(data)
  return Judge:new(self, JudgeData:new(data)):getBenefit()
end

-- pindian.lua
local Pindian = AIGameEvent:subclass("AIGameEvent.Pindian")
function Pindian:exec()
  local data = self.data
  local room = self.room
  local logic = self.logic
  local from = data.from
  local results = data.results
  for _, to in pairs(data.tos) do
    results[to] = results[to] or {}
  end

  -- Before a pindian, the opponent's card is not publicly known. A neutral
  -- forecast is preferable to secretly sampling the server's hand IDs.
  if self.ai:isHegemonyAI() then
    local function isPublicCard(card)
      if not card or type(room.getCardArea) ~= "function" then return false end
      local id = card:getEffectiveId()
      return id and room:getCardArea(id) == Card.Processing
    end
    if from ~= self.ai.player and not isPublicCard(data.fromCard) then return end
    for _, to in ipairs(data.tos) do
      if to ~= self.ai.player and not isPublicCard(results[to].toCard) then return end
    end
  end

  logic:trigger(fk.StartPindian, from, data)


  ---@type ServerPlayer[]
  local targets = {}
  local moveInfos = {} ---@type MoveInfo[]
  if data.fromCard then
    local cid = data.fromCard:getEffectiveId()
    if cid and Fk:currentRoom():getCardArea(cid) ~= Card.Processing and
      not table.find(moveInfos, function (info)
        return table.contains(info.ids, cid)
      end) then
      table.insert(moveInfos, {
        ids = { cid },
        from = room:getCardOwner(cid),
        toArea = Card.Processing,
        moveReason = fk.ReasonPindian,
        skillName = data.reason,
        moveVisible = true,
      })
    end
  elseif not from:isKongcheng() then
    table.insert(targets, from)
  end
  for _, to in ipairs(data.tos) do
    if results[to] and results[to].toCard then
      local cid = results[to].toCard:getEffectiveId()
      if cid and Fk:currentRoom():getCardArea(cid) ~= Card.Processing and
        not table.find(moveInfos, function (info)
          return table.contains(info.ids, cid)
        end) then
        table.insert(moveInfos, {
          ids = { cid },
          from = room:getCardOwner(cid),
          toArea = Card.Processing,
          moveReason = fk.ReasonPindian,
          skillName = data.reason,
          moveVisible = true,
        })
      end
    elseif not to:isKongcheng() then
      table.insert(targets, to)
    end
  end

  if #targets ~= 0 then
    for _, to in ipairs(targets) do
      local card = Fk:getCardById(table.random(to:getCardIds("h")))

      if to == from then
        data.fromCard = card
      else
        data.results[to].toCard = card
      end

      if not table.find(moveInfos, function (info)
        return table.contains(info.ids, card:getEffectiveId())
      end) then
        table.insert(moveInfos, {
          ids = { card:getEffectiveId() },
          from = to,
          toArea = Card.Processing,
          moveReason = fk.ReasonPindian,
          skillName = data.reason,
          moveVisible = true,
        })
      end
    end
  end

  logic:trigger(fk.PindianCardsDisplaying, nil, data)

  if #moveInfos > 0 then
    room:moveCards(table.unpack(moveInfos))
  end

  logic:trigger(fk.PindianCardsDisplayed, nil, data)

  for _, to in ipairs(data.tos) do
    local result = data.results[to]
    local fromCard, toCard = data.fromCard, result.toCard
    if fromCard and toCard then
      if fromCard.number > toCard.number then
        result.winner = from
      elseif fromCard.number < toCard.number then
        result.winner = to
      end

      local singlePindianData = {
        from = from,
        to = to,
        fromCard = data.fromCard,
        toCard = result.toCard,
        winner = result.winner,
        reason = data.reason,
      }
      logic:trigger(fk.PindianResultConfirmed, nil, singlePindianData)
    end
  end

  logic:trigger(fk.PindianFinished, from, data)
end

---@param data PindianDataSpec
function AIGameLogic:pindian(data)
  return Pindian:new(self, PindianData:new(data)):getBenefit()
end


-- misc

---@class AIGameEvent.TurnOver : AIGameEvent
---@field public data table
local TurnOver = AIGameEvent:subclass("AIGameEvent.SimpleChangeEvent")

--- 翻面
---@param player ServerPlayer 被翻面的玩家
---@param data? table
function AIGameLogic:turnOver(player, data)
  local logic = self.logic
  if data == nil then
    data = {
      who = player,
      reason = "game_rule",
    }
  end
  logic:trigger(fk.BeforeTurnOver, player, data)
  if data.prevented then return end
  logic:setPlayerProperty(player, "faceup", not player.faceup)
  logic:trigger(fk.TurnedOver, player, data)
  return true
end

---@class AIGameEvent.Chain : AIGameEvent
---@field public data table
local Chain = AIGameEvent:subclass("AIGameEvent.SimpleChangeEvent")

--- 设置连环状态
---@param player ServerPlayer 被改变状态的玩家
---@param chained boolean @ true为横置，false为重置
---@param data any? @ 额外数据
function AIGameLogic:setChainState(player, chained, data)
  local logic = self.logic
  if (player.chained and chained) or (not player.chained and not chained) then return end
  if data == nil then
    data = {
      who = player,
      reason = "game_rule",
    }
  end
  logic:trigger(fk.BeforeChainStateChange, player, data)
  if data.prevented then return end
  logic:setPlayerProperty(player, "chained", chained)
  logic:trigger(fk.ChainStateChanged, player, data)
end

--- 复原武将牌（翻至正面、解除连环状态）
---@param player ServerPlayer 被改变状态的玩家
function AIGameLogic:reset(player)
  if player.faceup and not player.chained then return end
  local logic = self.logic
  if player.chained then
    logic:setPlayerProperty(player, "chained", false)
  end
  if not player.faceup then
    logic:setPlayerProperty(player, "faceup", true)
  end
end

return AIGameLogic, AIGameEvent
