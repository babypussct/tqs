// SPDX-License-Identifier: GPL-3.0-or-later
//
// Lua side of the browser host. The original FreeKill client is a Qt/C++
// program that exposes a handful of native objects to Lua (fk.*, fk.Client,
// fk.Player). This file re-implements that surface in Lua on top of a small
// set of JS functions injected as the global table `__js`:
//
//   __js.cd(path) / __js.pwd() / __js.ls(path) -> "\n"-joined names
//   __js.exists(path) / __js.isDir(path)
//   __js.nowUs()                       microseconds since epoch
//   __js.log(level, msg)
//   __js.send(kind, command, hexData)  kind = "notify" | "reply"
//   __js.ui(command, json)             forward a UI event to React
//   __js.setup(pubkeyPem)              server asked for the login packet
//   __js.serverLag(serverMs)
//
// Binary strings never cross the JS<->Lua boundary directly (wasmoon converts
// strings as UTF-8), they are hex encoded instead.

export const HOST_LUA = String.raw`
local J = __js
fk = fk or {}

local function hex2bin(h)
  return (h:gsub("%x%x", function(c) return string.char(tonumber(c, 16)) end))
end
local function bin2hex(s)
  return (s:gsub(".", function(c) return string.format("%02x", c:byte()) end))
end
__host_hex2bin = hex2bin
__host_bin2hex = bin2hex

-- ----------------------------------------------------------- fk natives --

fk.FK_VER = "0.5.25"
fk.Player_Invalid = 0
fk.Player_Online = 1
fk.Player_Trust = 2
fk.Player_Run = 3
fk.Player_Leave = 4
fk.Player_Robot = 5
fk.Player_Offline = 6

local function fmt(msg, ...)
  if select("#", ...) == 0 then return tostring(msg) end
  local ok, s = pcall(string.format, msg, ...)
  return ok and s or tostring(msg)
end
fk.qDebug    = function(msg, ...) J.log("debug", fmt(msg, ...)) end
fk.qInfo     = function(msg, ...) J.log("info", fmt(msg, ...)) end
fk.qWarning  = function(msg, ...) J.log("warn", fmt(msg, ...)) end
fk.qCritical = function(msg, ...) J.log("error", fmt(msg, ...)) end
print = function(...)
  local t = {}
  for i = 1, select("#", ...) do t[i] = tostring((select(i, ...))) end
  J.log("info", table.concat(t, "\t"))
end

fk.GetMicroSecond = function() return J.nowUs() end
fk.GetDisabledPacks = function() return "[]" end

local function split_lines(s)
  local ret = {}
  if s == nil or s == "" then return ret end
  for line in (s .. "\n"):gmatch("(.-)\n") do
    if line ~= "" then ret[#ret + 1] = line end
  end
  return ret
end

fk.QmlBackend_cd = function(p) J.cd(p) end
fk.QmlBackend_pwd = function() return J.pwd() end
fk.QmlBackend_ls = function(p) return split_lines(J.ls(p or ".")) end
fk.QmlBackend_exists = function(p) return J.exists(p) end
fk.QmlBackend_isDir = function(p) return J.isDir(p) end
fk.Backend = {
  cd = fk.QmlBackend_cd, pwd = fk.QmlBackend_pwd, ls = fk.QmlBackend_ls,
  exists = fk.QmlBackend_exists, isDir = fk.QmlBackend_isDir,
}

local function QList(arr)
  return setmetatable(arr, {
    __index = {
      at = function(self, i) return self[i + 1] end,
      length = function(self) return #self end,
    }
  })
end
fk.QList = QList

-- ------------------------------------------------------------ fk.Player --

local FPlayer = {}
FPlayer.__index = FPlayer

local function newPlayer(id, name, avatar)
  return setmetatable({
    id = id, screenName = name or "", avatar = avatar or "",
    state = fk.Player_Online, died = false, totalGameTime = 0,
    gamedata = QList { 0, 0, 0 }, thinking = false, ready = false,
  }, FPlayer)
end

function FPlayer:getId() return self.id end
function FPlayer:setId(v) self.id = v end
function FPlayer:getScreenName() return self.screenName end
function FPlayer:setScreenName(v) self.screenName = v end
function FPlayer:getAvatar() return self.avatar end
function FPlayer:setAvatar(v) self.avatar = v end
function FPlayer:getTotalGameTime() return self.totalGameTime end
function FPlayer:addTotalGameTime(v) self.totalGameTime = self.totalGameTime + (v or 0) end
function FPlayer:getState() return self.state end
function FPlayer:setState(v) self.state = v end
function FPlayer:getGameData() return self.gamedata end
function FPlayer:setGameData(total, win, run) self.gamedata = QList { total, win, run } end
function FPlayer:isDied() return self.died end
function FPlayer:setDied(v) self.died = v end
function FPlayer:getThinking() return self.thinking end
function FPlayer:setThinking(v) self.thinking = v end
function FPlayer:isReady() return self.ready end
function FPlayer:setReady(v) self.ready = v end

-- ------------------------------------------------------------ fk.Client --

local FClient = { players = {}, _self = nil }
FClient.__index = FClient

-- Tolerant serializer for UI payloads (Lua tables -> JSON).
local function to_json(v, depth, seen, budget)
  depth = depth or 0
  budget = budget or {nodes = 0, bytes = 0}
  budget.nodes = budget.nodes + 1
  if budget.nodes > 25000 then error("UI JSON exceeds node limit", 0) end
  local function emit(s)
    budget.bytes = budget.bytes + #s
    if budget.bytes > 1024 * 1024 then error("UI JSON exceeds byte limit", 0) end
    return s
  end
  local t = type(v)
  if t == "nil" then return emit("null")
  elseif t == "boolean" then return emit(v and "true" or "false")
  elseif t == "number" then
    if v ~= v or v == math.huge or v == -math.huge then return emit("null") end
    if math.type(v) == "integer" then return emit(tostring(v)) end
    return emit(string.format("%.14g", v))
  elseif t == "string" then
    if #v > 1024 * 1024 then error("UI JSON string exceeds byte limit", 0) end
    return emit('"' .. v:gsub('[%c"\\]', function(c)
      local m = { ['"'] = '\\"', ['\\'] = '\\\\', ['\n'] = '\\n', ['\r'] = '\\r', ['\t'] = '\\t' }
      return m[c] or string.format("\\u%04x", c:byte())
    end) .. '"')
  elseif t == "table" then
    if depth > 24 then return emit("null") end
    seen = seen or {}
    if seen[v] then return emit("null") end
    seen[v] = true
    local n = #v
    local count = 0
    for _ in pairs(v) do count = count + 1 end
    local out = {}
    if n > 0 and count == n then
      for i = 1, n do out[i] = to_json(v[i], depth + 1, seen, budget) end
      seen[v] = nil
      return emit("[" .. table.concat(out, ",") .. "]")
    end
    if count == 0 then seen[v] = nil; return emit((getmetatable(v) == nil) and "[]" or "{}") end
    for k, val in pairs(v) do
      local tk = type(k)
      if (tk == "string" or tk == "number") and type(val) ~= "function" and type(val) ~= "userdata" and type(val) ~= "thread" then
        out[#out + 1] = to_json(tostring(k), depth + 1, seen, budget) .. ":" .. to_json(val, depth + 1, seen, budget)
      end
    end
    seen[v] = nil
    return emit("{" .. table.concat(out, ",") .. "}")
  end
  return emit("null")
end
__host_to_json = to_json

function FClient:sendSetupPacket(pubkey) J.setup(pubkey) end
function FClient:setupServerLag(t) J.serverLag(t) end
function FClient:replyToServer(command, data) J.send("reply", command, bin2hex(data or "")) end
function FClient:notifyServer(command, data) J.send("notify", command, bin2hex(data or "")) end
function FClient:addPlayer(id, name, avatar)
  local p = newPlayer(id, name, avatar)
  self.players[id] = p
  return p
end
function FClient:removePlayer(id) self.players[id] = nil end
function FClient:getSelf() return self._self end
function FClient:changeSelf(id) self._self = self.players[id] or self._self end
function FClient:saveRecord() end
function FClient:saveGameData() end
function FClient:installMyAESKey() end
-- Explain prohibitions and tips using the same upstream FreeKill status/card
-- skill contract as ltk/client/util.lua (getCardProhibitReason / getCardTip).
-- This display metadata never changes card/target validity or the reply payload.
local function resolve_card_prohibit_reason(card)
  if not card or not Self then return '' end
  local handler = ClientInstance and ClientInstance.current_request_handler
  if not handler or not ClientInstance.request_handlers then return '' end
  local active_cls = ClientInstance.request_handlers['AskForUseActiveSkill']
  if active_cls and not handler:isInstanceOf(active_cls) then return '' end
  local method = ''
  local pattern = handler.pattern or '.'
  local cls_name = handler.class and handler.class.name or ''
  if cls_name == 'ReqPlayCard' then
    method = 'play'
  elseif cls_name == 'ReqResponseCard' then
    method = 'response'
  elseif cls_name == 'ReqUseCard' then
    method = 'use'
  elseif handler.skill_name == 'discard_skill' then
    method = 'discard'
  end
  if method == '' then return '' end
  if method == 'play' then
    local ok_skill, card_skill = pcall(card.getSkill, card, Self)
    if not ok_skill or not card_skill then return '' end
    local ok_can, can_use = pcall(card_skill.canUse, card_skill, Self, card)
    if not ok_can or not can_use then return '' end
    method = 'use'
  else
    local ok_match, matched = pcall(card.matchPattern, card, pattern)
    if not ok_match or not matched then return '' end
  end
  local fn_table = { use = 'prohibitUse', response = 'prohibitResponse', discard = 'prohibitDiscard' }
  local str_table = { use = 'method_use', response = 'method_response_play', discard = 'method_discard' }
  local fn_name = fn_table[method]
  if not fn_name then return '' end
  local room = Fk:currentRoom()
  local status_skills = room and room.status_skills and room.status_skills[ProhibitSkill] or {}
  local matched_skill = nil
  for _, skill in ipairs(status_skills) do
    local fn = skill[fn_name]
    if type(fn) == 'function' then
      local ok, prohibited = pcall(fn, skill, Self, card)
      if ok and prohibited then
        matched_skill = skill
        break
      end
    end
  end
  if not matched_skill then return '' end
  local skill_name = matched_skill.name or (matched_skill.skeleton and matched_skill.skeleton.name) or ''
  if type(skill_name) ~= 'string' or skill_name == '' then return '' end
  local ret = Fk:translate(skill_name)
  local prohibit_word = Fk:translate('prohibit')
  local method_word = Fk:translate(str_table[method])
  if ret ~= skill_name then
    return ret .. ' ' .. prohibit_word .. ' ' .. method_word
  elseif skill_name:endsWith('_prohibit') and skill_name:startsWith('#') then
    return Fk:translate(skill_name:sub(2, -10)) .. ' ' .. prohibit_word .. ' ' .. method_word
  end
  return ret
end

local function resolve_card_tips(cid, selectable)
  if not Self or math.type(cid) ~= 'integer' then return nil end
  local handler = ClientInstance and ClientInstance.current_request_handler
  if not handler or not ClientInstance.request_handlers then return nil end
  local active_cls = ClientInstance.request_handlers['AskForUseActiveSkill']
  if active_cls and not handler:isInstanceOf(active_cls) then return nil end
  local selected = handler.pendings or {}
  local selected_targets = {}
  for i, pid in ipairs(handler.selected_targets or {}) do
    local p = ClientInstance:getPlayerById(pid)
    if p then selected_targets[#selected_targets + 1] = p end
  end
  local card = handler.selected_card
  local skill = handler.skill_name and Fk.skills[handler.skill_name] or nil
  local extra_data = handler.extra_data
  local tips = {}
  local function append_tip(raw)
    if #tips >= 4 then return end
    if type(raw) == 'string' and raw ~= '' then
      tips[#tips + 1] = { content = raw:sub(1, 160), type = 'normal' }
    elseif type(raw) == 'table' then
      for _, entry in ipairs(raw) do
        if #tips >= 4 then break end
        if type(entry) == 'table' and type(entry.content) == 'string' and entry.content ~= '' then
          local kind = entry.type == 'warning' and 'warning' or 'normal'
          tips[#tips + 1] = { content = entry.content:sub(1, 160), type = kind }
        elseif type(entry) == 'string' and entry ~= '' then
          tips[#tips + 1] = { content = entry:sub(1, 160), type = 'normal' }
        end
      end
    end
  end
  if skill then
    if skill:isInstanceOf(ActiveSkill) then
      local ok, tip = pcall(skill.cardTip, skill, Self, cid, selected, selected_targets, nil, selectable, extra_data)
      if ok then append_tip(tip) end
    elseif skill:isInstanceOf(ViewAsSkill) then
      local ok, tip = pcall(skill.cardTip, skill, Self, cid, selected, selected_targets, nil, selectable, extra_data)
      if ok then append_tip(tip) end
      local ok_va, va_card = pcall(skill.viewAs, skill, Self, selected)
      if ok_va and va_card then card = va_card end
    end
  end
  if card then
    local room = Fk:currentRoom()
    local target_mods = room and room.status_skills and room.status_skills[TargetModSkill] or {}
    for _, sk in ipairs(target_mods) do
      if #tips >= 4 then break end
      local ok, tip = pcall(sk.getCardTip, sk, Self, cid, selected, selected_targets, card, selectable, extra_data)
      if ok then append_tip(tip) end
    end
    local ok_cs, cskill = pcall(card.getSkill, card, Self)
    if ok_cs and cskill and type(cskill.cardTip) == 'function' then
      local ok, tip = pcall(cskill.cardTip, cskill, Self, cid, selected, selected_targets, card, selectable, extra_data)
      if ok then append_tip(tip) end
    end
  end
  return #tips > 0 and tips or nil
end

local function annotate_card_reason(value)
  value.disabledReason = ''
  value.prohibitReason = ''
  if not Self or type(value.id) ~= 'number' then return end
  value.cardTip = resolve_card_tips(value.id, value.enabled == true)
  if value.enabled ~= false then return end
  local card = Fk:getCardById(value.id)
  if not card then return end
  if card.trueName == 'peach' then
    for _, skill in ipairs(Fk:currentRoom().status_skills[ProhibitSkill] or {}) do
      local name = skill.skeleton and skill.skeleton.name or skill.name
      if (name == 'new_battle_royal&' or name == 'battle_royal&') and skill:prohibitUse(Self, card) then
        value.disabledReason = name == 'new_battle_royal&' and '#web-peach-battle-new' or '#web-peach-battle-old'
        break
      end
    end
  end
  local ok_reason, reason = pcall(resolve_card_prohibit_reason, card)
  if ok_reason and type(reason) == 'string' and reason ~= '' then
    value.prohibitReason = reason:sub(1, 160)
  end
end

local public_properties = {
  hp = true, maxHp = true, shield = true, handcardNum = true,
  dead = true, died = true, surrendered = true, drank = true, phase = true,
  general = true, deputyGeneral = true, kingdom = true,
  role_shown = true, chained = true, faceup = true,
}

local function finite_number(value)
  return type(value) == 'number' and value == value and value ~= math.huge and value ~= -math.huge
end

local function public_scalar(value, max_string)
  if finite_number(value) or type(value) == 'boolean' then return value end
  if type(value) == 'string' and #value <= (max_string or 160) then return value end
  return nil
end

local function hidden_hegemony_kingdom(id)
  local client = rawget(_G, 'ClientInstance')
  if not client or type(client.getSettings) ~= 'function' or type(client.getPlayerById) ~= 'function' then return false end
  local ok_mode, mode = pcall(client.getSettings, client, 'gameMode')
  if not ok_mode or mode ~= 'new_heg_mode' then return false end
  local ok_player, player = pcall(client.getPlayerById, client, id)
  return ok_player and player ~= nil and player ~= Self and player.role_shown ~= true
end

-- Resolve the same package-level general art identity used by the native
-- SkinBank.  The browser receives only a safe package name; it never receives
-- a Lua General object or private marks.  Missing media is intentionally left
-- to the browser fallback instead of borrowing another variant's portrait.
local function general_extension(name)
  if type(name) ~= 'string' or name == '' or name == 'anjiang' or name == 'hidden' then return '' end
  local generals = rawget(Fk, 'generals')
  local general = generals and generals[name]
  local package = general and general.package
  local extension = package and package.extensionName
  return type(extension) == 'string' and #extension <= 120 and extension ~= '' and extension or ''
end

local function emit_general_art(id, slot, name)
  local extension = general_extension(name)
  if extension ~= '' then
    J.ui('GeneralArtUpdate', to_json({id, slot, name, extension}))
  end
end

-- ClientPlayer:sendDataToUI() iterates every native property, including private
-- seat/role/general state. Keep the browser-facing shape explicit and copy the
-- scalar before serialization so private tables/userdata cannot leak through a
-- future property addition.
local function project_property(data)
  if type(data) ~= 'table' or math.type(data[1]) ~= 'integer' or
      type(data[2]) ~= 'string' or not public_properties[data[2]] then return nil end
  local id, name, value = data[1], data[2], data[3]
  if name == 'general' or name == 'deputyGeneral' then
    if type(value) ~= 'string' or #value > 120 then return nil end
    if value == 'anjiang' or value == 'hidden' then value = '' end
  elseif name == 'kingdom' then
    if type(value) ~= 'string' or #value > 120 then return nil end
    if hidden_hegemony_kingdom(id) then value = '' end
  elseif name == 'phase' then
    if type(value) ~= 'string' and not finite_number(value) then return nil end
  elseif name == 'dead' or name == 'died' or name == 'role_shown' or
      name == 'surrendered' or name == 'chained' or name == 'faceup' then
    if type(value) ~= 'boolean' then return nil end
  else
    if not finite_number(value) then return nil end
  end
  return {id, name, value}
end

-- Only audited public string-list marks. Numeric card/general references and
-- custom/private mark renderers require their own visibility contract.
local public_list_marks = {
  ['@hs__luanji-turn'] = 'suit',
  ['@hs__tieqi-turn'] = 'general',
  ['@hs__duanchang'] = 'general',
  ['@jianan_skills'] = 'skill',
  ['@ld__xuanhuo_skills-turn'] = 'skill',
  ['@ol_heg__chenglue-turn'] = 'suit',
  ['@ty_heg__zhente-turn'] = 'color',
  ['@re__qianxi-turn'] = 'color',
  ['@xiongnve-turn'] = 'kingdom',
  ['@nos_heg__xiongnve_kingdom-phase'] = 'kingdom',
  ['@&ld__xing'] = 'general',
  ['@&massacre'] = 'general',
  ['@$ld__yigui-turn'] = 'card',
  ['@$os__shenyi'] = 'card',
}
local public_suits = {log_spade = true, log_club = true, log_heart = true, log_diamond = true}
local restricted_general_marks = {
  ['@[private]&ld__hun'] = true,
  ['@[private]&m_heg__jiancai'] = true,
}
local function project_list_mark(name, value)
  local kind = public_list_marks[name]
  if not kind or #value > (name == '@$os__shenyi' and 128 or 32) then return nil end
  local result = {}
  for i, item in ipairs(value) do
    if type(item) ~= 'string' or #item > 120 then return nil end
    if kind == 'suit' and not public_suits[item] then return nil end
    if kind == 'general' and not (item == 'mainGeneral' or item == 'deputyGeneral' or
        (item ~= 'anjiang' and Fk.generals[item])) then return nil end
    if kind == 'skill' and not Fk.skills[item] then return nil end
    if kind == 'card' and not Fk.all_card_types[item] then return nil end
    if kind == 'color' and item ~= 'red' and item ~= 'black' and item ~= 'nocolor' then return nil end
    if kind == 'kingdom' and not ({wei=true, shu=true, wu=true, qun=true, jin=true, god=true, wild=true})[item] then return nil end
    result[i] = item
  end
  for k in pairs(value) do
    if math.type(k) ~= 'integer' or k < 1 or k > #result then return nil end
  end
  return #result > 0 and result or 0
end

local function project_restricted_general_mark(value)
  if value == 0 then return 0 end
  if type(value) ~= 'table' or type(value.value) ~= 'table' or #value.value > 32 then return nil end
  local count = #value.value
  for key, name in pairs(value.value) do
    if math.type(key) ~= 'integer' or key < 1 or key > count or type(name) ~= 'string' or
        not (name == 'anjiang' or Fk.generals[name]) then return nil end
  end
  if count == 0 or not ClientInstance or ClientInstance.card_wire_version ~= 1 or
      ClientInstance.observing or not Self or type(value.players) ~= 'table' or
      #value.players ~= 1 or value.players[1] ~= Self.id or
      table.contains(value.value, 'anjiang') then
    return count
  end
  return table.simpleClone(value.value)
end

local function project_public_mark(data, banner)
  if type(data) ~= 'table' then return nil end
  local name, value = data[1], data[2]
  local id = data[1]
  if not banner then id, name, value = data[1], data[2], data[3] end
  if (not banner and math.type(id) ~= 'integer') or type(name) ~= 'string' or
      #name > 120 or not name:startsWith('@') then return nil end
  if not banner and restricted_general_marks[name] then return nil end
  if not banner and type(value) == 'table' then
    value = project_list_mark(name, value)
  else
    value = public_scalar(value)
  end
  if value == nil then return nil end
  return banner and {name, value} or {id, name, value}
end

local function project_card_marks(card, orig_card)
  local source = nil
  local id = (orig_card and math.type(orig_card.id) == 'integer' and orig_card.id ~= 0 and orig_card.id)
    or (card and math.type(card.id) == 'integer' and card.id ~= 0 and card.id)
    or nil
  if id then
    local room = Fk and type(Fk.currentRoom) == 'function' and Fk:currentRoom()
    source = room and room.card_marks and room.card_marks[id] or nil
  elseif type(card) == 'table' then
    local raw_mark = rawget(card, 'mark')
    if type(raw_mark) == 'table' then source = raw_mark end
  end
  if type(source) ~= 'table' then return nil end
  local marks = {}
  for k, v in pairs(source) do
    if type(k) == 'string' and #k <= 120 and k:startsWith('@') and v and v ~= 0 then
      local val_str = ''
      if not k:startsWith('@@') then
        if type(v) == 'table' then
          local parts = {}
          for _, item in ipairs(v) do
            if #parts >= 8 then break end
            if type(item) == 'string' or finite_number(item) then
              local translated = Fk:translate(tostring(item))
              parts[#parts + 1] = type(translated) == 'string' and translated or tostring(item)
            end
          end
          val_str = table.concat(parts, ' ')
        elseif type(v) == 'string' or finite_number(v) then
          local translated = Fk:translate(tostring(v))
          val_str = type(translated) == 'string' and translated or tostring(v)
        end
      end
      local label = Fk:translate(k)
      marks[#marks + 1] = {
        origName = k,
        name = (type(label) == 'string' and label or k):sub(1, 120),
        value = val_str:sub(1, 120),
      }
    end
  end
  if #marks == 0 then return nil end
  table.sort(marks, function(a, b) return a.origName < b.origName end)
  if #marks > 12 then
    local trimmed = {}
    for i = 1, 12 do trimmed[i] = marks[i] end
    marks = trimmed
  end
  return marks
end

-- Project the full authoritative public CardModel fields matching upstream
-- ltk/client/util.lua:getCardData(id, true) + CardItem.qml without ever
-- crossing raw Lua Card userdata, card IDs or private state.
local function project_card(value, owner, orig_card)
  if type(value) ~= 'table' then return nil end
  local card = {}
  local base = orig_card or value
  for _, key in ipairs({'name', 'trueName'}) do
    local field = base[key]
    if type(field) == 'string' and #field <= 120 then card[key] = field end
  end
  for _, key in ipairs({'suit', 'number'}) do
    local field = value[key]
    if finite_number(field) then card[key] = field end
  end
  if orig_card and type(value.name) == 'string' and #value.name <= 120 and value.name ~= orig_card.name then
    card.virtName = value.name
  end
  if type(value.getColorString) == 'function' then
    local ok, color = pcall(value.getColorString, value)
    if ok and type(color) == 'string' and #color <= 24 then card.color = color end
  end
  if type(value.getTypeString) == 'function' then
    local ok, card_type = pcall(value.getTypeString, value)
    if ok and type(card_type) == 'string' and #card_type <= 24 then card.type = card_type end
  end
  if type(value.getSubtypeString) == 'function' then
    local ok, subtype = pcall(value.getSubtypeString, value)
    if ok and type(subtype) == 'string' and #subtype <= 40 then card.subtype = subtype end
  end
  -- The native QML client resolves card art from the card's package/name and
  -- lets an active FilterSkill override the picture through getPicName().
  -- Keep those two public display hints so the web client can make the same
  -- exact lookup instead of guessing that (for example) every "slash" is the
  -- espionage "stab__slash" artwork.
  local package = base.package or value.package
  local extension = package and package.extensionName
  if type(extension) == 'string' and #extension <= 120 and extension ~= '' then
    card.extension = extension
  end
  if type(value.getPicName) == 'function' then
    local ok, pic_name = pcall(value.getPicName, value)
    if ok and type(pic_name) == 'string' and #pic_name <= 120 and pic_name ~= '' then
      card.picName = pic_name
    end
  end
  if card.subtype == 'weapon' and type(value.getAttackRange) == 'function' then
    local effective_owner = owner or Self
    local range_ok, range = pcall(value.getAttackRange, value, effective_owner)
    if range_ok and finite_number(range) then card.range = range end
  end
  -- Mirror Ltk:getCardUIName for rides (+1 / -1 / +2 / -3 / ±1) and explicit ui_name.
  if type(value.ui_name) == 'string' and #value.ui_name <= 40 and value.ui_name ~= '' then
    card.uiName = value.ui_name
  elseif card.subtype == 'defensive_ride' then
    card.uiName = '+1'
  elseif card.subtype == 'offensive_ride' then
    card.uiName = '-1'
  end
  if type(value.special_skills) == 'table' and #value.special_skills > 0 then
    local specials = {}
    for _, sk in ipairs(value.special_skills) do
      if #specials >= 8 then break end
      if type(sk) == 'string' and #sk <= 80 then specials[#specials + 1] = sk end
    end
    if #specials > 0 then card.specialSkills = specials end
  end
  local marks = project_card_marks(value, orig_card)
  if marks then card.marks = marks end
  if type(value.dynamicName) == 'function' and type(value.getDynamicName) == 'function' then
    local ok, dyn_name = pcall(value.getDynamicName, value, Self)
    if ok and type(dyn_name) == 'string' and dyn_name ~= '' and #dyn_name <= 160 then
      card.dynamicName = dyn_name
    end
  end
  if type(value.dynamicDesc) == 'function' and type(value.getDynamicDescription) == 'function' then
    local ok, dyn_desc = pcall(value.getDynamicDescription, value, Self)
    if ok and type(dyn_desc) == 'string' and dyn_desc ~= '' and #dyn_desc <= 8000 then
      card.dynamicDesc = dyn_desc
    end
  end
  return next(card) and card or nil
end

local function project_card_by_id(id, owner)
  if math.type(id) ~= 'integer' then return nil end
  local ok, card = pcall(Fk.getCardById, Fk, id)
  if not ok or not card then return nil end
  local orig = nil
  if card.skillName and card.skillName ~= '' then
    local ok_orig, raw_orig = pcall(Fk.getCardById, Fk, id, true)
    if ok_orig and raw_orig then orig = raw_orig end
  end
  local effective_owner = owner
  if not effective_owner and ClientInstance and type(ClientInstance.getCardOwner) == 'function' then
    local ok_owner, card_owner = pcall(ClientInstance.getCardOwner, ClientInstance, id)
    if ok_owner then effective_owner = card_owner end
  end
  local projected = project_card(card, effective_owner, orig)
  if projected and effective_owner and type(effective_owner.getVirtualEquip) == 'function' then
    local ok_ve, vcard = pcall(effective_owner.getVirtualEquip, effective_owner, id)
    if ok_ve and vcard and type(vcard.name) == 'string' and #vcard.name <= 120 then
      if vcard.name ~= projected.name then projected.virtName = vcard.name end
      local v_sub_ok, v_sub = pcall(vcard.getSubtypeString, vcard)
      if v_sub_ok and type(v_sub) == 'string' and #v_sub <= 40 then projected.subtype = v_sub end
      if v_sub == 'weapon' and type(vcard.getAttackRange) == 'function' then
        local r_ok, r = pcall(vcard.getAttackRange, vcard, effective_owner)
        if r_ok and finite_number(r) then projected.range = r end
      end
      if type(vcard.ui_name) == 'string' and #vcard.ui_name <= 40 and vcard.ui_name ~= '' then
        projected.uiName = vcard.ui_name
      elseif v_sub == 'defensive_ride' then
        projected.uiName = '+1'
      elseif v_sub == 'offensive_ride' then
        projected.uiName = '-1'
      end
    end
  end
  return projected
end

local function request_card_face(id)
  local request = ClientInstance and ClientInstance.card_wire_request
  return request and request.faces and request.faces[id]
end

-- CardItem:toData() is used both when a request scene is created (_new) and
-- when an existing item changes (CardItem).  Keep both paths identical: the
-- native QML client always has the CardModel/cardId available for artwork,
-- while React otherwise receives only the selectable item's id and falls back
-- to a neutral card frame.  The public projection is deliberately tiny and
-- never crosses the native Card object itself.
local function project_card_item(value)
  if type(value) ~= 'table' then return end
  local card = project_card(value.card, Self)
  if not card and math.type(value.id) == 'integer' then
    card = project_card_by_id(value.id, Self)
    card = card or request_card_face(value.id)
  end
  value.card = card
end

-- ClientPlayer:sendDataToUI() is the native reconnect/observer snapshot path.
-- Unlike Client:addSkill(), it calls the C++ notifyUI bridge directly and
-- therefore sends every manually attached fake skill as {id, name, true}
-- without first splitting trigger and active/ViewAs projections.  Preserve
-- the native dashboard contract for React by wrapping that snapshot method
-- after EnterRoom has created the mode-specific ClientPlayer class.  Live
-- AddSkill/LoseSkill callbacks are already classified by client.lua and do
-- not pass through this flag, so they must not be normalized a second time.
local web_projecting_reconnect_fake_skills = false
local web_wrapped_clientplayer_class = nil
local web_reconnect_fake_skill_names = {}

local function install_reconnect_skill_projection()
  local client = rawget(_G, 'ClientInstance')
  local klass = client and client.clientplayer_klass
  if not klass or web_wrapped_clientplayer_class == klass or type(klass.sendDataToUI) ~= 'function' then return end

  local native_send_data_to_ui = klass.sendDataToUI
  klass.sendDataToUI = function(player, ...)
    local previous = web_projecting_reconnect_fake_skills
    local previous_fake_skill_names = web_reconnect_fake_skill_names
    web_projecting_reconnect_fake_skills = true
    web_reconnect_fake_skill_names = {}
    local fake_skills = rawget(player, '_manually_fake_skills') or rawget(player, '_fake_skills') or {}
    for _, skill in ipairs(fake_skills) do
      if skill and type(skill.name) == 'string' then
        web_reconnect_fake_skill_names[skill.name] = true
      end
    end
    local ok, result = pcall(native_send_data_to_ui, player, ...)
    web_projecting_reconnect_fake_skills = previous
    web_reconnect_fake_skill_names = previous_fake_skill_names
    if not ok then error(result, 0) end
    return result
  end
  web_wrapped_clientplayer_class = klass
end

local function notify_reconnect_skill_projection(command, data)
  -- ClientPlayer:sendDataToUI() may emit a fake skill once through
  -- player_skills and once through _manually_fake_skills. The native QML
  -- dashboard collapses that snapshot identity; React keeps fake and regular
  -- docks separate, so suppress the duplicate regular event before the fake
  -- entry is classified below.
  if web_projecting_reconnect_fake_skills and command == 'AddSkill' and
      type(data) == 'table' and data[3] ~= true and type(data[2]) == 'string' and
      web_reconnect_fake_skill_names[data[2]] then
    return true
  end
  if not web_projecting_reconnect_fake_skills or
      (command ~= 'AddSkill' and command ~= 'LoseSkill') or
      type(data) ~= 'table' or data[3] ~= true or
      type(data[1]) ~= 'number' or type(data[2]) ~= 'string' then
    return false
  end

  local skill = Fk.skills[data[2]]
  if not skill then return false end
  local skills = { table.unpack(skill.related_skills or Util.DummyTable) }
  table.insert(skills, skill)
  local has_trigger = false
  local has_usable_trigger = false
  local has_active = false
  for _, related in ipairs(skills) do
    if related:isInstanceOf(TriggerSkill) then
      has_trigger = true
      if not related.is_delay_effect then has_usable_trigger = true end
    end
    if related:isInstanceOf(ActiveSkill) or related:isInstanceOf(ViewAsSkill) then
      has_active = true
    end
  end

  local id, name = data[1], data[2]
  local emitted = false
  if command == 'AddSkill' and has_usable_trigger then
    J.ui(command, to_json({ id, name, true }))
    emitted = true
  elseif command == 'LoseSkill' and has_trigger then
    -- Native LoseSkill checks any TriggerSkill, including delay effects.
    J.ui(command, to_json({ id, name, true }))
    emitted = true
  end
  if has_active then
    J.ui(command, to_json({ id, name }))
    emitted = true
  end
  if not emitted then
    -- This is client.lua's visible fallback for a fake skill with no trigger,
    -- active or ViewAs projection.  It keeps the regular dashboard marker.
    J.ui(command, to_json({ id, name }))
  end
  return true
end

-- Project only the visible face of a table card. In FreeKill, a card in
-- Processing is normally public, but VisibilitySkill may still conceal it.
-- Never resolve a hidden ID into its true name or artwork on the JS side.
local function project_public_card(card, owner)
  if not card then return nil end
  if math.type(card.id) == 'integer' and card.id ~= 0 then
    local by_id = project_card_by_id(card.id, owner)
    if by_id then return by_id end
  end
  return project_card(card, owner)
end

-- QML displays the pile's total count but lists only visible faces in ViewPile.
-- Never publish opaque aliases, physical IDs or unfiltered special_cards.
local function emit_player_piles()
  if not Self or not ClientInstance or not table.contains(ClientInstance.players, Self) then return end
  local refs = ClientInstance.card_wire_refs
  for _, player in ipairs(ClientInstance.players) do
    local piles = {}
    for name, ids in pairs(player.special_cards or {}) do
      if type(name) == 'string' and #name <= 120 and not name:startsWith('#') then
        local cards = {}
        for _, id in ipairs(ids) do
          if not (refs and (refs:isHiddenLocal(id) or refs:isAnonymous(id))) then
            local ok, visible = pcall(Self.cardVisible, Self, id)
            if ok and visible then
              local card = project_public_card(Fk:getCardById(id), player)
              if card then cards[#cards + 1] = card end
            end
          end
        end
        if #ids > 0 then piles[#piles + 1] = {name, cards, #ids} end
      end
    end
    table.sort(piles, function(a, b) return a[1] < b[1] end)
    J.ui('PlayerPilesUpdate', to_json({player.id, piles}))
  end
end

local web_table_notes = {}
local web_table_virtual_names = {}
local web_pending_discard = {}
-- FreeKill's parseMsg() can return translated, multi-line annotations much
-- longer than a tooltip. Keep the complete native text within the bridge's
-- bounded message budget instead of dropping notes after 240 UTF-8 bytes.
local WEB_TABLE_NOTE_MAX_BYTES = 65536
-- RoomModel.qml constructs the table CardModel with visible_data[id] at
-- MoveCards time. Rechecking cardVisible(id) later loses moveVisible,
-- visiblePlayers and VisibilitySkill's move-specific answer.
local web_table_visibility = {}
local function capture_table_visibility(data)
  if type(data) ~= 'table' or type(data.merged) ~= 'table' then return end
  for _, move in ipairs(data.merged) do
    if type(move) == 'table' and type(move.ids) == 'table' then
      local from_table = move.fromArea == Card.Processing or move.fromArea == Card.DiscardPile
      local to_table = move.toArea == Card.Processing or move.toArea == Card.DiscardPile
      for _, id in ipairs(move.ids) do
        if type(id) == 'number' then
          if to_table then
            if not from_table or web_table_visibility[id] == nil then
              -- RoomModel reuses the known flag for cards already on its
              -- processing/discard models. Visible equipment and our own
              -- hand also have an existing face-up model.
              local source_known = (move.fromArea == Card.PlayerEquip or
                move.fromArea == Card.PlayerJudge or
                (move.fromArea == Card.PlayerHand and Self and move.from == Self.id))
              web_table_visibility[id] = (source_known or data[tostring(id)] == true) and true or false
            end
            if move.toArea == Card.DiscardPile and #web_pending_discard < 200 then
              -- TablePile.qml keeps newly discarded cards visible during its
              -- 1500ms two-phase vanish timer, even after Processing is empty.
              -- Defer projection until moveCards has applied native footnotes.
              web_pending_discard[#web_pending_discard + 1] = id
            end
          else
            web_table_visibility[id] = nil
          end
        end
      end
    end
  end
end
local function in_native_table(id)
  local c = ClientInstance
  return c and (table.contains(c.processing_area or {}, id) or table.contains(c.discard_pile or {}, id))
end

local function table_card_ids_for_annotation(id, virtual)
  if type(id) ~= 'number' then return {} end
  if not virtual then return in_native_table(id) and {id} or {} end
  -- RoomModel.find() updates the *first* matching model, checking Processing
  -- before DiscardPile. Do the same when virtual identities are shared.
  local c = ClientInstance
  if not c then return {} end
  for _, physical_id in ipairs(c.processing_area or {}) do
    local card = Fk:getCardById(physical_id)
    if card and card.virt_id == id then return {physical_id} end
  end
  for _, physical_id in ipairs(c.discard_pile or {}) do
    local card = Fk:getCardById(physical_id)
    if card and card.virt_id == id then return {physical_id} end
  end
  return {}
end

local function project_table_card(id)
  local visible = web_table_visibility[id]
  if visible == nil and Self and type(Self.cardVisible) == 'function' then
    local ok, known = pcall(Self.cardVisible, Self, id)
    visible = ok and known == true
  end
  if not visible then return {known = false} end
  local result = project_card_by_id(id, nil)
  if not result then return {known = false} end
  result.known = true
  local note = web_table_notes[id]
  local virtual_name = web_table_virtual_names[id]
  if note then result.footnote = note end
  if virtual_name then result.virtName = virtual_name end
  return result
end

local function emit_web_piles()
  local client = ClientInstance
  if not client then return end
  local draw = client.draw_pile or {}
  local discard = client.discard_pile or {}
  local processing = client.processing_area or {}
  local active = {}
  for _, id in ipairs(discard) do active[id] = true end
  for _, id in ipairs(processing) do active[id] = true end
  for id in pairs(web_table_notes) do if not active[id] then web_table_notes[id] = nil end end
  for id in pairs(web_table_virtual_names) do if not active[id] then web_table_virtual_names[id] = nil end end
  for id in pairs(web_table_visibility) do if not active[id] then web_table_visibility[id] = nil end end
  local cards = {}
  for _, id in ipairs(processing) do cards[#cards + 1] = project_table_card(id) end
  J.ui('PilesUpdate', to_json({
    draw = #draw,
    discard = #discard,
    topDiscard = #discard > 0 and project_table_card(discard[#discard]) or nil,
    processing = cards,
  }))
end

local table_action_actor
local table_action_logs = {
  ['#UseCard'] = true, ['#UseCardToTargets'] = true, ['#UseCardToCard'] = true,
  ['#ResponsePlayCard'] = true, ['#InvokeSkill'] = true, ['#InvokeSkillTo'] = true,
}

local function alliance_prompt(h)
  if not h or h.skill_name ~= 'alliance&' then return end
  local count = #(h.pendings or {})
  local id = h.selected_targets and h.selected_targets[1]
  local target = id and ClientInstance:getPlayerById(id)
  local prefix = 'Hợp Tung · Đã chọn ' .. count .. '/3 · '
  if count == 0 then return prefix .. 'Chọn 1–3 lá có dấu Hợp' end
  if not target then return prefix .. 'Chọn người nhận' end
  local H = require 'packages.hegemony.util'
  local draw = H.compareKingdomWith(target, h.player, true) and count or 0
  return prefix .. 'Rút bù ' .. draw .. ' lá'
end

function FClient:notifyUI(command, data)
  if command == 'EnterRoom' then install_reconnect_skill_projection() end
  if notify_reconnect_skill_projection(command, data) then return end
  -- ClientBase:reconnect() has already consumed this complete room snapshot
  -- to rebuild the native/Lua state and then emits the same event for QML.
  -- React does not use that private snapshot (the individual EnterRoom,
  -- StartGame, ArrangeSeats, MoveCards and PropertyUpdate events are the web
  -- projection), so do not serialize and cross the whole object a second
  -- time. Do not serialize that private snapshot.
  if command == 'Reconnect' then
    J.ui(command, '{}')
    return
  end
  if command == 'ShowVirtualCard' then
    -- Native TablePile also shows short-lived virtual/revealed cards which
    -- never enter ClientInstance.processing_area. Project the visible Card
    -- fields and parsed footnote, omitting the raw Card object and its IDs.
    local projected = {}
    if type(data) ~= 'table' or type(data[1]) ~= 'table' then
      -- A malformed or oversized private payload must not become an empty
      -- gameplay reveal in the web reducer.
      J.ui(command, '{}')
      return
    end
    for i, card in ipairs(data[1]) do
      if i > 200 then break end
      local face = project_public_card(card, nil)
      if face then projected[#projected + 1] = face end
    end
    if #projected == 0 then J.ui(command, '{}'); return end
    local note = type(data) == 'table' and data[3] or nil
    if type(note) ~= 'string' or #note > WEB_TABLE_NOTE_MAX_BYTES or note == '' then note = nil end
    J.ui(command, to_json({cards = projected, footnote = note}))
    return
  end
  if command == 'SetCardFootnote' or command == 'SetCardVirtName' then
    -- Match the native RoomModel: notes apply only to a card already in the
    -- processing/discard models. Do not forward physical/virtual IDs to JS.
    if type(data) == 'table' then
      local ids = command == 'SetCardFootnote' and {data[1]} or data[1]
      local value = data[2]
      if type(ids) == 'table' and type(value) == 'string' and #value <= WEB_TABLE_NOTE_MAX_BYTES then
        for _, id in ipairs(ids) do
          for _, card_id in ipairs(table_card_ids_for_annotation(id, data[3] == true)) do
            if command == 'SetCardFootnote' then web_table_notes[card_id] = value
            else web_table_virtual_names[card_id] = value end
          end
        end
      end
    end
    emit_web_piles()
    return
  end
  -- MoveCards contains raw card IDs and visibility maps. The web projection
  -- gets hand counts/equipment from __host_recv instead, so preserve only the
  -- event boundary and never cross the private move graph.
  if command == 'MoveCards' then
    capture_table_visibility(data)
    J.ui(command, '{}')
    return
  end
  if command == 'PropertyUpdate' then
    data = project_property(data)
    if not data then return end
  elseif command == 'AskForUseActiveSkill' and type(data) == 'table' then
    -- The native request handler already holds extra_data, including CBOR
    -- decoded Player objects (e.g. Dũng Tiến's froms/tos). QML only reads
    -- skill/prompt/cancelable; never serialize Player graphs into the web UI.
    local selected = data[1] == '#heg__liaoye_active' and type(data[4]) == 'table' and data[4].targets
    if type(selected) == 'table' and #selected <= 16 then
      local ids = {}
      for i, id in ipairs(selected) do
        if math.type(id) ~= 'integer' then ids = nil; break end
        ids[i] = id
      end
      data = {data[1], data[2], data[3], ids}
    else
      data = {data[1], data[2], data[3]}
    end
  elseif command == 'SetPlayerMark' then
    if type(data) == 'table' and restricted_general_marks[data[2]] then
      local id, name, value = data[1], data[2], project_restricted_general_mark(data[3])
      if math.type(id) == 'integer' and value ~= nil then
        J.ui('PlayerRestrictedGeneralMark', to_json({id, name, value}))
      end
      return
    end
    data = project_public_mark(data, false)
    if not data then return end
  elseif command == 'SetBanner' then
    data = project_public_mark(data, true)
    if not data then return end
  elseif command == 'GameLog' then
    if type(data) ~= 'string' or #data > 10000 then return end
    if table_action_actor then
      -- Reuse the exact text rendered by the native visibility-aware log callback.
      J.ui('TableAction', to_json({table_action_actor, data}))
    end
  end
  if command == 'UpdateRequestUI' and type(data) == 'table' then
    -- RoomModel.qml keeps the native fallback prompt when a card request
    -- arrives without an explicit prompt. The browser reducer receives the
    -- scene delta instead of the QML callback, so project that fallback on
    -- every delta (including the first selection update) to avoid replacing
    -- it with an empty/raw request key.
    local current_handler = ClientInstance and ClientInstance.current_request_handler
    data._prompt = alliance_prompt(current_handler) or data._prompt
    local fallback_prompt = current_handler and current_handler._web_prompt_fallback
    if (data._prompt == nil or data._prompt == '') and type(fallback_prompt) == 'string' then
      data._prompt = fallback_prompt
    end
    for _, value in ipairs(data.CardItem or {}) do
      project_card_item(value)
      local h = ClientInstance and ClientInstance.current_request_handler
      local item = h and h.scene and h.scene:getAllItems('CardItem')[value.id]
      -- Deltas can omit enabled. Read the current native scene before explaining.
      local state = {id = value.id, enabled = item and item.enabled}
      annotate_card_reason(state)
      value.disabledReason = state.disabledReason
      value.prohibitReason = state.prohibitReason
      value.cardTip = state.cardTip
    end
    for _, entry in ipairs(data._new or {}) do
      if entry.type == 'CardItem' then
        project_card_item(entry.data)
        annotate_card_reason(entry.data)
      end
    end
  end
  local ok, s = pcall(to_json, data)
  if not ok then error("UI serialization failed for " .. tostring(command) .. ": " .. tostring(s), 0) end
  J.ui(command, s)
  if command == 'PropertyUpdate' and (data[2] == 'general' or data[2] == 'deputyGeneral') and data[3] ~= '' then
    emit_general_art(data[1], data[2], data[3])
  end
end

__host_client = setmetatable({ players = {} }, FClient)
__host_client._self = newPlayer(0, "", "")
fk.Client = FClient
fk.Player = FPlayer

-- -------------------------------------------------------- JS entrypoints --

local function report(err)
  local detail = debug.traceback(tostring(err), 2)
  J.log("error", detail)
  return detail
end

-- Refresh the browser's request scene from the native handler after a public
-- card movement. A MoveCards callback can happen while PlayCard or a card
-- response is still open; the native scene then owns the new hand, enabled
-- states and selected cards, but React would otherwise keep the old snapshot
-- until the next unrelated UI delta arrives.
local function emit_web_request_snapshot()
  local h = ClientInstance and ClientInstance.current_request_handler
  local scene = h and h.scene
  if not scene then return end
  local snapshot_prompt = alliance_prompt(h) or h.prompt
  if snapshot_prompt == nil or snapshot_prompt == '' then
    snapshot_prompt = h._web_prompt_fallback or ''
  end
  local snapshot = { _type = scene.scene_name, _prompt = snapshot_prompt, _new = {}, _replace = true }
  for _, kind in ipairs({'CardItem', 'Photo', 'Button', 'SkillButton', 'SpecialSkills', 'Interaction'}) do
    for _, item in pairs(scene:getAllItems(kind)) do
      local value = item:toData()
      if kind == 'CardItem' then
        project_card_item(value)
        annotate_card_reason(value)
      end
      table.insert(snapshot._new, {type = kind, data = value})
    end
  end
  local encoded, payload = pcall(to_json, snapshot)
  if not encoded then error(report(payload), 0) end
  J.ui('UpdateRequestUI', payload)
end

function __host_recv(command, hex, is_request)
  if command == 'YingshisViews' then
    assert(not is_request and ClientInstance and ClientInstance.card_wire_version == 1,
      'invalid YingshisViews transport')
    -- Only the display-only face schema crosses the Lua/React boundary.
    -- Invalid snapshots revoke any previously rendered faces.
    local valid, sanitized = pcall(function()
      local views = cbor.decode(hex2bin(hex))
      assert(type(views) == 'table')
      local result, seen = {}, {}
      for index, view in pairs(views) do
        assert(type(index) == 'number' and index % 1 == 0 and index >= 1 and index <= #views)
        assert(type(view) == 'table' and view.visible == true and
          type(view.player) == 'number' and view.player % 1 == 0 and not seen[view.player])
        local fields = 0
        for key in pairs(view) do
          assert(key == 'player' or key == 'visible' or key == 'cards')
          fields = fields + 1
        end
        assert(fields == 3 and type(view.cards) == 'table')
        seen[view.player] = true
        local cards = {}
        for i, face in pairs(view.cards) do
          assert(type(i) == 'number' and i % 1 == 0 and i >= 1 and i <= #view.cards)
          assert(type(face) == 'table' and type(face.name) == 'string' and
            #face.name > 0 and #face.name <= 120 and type(face.suit) == 'number' and
            face.suit % 1 == 0 and face.suit >= 0 and face.suit <= 5 and
            type(face.number) == 'number' and face.number % 1 == 0 and
            face.number >= 0 and face.number <= 13)
          local count = 0
          for key in pairs(face) do
            assert(key == 'name' or key == 'suit' or key == 'number')
            count = count + 1
          end
          assert(count == 3)
          cards[i] = {name = face.name, suit = face.suit, number = face.number}
        end
        for i = 1, #view.cards do assert(cards[i] ~= nil) end
        result[index] = {player = view.player, visible = true, cards = cards}
      end
      for i = 1, #views do assert(result[i] ~= nil) end
      return result
    end)
    J.ui('YingshisViews', to_json(valid and sanitized or {}))
    return
  end
  if command == 'CancelRequest' and ClientInstance then ClientInstance.card_wire_request = nil end
  local bytes = hex2bin(hex)
  local outer_action_actor = table_action_actor
  table_action_actor = nil
  if command == 'GameLog' and not is_request then
    local decoded, log = pcall(cbor.decode, bytes)
    if decoded and type(log) == 'table' then
      if log.cardWireVersion == 1 then log = log.payload end
      if type(log) == 'table' and table_action_logs[log.type] and math.type(log.from) == 'integer' then
        table_action_actor = log.from
      end
    end
  end
  local ok, err = xpcall(ClientCallback, report, nil, command, bytes, is_request)
  table_action_actor = outer_action_actor
  if not ok then error(tostring(err), 0) end
  -- The native RoomModel.qml derives these prompts from the first request
  -- field when the server sends nil/empty prompt. Preserve that behavior in
  -- the browser projection; otherwise the scene reaches React with an empty
  -- prompt and later deltas can expose the raw #AskFor* identifier.
  if is_request and (command == 'AskForUseActiveSkill' or command == 'AskForUseCard'
      or command == 'AskForResponseCard') then
    local decoded_ok, request_data = pcall(cbor.decode, hex2bin(hex))
    local handler = ClientInstance and ClientInstance.current_request_handler
    if decoded_ok and type(request_data) == 'table' and handler and
        (handler.prompt == nil or handler.prompt == '') then
      local prefix = command == 'AskForUseActiveSkill' and '#AskForUseActiveSkill'
        or (command == 'AskForUseCard' and '#AskForUseCard' or '#AskForResponseCard')
      local name = request_data[1]
      if type(name) == 'string' and name ~= '' then
        handler._web_prompt_fallback = prefix .. ':::' .. name
      end
    end
  end
  -- Lua tracks all hand sizes while MoveCards only forwards visibility data
  -- to QML. Publish counts for the board without forwarding any card IDs.
  if command == 'MoveCards' or command == 'Reconnect' or command == 'SetCardMark' or command == 'FilterCard' then
    for _, player in ipairs(ClientInstance.players) do
      if command == 'MoveCards' or command == 'Reconnect' then
        J.ui('PropertyUpdate', to_json({player.id, 'handcardNum', player:getHandcardNum()}))
      end
      local equipment = {}
      for _, id in ipairs(player:getCardIds('e')) do
        local projected = project_card_by_id(id, player)
        if projected then table.insert(equipment, projected) end
      end
      local delayed_tricks = {}
      for _, id in ipairs(player:getCardIds('j')) do
        local projected = project_card_by_id(id, player)
        if projected then table.insert(delayed_tricks, projected) end
      end
      J.ui('EquipmentUpdate', to_json({player.id, equipment, delayed_tricks}))
    end
    emit_web_piles()
    if command == 'MoveCards' and #web_pending_discard > 0 then
      local cards = {}
      for _, id in ipairs(web_pending_discard) do
        cards[#cards + 1] = project_table_card(id)
      end
      J.ui('TableCardsFlash', to_json({cards = cards}))
    end
    web_pending_discard = {}

    if Self and ClientInstance and table.contains(ClientInstance.players, Self) then
      local self_hand = {}
      for _, id in ipairs(Self:getCardIds('h')) do
        local proj = project_card_by_id(id, Self)
        if proj then
          proj.id = id
          table.insert(self_hand, proj)
        end
      end
      J.ui('SelfHand', to_json(self_hand))
    end
    if command == 'SetCardMark' then
      local h = ClientInstance and ClientInstance.current_request_handler
      if h and h.scene and h.skillButtonValidity and h.scene:getAllItems('SkillButton')['alliance&'] then
        if h.skill_name == 'alliance&' then
          -- Native deselection revalidates the other cards, targets and OK.
          local invalid = table.find(h.pendings or {}, function(id)
            return not Fk.skills['alliance&']:cardFilter(h.player, id, {}, {})
          end)
          if invalid then
            h:update('CardItem', invalid, 'click', { selected = false })
          else
            h:updateUnselectedCards()
          end
        elseif not h.skill_name and not h.selected_card then
          h.scene:update('SkillButton', 'alliance&', { enabled = not not h:skillButtonValidity('alliance&') })
        end
      end
    end
    -- Keep an already-open card request aligned with the same native state.
    -- This is what makes a discard followed by a draw, or a live card mark /
    -- FilterSkill update, visible immediately instead of waiting for another
    -- request delta.
    emit_web_request_snapshot()
  elseif command == 'SyncDrawPile' or command == 'ShuffleDrawPile' or command == 'ChangeCardArea' then
    -- These native callbacks can change both piles without a MoveCards.
    emit_web_piles()
  elseif command == 'PropertyUpdate' or command == 'AddSkill' or command == 'LoseSkill' then
    -- Dynamic weapon range (e.g. scaly_wings = lostHp) and FilterSkills
    -- (e.g. hs__hongyan) can change card faces without a MoveCards event.
    if ClientInstance then
      for _, player in ipairs(ClientInstance.players) do
        local equip_ids = player:getCardIds('e')
        if #equip_ids > 0 then
          local equipment = {}
          for _, id in ipairs(equip_ids) do
            local projected = project_card_by_id(id, player)
            if projected then table.insert(equipment, projected) end
          end
          local delayed_tricks = {}
          for _, id in ipairs(player:getCardIds('j')) do
            local projected = project_card_by_id(id, player)
            if projected then table.insert(delayed_tricks, projected) end
          end
          J.ui('EquipmentUpdate', to_json({player.id, equipment, delayed_tricks}))
        end
      end
      if (command == 'AddSkill' or command == 'LoseSkill') and Self and table.contains(ClientInstance.players, Self) then
        local self_hand = {}
        for _, id in ipairs(Self:getCardIds('h')) do
          local proj = project_card_by_id(id, Self)
          if proj then
            proj.id = id
            table.insert(self_hand, proj)
          end
        end
        J.ui('SelfHand', to_json(self_hand))
      end
    end
  end
  if command == 'MoveCards' or command == 'Reconnect' or command == 'SetPlayerPile' or
      command == 'ChangeSelf' or command == 'ShowCard' or command == 'FilterCard' or
      command == 'ChangeCardArea' or command == 'SetPlayerMark' or command == 'SetCardMark' or command == 'PropertyUpdate' or
      command == 'AddSkill' or command == 'LoseSkill' or command == 'AddStatusSkill' then
    emit_player_piles()
  end
  if (command == 'ChangeSelf' or command == 'Reconnect' or command == 'Observe') and ClientInstance then
    for _, player in ipairs(ClientInstance.players) do
      for name in pairs(restricted_general_marks) do
        local value = project_restricted_general_mark(player:getMark(name))
        J.ui('PlayerRestrictedGeneralMark', to_json({player.id, name, value or 0}))
      end
    end
  end
  -- Hegemony uses anjiang publicly and private marks for the actual pair.
  -- Read only Self's two marks, never enumerate another player's marks.
  if command == 'SetPlayerMark' or command == 'PropertyUpdate' or command == 'ChangeSelf' or command == 'Reconnect' then
    if Self and ClientInstance and table.contains(ClientInstance.players, Self) then
      local function own_general(property, mark)
        local name = Self[property]
        if name == 'anjiang' then name = Self:getMark(mark) end
        return type(name) == 'string' and name or ''
      end
      local main = own_general('general', '__heg_general')
      local deputy = own_general('deputyGeneral', '__heg_deputy')
      J.ui('SelfGenerals', to_json({Self.id, main, deputy,
        general_extension(main), general_extension(deputy)}))
    end
    if command ~= 'SetPlayerMark' and ClientInstance:getSettings('gameMode') == 'new_heg_mode' then
      local H = require 'packages.hegemony.util'
      for _, player in ipairs(ClientInstance.players) do
        local kingdom = ''
        if player == Self or player.role_shown then
          kingdom = H.getKingdom(player)
          if player.kingdom == 'wild' and (not kingdom or kingdom == '' or kingdom == 'hidden' or kingdom == 'unknown') then
            kingdom = 'wild'
          end
        end
        J.ui('VisibleKingdom', to_json({player.id, type(kingdom) == 'string' and kingdom or ''}))
      end
    end
  end
  -- Native QML already owns hand cards, photos and action buttons. Lua's
  -- handler constructor creates these before h.change is initialized, so
  -- its first delta contains updates without _new. Seed React from the
  -- actual Lua scene once per supported request; later deltas stay incremental.
  if is_request and (command == 'PlayCard' or command == 'AskForUseActiveSkill'
      or command == 'AskForUseCard' or command == 'AskForResponseCard') then
    emit_web_request_snapshot()
  end
end

-- Evaluate a Lua chunk and return its result as JSON. Used by the UI for
-- read-only queries such as general/card/skill data.
function __host_eval(code)
  local fn, err = load(code, "=ui", "t")
  if not fn then error(report(err), 0) end
  local ok, ret = xpcall(fn, report)
  if not ok then error(tostring(ret), 0) end
  local ok2, s = pcall(to_json, ret)
  if not ok2 then error(report(s), 0) end
  return s
end

-- Call a global function by name with JSON-encoded argument array.
function __host_call(name, args_json)
  local f = _G[name]
  if type(f) ~= "function" then error(report("no such Lua function: " .. tostring(name)), 0) end
  local args = json.decode(args_json)
  local ok, ret = xpcall(f, report, table.unpack(args, 1, #args))
  if not ok then error(tostring(ret), 0) end
  local ok2, s = pcall(to_json, ret)
  if not ok2 then error(report(s), 0) end
  return s
end

-- Browser UI actions use the same native Lua CBOR encoder as the Qt client.
-- Arguments arrive as JSON through __host_call; no Lua source is interpolated
-- from user inputs such as room names or passwords.
function __web_notify(command, data)
  if type(command) ~= 'string' or command == '' then
    error('invalid command')
  end
  -- Native lobby/room parsers require CBOR text for names, passwords and
  -- settings keys/values. Keep the upstream byte-string default for gameplay
  -- replies; scope this override to this synchronous notification only.
  local encoders = cbor.type_encoders
  local previous = encoders.string
  encoders.string = encoders.utf8string
  local ok, payload = pcall(cbor.encode, data)
  encoders.string = previous
  if not ok then error(payload) end
  __host_client:notifyServer(command, payload)
  return true
end

-- Older pinned freekill-core clients do not ship the global ReplyToServer
-- helper that newer client_util.lua provides. Keep the browser bridge
-- compatible with that API floor; a newer client_util.lua loaded below
-- replaces this fallback and retains its card-wire request translation.
if type(ReplyToServer) ~= 'function' then
  function ReplyToServer(data)
    assert(__host_client and type(__host_client.replyToServer) == 'function',
      'client reply transport is missing')
    __host_client:replyToServer('', cbor.encode(data))
  end
end

-- Browser replies use the exact same Lua path as QML replies.  In v1 this is
-- what translates a local card alias into the one-shot request token before
-- the bytes reach Request:_checkReply; sending directly through __host_client
-- would leak the local numeric alias and fail the server resolver.
local function valid_card_id(id)
  return math.type(id) == 'integer' and id ~= -1 and id >= -2147483648 and id <= 2147483647
end

function __web_reply(data)
  if type(data) ~= 'string' and type(data) ~= 'table' and not valid_card_id(data) then
    error('invalid reply value')
  end
  ReplyToServer(data)
  return true
end

-- The transport compares the wire representation independently before it
-- authorizes any reply. Preview the translated value without consuming the
-- request context; __web_reply then consumes it exactly once.
function __web_reply_hex(data)
  if type(data) ~= 'string' and type(data) ~= 'table' and not valid_card_id(data) then
    error('invalid reply value')
  end
  local wire = data
  if ClientInstance and ClientInstance.card_wire_version == 1 then
    wire = require('ltk.client.card_wire_requests').encodeReply(ClientInstance, data, false)
  end
  return bin2hex(cbor.encode(wire))
end

-- Query public card faces only for IDs which the bridge has already checked
-- against the request's visible_data. Hidden cards never cross to React.
function __web_visible_card(id)
  if not valid_card_id(id) then return nil end
  local projected = project_card_by_id(id, nil)
  if projected then return projected end
  return request_card_face(id)
end

-- Dispatch against the installed upstream Poxi rules (including expansion
-- methods); do not reimplement card_filter / feasible in JavaScript.
function __web_poxi_view(kind, data, extra, selected, candidates)
  local rule = type(kind) == 'string' and Fk.poxi_methods[kind]
  if not rule or type(data) ~= 'table' or type(extra) ~= 'table' or
     type(selected) ~= 'table' or type(candidates) ~= 'table' then
    error('invalid Poxi rule or arguments')
  end
  local allowed = {}
  for i, id in ipairs(candidates) do
    allowed[i] = rule.card_filter(id, selected, data, extra) and true or false
  end
  local prompt = rule.prompt
  if type(prompt) == 'function' then prompt = prompt(data, extra, selected) end
  return { allowed = allowed, feasible = rule.feasible(selected, data, extra) and true or false,
    prompt = type(prompt) == 'string' and prompt or '' }
end

-- Match ChooseCardsAndChoiceModel: count limits apply first; the first
-- regular choice always works, and only later choices use choiceFilter.
-- Same rule inputs as the pinned ArrangeCardsModel / ArrangeCardsBox.
function __web_choose_general_view(rule_name, selected, names, extra, count)
  local rule = Fk.choose_general_rule[rule_name]
  if not rule then error('unknown general selection rule') end
  local allowed = {}
  for i, name in ipairs(names) do
    allowed[i] = #selected < count and rule.card_filter(name, selected, names, extra) and true or false
  end
  return {allowed=allowed,feasible=#selected == count and rule.feasible(selected, names, extra) and true or false}
end

function __web_arrange_feasible(rows, original, limits, capacities, poxi)
  for i, row in ipairs(rows) do
    if #row < (limits[i] or 0) or #row > capacities[i] then return false end
  end
  if poxi ~= '' then
    local rule = Fk.poxi_methods[poxi]
    return rule and rule.feasible({}, rows, original) and true or false
  end
  return true
end
function __web_arrange_allowed(id, rows, original, pattern, poxi)
  if poxi ~= '' then
    local rule = Fk.poxi_methods[poxi]
    return rule and rule.card_filter(id, {id}, rows, original) and true or false
  end
  return pattern == '.' or Fk:getCardById(id):matchPattern(pattern)
end

function __web_cards_and_choice_view(filter, selected, choices, min, max, extra)
  local allowed = {}
  local enough = #selected >= min and #selected <= max
  for i, choice in ipairs(choices) do
    if not enough then
      allowed[i] = false
    elseif i == 1 or filter == '' then
      allowed[i] = true
    else
      local skel = Fk.skill_skels[filter]
      local fn = skel and skel.extra and skel.extra.choiceFilter
      allowed[i] = type(fn) == 'function' and fn(selected, choice, extra) and true or false
    end
  end
  return allowed
end

-- Use FreeKill's actual Hegemony rules, including wild/subkingdom handling.
-- Reject pairs which match nominally but have no enabled common kingdom.
function __web_general_kingdoms(main, deputy, enabled)
  if type(main) ~= 'string' or type(deputy) ~= 'string' or main == deputy or
     type(enabled) ~= 'table' or not Fk.generals[main] or not Fk.generals[deputy] then
    return {}
  end
  if not Fk:canMatchInHegemony(main, deputy, enabled) then return {} end
  return Fk:getKingdomInHegemony(main, deputy, enabled)
end

function __web_general_labels(generals)
  local labels = {}
  for i, name in ipairs(generals) do labels[i] = Fk:translate(name) end
  return labels
end

-- Read-only metadata from the same pinned registry that renders the general
-- selection screen. Called only for a general identity already visible to
-- the local user; it must never query a hidden opponent's real identity.
function __web_skill_audio_extension(name)
  if type(name) ~= 'string' or #name > 160 then return '' end
  local skill = Fk.skills[name]
  return skill and skill.package and skill.package.extensionName or ''
end

function __web_general_skill_names(name)
  if type(name) ~= 'string' or #name > 256 then return {} end
  local general = Fk.generals[name]
  if not general or general.total_hidden then return {} end
  local ok, skills = pcall(general.getSkillNameList, general)
  if not ok or type(skills) ~= 'table' then return {} end
  local result, seen = {}, {}
  for _, skill in ipairs(skills) do
    if type(skill) == 'string' and #skill <= 256 and not seen[skill] then
      result[#result + 1] = skill
      seen[skill] = true
    end
    if #result >= 48 then break end
  end
  return result
end

-- Return only bounded, public registry fields for identities already included
-- in this player's initial-general offer. Do not expose the companion list:
-- callers only need the predicate against this same offer, and returning
-- arbitrary related identities would reveal registry data outside the offer.
function __web_general_metadata(generals)
  if type(generals) ~= 'table' or #generals < 2 or #generals > 1024 then return {} end
  local seen = {}
  local entries = {}
  for _, name in ipairs(generals) do
    if type(name) ~= 'string' or #name == 0 or #name > 256 or name:find(',', 1, true) or seen[name] then return {} end
    local general = Fk.generals[name]
    if not general or general.hidden or general.total_hidden then return {} end
    seen[name] = true
    table.insert(entries, general)
  end
  local result = {}
  for _, general in ipairs(entries) do
    local companion = false
    for _, other in ipairs(entries) do
      if other ~= general then
        local ok, matched = pcall(general.isCompanionWith, general, other)
        if ok and matched then companion = true; break end
      end
    end
    table.insert(result, {
      name = general.name,
      label = Fk:translate(general.name),
      trueName = general.trueName,
      prefix = general.prefix and Fk:translate(general.prefix) or '',
      kingdom = general.kingdom,
      subkingdom = general.subkingdom or '',
      hp = general.hp,
      maxHp = general.maxHp,
      mainMaxHp = general.mainMaxHpAdjustedValue,
      deputyMaxHp = general.deputyMaxHpAdjustedValue,
      shield = general.shield,
      companionWithOffer = companion,
    })
  end
  return result
end

function __web_init_display_translations(extra)
  local vi = Fk.translations.vi_VN or {}
  local zh = Fk.translations.zh_CN or {}
  local en = Fk.translations.en_US or {}
  local by_chinese = {}
  for key, value in pairs(vi) do
    if zh[key] and key:sub(1, 1) ~= ':' then by_chinese[zh[key]] = value end
  end
  local labels = {}
  for key, value in pairs(zh) do
    labels[key] = vi[key] or by_chinese[value] or en[key] or value
    -- Variant names can share the base name, but their rule descriptions
    -- and prompts must remain specific to that variant.
    local base = key:match('__([^:]+)$')
    if base and not key:match('^[:#$~]') then
      labels[key] = vi[key] or extra[key] or extra[base] or vi[base] or labels[key]
    end
  end
  for key, value in pairs(vi) do labels[key] = value end
  for key, value in pairs(extra) do labels[key] = value end

  -- Keep the complete table in Lua so Translate()/game rules still see every
  -- upstream key, but do not serialize every installed expansion to React.
  -- The dependency-complete runtime has substantially more translations than
  -- the original three-package snapshot and would otherwise hit the bounded
  -- UI JSON node budget during boot.  The browser only needs names/descriptions
  -- belonging to visible generals and their declared skills, plus the small
  -- application-owned additions passed in by the host.
  Fk:loadTranslationTable(labels, 'vi_VN')
  local visible = {}
  local included = {}
  local visible_count = 0
  local visible_bytes = 0
  local function flush()
    if next(visible) ~= nil then J.ui('DisplayTranslations', to_json(visible)) end
    visible = {}
    visible_count = 0
    visible_bytes = 0
  end
  local function keep(key)
    if type(key) ~= 'string' or included[key] then return end
    local value = labels[key]
    if type(value) ~= 'string' then
      local ok, translated = pcall(Fk.translate, Fk, key)
      if ok and type(translated) == 'string' then value = translated end
    end
    if type(value) ~= 'string' or #value > 30000 then return end
    -- Flush before the generic serializer budget is reached. The reducer
    -- merges DisplayTranslations chunks, so a large dependency-complete
    -- runtime never drops a valid label merely because it came later in a
    -- Lua table iteration.
    if visible_count >= 1800 or visible_bytes + 2 * (#key + #value) > 180000 then flush() end
    included[key] = true
    visible[key] = value
    visible_count = visible_count + 1
    visible_bytes = visible_bytes + #key + #value
  end
  -- Keep EVERY registered card type from Fk.all_card_types (not a stale static
  -- subset) plus common card/mark keys before the overlay. This ensures all
  -- Hegemony packs (standard_cards, strategic_advantage, nine_variations,
  -- lord_cards, m_lord_cards) expose their exact upstream names, descriptions,
  -- card skills, and special skills to React.
  local card_keys = {}
  for name in pairs(Fk.all_card_types or {}) do
    if type(name) == 'string' then card_keys[#card_keys + 1] = name end
  end
  table.sort(card_keys)
  for _, name in ipairs(card_keys) do
    keep(name); keep(':' .. name); keep('#' .. name)
    local card = Fk.all_card_types[name]
    if card then
      if card.skill and type(card.skill.name) == 'string' then
        keep(card.skill.name); keep(':' .. card.skill.name); keep('#' .. card.skill.name)
      end
      if card.equip_skill and type(card.equip_skill.name) == 'string' then
        keep(card.equip_skill.name); keep(':' .. card.equip_skill.name); keep('#' .. card.equip_skill.name)
      end
      for _, special in ipairs(card.special_skills or {}) do
        if type(special) == 'string' then
          keep(special); keep(':' .. special); keep('#' .. special)
        end
      end
    end
  end
  for _, key in ipairs({'fire_slash', 'thunder_slash', 'zhuge_crossbow', 'rare_treasure',
      '@@alliance', '@@alliance-public', '@@alliance-inhand', '@@alliance-inhand-turn',
      'recast', 'prohibit', 'method_use', 'method_response_play', 'method_discard',
      'basic', 'trick', 'equip', 'delayed_trick', 'weapon', 'armor',
      'defensive_ride', 'offensive_ride', 'treasure'}) do
    keep(key); keep(':' .. key); keep('#' .. key)
  end
  for name, general in pairs(Fk.generals or {}) do
    if not general.hidden then keep(name) end
  end
  for key in pairs(extra) do keep(key) end
  for name, general in pairs(Fk.generals or {}) do
    if not general.hidden then
      keep(name); keep('#' .. name); keep('~' .. name); keep('illustrator:' .. name)
      local ok, skills = pcall(general.getSkillNameList, general)
      if ok and type(skills) == 'table' then
        for _, skill in ipairs(skills) do
          if type(skill) == 'string' then
            keep(skill); keep(':' .. skill); keep('#' .. skill)
            keep('$' .. skill .. '1'); keep('$' .. skill .. '2')
          end
        end
      end
    end
  end
  flush()
  return true
end

local function general_reply_data(main, deputy, kingdom, enabled)
  if type(kingdom) ~= 'string' or kingdom == '' or kingdom:find(',', 1, true) then
    error('invalid kingdom')
  end
  local kingdoms = __web_general_kingdoms(main, deputy, enabled)
  if not table.contains(kingdoms, kingdom) then error('invalid hegemony general pair') end
  return {main .. ',' .. deputy, 'kingdom,' .. kingdom}
end

-- Pure expected-wire calculation, then the separately authorized send.
-- The server splits BOTH array elements on commas after CBOR decoding.
function __web_general_reply_hex(main, deputy, kingdom, enabled)
  return bin2hex(cbor.encode(general_reply_data(main, deputy, kingdom, enabled)))
end

function __web_general_reply(main, deputy, kingdom, enabled)
  __host_client:replyToServer('', cbor.encode(general_reply_data(main, deputy, kingdom, enabled)))
  return true
end

function __web_room_feasible(mode, player_num, timeout)
  local m = Fk.game_modes[mode]
  if not m then return false end
  local settings = { playerNum = player_num, timeout = timeout, gameMode = mode,
    _game = {}, _mode = {} }
  return m:feasible(settings)
end

-- Enumerate installed native packages and apply the mode's own whitelist.
-- The ids are small package names used by Room.disabled_packs, not extension
-- directory names such as "hegemony".
function __web_room_packs(mode)
  if not Fk.game_modes[mode] then error('unknown game mode') end
  local locked = {}
  for _, name in ipairs(Fk.game_mode_disabled[mode] or {}) do locked[name] = true end
  local packs = { generals = {}, cards = {} }
  for _, name in ipairs(Fk.package_names) do
    local pkg = Fk.packages[name]
    local kind = pkg.type == Package.GeneralPack and 'generals' or
      (pkg.type == Package.CardPack and 'cards' or nil)
    if kind and not locked[name] then
      local count = 0
      if kind == 'generals' then
        for _, general in ipairs(pkg.generals) do
          if not general.hidden and not general.total_hidden then count = count + 1 end
        end
      else
        for _, card in ipairs(pkg.cards) do
          if not card.is_derived then count = count + 1 end
        end
      end
      if count > 0 then
        table.insert(packs[kind], {id = name, label = Fk:translate(name), count = count})
      end
    end
  end
  return packs
end

-- Enumerate the visible general identities which the native room can use.
-- This is consumed only by the browser's explicit QA-room setup; normal lobby
-- rendering continues to show package labels, not internal general IDs.
function __web_room_generals(mode, disabled)
  if type(disabled) ~= 'table' then error('invalid disabled packs') end
  local available = __web_room_packs(mode)
  local known, chosen = {}, {}
  for _, pkg in ipairs(available.generals) do known[pkg.id] = true end
  for _, name in ipairs(disabled) do
    if type(name) ~= 'string' or not known[name] or chosen[name] then
      error('invalid or duplicate disabled package')
    end
    chosen[name] = true
  end
  local result = {}
  for _, packageName in ipairs(Fk.package_names) do
    local pkg = Fk.packages[packageName]
    if pkg and pkg.generals and known[packageName] and not chosen[packageName] then
      for _, general in ipairs(pkg.generals) do
        if not general.hidden and not general.total_hidden and type(general.name) == 'string' then
          result[#result + 1] = {id = general.name, trueName = general.trueName,
            kingdom = general.kingdom, subkingdom = general.subkingdom,
            package = packageName, label = Fk:translate(general.name)}
        end
      end
    end
  end
  return result
end

-- Count generals like Room:makeGeneralPile and cards through the actual mode's
-- buildDrawPile. Hegemony removes some converted cards after getAllCardIds;
-- simply summing package sizes overstates the playable deck.
function __web_room_pool_summary(mode, disabled, disabled_generals)
  if type(disabled) ~= 'table' then error('invalid disabled packs') end
  if disabled_generals == nil then disabled_generals = {} end
  if type(disabled_generals) ~= 'table' then error('invalid disabled generals') end
  local available = __web_room_packs(mode)
  local known, chosen = {}, {}
  for _, kind in ipairs({'generals', 'cards'}) do
    for _, pkg in ipairs(available[kind]) do known[pkg.id] = true end
  end
  for _, name in ipairs(disabled) do
    if type(name) ~= 'string' or not known[name] or chosen[name] then
      error('invalid or duplicate disabled package')
    end
    chosen[name] = true
  end
  local allGenerals = __web_room_generals(mode, {})
  local generalKnown, generalChosen = {}, {}
  for _, general in ipairs(allGenerals) do generalKnown[general.id] = true end
  for _, name in ipairs(disabled_generals) do
    if type(name) ~= 'string' or not generalKnown[name] or generalChosen[name] then
      error('invalid or duplicate disabled general')
    end
    generalChosen[name] = true
  end
  local distinct, generalCount = {}, 0
  for _, pkg in ipairs(available.generals) do
    if not chosen[pkg.id] then
      for _, general in ipairs(Fk.packages[pkg.id].generals) do
        if not general.hidden and not general.total_hidden and not generalChosen[general.name] and
            not distinct[general.trueName] then
          distinct[general.trueName] = true
          generalCount = generalCount + 1
        end
      end
    end
  end
  -- Scoped stand-in for server Room:initialize, which adds mode-locked packs.
  -- Restore RoomInstance even if the upstream mode rejects the configuration.
  -- This synchronous calculation does not mutate the active ClientInstance.
  local disabledPacks = {}
  table.insertTableIfNeed(disabledPacks, Fk.game_mode_disabled[mode] or {})
  table.insertTableIfNeed(disabledPacks, disabled)
  local oldRoom = RoomInstance
  RoomInstance = {disabled_packs = disabledPacks, filtered_cards = {}, printed_cards = {}}
  local ok, cardsOrError = pcall(function()
    local draw = Fk.game_modes[mode]:buildDrawPile()
    return #draw
  end)
  RoomInstance = oldRoom
  if not ok then error(cardsOrError) end
  return {generals = generalCount, cards = cardsOrError}
end
`;
