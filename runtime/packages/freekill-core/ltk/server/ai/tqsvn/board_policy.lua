-- SPDX-License-Identifier: GPL-3.0-or-later
local Board = {}

-- Only choices for our own generals are visible. A hidden faction cannot
-- claim an automatic endgame victory or grant a lord skill.
function Board.reveal(ai, choices)
  local me = ai.player
  local best, score
  local late = #ai.room.alive_players <= 3
  local threatened = 0
  for _, p in ipairs(ai.room.alive_players) do
    if p ~= me and p.kingdom ~= "unknown" and ai:isEnemy(p) and p:inMyAttackRange(me) then
      threatened = threatened + 1
    end
  end
  for _, option in ipairs(choices) do
    local name = option:match("^revealMain:::(.+)$") or option:match("^revealDeputy:::(.+)$")
    local general = name and Fk.generals[name]
    if general then
      local benefit = 0
      for _, skill in ipairs(general:getSkillNameList()) do
        if skill == "jijiu" or skill == "qingguo" or skill == "hs__longdan" then
          benefit = benefit + (me.hp <= 2 and 4 or 1)
        elseif skill == "hs__paoxiao" or skill == "hs__wusheng" then
          benefit = benefit + (me:getHandcardNum() > 2 and 2 or 0)
        end
      end
      if not score or benefit > score then best, score = option, benefit end
    end
  end
  if not best then return end
  if not late and score == 0 and threatened >= 2 and me.kingdom == "unknown"
      and table.contains(choices, "Cancel") then return "Cancel" end
  if late and score > 0 and table.contains(choices, "revealAll") then return "revealAll" end
  if score > 0 or late then return best end
end

-- Re-evaluate marginal keep cost after each proposed discard. Only the
-- discard phase calls this policy; skill payments retain their own owners.
function Board.discard(ai, ids, count)
  local me = ai.player
  local groups, remaining, values = {}, {}, {}
  local function owns(name)
    return Fk.skills[name] and me:hasSkill(name) and not me:isFakeSkill(name)
  end
  local longdan, red, black = owns("hs__longdan"), owns("hs__wusheng"), owns("qingguo")
  local volley = owns("hs__paoxiao") or me:hasSkill("#crossbow_skill")
  local fire = 0
  local qixi = owns("qixi")
  local equipmentDraw = owns("hs__xiaoji")
  for _, id in ipairs(me:getCardIds("h")) do
    local c = Fk:getCardById(id)
    local g = {}
    local function tag(key, value)
      g[key] = value
      remaining[key] = (remaining[key] or 0) + 1
    end
    if c.name == "fire_attack" then fire = fire + 1 end
    if c.trueName == "peach" then tag("heal", 9) end
    if c.trueName == "analeptic" and me.hp <= 2 then tag("save", 5) end
    if c.trueName == "jink" or longdan and c.trueName == "slash" or black and c.color == Card.Black then
      tag("guard", me.hp <= 2 and 7 or 3)
    end
    if c.trueName == "slash" or red and c.color == Card.Red or longdan and c.trueName == "jink" then
      tag("attack", volley and 4 or 1)
    end
    if qixi and c.color == Card.Black then
      tag("removal", equipmentDraw and c.type == Card.TypeEquip and 3 or 1.5)
    end
    if c.suit ~= Card.NoSuit then tag(c.suit, 0.6) end
    groups[id] = g
  end
  for _, id in ipairs(ids) do values[id] = ai:getCardValue(id) end
  for i = 1, math.min(count, #ids) do
    local best, cost
    for j = i, #ids do
      local id = ids[j]
      local price = values[id]
      for key, weight in pairs(groups[id] or {}) do
        if remaining[key] == 1 and (type(key) ~= "number" or fire > 0) then price = price + weight end
      end
      if not best or price < cost or price == cost and id < ids[best] then best, cost = j, price end
    end
    ids[i], ids[best] = ids[best], ids[i]
    for key in pairs(groups[ids[i]] or {}) do remaining[key] = remaining[key] - 1 end
    if Fk:getCardById(ids[i]).name == "fire_attack" then fire = fire - 1 end
  end
end

-- Value of stripping defence before the next ally can act.
function Board.followUp(ai, target)
  local p = ai.player.next
  for _ = 1, #ai.room.players do
    if not p or p == ai.player or p == target then break end
    if not p.dead and p.faceup ~= false and not p:isRemoved() then
      if ai:isEnemy(p) then break end
      if p.kingdom ~= "unknown" and ai:isFriend(p) and p:getHandcardNum() > 0
          and p:inMyAttackRange(target) then return target.hp <= 1 and 12 or 6 end
    end
    p = p.next
  end
  return 0
end

return Board
