-- SPDX-License-Identifier: GPL-3.0-or-later

local Requests = {}

local function integer(value)
  return type(value) == "number" and value % 1 == 0
end

local function arrangement(data)
  if type(data.cards) ~= "table" or type(data.capacities) ~= "table" or type(data.limits) ~= "table" then return end
  local count = #data.capacities
  if count == 0 or count > 16 or #data.cards > count or #data.limits > count then return end
  local original, offered, total = {}, {}, 0
  for i = 1, count do
    local lo, hi = data.limits[i] or 0, data.capacities[i]
    if not integer(lo) or not integer(hi) or lo < 0 or lo > hi then return end
    original[i] = data.cards[i] or {}
    if type(original[i]) ~= "table" then return end
    for _, id in ipairs(original[i]) do
      if not integer(id) or offered[id] then return end
      offered[id], total = i, total + 1
    end
  end
  if total <= 1024 then return original, offered, total end
end

function Requests.validateArrangement(data, reply)
  local original, offered, total = arrangement(data)
  if not original or type(reply) ~= "table" or #reply ~= #original then return false end
  local rule = data.poxi_type and data.poxi_type ~= "" and Fk.poxi_methods[data.poxi_type]
  if data.poxi_type and data.poxi_type ~= "" and not rule then return false end
  local taken, count = {}, 0
  for i, row in ipairs(reply) do
    if type(row) ~= "table" or #row < (data.limits[i] or 0) or #row > data.capacities[i] then return false end
    for _, id in ipairs(row) do
      if not integer(id) or not offered[id] or taken[id] then return false end
      if offered[id] ~= i and not rule and data.pattern and data.pattern ~= "." then
        if not Fk:getCardById(id):matchPattern(data.pattern) then return false end
      end
      taken[id], count = true, count + 1
    end
  end
  if data.poxi_type == "shelie" then
    local suits = {}
    for _, id in ipairs(reply[2] or {}) do
      local suit = Fk:getCardById(id).suit
      if suits[suit] then return false end
      suits[suit] = true
    end
  end
  return count == total and (not rule or not not rule.feasible({}, reply, original))
end

local function drawValue(ai, id)
  local card = Fk:getCardById(id)
  local value = ai:getCardValue(card, "keep_value")
  if card.trueName == "peach" then value = value + (ai.player.hp <= 2 and 6 or 2) end
  if card.trueName == "jink" then value = value + 1 end
  return value
end

