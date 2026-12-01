-- Exercise the shipped reveal, property change, per-recipient dispatch and
-- snapshot methods with synthetic identities and physical socket fixtures.
local root = assert(arg[1])
local function read(relative)
  local file = assert(io.open(root .. "/" .. relative, "rb"))
  local data = file:read("a")
  file:close()
  return data
end
local function definition(source, signature)
  local first = assert(source:find(signature, 1, true), signature)
  local last = assert(source:find("\nend\n", first, true), signature)
  return source:sub(first, last + 4)
end

local roomSource = read("freekill-core/lua/server/roombase.lua")
local heroSource = read("freekill-core/ltk/server/events/misc.lua")
local playerSource = read("freekill-core/ltk/server/serverplayer.lua")
local ruleSource = read("hegemony/pkg/gamemodes/skills/hegemony_rule.lua")
local emptyMarkCbor = "fixture:empty-marks"
local function encode(value)
  if type(value) == "table" and next(value) == nil then return emptyMarkCbor end
  return value
end
local function decode(value)
  if value == emptyMarkCbor then return {} end
  return value
end
local projection = assert(load(read("freekill-core/lua/server/card_wire_projection.lua"),
  "projection", "t", setmetatable({cbor = {encode = encode, decode = decode}}, {__index = _G})))()
local empty = function() return {} end
local function contains(list, wanted)
  for _, value in ipairs(list) do if value == wanted then return true end end
  return false
end
local generals = {
  anjiang = {gender = 4, kingdom = "unknown", getSkillNameList = empty},
  fixture_main = {gender = 1, kingdom = "wei", getSkillNameList = empty},
  fixture_deputy = {gender = 2, kingdom = "wei", getSkillNameList = empty},
}
Fk = {generals = generals}

-- Evaluate the original skill predicates with client-visible state, including
-- the actual client PropertyUpdate handler and reconnect snapshot values.
local playerMethods, clientMethods, H = {}, {}, {}
local ai = setmetatable({}, {__index = function() return function(spec) return spec end end})
local effects
local skillEnv = setmetatable({
  fk = {CreateSkill = function(spec)
    spec.addEffect = function(_, kind, effect) effects[kind] = effect end
    spec.addAI = empty
    return spec
  end, TargetSpecified = "TargetSpecified", TurnEnd = "TurnEnd", BeforeCardsMove = "BeforeCardsMove"},
  Fk = {Ltk = {AI = ai}, loadTranslationTable = empty,
    cloneCard = function(_, name) return {trueName = name} end},
  Player = playerMethods, ClientBase = clientMethods,
  General = {Male = 1, Female = 2, Bigender = 3, Agender = 4},
  Skill = {Limited = "limited"}, Util = {FalseFunc = function() return false end},
  HegUtil = H, table = setmetatable({contains = contains}, {__index = table}),
  require = function(name) assert(name == "packages.hegemony.util"); return H end,
}, {__index = _G})
local playerMethodsSource = read("freekill-core/ltk/core/player.lua")
for _, method in ipairs({"isMale", "isFemale", "isWounded", "compareGenderWith"}) do
  assert(load(definition(playerMethodsSource, "function Player:" .. method .. "("), method, "t", skillEnv))()
end
local clientSource = read("freekill-core/lua/client/clientbase.lua")
local clientOverride = setmetatable({}, {__index = clientMethods})
skillEnv.Client = clientOverride
for _, method in ipairs({"setPlayerProperty", "propertyUpdate"}) do
  assert(load(definition(clientSource, "function ClientBase:" .. method .. "("), method, "t", skillEnv))()
end
assert(load(definition(read("freekill-core/ltk/client/client.lua"), "function Client:setPlayerProperty("),
  "clientOverride", "t", skillEnv))()
local hegUtilSource = read("hegemony/util.lua")
for _, method in ipairs({"getKingdom", "compareKingdomWith"}) do
  assert(load(definition(hegUtilSource, "function HegUtil." .. method .. "("), method, "t", skillEnv))()
end
local function loadEffect(path, kind)
  effects = {}
  assert(load(read(path), path, "t", skillEnv))()
  return assert(effects[kind], path)
