-- SPDX-License-Identifier: GPL-3.0-or-later
local Board = {}
local Pair = require "ltk.server.ai.general_pair"

-- Snapshot the acting seat only. Rebuild at each request so replacement,
-- invalidity, reveal and skill loss cannot leave stale combinations.
function Board.tactics(me)
  local t = {skills = {}, roles = {}, hand = me:getHandcardNum(), hp = me.hp}
  for _, skill in ipairs(me:getAllSkills()) do
    local id = skill.name
    local role = Pair.roles[id]
    if role and not t.skills[id] and not me:isFakeSkill(skill) and me:hasSkill(skill) then
      t.skills[id], t.roles[role] = true, true
    end
  end
  return t
end

-- Same-window tie breaker only, below every specialist priority.
-- Resolve draw before paying costs, survival before retaliation and
-- empty-hand triggers before refilling. Never authorize an invocation here.
function Board.triggerPriority(me, id)
  local role = Pair.roles[id]
  if not role then return 0 end
  if me.hp <= 1 and (role == "heal" or role == "guard") then return 0.95 end
  if me:isKongcheng() and (id == "sijian" or id == "shoucheng") then return 0.9 end
  if role == "cycle" and me:getHandcardNum() <= 2 then return 0.75 end
  if role == "control" and me.phase == Player.Play then return 0.55 end
  if role == "aid" and me.hp > 1 then return 0.35 end
  return 0
end

-- Rank already legal, profitable actions only. Do not turn a rejected owner
-- reply into a play, or assume a second use is legal after state changes.
function Board.playValue(t, value, card, owner, spent)
  if not t or not value or value <= 0 then return value end
  local r, s, bonus = t.roles, t.skills, 0
  local role = s[owner] and Pair.roles[owner]
  if role == "cycle" and t.hand <= 3 and (r.forge or r.duel or r.slash) then bonus = bonus + 16 end
  if role == "control" and (r.pressure or r.slash) then bonus = bonus + 12 end
  if role == "heal" and t.hp <= 2 then bonus = bonus + 18 end
  if role == "forge" and r.cycle and t.hand >= 4 then bonus = bonus + 6 end
  if role == "duel" and s.yingyang then bonus = bonus + 12 end
  if role == "gear" and s.hs__xiaoji and owner ~= "hs__xiaoji" then bonus = bonus + 8 end
  if role == "aid" and s.ty_heg__weicheng and spent > 0 then bonus = bonus + 8 end
  if spent == t.hand and spent > 0 and (card or owner == "ld__qice" or owner == "ex__rende") then
    if s.hs__kongcheng or s.sijian then bonus = bonus + 20 end
    if s.heg__shangshi and t.hp <= 2 then bonus = bonus + 8 end
  end
  if card then
    local slash = card.trueName == "slash"
    if slash and s.hs__paoxiao and (s.hs__liegong or s.hs__tieqi) then bonus = bonus + 8 end
    if card.trueName == "peach" and (s.hs__shushen or s.m_heg__shushen) then bonus = bonus + 12 end
    if card.trueName == "archery_attack" and s.wansha then bonus = bonus + 8 end
    if card:isCommonTrick() and not card:isConverted() and s.hs__jizhi then bonus = bonus + 25 end
    if (slash and card.color == Card.Red or card.trueName == "duel") and s.jiang then bonus = bonus + 14 end
    if card.name == "fire_slash" or card.name == "fire_attack" then
      if s.ofl_heg__huxiao or s.ld__midao then bonus = bonus + 14 end
    end
    if card.name == "thunder_slash" and s.ld__midao then bonus = bonus + 14 end
    if card.type == Card.TypeEquip and (s.ofl_heg__dujin or s.heg__chengliu or s.hs__xiaoji) then
      bonus = bonus + 10
    end
    if (card.trueName == "snatch" or card.trueName == "dismantlement") and r.slash and t.hand > 1 then
      bonus = bonus + 10
    end
  end
  return value + math.min(35, bonus)
end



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
  local roles = Board.tactics(me).roles
  for _, option in ipairs(choices) do
    local name = option:match("^revealMain:::(.+)$") or option:match("^revealDeputy:::(.+)$")
    local general = name and Fk.generals[name]
    if general then
      local benefit = 0
      local main = option:match("^revealMain") ~= nil
      for _, skill in ipairs(general:getSkillNameList()) do
        local def, role = Fk.skills[skill], Pair.roles[skill]
        if def and not def:hasTag(main and Skill.DeputyPlace or Skill.MainPlace) and role then
          if (role == "guard" or role == "heal" or role == "counter") and me.hp <= 2 and threatened > 0 then
            benefit = benefit + 2
          elseif role == "cycle" and me:getHandcardNum() <= 1 and (roles.forge or roles.slash) then
            benefit = benefit + 1
          elseif role == "control" and roles.slash and me:getHandcardNum() >= 3 then
            benefit = benefit + 1
          end
        end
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
  if not late and threatened == 0 and score == 0 and me.kingdom == "unknown"
      and me.hp > 2 and table.contains(choices, "Cancel") then return "Cancel" end
  if not late and score == 0 and threatened >= 2 and me.kingdom == "unknown"
      and table.contains(choices, "Cancel") then return "Cancel" end
  if late and score > 0 and table.contains(choices, "revealAll") then return "revealAll" end
  if score > 0 or late then return best end