local function shelie(ai, original)
  local bySuit, gain, remaining = {}, {}, {}
  for _, id in ipairs(original[1]) do
    local suit = Fk:getCardById(id).suit
    local old = bySuit[suit]
    if not old or drawValue(ai, id) > drawValue(ai, old) then bySuit[suit] = id end
  end
  for _, id in ipairs(original[1]) do
    local row = bySuit[Fk:getCardById(id).suit] == id and gain or remaining
    row[#row + 1] = id
  end
  return { remaining, gain }
end

-- Guanxing can see at most five cards. Evaluate the entire sequence because
-- a card that safely resolves Lightning may be the only heart or club for
-- the next delayed trick. The engine resolves the judging area in reverse.
local function planGuanxing(ai, cards, minTop, maxTop)
  local player = ai.player
  if player.phase ~= Player.Start and player.phase ~= Player.RoundStart and player.phase ~= Player.Judge then return end
  if #cards > 5 or minTop > maxTop then return end
  local pending, judges = player:getCardIds("j"), {}
  local hongyan = player:hasSkill("hs__hongyan")
  for i = #pending, 1, -1 do
    local delayed = player:getVirtualEquip(pending[i]) or Fk:getCardById(pending[i])
    judges[#judges + 1] = delayed.name
  end
  local armor = table.find(player:getEquipCards(Card.SubtypeArmor), function(card)
    return card.name == "eight_diagram"
  end)
  local function suit(card)
    return hongyan and card.suit == Card.Spade and Card.Heart or card.suit
  end
  local best, bestScore
  local function evaluate(top)
    local score, draws = 0, 2
    for index, name in ipairs(judges) do
      local id = top[index]
      if id then
        local card = Fk:getCardById(id)
        local color = suit(card)
        if name == "indulgence" then
          score = score + (color == Card.Heart and 120 or -120)
        elseif name == "supply_shortage" then
          local safe = color == Card.Club
          score = score + (safe and 90 or -90)
          if not safe then draws = 0 end
        elseif name == "lightning" then
          local safe = color ~= Card.Spade or card.number < 2 or card.number > 9
          local weight = player.hp <= 3 and 240 or 150
          score = score + (safe and weight or -weight)
        end
      end
    end
    for index = #judges + 1, #judges + draws do
      if top[index] then score = score + drawValue(ai, top[index]) end
    end
    -- The armor's next judgment is conditional on a later Slash and Jink
    -- request. Reserve a red card after the expected draw, if possible.
    local reserve = top[#judges + draws + 1]
    if armor and reserve then
      local color = suit(Fk:getCardById(reserve))
      score = score + ((color == Card.Heart or color == Card.Diamond) and 12 or -8)
    end
    -- Avoid leaving surplus cards above the unknown deck.
    score = score - math.max(0, #top - #judges - draws - (armor and 1 or 0)) * 0.01
    if bestScore == nil or score > bestScore then
      best, bestScore = table.simpleClone(top), score
    end
  end
  local function search(top, remaining)
    if #top >= minTop then evaluate(top) end
    if #top == maxTop then return end
    for index, id in ipairs(remaining) do
      local rest = table.simpleClone(remaining)
      table.remove(rest, index)
      top[#top + 1] = id
      search(top, rest)
      top[#top] = nil
    end
  end
  search({}, cards)
  return best
end

local function nextJudges(ai, cards, top, capacity)
  local player = ai.player
  if player.phase ~= Player.Start and player.phase ~= Player.RoundStart and player.phase ~= Player.Judge then return end
  local pending = player:getCardIds("j")
  for i = #pending, 1, -1 do
    local delayed = player:getVirtualEquip(pending[i]) or Fk:getCardById(pending[i])
    local index = table.find(cards, function(id)
      local card = Fk:getCardById(id)
      if delayed.name == "indulgence" then return card.suit == Card.Heart end
      if delayed.name == "supply_shortage" then return card.suit == Card.Club end
      if delayed.name == "lightning" then
        return card.suit ~= Card.Spade or card.number < 2 or card.number > 9
      end
    end)
    -- The first available card still resolves this judgment even if all
    -- offered alternatives give the same outcome.
    if #cards == 0 or #top == capacity then return end
    local selected = index or cards[1]
    table.removeOne(cards, selected)
    top[#top + 1] = selected
  end
end

function Requests.arrange(ai, data)
  local original, _, total = arrangement(data)
  if not original then return "" end
  if data.poxi_type == "shelie" and #original == 2 then
    local reply = shelie(ai, original)
    return Requests.validateArrangement(data, reply) and reply or ""
  end
  if data.is_free and data.pattern and data.pattern ~= "." and (data.poxi_type or "") == "" and
      #original == 2 and type(data.names) == "table" and data.names[2] == "toObtain" and
      #original[2] == 0 and data.capacities[2] == 1 then
    local remaining = table.simpleClone(original[1])
    local best
    for _, id in ipairs(remaining) do
      if Fk:getCardById(id):matchPattern(data.pattern) and (not best or drawValue(ai, id) > drawValue(ai, best)) then
        best = id
      end
    end
    if best then
      table.removeOne(remaining, best)
      local reply = { remaining, {best} }
      if Requests.validateArrangement(data, reply) then return reply end
    end
  end
  if (data.poxi_type and data.poxi_type ~= "") or (data.pattern and data.pattern ~= ".") or not data.is_free then
    return Requests.validateArrangement(data, original) and original or ""
  end

  local cards, rows = table.connect(table.unpack(original)), {}
  local sizes, sum = {}, 0
  for i = 1, #original do
    sizes[i], rows[i] = data.limits[i] or 0, {}
    sum = sum + sizes[i]
  end
  if sum > total then return "" end
  local names = type(data.names) == "table" and data.names or {}
  local topIndex = table.indexOf(names, "Top")
  local gainIndex = table.findIndex(names, function(name) return name == "toObtain" or name == "prey" end)
  if gainIndex == -1 then gainIndex = nil end
  if data.prompt == "#xunxun" and #original == 2 then topIndex = 2 end
  if not topIndex or topIndex < 1 or topIndex > #original then topIndex = 1 end
  local priority = gainIndex and gainIndex <= #original and gainIndex or topIndex
  if priority == topIndex and data.prompt ~= "#xunxun" and names[topIndex] == "Top" then
    local bottomIndex = table.indexOf(names, "Bottom")
    if #original == 1 or (#original == 2 and bottomIndex > 0 and bottomIndex ~= topIndex) then
      local minTop = math.max(sizes[topIndex], bottomIndex > 0 and total - data.capacities[bottomIndex] or total)
      local maxTop = math.min(data.capacities[topIndex], total - (bottomIndex > 0 and sizes[bottomIndex] or 0))
      local planned = planGuanxing(ai, cards, minTop, maxTop)
      if planned then
        rows[topIndex] = planned
        if bottomIndex > 0 then
          rows[bottomIndex] = table.filter(cards, function(id) return not table.contains(planned, id) end)
        end
        if Requests.validateArrangement(data, rows) then return rows end
        rows[topIndex] = {}
        if bottomIndex > 0 then rows[bottomIndex] = {} end
      end
    end
  end
  local order = { priority }
  for i = 1, #original do if i ~= priority then order[#order + 1] = i end end
  for _, i in ipairs(order) do
    local n = math.min(total - sum, data.capacities[i] - sizes[i])
    sizes[i], sum = sizes[i] + n, sum + n
  end
  if sum ~= total then return "" end

  if priority == topIndex and data.prompt ~= "#xunxun" and names[topIndex] == "Top" then
    nextJudges(ai, cards, rows[topIndex], sizes[topIndex])
  end
  table.sort(cards, function(a, b)
    local av, bv = drawValue(ai, a), drawValue(ai, b)
    return av == bv and a < b or av > bv
  end)
  for _, i in ipairs(order) do
    while #rows[i] < sizes[i] do rows[i][#rows[i] + 1] = table.remove(cards, 1) end
  end
  return Requests.validateArrangement(data, rows) and rows or ""
end

local function generalOffer(data)
  local offer, n, ruleName, extra = data[1], data[2], data[5], data[7]
  if type(offer) ~= "table" or #offer > 256 or not integer(n) or n < 1 or n > #offer then return end
  local rule = Fk.choose_general_rule[ruleName]
  if not rule or not table.every(offer, function(name) return type(name) == "string" end) then return end
  return offer, n, rule, extra or {}
end

function Requests.validateGenerals(data, reply)
  local offer, n, rule, extra = generalOffer(data)
  if not offer or type(reply) ~= "table" or #reply ~= n then return false end
  local chosen = {}
  for _, name in ipairs(reply) do
    if not table.contains(offer, name) or table.contains(chosen, name) or
        not rule.card_filter(name, chosen, offer, extra) then return false end
    chosen[#chosen + 1] = name
  end
  return rule.feasible(chosen, offer, extra) == true
end

function Requests.chooseGenerals(data)
  local offer, n, rule, extra = generalOffer(data)
  if not offer then return "" end
  local ordered = table.simpleClone(offer)
  table.sort(ordered, function(a, b)
    local first, second = Fk.generals[a], Fk.generals[b]
    local av, bv = first and first.maxHp or 0, second and second.maxHp or 0
    return av == bv and a < b or av > bv
  end)
  local current, budget = {}, 512
  local function pick()
    if #current == n then return rule.feasible(current, offer, extra) end
    for _, name in ipairs(ordered) do
      if budget <= 0 then return false end
      budget = budget - 1
      if not table.contains(current, name) and rule.card_filter(name, current, offer, extra) then
        current[#current + 1] = name
        if pick() then return true end
        current[#current] = nil
      end
    end
    return false
  end
  return pick() and current or ""
end

function Requests.validatePoxi(request, reply)
  local groups, kind = request.data, request.type
  local rule = Fk.poxi_methods[kind]
  if not rule or type(groups) ~= "table" or type(reply) ~= "table" then return false end
  local extra = request.extra_data or {}
  local visibility = extra.visible_data or {}
  local offered, selected = {}, {}
  for _, group in ipairs(groups) do
    if type(group) ~= "table" or type(group[2]) ~= "table" then return false end
    for _, id in ipairs(group[2]) do offered[id] = true end
  end
  for _, id in ipairs(reply) do
    if not integer(id) or not offered[id] or table.contains(selected, id) or
        (kind ~= "AskForCardsChosen" and visibility[tostring(id)] == false) or
        not rule.card_filter(id, selected, groups, extra) then return false end
    selected[#selected + 1] = id
  end
  return not not rule.feasible(selected, groups, extra)
end

function Requests.choosePoxi(ai, request)
  if request.type ~= "AskForCardsChosen" and request.type ~= "heg__zhefu" then return end
  local groups, extra = request.data, request.extra_data or {}
  local method = Fk.poxi_methods[request.type]
  if type(groups) ~= "table" or not method then return "" end
  local target = extra.to and ai.room:getPlayerById(extra.to)
  local limit = request.type == "heg__zhefu" and 1 or extra.min
  if request.type == "AskForCardsChosen" and request.cancelable then
    if not target or not ai:isEnemy(target) or
        not table.contains({"heg__yidu", "ol_ex__pojun", "ty_heg__shejian"}, extra.skillName) then return "" end
    limit = extra.max
  end
  local visibility = extra.visible_data or {}
  local best, selection = {}, {}
  if not integer(limit) or limit < 1 then return "" end
  local protect = target and (target == ai.player or ai:isFriend(target)) and extra.skillName == "yicheng"
  local Equipment = protect and require "ltk.server.ai.equipment"
  for _, group in ipairs(groups) do
    if type(group) ~= "table" or type(group[2]) ~= "table" then return "" end
    for _, id in ipairs(group[2]) do
      local hidden = visibility[tostring(id)] == false
      if integer(id) and (not hidden or request.type == "AskForCardsChosen" and not extra.pattern) then
        local card = not hidden and Fk:getCardById(id) or nil
        local value = card and drawValue(ai, id) or 0
        if protect then
          -- Moving an ally's cards out of play must preserve their defense.
          -- Unknown hand slots can include a Dodge or a rescue card.
          if hidden then
            value = -6
          elseif card and card.type == Card.TypeEquip then
            value = -Equipment.publicLoss(card, target) / 20
            if card.sub_type == Card.SubtypeArmor and value <= 0 then value = value - 4 end
          else
            value = -value
          end
        end
        best[#best + 1] = { id = id, value = value, color = card and card.color }
      end
    end
  end
  -- Room shuffles opaque hand slots before issuing the request. Keep their
  -- request order for ties and never resolve the face of an opaque slot.
  for i, entry in ipairs(best) do entry.order = i end
  table.sort(best, function(a, b)
    return a.value == b.value and a.order < b.order or a.value > b.value
  end)
  if extra.skillName == "heg__yidu" and limit == 2 and extra.min == 1 then
    -- One card always passes Yidu's color test. A second is useful only
    -- when the request has already revealed both colors to this bot.
    local chosen, score
    for _, entry in ipairs(best) do
      if Requests.validatePoxi(request, {entry.id}) then
        chosen, score = {entry.id}, 1 + entry.value
        break
      end
    end
    for i, first in ipairs(best) do
      if first.color == Card.Red or first.color == Card.Black then
        for j = i + 1, #best do
          local second = best[j]
          local pair, value = {first.id, second.id}, 2 + first.value + second.value
          if second.color == first.color and (not score or value > score) and Requests.validatePoxi(request, pair) then
            chosen, score = pair, value
          end
        end
      end
    end
    return chosen or ""
  end
  for _, entry in ipairs(best) do
    if #selection >= limit then break end
    if method.card_filter(entry.id, selection, groups, extra) then
      selection[#selection + 1] = entry.id
    end
  end
  return #selection > 0 and Requests.validatePoxi(request, selection) and selection or ""
end

local function utilityDialog(data)
  local component = data.component
  if type(component) ~= "table" or type(component.model) ~= "table" then return end
  local prop = component.model.prop
  if type(prop) ~= "table" or not integer(prop.min) or not integer(prop.max) or
      prop.min < 0 or prop.max < prop.min then return end
  if component.url == "packages/utility/qml/ChooseSkillBox.qml" and
      component.model.url == "packages/utility/qml/models/ChooseSkillModel.qml" and type(prop.skills) == "table" then
    return prop, prop.skills, "skills"
  end
  local knownBoth = component.url == "packages/hegemony/qml/KnownBothBox.qml" and
    prop.min == 0 and prop.max == 0 and type(prop.prompt) == "string" and prop.prompt:startsWith("#ViewGeneral::")
  if (knownBoth or component.url == "packages/utility/qml/ChooseGeneralsAndChoiceBox.qml") and
      component.model.url == "packages/utility/qml/models/ChooseGeneralsAndChoiceModel.qml" and
      type(prop.cards) == "table" and type(prop.ok_options) == "table" then
    return prop, prop.cards, "generals"
  end
end

function Requests.validateUtilityDialog(data, reply)
  local prop, offer, kind = utilityDialog(data)
  if not prop or type(reply) ~= "table" then return false end
  local selection = kind == "skills" and reply or reply.cards
  if kind == "generals" and table.contains(prop.cancel_options or {}, reply.choice) then
    return type(selection) == "table" and #selection == 0
  end
  if type(selection) ~= "table" or #selection < prop.min or #selection > prop.max then return false end
  if kind == "generals" and not table.contains(prop.ok_options, reply.choice) then return false end
  local seen = {}
  for _, name in ipairs(selection) do
    if type(name) ~= "string" or seen[name] or not table.contains(offer, name) or
        table.contains(prop.disable_cards or {}, name) then return false end
    seen[name] = true
  end
  return true
end

function Requests.utilityDialog(data)
  local prop, offer, kind = utilityDialog(data)
  if not prop then return end
  local choices = table.filter(offer, function(name)
    return type(name) == "string" and not table.contains(prop.disable_cards or {}, name)
  end)
  if #choices < prop.min then return "" end
  local selection = {}
  for _, name in ipairs(choices) do
    if #selection >= prop.min then break end
    table.insertIfNeed(selection, name)
  end
  local reply = kind == "generals" and { cards = selection, choice = prop.ok_options[1] } or selection
  return Requests.validateUtilityDialog(data, reply) and reply or ""
end

return Requests
