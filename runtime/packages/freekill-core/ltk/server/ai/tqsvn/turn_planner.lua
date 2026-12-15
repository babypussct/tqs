-- SPDX-License-Identifier: GPL-3.0-or-later
-- Receding horizon: compare orders, return one existing strategy reply, and
-- discard all predictions before the next dashboard (including after a draw).
local Planner = {}
local Horizon = require "ltk.server.ai.tqsvn.horizon"
local Setup = require "ltk.server.ai.tqsvn.attack_setup"
local Logic = require "ltk.server.ai.logic"

local function singleEnemy(ai, reply)
  local ids = reply.targets
  if type(ids) ~= "table" or #ids ~= 1 then return end
  local target = ai.room:getPlayerById(ids[1])
  if target and not target.dead and ai:isEnemy(target) then return target end
end

-- Keep physical cards separate from virtual replies and secondary selections.
-- The selected reply and its targets always come from the original handler.
function Planner.offer(plan, ai, reply, value, skill, card)
  if not card or reply.card_objs or card.id == 0 or card.id ~= reply.card or not card.skill or card.skill.name ~= skill
      or (value < 0 and card.sub_type ~= Card.SubtypeWeapon) or value ~= value or value == math.huge then return end
  local action = {reply = reply, value = value, skill = skill, card = card}
  local name = card.name
  if value <= 0 and card.sub_type == Card.SubtypeWeapon then
    if value >= -60 then plan.swaps[#plan.swaps+1] = action end
    return
  end
  if value == 0 and card.trueName ~= "slash" then return end
  if card.trueName == "peach" and value > 0 and ai.player.hp <= 1 then
    plan.heal = action
    return
  end
  if card.trueName == "slash" or name == "snatch" or name == "dismantlement" then
    action.target = singleEnemy(ai, reply)
    if not action.target then return end
    if card.trueName == "slash" then
      plan.attacks[#plan.attacks + 1] = action
      return
    end
    local prior = plan.removal[action.target]
    if not prior or value > prior.value then plan.removal[action.target] = action end
  elseif name == "iron_chain" and type(reply.targets) == "table" and #reply.targets > 0 then
    action.targets = {}
    for _, id in ipairs(reply.targets) do
      local target = ai.room:getPlayerById(id)
      if not target or target.dead then return end
      action.targets[#action.targets + 1] = target
    end
    plan.chain = action
  elseif name == "analeptic" and (ai.player.drank or 0) == 0 then
    plan.wine = action
  elseif name == "fire_attack" then
    action.target = singleEnemy(ai, reply)
    if action.target then plan.fire = action end
  elseif name == "ex_nihilo" or name == "befriend_attacking" or name == "await_exhausted" then
    if not plan.draw or value > plan.draw.value then plan.draw = action end
  elseif name == "crossbow" or name == "indulgence" or name == "supply_shortage"
      or card.type == Card.TypeEquip then
    plan.development[#plan.development + 1] = action
  end
end

function Planner.new()
  return {attacks = {}, removal = {}, development = {}, slashOptions = {}, swaps = {}}
end

-- Ask the same board policy that handles the subsequent public choice.
-- Never interpret a blind hand selection (-1) as an identified card.
local function armorChoice(ai, action)
  local target = action.target
  local armors = target:getEquipCards(Card.SubtypeArmor)
  if #armors == 0 and target:getHandcardNum() == 0 then return end
  local chosen = ai:chooseBoardCard(target, "hej", action.card.name == "snatch")
  if not chosen or chosen == -1 then return nil, chosen end
  for _, armor in ipairs(armors) do
    if armor:getEffectiveId() == chosen and armor.name ~= "silver_lion" then return chosen, chosen end
  end
end

local REMOVE, LINK, DRINK = 1, 2, 4

-- Every subset gets fresh simulated state. Canonical order removes armor
-- before chaining (iron armor), then drinks immediately before the Slash.
local function project(ai, attack, mask, armor, plan)
  local logic = Logic:new(ai)
  if mask & REMOVE ~= 0 then logic.removedEquipment[armor] = true end
  if mask & LINK ~= 0 then
    for _, target in ipairs(plan.chain.targets) do
      logic:setPlayerProperty(target, "chained", not target.chained)
    end
  end
  if mask & DRINK ~= 0 then
    logic.projectedWineId = plan.wine.card.id
    logic:setPlayerProperty(ai.player, "drank", 1)
  end
  local before = logic.benefit
  logic:useCard{
    from = ai.player, tos = {attack.target}, card = attack.card,
    extra_data = ai.handler.extra_data and table.simpleClone(ai.handler.extra_data),
  }
  -- Only the marginal attack benefit counts. Existing wine/chain strategies
  -- already include their own follow-up, so never sum their full scores.
  return logic.benefit - before
end

local function higherValue(a, b)
  if a.value ~= b.value then return a.value > b.value end
  return a.card.id < b.card.id
end

-- Optimize the remaining order of up to six independent offers plus one
-- attack package. A subset identifies every card already spent. Memoization
-- bounds this search to 128 states; it never calls the dashboard or RNG.
local function schedule(plan, ai, opening, score)
  local actions, included = {}, {}
  local function add(action, benefit)
    if not action or included[action.card.id] then return end
    included[action.card.id] = true
    actions[#actions + 1] = {action = action, value = benefit or action.value}
  end
  add(opening, score)
  add(plan.draw)
  add(plan.fire)
  -- Only one currently legal Slash. Extra attacks are reconsidered after
  -- the real equipment change/usage counter, never granted speculatively.
  local slash = plan.attacks[1]
  if slash and slash.value > 0 then add(slash) end
  -- A blind removal can exhaust the last hand card required by Fire Attack.
  if plan.fire and plan.fire.target:getHandcardNum() == 1 then
    local strip = plan.removal[plan.fire.target]
    if strip and #strip.target:getCardIds("ej") == 0 then add(strip) end
  end
  table.sort(plan.development, higherValue)
  local slots = {}
  if opening.card.type == Card.TypeEquip then slots[opening.card.sub_type] = true end
  for _, action in ipairs(plan.development) do
    if #actions >= 7 then break end
    local slot = action.card.type == Card.TypeEquip and action.card.sub_type
    if not slot or not slots[slot] then
      add(action)
      if slot then slots[slot] = true end
    end
  end
  if #actions < 2 then return opening end

  local fire, strip, draw, strike, weapons = 0, 0, 0, 0, 0
  local suits, paymentBits, suitCount = {}, {}, 0
  for i, entry in ipairs(actions) do paymentBits[entry.action.card.id] = 1 << (i - 1) end
  if plan.fire then
    for _, id in ipairs(ai.player:getCardIds("h")) do
      local card = Fk:getCardById(id)
      if id ~= plan.fire.card.id and card and card.suit ~= Card.NoSuit and
          not ai.player:prohibitDiscard(card) then
        if not suits[card.suit] then suitCount = suitCount + 1 end
        -- A payment outside the candidate set cannot be spent by this plan.
        suits[card.suit] = (suits[card.suit] or 0) | (paymentBits[id] or 128)
      end
    end
  end
  for i, entry in ipairs(actions) do
    local a, bit = entry.action, 1 << (i - 1)
    if a == plan.draw then draw = bit end
    if a == plan.fire then fire = bit end
    if plan.fire and a == plan.removal[plan.fire.target] and
        plan.fire.target:getHandcardNum() == 1 and #plan.fire.target:getCardIds("ej") == 0 then
      strip = bit
    end
    if a == slash then strike = bit end
    if slash and a.card.sub_type == Card.SubtypeWeapon and
        not Setup.keepsRange(ai.player, slash.target, a.card) then weapons = weapons | bit end
  end
  -- Information from drawing is valuable before choosing gear/control.
  -- Preserve suit diversity for Fire Attack and avoid stripping its last
  -- target card. Re-evaluate actual discards and draws on the next request.
  local memo = {}
  local function search(used)
    if memo[used] then return memo[used] end
    local best, first = 0, nil
    for i, entry in ipairs(actions) do
      local bit = 1 << (i - 1)
      if used & bit == 0 and not (bit == fire and used & strip ~= 0) then
        local utility = entry.value
        if bit == fire then
          local remaining = 0
          for _, mask in pairs(suits) do
            if mask & used ~= mask then remaining = remaining + 1 end
          end
          utility = entry.value * remaining / math.max(1, suitCount)
        end
        if draw ~= 0 and used & draw == 0 and bit ~= draw and
            (entry.action.card.type == Card.TypeEquip or bit == fire or
             entry.action.card.name == "indulgence" or entry.action.card.name == "supply_shortage") then
          utility = utility - 6
        end
        -- The current attack score depends on the current weapon and range.
        -- Do not reuse it after a swap until the real dashboard confirms it.
        if bit == strike and used & weapons ~= 0 then utility = 0 end
        local total = utility + 0.75 * search(used | bit)
        if total > best then best, first = total, entry.action end
      end
    end
    memo[used] = best
    return best, first
  end
  local _, first = search(0)
  return first or opening
end

Planner.reload = Setup.reload

function Planner.choose(plan, ai, incumbent, value)
  if not plan or value < 25 or type(incumbent) ~= "table" or
      type(incumbent.card) ~= "number" or incumbent.card_objs then return end
  local critical = ai.player.hp <= 1
  -- Preserve the high-priority four-relic win and self-recovery on brush use.
  if critical and plan.heal and value < 900 and (Fk:getCardById(incumbent.card) or {}).name ~= "siming_brush" then
    return plan.heal
  end
  if #plan.attacks == 0 and #plan.development == 0 and not plan.fire then return end
  local best, score = nil, value
  -- Keep specialized replies out of the generic ordering search.
  for _, action in ipairs(plan.development) do
    if action.reply == incumbent then best = action end
  end
  if plan.draw and plan.draw.reply == incumbent then best = plan.draw end
  if plan.fire and plan.fire.reply == incumbent then best = plan.fire end
  if plan.fire then
    local strip = plan.removal[plan.fire.target]
    if strip and strip.reply == incumbent then best = strip end
  end
  table.sort(plan.attacks, higherValue)
  if plan.attacks[1] and plan.attacks[1].reply == incumbent then best = plan.attacks[1] end
  local canImprove = best or (plan.wine and plan.wine.reply == incumbent)
      or (plan.chain and plan.chain.reply == incumbent)
  if not canImprove then
    for _, removal in pairs(plan.removal) do
      if removal.reply == incumbent then canImprove = true; break end
    end
  end
  if not canImprove then return end
  -- Crisis play preserves healing and specialized owners. Only consider
  -- a direct setup for a legal attack, or immediate protection.
  local reload = Setup.reload(ai, plan, value)
  if reload then return reload end
  local armorByTarget, choiceByTarget = {}, {}
  -- At most three distinct attack offers and eight subsets per offer.
  for i = 1, math.min(3, #plan.attacks) do
    local attack = plan.attacks[i]
    local removal = plan.removal[attack.target]
    if removal and armorByTarget[attack.target] == nil then
      local id, choice = armorChoice(ai, removal)
      armorByTarget[attack.target] = id or false
      choiceByTarget[attack.target] = choice
    end
    local armor = armorByTarget[attack.target]
    if removal or #plan.development > 0 or #plan.swaps > 0 then
      local nextAction, total = Setup.choose(ai, plan, attack, score, choiceByTarget[attack.target])
      if nextAction then best, score = nextAction, total end
    end
    local elemental = attack.card.name == "fire__slash" or attack.card.name == "thunder__slash"
    local available = (armor and REMOVE or 0) | (elemental and plan.chain and LINK or 0)
        | (plan.wine and DRINK or 0)
    if available ~= 0 then
      local baseline = project(ai, attack, 0, armor, plan)
      for mask = 1, available do
        if mask & available == mask then
          local gain = project(ai, attack, mask, armor, plan) - baseline
          local first, cost = nil, 0
          if mask & REMOVE ~= 0 then first, cost = removal, 24 end
          if mask & LINK ~= 0 then first, cost = first or plan.chain, cost + 24 end
          if mask & DRINK ~= 0 then first, cost = first or plan.wine, cost + 25 end
          -- Only reward an improvement over the same legal attack. Equal
          -- scores preserve the incumbent, then the first subset seen.
          local total = attack.value + gain - cost
          if gain > cost and total > score then best, score = first, total end
        end
      end
    end
  end
  local reach, reachScore = Setup.reach(ai, plan, score)
  if #plan.development > 0 then
    local future = Horizon.choose(ai, plan, reachScore or score)
    if future then return future end
  end
  if reach then return reach end
  if not best then return end
  -- Never insert a discard or equipment replacement into a projected combo.
  if score > value then return best end
  if critical then return end
  return schedule(plan, ai, best, score)
end

return Planner