end

-- Re-evaluate marginal keep cost after each proposed discard. Only the
-- discard phase and mandatory Trí Ngu payment share this policy.
function Board.discard(ai, ids, count)
  local me = ai.player
  local groups, remaining, values = {}, {}, {}
  local function owns(name)
    return Fk.skills[name] and me:hasSkill(name) and not me:isFakeSkill(name)
  end
  local t = Board.tactics(me)
  local s = t.skills
  local longdan, red, black = owns("hs__longdan"), owns("hs__wusheng"), owns("qingguo")
  longdan = longdan or owns("xuanhuo__hs__longdan")
  red = red or owns("xuanhuo__hs__wusheng")
  local kanpo = owns("ld__kanpo")
  local volley = owns("hs__paoxiao") or me:hasSkill("#crossbow_skill")
  local pressure, vulnerable = 0, false
  for _, p in ipairs(ai.room.alive_players) do
    if p ~= me and p.kingdom ~= "unknown" then
      if ai:isEnemy(p) and p.faceup ~= false and not p:isRemoved() and p:inMyAttackRange(me) then
        pressure = pressure + 1
      elseif ai:isFriend(p) and p.hp <= 1 then vulnerable = true end
    end
  end
  local fire = 0
  local retrial, thunder = owns("guidao") or owns("ex__guicai"), owns("leiji")
  local rescue, redirect = owns("jijiu"), owns("hs__tianxiang")
  local guose, link = owns("guose"), owns("lianhuan")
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
    if c.trueName == "peach" then tag("heal", vulnerable and 13 or 9) end
    if c.trueName == "nullification" or kanpo and c.color == Card.Black then tag("counter", vulnerable and 5 or 2) end
    if c.trueName == "analeptic" and me.hp <= 2 then tag("save", 5) end
    if c.trueName == "jink" or longdan and c.trueName == "slash" or black and c.color == Card.Black then
      tag("guard", (me.hp <= 2 and 7 or 3) + math.min(3, pressure))
    end
    if c.trueName == "slash" or red and c.color == Card.Red or longdan and c.trueName == "jink" then
      tag("attack", volley and 4 or 1)
    end
    local rank = math.min(13, c.number + (s.yingyang and 3 or 0))
    if t.roles.duel and rank >= 10 then tag("pindian", 2 + (rank - 10) * .6) end
    if (s.guishu or s.m_heg__tianfu) and c.suit == Card.Spade then tag("spade", 2.5) end
    if (s.huoji or s.ol__xuehen) and c.color == Card.Red then tag("redCost", 2) end
    if s.ofl_heg__limu and c.suit == Card.Diamond then tag("diamondCost", 2) end
    if (s.hs__duanliang and c.color == Card.Black and c.type ~= Card.TypeTrick) then tag("supply", 2) end
    if (s.zhijian or s.nos_heg__huyuan or s.ld__xishe or s.qingcheng) and c.type == Card.TypeEquip then
      tag("equipCost", 2.5)
    end
    if (s.m_heg__daming or s.ty_heg__zhuangrong) and c.type == Card.TypeTrick then tag("trickCost", 2) end
    if s.hs__xiaoguo and c.type == Card.TypeBasic then tag("basicCost", 2) end
    if s.hs__qiangxi and c.sub_type == Card.SubtypeWeapon then tag("weapon", 2) end
    if s.hs__luanji and not table.contains(me:getTableMark("@hs__luanji-turn"), c:getSuitString(true)) then
      tag("arrows", 2)
    end
    if s.ol_heg__daohuo and c.color ~= Card.NoColor then tag("pair" .. c.color, 2) end
    if s.leiji and c.trueName == "jink" then tag("leiji", 4) end
    if rescue and c.color == Card.Red then tag("rescue", vulnerable and 8 or 2) end
    if redirect and c.suit == Card.Heart then tag("redirect", me.hp <= 2 and 6 or 3) end
    if retrial and c.color == Card.Black then tag("retrial", 2) end
    if retrial and thunder and c.suit == Card.Spade then tag("thunder", 5) end
    if guose and c.suit == Card.Diamond then tag("delay", 2) end
    if link and c.suit == Card.Club then tag("chain", 1.5) end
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
          and p:inMyAttackRange(target) then
        local gain = target.hp <= 1 and 12 or 6
        if p:hasDelayedTrick("indulgence") then gain = gain * 0.25 end
        return gain
      end
    end
    p = p.next
  end
  return 0
end

