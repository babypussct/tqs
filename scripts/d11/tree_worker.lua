-- No game packages or configurable Lua entry point. Execute only the fixed QA workload.
assert(_VERSION == "Lua 5.4")
local clock = assert(package.loadlib(arg[1], "luaopen_measurement_clock"))()
for i = 2, 3 do
    local f, _, errno = io.open(arg[i], "rb")
    assert(not f and (errno == 1 or errno == 13))
end
io.stdout:setvbuf("no")
print(('{"worker":%d}'):format(clock.pid()))
assert(io.read() == "ready")
print(('{"ready_ns":%d}'):format(clock.wall()))
if io.read() ~= "work" then return end
-- Consecutive reads on this host can share a tick. Wait for an actual later tick.
local function after(prior)
    local t
    repeat t = clock.wall() until t > prior
    return t
end
local ack = clock.wall()
local start = after(ack)
local cpu = clock.cpu()
-- A target call shorter than either periodic RSS sampling interval.
while clock.wall() - start < 1500000 do
    local n = 0
    for j = 1, 50000 do n = n + j end
    assert(n > 0)
end
local elapsed = clock.cpu() - cpu
local stop = clock.wall()
-- Keep the wider synthetic workload observable independently of the decision.
local pages = string.rep("X", 4 * 1024 * 1024)
while clock.wall() - start < 115000000 do
    local n = 0
    for j = 1, 50000 do n = n + j end
    assert(n > 0)
end
local done = after(stop)
print(('{"ack_ns":%d,"decision_start_ns":%d,"decision_end_ns":%d,"gameover_ns":%d,"decision_cpu_ns":%d}')
    :format(ack, start, stop, done, elapsed))
io.read()
assert(#pages == 4 * 1024 * 1024)
print(('{"%d":{"own_ns":%d,"children_ns":0,"observed_ns":%d}}')
    :format(clock.pid(), clock.cpu(), clock.wall()))
