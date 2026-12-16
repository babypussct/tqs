-- SPDX-License-Identifier: GPL-3.0-or-later
local Knowledge = require "ltk.server.ai.tqsvn.knowledge"
local Alliance = {}

-- Cost of giving an opponent another option. Never cycle rescue, defence,
-- extra turns or area damage to a hostile seat.
local cost = { thunder__slash = 24, lure_tiger = 30, jingfan = 36 }
local support = { peach = 50, jink = 30, analeptic = 24, sa__breastplate = 28,
  thunder__slash = 15, lure_tiger = 14, burning_camps = 12, threaten_emperor = 18, jingfan = 15 }

local function rank(ai, target, cards, surplus, stock, need)
  local me = ai.player
  local relation = ai:getFactionRelation(target)
  local friend = relation.state == "friend"
  local draw = require("packages.hegemony.util").compareKingdomWith(target, me, true)
  if not friend and not draw then return end
  local ranked = {}
  local partner = relation.strategic == "counterweight" and draw
  for _, id in ipairs(cards) do
    local card = Fk:getCardById(id)
    local name, value = card.name, 0
    if partner and surplus > 0 and me.hp > 2 and target.hp == 1 and name == "jink" and stock[name] > 1 then
      value = 14
    elseif friend and support[name] then
      local urgent = target.hp <= 1 and (name == "peach" or name == "jink")
      if (urgent and (me.hp > 1 or stock[name] > 1)) or (surplus > 0 and me.hp > 1) then
        value = support[name] + (urgent and 35 or 0) - (draw and 0 or 12)
      end
    elseif draw and (surplus > 0 or need > 0) and cost[name] and not me:canUse(card)
        and (me.hp > 1 or not target:inMyAttackRange(me)) then
      value = 40 - cost[name] + math.min(8, need * 100)
      if relation.strategic == "dominant" then value = value - 12 end
      if target.faceup ~= false and name == "thunder__slash" then
        for _, p in ipairs(ai.room.alive_players) do
          if p ~= me and p ~= target and p.hp <= 1 and ai:isFriend(p)
              and target:inMyAttackRange(p) then value = 0; break end
        end
      end
      if target:inMyAttackRange(me) then value = value - 10 end
      if target:getHandcardNum() < 2 then value = value - 6 end
    end
    if value > 0 then table.insert(ranked, { id = id, name = name, value = value }) end
  end
  table.sort(ranked, function(a, b)
    if a.value == b.value then return a.id < b.id end
    return a.value > b.value
  end)
  local ids, score, offered = {}, 0, {}
  for _, item in ipairs(ranked) do
    if #ids == 3 or #ids >= math.max(1, surplus) then break end
    local gain = item.value - 5 * #ids
    if gain <= 0 then break end
    local n = (offered[item.name] or 0) + 1
    local reserve = (partner or me.hp <= 1) and (item.name == "jink" or item.name == "peach")
    if not reserve or n < stock[item.name] then
      ids[#ids+1], score, offered[item.name] = item.id, score + gain, n
    end
  end
  return ids, score
end

function Alliance.think(ai)
  local cards = ai:getEnabledCards()
  if #cards == 0 then return end
  table.sort(cards)
  ai:selectCard(cards[1], true)
  local targets = ai:getEnabledTargets()
  ai:selectCard(cards[1], false)
  local surplus = math.max(0, ai.player:getHandcardNum() - ai.player:getMaxCards())
  local me = ai.player
  local pool = Knowledge.snapshot(ai)
  local need = me.hp <= 2 and Knowledge.chance(pool, "peach", 1) or 0
  local stock = {}
  for _, id in ipairs(me:getCardIds("h")) do
    local name = Fk:getCardById(id).name
    stock[name] = (stock[name] or 0) + 1
  end
  local best, recipient, score = nil, nil, 0
  for _, target in ipairs(targets) do
    local ids, value = rank(ai, target, cards, surplus, stock, need)
    if value and (value > score or (recipient and value == score and target.seat < recipient.seat)) then
      best, recipient, score = ids, target, value
    end
  end
  if not best then return end
  local n = 0
  for _, id in ipairs(best) do
    if not table.contains(ai:getEnabledCards(), id) then break end
    ai:selectCard(id, true)
    n = n + 1
  end
  local valid = false
  if n == #best and table.contains(ai:getEnabledTargets(), recipient) then
    ai:selectTarget(recipient, true)
    valid = ai:okButtonEnabled()
    ai:selectTarget(recipient, false)
  end
  for i = n, 1, -1 do ai:selectCard(best[i], false) end
  if valid then return { best, { recipient } }, score end
end

return Alliance
