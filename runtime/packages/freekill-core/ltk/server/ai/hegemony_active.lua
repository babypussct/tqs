-- SPDX-License-Identifier: GPL-3.0-or-later

local HegemonyActive = {}
local Registry = require "ltk.server.ai.tqsvn.registry"
local materialCost = require("ltk.server.ai.tqsvn.shared.active_damage").materialCost
local active = require "ltk.server.ai.tqsvn.active_profiles"
local profiles = active.profiles
HegemonyActive.choose = active.choose

for name in pairs(profiles) do
  assert(Registry.activeProfile(name) == nil, "duplicate TQSVN active profile: " .. name)
end

function HegemonyActive.hasProfile(name)
  return profiles[name] ~= nil or Registry.activeProfile(name) ~= nil
end

local strategies = {}
function HegemonyActive.getStrategy(name, newStrategy)
  local profile = profiles[name] or Registry.activeProfile(name)
  if not profile then return end
  if strategies[name] then return strategies[name] end
  local strategy = newStrategy {
    use_priority = 4,
    think = function(self, ai)
      if ai:getSelectedSkill() ~= name then return end
      local best, bestValue = nil, ai.handler.cancelable == false and -math.huge or 0
      local skill = Fk.skills[name]
      local interaction = skill.interaction
      local priorData, priorSpec
      if interaction then priorData, priorSpec = interaction.data, interaction.spec end
      local function consider()
        local materials = ai:getSelectedCards()
        local selections = 0
        for targets in self:searchTargetSelections(ai) do
          local choice = interaction and interaction.data
          local value = profile.score(ai, targets, materials, choice)
          if value > bestValue then best, bestValue = {materials, targets, choice}, value end
          selections = selections + 1
          if selections == 48 then break end
        end
        ai:unSelectAllTargets()
      end

      local function searchMaterials()
        consider()
        if not profile.materials then return end
        local ids = ai:getEnabledCards()
        local costs = {}
        for _, id in ipairs(ids) do costs[id] = materialCost(ai, id) end
        table.sort(ids, function(a, b)
          return costs[a] < costs[b] or (costs[a] == costs[b] and a < b)
        end)
        if profile.materials == "sum13" then
          -- Each state is built from a previous physical card, which prevents
          -- spending the same card twice while finding the cheapest sum.
          local sums = {[0] = {cards = {}, cost = 0}}
          for _, id in ipairs(ids) do
            local rank = Fk:getCardById(id).number
            if rank > 0 then
              for sum = 13 - rank, 0, -1 do
                local state = sums[sum]
                if state then
                  local total, newCost = sum + rank, state.cost + costs[id]
                  if not sums[total] or newCost < sums[total].cost then
                    sums[total] = {cards = table.connect(state.cards, {id}), cost = newCost}
                  end
                end
              end
            end
          end
          if sums[13] then
            for _, id in ipairs(sums[13].cards) do
              if not table.contains(ai:getEnabledCards(), id) then break end
              ai:selectCard(id, true)
            end
            consider()
          end
        else
          local limit = profile.limit or 24
          for index = 1, math.min(limit, #ids) do
            local id = ids[index]
            if table.contains(ai:getEnabledCards(), id) then
              ai:selectCard(id, true)
              consider()
              if profile.materials == "one" then ai:selectCard(id, false) end
            end
          end
        end
        ai:unSelectAllCards()
      end

      if interaction then
        local item = ai.handler.scene:getAllItems("Interaction")["1"]
        for _, choice in ipairs(item and (item.spec.choices or item.spec.options) or Util.DummyTable) do
          if type(choice) == "string" then
            ai.handler:update("Interaction", "1", "click", choice)
            searchMaterials()
          end
        end
        interaction.data, interaction.spec = priorData, priorSpec
      else
        searchMaterials()
      end
      return best, bestValue
    end,
  }
  strategy.skill_name = name
  strategies[name] = strategy
  return strategy
end

return HegemonyActive