function Board.commandKeep(ai, id)
  local card = Fk:getCardById(id)
  if ai.player:prohibitDiscard(card) then return 0 end
  local value = math.max(20, ai:getCardValue(id, "keep_value") * 10)
  if card.trueName == "peach" then value = value + 55 end
  if ai.player.hp <= 2 and (card.trueName == "analeptic" or card.trueName == "jink") then
    value = value + 35
  end
  return value
end

-- Compare executing the offered order with the issuing skill's refusal outcome.
-- Only use the announced target and our own resources. Xiejian's backup is private.
function Board.command(ai, choices, data)
  if not table.contains(choices, "Cancel") then return choices[1] end
  if not data or not data.from or not table.contains(choices, data.command) then return "Cancel" end
  local me, from, order = ai.player, data.from, data.command
  if data.forced or table.contains(data.forced_list or {}, me) then return order end
  local rally = data.skillName == "jianglue"
  local allied = rally or from == me or ai:isFriend(from)
  local hand, equips = me:getHandcardNum(), #me:getCardIds("e")
  local blocked = me:getMark("@@command5_effect-turn") ~= 0
  local function damage(source, target)
    return ai:getBenefitOfEvents(function(logic)
      logic:damage{from = source, to = target, damage = 1, skillName = "command"}
    end)
  end
  local side = allied and 1 or (ai:isEnemy(from) and -1 or 0)
  local decline, execute = 0, 0
  if data.skillName == "ld__duwu" or data.skillName == "nos_heg__duwu" then
    decline = damage(from, me) + 30 * side
    -- The old Duwu checks for a surviving dying seat once after all orders.
    -- Discount its HP loss when a rescue is only possible, never certain.
    if data.skillName == "nos_heg__duwu" and me.hp == 1 and (me.shield or 0) == 0
        and decline < 0 and table.find(me:getCardIds("h"), function(id)
          local name = Fk:getCardById(id).trueName
          return name == "peach" or name == "analeptic"
        end) then
      decline = decline - 45 * side
    end
  elseif data.skillName == "ld__jieyue" or data.skillName == "jianan__ld__jieyue" then
    execute, decline = 30 * side, 90 * side
  elseif data.skillName == "quanjin" then
    local gap = 0
    for _, p in ipairs(ai.room.alive_players) do
      gap = math.max(gap, p:getHandcardNum() - from:getHandcardNum())
    end
    execute, decline = 30 * side, 30 * side * math.min(5, gap)
  elseif data.skillName == "ld__buyi" then
    decline = 115 * side
  elseif data.skillName == "ofl_heg__hongju" then
    decline = allied and -65 or (me.hp <= 2 and 75 or 15)
  elseif data.skillName == "ld__weidi" and hand > 0 then
    -- Same number comes back, but the issuer chooses the returned cards.
    decline = 16 * side * math.min(hand, 4)
    if not allied and table.find(me:getCardIds("h"), function(id)
      return Fk:getCardById(id).trueName == "peach"
    end) then decline = decline - 45 end
  elseif data.skillName == "heg__xiejian" then
    decline = me.hp <= 1 and -90 or -50
  end
  -- Jianglue resolves after all executors. A dead command1 target prevents
  -- damage but does not remove a surviving executor from succeed_list.
  local gain = rally and (blocked and 45 or 145) or execute
  if order == "command1" then
    local victim = ((data.command_data or {}).tos or {})[1]
    if not victim then return "Cancel" end
    if not victim.dead then
      if victim == me or ai:isFriend(victim) then
        if victim.hp <= 1 then return "Cancel" end
        gain = gain - 90
      end
      gain = gain + damage(me, victim)
    end
  elseif order == "command2" then
    local give = from == me and 0 or math.min(2, hand + equips + 1)
    gain = gain + 35 - give * (allied and 10 or 65)
    if give > 0 and me.hp <= 1 and hand + equips <= 1 then gain = gain - 45 end
  elseif order == "command3" then
    if me.hp <= 1 then return "Cancel" end
    gain = gain - (me.hp == 2 and 115 or 85)
  elseif order == "command4" then
    if me:getMark("@@command4_effect-turn") == 0 then
      gain = gain - 35 - math.min(hand, 4) * 12
      if ai.room.current == me or me.hp <= 1 and hand > 0 then gain = gain - 80 end
    end
  elseif order == "command5" then
    if rally and not blocked then gain = gain - 100 end
    gain = gain + (me.faceup and -135 or 135)
    if not blocked and me.hp <= 1 then gain = gain - 65 end
  elseif order == "command6" then
    for _, area in ipairs({"h", "e"}) do
      local total, keep = 0, 0
      for _, id in ipairs(me:getCardIds(area)) do
        local value = Board.commandKeep(ai, id)
        total, keep = total + value, math.max(keep, value)
      end
      gain = gain - (total - keep)
    end
  else
    return "Cancel"
  end
  if gain > decline or gain == decline and allied then return order end
  return "Cancel"
end

return Board