end
local jieyin = loadEffect("freekill-core/standard/pkg/skills/jieyin.lua", "active")
local lijian = loadEffect("hegemony/pkg/standard/skills/lijian.lua", "active")
local doubleSwords = loadEffect("freekill-core/standard_cards/pkg/skills/double_swords.lua", "TargetSpecified")
local shunfu = loadEffect("hegemony/pkg/jin_zqdl/skills/shunfu.lua", "active")
local overbearing = loadEffect("hegemony/pkg/nine_variations/skills/overbearing.lua", "cardskill")
local allianceFeast = loadEffect("hegemony/pkg/strategic_advantage/skills/alliance_feast.lua", "cardskill")
local imperialOrder = loadEffect("hegemony/pkg/strategic_advantage/skills/imperial_order.lua", "cardskill")
local partWays = loadEffect("hegemony/pkg/nine_variations/skills/part_ways.lua", "cardskill")
local function clientPlayer(properties)
  local player = setmetatable({hp = 2, maxHp = 3, gender = 4, kingdom = "unknown",
    getTableMark = empty, hasSkill = function() return true end,
    canUseTo = function(_, card, target) return card.trueName == "duel" and target ~= nil end,
  }, {__index = playerMethods})
  for key, value in pairs(properties or {}) do player[key] = value end
  return player
end
local function canJieyinTarget(gender, hp, maxHp)
  local target = clientPlayer({gender = gender, hp = hp, maxHp = maxHp})
  return jieyin.target_filter(jieyin, {}, target, {})
end
local function assertFilters(target, gender, kingdom, role)
  assert(target.gender == gender and target.kingdom == kingdom, "client identity state differs")
  if role then assert(target.role == role, "public wild role differs") end
  local same = clientPlayer({gender = 1, kingdom = kingdom == "unknown" and "wei" or kingdom, role = role})
  local different = clientPlayer({gender = 2, kingdom = "shu"})
  local male = gender == 1 or gender == 3
  local known = kingdom ~= "unknown"
  assert(not not jieyin.target_filter(jieyin, different, target, {}) == male, "Kết Nhân")
  assert(not not lijian.target_filter(lijian, different, target, {}) == male, "Ly Gián first target")
  assert(not not lijian.target_filter(lijian, different, target, {same}) == male, "Ly Gián second target")
  assert(not lijian.target_filter(lijian, target, target, {}), "Ly Gián self target")
  assert(not lijian.target_filter(lijian, different, target, {same, different}), "Ly Gián third target")
  assert(not not doubleSwords.can_trigger(doubleSwords, nil, different, different,
    {card = {trueName = "slash"}, to = target}) == male, "Song kiếm female attacker")
  assert(not not doubleSwords.can_trigger(doubleSwords, nil, same, same,
    {card = {trueName = "slash"}, to = target}) == (gender == 2 or gender == 3), "Song kiếm male attacker")
  assert(not not shunfu.target_filter(shunfu, different, target, {}) == (not known), "Shunfu")
  assert(overbearing.mod_target_filter(overbearing, different, target, {}) == known, "Overbearing")
  assert(imperialOrder.mod_target_filter(imperialOrder, different, target, {}) == (not known), "Imperial Order")
  assert(partWays.mod_target_filter(partWays, same, target, {}) == known, "Part Ways same faction")
  assert(allianceFeast.mod_target_filter(allianceFeast, different, target, {}) == known, "Alliance Feast other faction")
  assert(not allianceFeast.mod_target_filter(allianceFeast, same, target, {}), "Alliance Feast same faction")
end

