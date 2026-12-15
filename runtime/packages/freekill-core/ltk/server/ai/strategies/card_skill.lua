-- 主动技策略的分支，专用于使用卡牌相关的主动技

local ActiveStrategy = require "ltk.server.ai.strategies.active"

---@class AI.CardSkillStrategy : AI.ActiveStrategy
---@field keep_value number 弃牌时，保留在手中的价值
local CardSkillStrategy = ActiveStrategy[1]:subclass("AI.CardSkillStrategy")

function CardSkillStrategy:initialize()
  ActiveStrategy[1].initialize(self)

  self.keep_value = 0
end

---@return [integer, ServerPlayer[]?, any]?, number?
function CardSkillStrategy:think(ai)
  local skill_name = self.skill_name
  local cards = table.filter(ai:getEnabledCards(), function(id)
    return Fk:getCardById(id).skill.name == skill_name
  end)
  table.sort(cards)
  -- local cid = table.random(cards)

  local best_ret, best_val = nil, -100000
  for _, cid in ipairs(cards) do
    ai:selectCard(cid, true)
    if ai.handler.skill_name ~= "recast" then
      local ret, val = self:chooseTargets(ai)
      if ai._debug then
        verbose(1, "就目前选择的这张牌，考虑[%s]，收益为%g", table.concat(table.map(ret, function(p)return tostring(p)end), "+"), val)
      end
      val = val or -100000
      -- A shared equipment strategy otherwise discards every legal weapon
      -- except the best standalone item before PlayCard can compare combos.
      if ai.mem and ai.mem.collectTurnEquipment and skill_name == "default_equip_skill" and
          (val > 0 or (val >= -60 and Fk:getCardById(cid).sub_type == Card.SubtypeWeapon)) then
        ai.mem.collectTurnEquipment(self:convertThinkResult({cid, ret}), val)
      end
      if best_val < val then
        best_ret, best_val = { cid, ret }, val
      end
    end
    ai:unSelectAll()
  end

  return best_ret, best_val
end

---@param val [integer, ServerPlayer[]?, any]?
function CardSkillStrategy:convertThinkResult(val)
  if not val then return end
  return {
    card = val[1],
    targets = table.map(val[2] or Util.DummyTable, Util.IdMapper),
    interaction_data = val[3],
  }
end

function CardSkillStrategy:chooseTargets(ai, projectedDrank)
  local AIGameLogic, AIGameEvent = require "ltk.server.ai.logic"
  -- local targets = ai:getEnabledTargets()
  local val_func = function(targets)
    local logic = AIGameLogic:new(ai)
    if projectedDrank then logic:setPlayerProperty(ai.player, "drank", projectedDrank) end
    logic:useCard({
      from = ai.player,
      tos = table.simpleClone(targets),
      card = ai:getSelectedCard(),
      extra_data = ai.handler.extra_data and table.simpleClone(ai.handler.extra_data),
    })
    if ai._debug then
      verbose(1, "目前状况下，对[%s]的预测收益为%g", table.concat(table.map(targets, function(p)return tostring(p)end), "+"), logic.benefit)
    end
    return logic.benefit
  end
  local card = ai.command == "PlayCard" and ai.handler.selected_card
  local rankSlash = card and card.trueName == "slash" and card.id > 0 and ai:isHegemonyAI()
  local weapon = rankSlash and ai.player:getEquipCards(Card.SubtypeWeapon)[1]
  local best_targets, best_val, best_rank = nil, -100000, -math.huge
  for targets in self:searchTargetSelections(ai) do
    local val = val_func(targets)
    local rank = val
    if rankSlash and val > 0 and #targets == 1 and ai:isEnemy(targets[1]) then
      local options = ai.mem and ai.mem.slashOptions
      if options and not projectedDrank then
        options[card.id] = options[card.id] or {}
        options[card.id][targets[1]] = val
      end
      rank = rank + require("ltk.server.ai.tqsvn.weapon_tactics").priority(
        ai, card, targets[1], weapon, weapon and ai.player:getAttackRange())
      rank = math.max(1, rank)
    end
    if (not best_targets) or (best_rank < rank) then
      best_rank = rank
      best_targets, best_val = targets, val
    end
    -- if best_val > estimate_val then break end
  end
  return best_targets or {}, best_val
end

---@param logic AIGameLogic
---@param use UseCardData
function CardSkillStrategy:onUse(logic, use)
end

---@param logic AIGameLogic
---@param effect CardEffectData
function CardSkillStrategy:onEffect(logic, effect)
end

---@param spec {
---  on_use?: fun(self: AI.CardSkillStrategy, logic: AIGameLogic, use: UseCardData),
---  on_effect?: fun(self: AI.CardSkillStrategy, logic: AIGameLogic, effect: CardEffectData),
---  choose_targets?: fun(self: AI.CardSkillStrategy, ai: SmartAI): ServerPlayer[], number,
---  ordered_targets?: boolean,
---  keep_value?: number,
---  use_value?: number,
---  use_priority?: number,
---}
---@return AI.CardSkillStrategy
local function newCardSkillStrategy(spec)
  local ret = CardSkillStrategy:new()

  if spec.on_use then ret.onUse = spec.on_use end
  if spec.on_effect then ret.onEffect = spec.on_effect end
  if spec.choose_targets then ret.chooseTargets = spec.choose_targets end
  if spec.ordered_targets then ret.ordered_targets = true end

  if spec.keep_value then ret.keep_value = spec.keep_value end
  if spec.use_value then ret.use_value = spec.use_value end
  if spec.use_priority then ret.use_priority = spec.use_priority end

  return ret
end

return {
  CardSkillStrategy,
  newCardSkillStrategy,
}
