-- Run the pinned skill's actual trigger callback with synthetic effect types.
local callback
local skill = {
  addEffect = function(_, event, spec)
    if event == "PreCardEffect" then callback = spec.can_trigger end
  end,
  addAcquireEffect = function() end, addLoseEffect = function() end,
}
fk = {CreateSkill = function() return skill end, PreCardEffect = "PreCardEffect"}
Fk = {loadTranslationTable = function() end}
Skill = {}
package.loaded["packages.hegemony.util"] = {
  compareKingdomWith = function(to, player) return to.kingdom == player.kingdom end,
  allGeneralsRevealed = function(to) return to.shown end,
}
dofile(assert(arg[1]))
local actor = {hasSkill = function() return true end, kingdom = "wei"}
actor.room = {getCurrent = function() return actor end}
local function applies(to)
  return callback(nil, nil, actor, actor, {from = actor, to = to, toCard = not to and {} or nil})
end
assert(not applies(nil))
assert(not applies({kingdom = "wei"}))
assert(not applies({kingdom = "shu", shown = true}))
assert(applies({kingdom = "shu", shown = false}))
print("PASS Huoshui effect target cases")
