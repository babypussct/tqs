-- SPDX-License-Identifier: GPL-3.0-or-later
-- The engine owns memory across moves. Never inspect another hand, uncertain
-- cards, draw order or filtered identities when estimating an unseen pool.
local K = {}

-- A completed public Slash that actually hurt its announced target is
-- weak evidence, never proof of a missing Jink. Attacks on other seats
-- and private responses are not inspected. Fresh cards dilute the signal.
local function recentHit(ai, p)
  local logic = ai.room.logic
  local history = logic and logic.event_recorder
  local uses = history and GameEvent and history[GameEvent.UseCard]
  if type(uses) ~= "table" then return 0 end
  for i = #uses, math.max(1, #uses - 3), -1 do
    local event = uses[i]
    local data = event.status == "dead" and event.data
    if data and data.from == ai.player and not data.noIndicate and not data.toCard and
        data.card and data.card.trueName == "slash" and type(data.tos) == "table" and
        table.contains(data.tos, p) then
      if not data.damageDealt or (data.damageDealt[p] or 0) <= 0 then return 0 end
      return 0.2 / ((#uses - i + 1) * math.max(1, p:getHandcardNum()))
    end
  end
  return 0
end

function K.snapshot(ai)
  local me, room = ai.player, ai.room
  local tracker = me.card_tracker
  if not tracker or tracker.player ~= me or not tracker.getPlayerKnownCards or
      not room._hegCardCounts or not room._hegCardIds or not ai:isHegemonyAI() then return end
  if ai.mem and ai.mem.publicPool and ai.mem.publicPool.owner == me and
      ai.mem.publicPool.discard == tracker.discard_pile and ai.mem.publicPool.handSize == me:getHandcardNum() and
      ai.mem.publicPool.catalogue == room._hegCardCounts and
      ai.mem.publicPool.members == room._hegCardIds and
      ai.mem.publicPool.tracker == tracker and ai.mem.publicPool.room == room then return ai.mem.publicPool end
  local pool = { size = 0, discard = tracker.discard_pile, handSize = me:getHandcardNum(), counts = table.simpleClone(room._hegCardCounts), hands = {},
    owner = me, catalogue = room._hegCardCounts, members = room._hegCardIds, tracker = tracker, room = room }
  local seen = {}
  local function account(ids, hand)
    for _, id in ipairs(ids or {}) do
      if not seen[id] and Fk.cards[id] then
        seen[id] = true
        local name = Fk.cards[id].trueName
        if pool.counts[name] and room._hegCardIds[id] then
          pool.counts[name] = math.max(0, pool.counts[name] - 1)
        end
        if hand then
          hand[name] = (hand[name] or 0) + 1
          local suit = Fk.cards[id].suit
          if suit == Card.Heart then hand.hearts = (hand.hearts or 0) + 1 end
          if suit == Card.Spade then hand.spades = (hand.spades or 0) + 1 end
          local color = Fk.cards[id].color
          if color == Card.Red then hand.red = (hand.red or 0) + 1 end
          if color == Card.Black then hand.black = (hand.black or 0) + 1 end
          hand.unknown = hand.unknown - 1
        end
      end
    end
  end
  local function definite(observation)
    return observation and observation.known_cards or {}
  end
  account(me:getCardIds("hej"))
  for _, p in ipairs(room.alive_players) do
    if p ~= me then
      local hand = {unknown = p:getHandcardNum()}
      local known = definite(tracker:getPlayerKnownCards(p, Player.Hand))
      if #known <= hand.unknown then account(known, hand) end
      pool.hands[p] = hand
      account(definite(tracker:getPlayerKnownCards(p, Player.Equip)))
      account(definite(tracker:getPlayerKnownCards(p, Player.Judge)))
    end
  end
  account(definite(tracker.discard_pile))
  account(definite(tracker.processing_area))
  account(definite(tracker.void))
  for _, n in pairs(pool.counts) do pool.size = pool.size + n end
  if ai.mem then ai.mem.publicPool = pool end
  return pool
end

-- Probability of at least one physical copy under sampling without replacement.
function K.chance(pool, name, n)
  if not pool or pool.size <= 0 or n <= 0 then return 0 end
  local count, miss = pool.counts[name] or 0, 1
  for i = 0, math.min(n, pool.size) - 1 do
    miss = miss * math.max(0, 1 - count / (pool.size - i))
    if miss == 0 then break end
  end
  return 1 - miss
end

function K.estimate(ai, p, name, prior)
  local pool = K.snapshot(ai)
  local hand = pool and pool.hands[p]
  if not hand then return prior end
  if hand[name] then return 1 end
  if pool.size == 0 then return prior end
  -- Leave room for conversion skills and strategic refusal.
  local estimate = 0.35 * prior + 0.65 * K.chance(pool, name, hand.unknown)
  return estimate * (name == "jink" and (1 - recentHit(ai, p)) or 1)
end

-- Estimate only. The newly drawn card is unknown even when all previous
-- cards were shown. Never consult draw order or filtered private identities.
function K.sameColorAfterDraw(ai, p)
  local pool = K.snapshot(ai)
  local hand = pool and pool.hands[p]
  if hand and hand.red and hand.black then return 0 end
  local n = p:getHandcardNum()
  if hand and (hand.red or hand.black) then n = hand.unknown + 1 end
  return 0.5 ^ n
end

return K
