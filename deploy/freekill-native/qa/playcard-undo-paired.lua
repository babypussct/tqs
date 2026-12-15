-- Lua 5.4. Pass the reviewed before and candidate use_card.lua paths.
-- Exercise both actual handlers on identical synthetic states.
package.loaded["ltk.core.request_type.active_skill"] = {}
package.loaded["ltk.core.request_type.response_card"] = {subclass=function() return {} end}
local before, after = dofile(assert(arg[1])), dofile(assert(arg[2]))
local filters = 0
function table.filter(t, f)
  filters = filters + 1
  local out = {}
  for _, v in ipairs(t) do if f(v) then out[#out+1] = v end end
  return out
end
function table.map(t, f)
  local out = {}
  for i,v in ipairs(t) do out[i] = f(v) end
  return out
end
Util = {Id2PlayerMapper=function(id) return {id=id} end}
Fk = {currentRoom=function() return {getPlayerById=function(_,id) return {id=id} end} end}
local function replay(handler, initial, id, on, blocked)
  local trace = {}
  local function emit(v) trace[#trace+1] = v end
  local skill = {targetFilter=function(_,_,target,selected)
    emit("check"..target.id.."/"..#selected)
    return target.id ~= blocked
  end}
  local h = {
    selected_targets={table.unpack(initial)}, player={},
    selected_card={id=9,getSkill=function() emit("skill"); return skill end},
    scene={update=function(_,kind,pid,data) emit(kind..pid..tostring(data.selected)) end},
    updateUnselectedTargets=function(self) emit("refresh"..table.concat(self.selected_targets,",")) end,
    updateButtons=function() emit("buttons") end,
  }
  handler.selectTarget(h,id,{selected=on})
  assert(trace[#trace]=="buttons" and trace[#trace-1]:match("^refresh"))
  return table.concat(trace,"|"),table.concat(h.selected_targets,",")
end
local cases, saved = 0,0
for n=0,6 do
  local initial={}
  for i=1,n do initial[i]=i end
  for id=1,n+1 do
    for blocked=0,n do
      local on=id>n
      local a,b=replay(before,initial,id,on,blocked)
      local c,d=replay(after,initial,id,on,blocked)
      assert(a==c and b==d)
      cases=cases+1
    end
  end
end
local function run(handler)
  filters=0
  local start=os.clock()
  for i=1,20000 do replay(handler,{1},1,false,0) end
  return math.floor((os.clock()-start)*1e6),filters
end
print("PASS paired cases",cases)
for i=1,5 do
  local a,b,c,d
  if i%2==0 then c,d=run(after); a,b=run(before) else a,b=run(before); c,d=run(after) end
  assert(b==20000 and d==0)
  print("before/after CPU us",a,c)
end