local function reproduce(version, firstDeputy, mainGender, deputyGender)
  generals.fixture_main.gender = mainGender
  generals.fixture_deputy.gender = deputyGender
  local room = {card_wire_version = version}
  local owner, opponent = {id = 1}, {id = 2}
  local watcher, ownerSocket, opponentSocket = {}, {}, {}
  local packets = { [watcher] = {}, [ownerSocket] = {}, [opponentSocket] = {} }
  local batch = {reference = empty, project = empty, rekey = empty, standing = empty,
    currentReference = empty, commit = empty, abort = empty, resetAudience = empty}
  for socket, queue in pairs(packets) do
    socket.getState = function() return "online" end
    socket.doNotify = function(_, command, payload)
      queue[#queue + 1] = {command = command, payload = payload}
    end
  end
  local env = setmetatable({
    ServerRoomBase = room, ServerPlayer = owner, MiscEventWrappers = room, Room = room,
    Skill = {MainPlace = "main", DeputyPlace = "deputy"},
    fk = { Player_Robot = "robot", GeneralShown = "shown" },
    General = {Agender = 4}, cbor = {encode = encode, decode = decode},
    PropertyChangeData = {new = function(_, data) data.results = {}; return data end},
    Util = {DummyTable = {}}, resetPlayerHp = empty,
    require = function(name)
      assert(name == "packages.hegemony.util")
      return {wildKingdoms = {"heg_qin", "heg_chu"}}
    end,
    table = setmetatable({
      contains = contains, filter = empty, every = function() return false end,
      map = empty, insertTableIfNeed = empty,
    }, {__index = table}),
  }, {__index = _G})
  local change = {}
  env.ChangeProperty = change
  function change:create(data)
    return {exec = function() change.main({room = room, data = data}) end}
  end
  for _, method in ipairs({"broadcastProperty", "setPlayerProperty", "notifyPrivatePhysical", "publicHegemonyRole", "notifyProperty", "serialize"}) do
    assert(load(definition(roomSource, "function ServerRoomBase:" .. method .. "("), method, "t", env))()
  end
  assert(load(definition(heroSource, "function MiscEventWrappers:changeHero("), "changeHero", "t", env))()
  assert(load(definition(heroSource, "function ChangeProperty:main("), "changeProperty", "t", env))()
  assert(load(definition(playerSource, "function ServerPlayer:revealGeneral("), "revealGeneral", "t", env))()
  assert(load(definition(playerSource, "function ServerPlayer:hideGeneral("), "hideGeneral", "t", env))()
  local roomMethodsSource = read("freekill-core/ltk/server/room.lua")
  for _, method in ipairs({"setPlayerGeneral", "setDeputyGeneral"}) do
    assert(load(definition(roomMethodsSource, "function Room:" .. method .. "("), method, "t", env))()
  end
  local setPrivateRole = assert(load(definition(ruleSource, "local setPrivateRole = function") ..
    "\nreturn setPrivateRole", "setPrivateRole", "t", env))()

  local function record(player)
    return {
      properties = {general = player.general, deputyGeneral = player.deputyGeneral,
        role_shown = player.role_shown, role = player.role, kingdom = player.kingdom, gender = player.gender},
      player_cards = {}, special_cards = {}, mark = emptyMarkCbor,
    }
  end
  room.class = {super = {serialize = function()
    return {players = {record(owner), record(opponent)},
      card_manager = {draw_pile = {}, discard_pile = {}, processing_area = {}, void = {}}}
  end}}
  room.players, room.alive_players = {owner, opponent}, {owner, opponent}
  room.getSettings = function() return "new_heg_mode" end
  room.isGameMode = function() return false end
  room.getPlayerById = function(_, id) return room.players[id] end
  room.getOtherPlayers = empty
  room.handleAddLoseSkills = empty
  room.setPlayerMark = empty
  room.cardWireAudience = function(_, peer) return peer end
  room.beginCardWireBatch = function() return batch end
  room.projectCardWire = projection.project
  local function deliver(seat, socket, command, payload)
    if version == 1 then payload = projection.project(room, seat, socket, command, payload, batch) end
    socket:doNotify(command, payload)
  end
  owner._splayer, opponent._splayer = ownerSocket, opponentSocket
  function owner:doNotify(command, payload)
    deliver(self, ownerSocket, command, payload)
    deliver(self, watcher, command, payload)
  end
  function opponent:doNotify(command, payload)
    deliver(self, opponentSocket, command, payload)
  end
  local function snapshot(seat, peer, observe)
    local data = room:serialize(seat, observe)
    if version == 1 then
      data = projection.project(room, seat, peer, observe and "Observe" or "Reconnect", data, batch).payload
    end
    return data.players[owner.id].properties
  end
  local function assertPublicPair(first, firstName, second)
    local opponentSnapshot = snapshot(opponent, opponentSocket, false)
    local observerSnapshot = snapshot(owner, watcher, true)
    for _, properties in ipairs({opponentSnapshot, observerSnapshot}) do
      assert(properties[first] == firstName, "public slot missing in snapshot")
      assert(properties[second] == "anjiang", "opposite concealed slot leaked in snapshot")
      assert(properties.role == "hidden", "faction role leaked in snapshot")
    end
  end
  room.logic = {trigger = function() end}
  room.sendLog = function(_, payload)
    for _, seat in ipairs(room.players) do seat:doNotify("GameLog", payload) end
  end
  owner.general, owner.deputyGeneral, owner.role_shown = "anjiang", "anjiang", false
  owner.gender, owner.kingdom = 4, "unknown"
  owner.loseFakeSkill = empty
  owner.room = room
  owner.getMark = function(_, key)
    return ({__heg_general = "fixture_main", __heg_deputy = "fixture_deputy", __heg_kingdom = "wei"})[key] or 0
  end

  local first = firstDeputy and "deputyGeneral" or "general"
  local second = firstDeputy and "general" or "deputyGeneral"
  local firstName = firstDeputy and "fixture_deputy" or "fixture_main"
  local secondName = firstDeputy and "fixture_main" or "fixture_deputy"
  local function lastProperty(peer, key)
    for i = #packets[peer], 1, -1 do
      local packet = packets[peer][i]
      if packet.command == "PropertyUpdate" and packet.payload[2] == key then
        return packet.payload[3]
      end
    end
  end
  local function packetPlayer(peer)
    local target = clientPlayer()
    local client = setmetatable({getPlayerById = function(_, id) if id == owner.id then return target end end,
      notifyUI = empty}, {__index = clientOverride})
    for _, packet in ipairs(packets[peer]) do
      if packet.command == "PropertyUpdate" then client:propertyUpdate(packet.payload) end
    end
    return target
  end
  local function checkPublicFilters(gender, kingdom, role)
    for _, peer in ipairs({opponentSocket, watcher}) do
      assertFilters(packetPlayer(peer), gender, kingdom, role)
    end
    assertFilters(clientPlayer(snapshot(opponent, opponentSocket, false)), gender, kingdom, role)
    assertFilters(clientPlayer(snapshot(owner, watcher, true)), gender, kingdom, role)
  end
  local function sawRevealLog(peer)
    for _, packet in ipairs(packets[peer]) do
      local data = packet.payload.payload or packet.payload
      if packet.command == "GameLog" and data.type == "#RevealGeneral" and data.arg2 == firstName then return true end
    end
    return false
  end
  -- A reconnect while initial selection still holds the real choices must
  -- receive neither identity. The following reveal begins from anjiang.
  owner[first], owner[second], owner.role = firstName, secondName, "wei"
  assertPublicPair(first, "anjiang", second)
  room:notifyProperty(owner, owner, first)
  room:notifyProperty(opponent, owner, first)
  assert(lastProperty(ownerSocket, first) == firstName)
  assert(lastProperty(opponentSocket, first) == "anjiang")
  assert(lastProperty(watcher, first) == nil)
  owner[first], owner[second] = "anjiang", "anjiang"

  owner:revealGeneral(firstDeputy, true)
  assert(owner[first] == firstName and owner.role_shown == false)
  assert(lastProperty(ownerSocket, first) == firstName)
  assert(lastProperty(opponentSocket, first) == firstName)
  assert(lastProperty(watcher, first) == firstName)
  assert(lastProperty(opponentSocket, second) == nil and lastProperty(watcher, second) == nil)
  assert(sawRevealLog(opponentSocket) and sawRevealLog(watcher))
  assertPublicPair(first, firstName, second)
  assert(lastProperty(opponentSocket, "gender") == 4)
  assert(snapshot(opponent, opponentSocket, false).gender == 4)
  assert(snapshot(owner, watcher, true).gender == 4)
  checkPublicFilters(4, "unknown")

  setPrivateRole(room, owner, "wei")
  for _, peer in ipairs({ownerSocket, opponentSocket, watcher}) do
    assert(lastProperty(peer, "kingdom") == "wei", "published faction missing after first reveal")
    local gender = lastProperty(peer, "gender")
    assert(gender == generals[firstName].gender, "published gender missing after first reveal")
    assert(canJieyinTarget(gender, 2, 3) == (gender == 1), "Kết Nhân must select only a wounded male")
    assert(not canJieyinTarget(gender, 3, 3), "Kết Nhân must reject a full-health target")
  end
  assert(snapshot(opponent, opponentSocket, false).gender == generals[firstName].gender)
  assert(snapshot(owner, watcher, true).gender == generals[firstName].gender)
  checkPublicFilters(generals[firstName].gender, "wei")
  assert(not canJieyinTarget(4, 2, 3), "Kết Nhân must reject an unrevealed target")
  owner:revealGeneral(not firstDeputy, true)
  for _, peer in ipairs({opponentSocket, watcher}) do
    assert(lastProperty(peer, first) == firstName)
    assert(lastProperty(peer, second) == secondName)
    assert(lastProperty(peer, "gender") == generals.fixture_main.gender)
    assert(canJieyinTarget(lastProperty(peer, "gender"), 2, 3) == (mainGender == 1))
  end

  checkPublicFilters(generals.fixture_main.gender, "wei")

  -- Hiding the main reveals the deputy's gender; hiding both makes gender
  -- agender while the already established faction stays public by upstream law.
  owner:hideGeneral(false)
  checkPublicFilters(generals.fixture_deputy.gender, "wei")
  owner:hideGeneral(true)
  checkPublicFilters(4, "wei")
  for _, peer in ipairs({opponentSocket, watcher}) do
    assert(lastProperty(peer, "general") == "anjiang" and lastProperty(peer, "deputyGeneral") == "anjiang")
  end
  owner:revealGeneral(true, true)
  checkPublicFilters(generals.fixture_deputy.gender, "wei")
  owner:revealGeneral(false, true)
  checkPublicFilters(generals.fixture_main.gender, "wei")

  room:setPlayerProperty(owner, "role_shown", false)
  room:setPlayerProperty(owner, first, "anjiang")
  assert(lastProperty(opponentSocket, first) == "anjiang")
  assert(lastProperty(watcher, first) == "anjiang")
  assertPublicPair(second, secondName, first)
  -- Assigning a previously revealed name later without the reveal action
  -- must never reuse that slot's old publication authorization.
  room:setPlayerProperty(owner, first, firstName)
  assert(lastProperty(opponentSocket, first) == "anjiang")
  assertPublicPair(second, secondName, first)
  owner.role = "heg_qin"
  room:broadcastProperty(owner, "role")
  assert(lastProperty(opponentSocket, "role") == "hidden")
  assert(snapshot(opponent, opponentSocket, false).role == "hidden")
  room:setPlayerProperty(owner, "role_shown", true)
  room:setPlayerProperty(owner, "role", "heg_qin")
  room:setPlayerProperty(owner, "kingdom", "wild")
  assert(lastProperty(opponentSocket, "role") == "heg_qin")
  assert(lastProperty(watcher, "role") == "heg_qin")
  assert(snapshot(opponent, opponentSocket, false).role == "heg_qin")
  assert(snapshot(owner, watcher, true).role == "heg_qin")
  checkPublicFilters(generals.fixture_main.gender, "wild", "heg_qin")
  print(("PASS wire=%s first=%s owner/opponent/observer/reconnect; concealed pair, second reveal, rehide; gender=%d/%d; eight predicates"):
    format(version or "legacy", first, mainGender, deputyGender))

end
for _, version in ipairs({1, false}) do
  for _, genders in ipairs({{1, 2}, {2, 1}, {1, 1}, {2, 2}}) do
    reproduce(version or nil, false, genders[1], genders[2])
    reproduce(version or nil, true, genders[1], genders[2])
  end
end
