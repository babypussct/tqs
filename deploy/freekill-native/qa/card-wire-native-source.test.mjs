import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const upstream = path.join(repo, 'scratch/upstream/freekill-asio');
const candidatePatch = path.join(
  repo, 'deploy/freekill-native/patches/freekill-asio/tqs-card-wire-candidate-native-bridge.patch',
);
const nativeBoundaryPatch = path.join(
  repo, 'deploy/freekill-native/patches/upstream-runtime/tqs-card-wire-native-boundary-qa.patch',
);
const productionPatches = [
  'reconnect-safe-tempban.patch',
  'tqs-compiler-compat.patch',
  'tqs-game-access.patch',
].map((name) => path.join(repo, 'deploy/freekill-native/patches/freekill-asio', name));

function applyPatch(source, patchFile, dryRun = false) {
  execFileSync('patch', [
    ...(dryRun ? ['--dry-run'] : []), '--batch', '--forward', '-p1', '-d', source,
    '-i', patchFile,
  ], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function extractPinnedNativeSource(destination) {
  // QA users may have local patches in scratch/upstream. Verify the pinned
  // committed source rather than copying their modified working tree.
  const archive = execFileSync('git', ['-C', upstream, 'archive', 'b8a2ad48305aea7b55ccca325fcbeb100cb8a01a'], {
    maxBuffer: 64 * 1024 * 1024,
  });
  mkdirSync(destination, { recursive: true });
  execFileSync('tar', ['-xf', '-', '-C', destination], { input: archive });
}

test('production native bridge patch is pinned and applies after the other native patches', (t) => {
  const patchText = readFileSync(candidatePatch, 'utf8');
  assert.match(patchText, /#if defined\(__linux__\)/u);
  assert.match(patchText, /::kill\(child_pid, 0\)/u);
  assert.match(patchText, /cardWireCapability/u);
  assert.match(patchText, /Dispatch the marker before observe/u);

  const bootstrap = readFileSync(
    path.join(repo, 'deploy/freekill-native/scripts/bootstrap-source.sh'), 'utf8');
  const baseline = readFileSync(path.join(repo, 'deploy/freekill-native/upstream-baseline.env'), 'utf8');
  assert.match(bootstrap, /tqs-card-wire-candidate-native-bridge/u,
    'production bootstrap must apply the card-wire bridge');
  assert.match(baseline, /TQS_UPSTREAM_PATCH_CARD_WIRE_PATH/u,
    'production baseline must pin the card-wire bridge');

  if (!existsSync(path.join(upstream, '.git'))) {
    t.skip('pinned native source checkout is not prepared');
    return;
  }

  const root = mkdtempSync(path.join(os.tmpdir(), 'tqs-card-wire-native-source-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'freekill-asio');
  extractPinnedNativeSource(source);
  for (const patchFile of productionPatches) applyPatch(source, patchFile);
  assert.doesNotThrow(() => applyPatch(source, candidatePatch, true),
    'candidate bridge must apply cleanly after production source patches');
  applyPatch(source, candidatePatch);

  const rpcLua = readFileSync(path.join(source, 'src/server/rpc-lua/rpc-lua.cpp'), 'utf8');
  const lobby = readFileSync(path.join(source, 'src/server/room/lobby.cpp'), 'utf8');
  const room = readFileSync(path.join(source, 'src/server/room/room.cpp'), 'utf8');
  const roomHeader = readFileSync(path.join(source, 'src/server/room/room.h'), 'utf8');
  assert.match(rpcLua, /return ::kill\(child_pid, 0\) == 0 \|\| errno == EPERM/u);
  assert.match(lobby, /observe && \(sz < 2 \|\| sz > 3\)/u);
  assert.match(lobby, /room->addObserver\(sender, cardWireCapability\)/u);
  assert.ok(room.includes('pushRequest(fmt::format("{},{}", player.getId(), cardWireCapability))'));
  assert.ok(room.includes('pushRequest(fmt::format("{},observe", player.getId()))'));
  assert.ok(roomHeader.includes('addObserver(ServerPlayer &player, std::string_view cardWireCapability = {})'));
});

test('QA native boundary patch parses semantic CBOR with bounded metadata only', (t) => {
  const patchText = readFileSync(nativeBoundaryPatch, 'utf8');
  assert.match(patchText, /TQS_NATIVE_WIRE_METRICS_FILE/u);
  assert.match(patchText, /TQS_NATIVE_WIRE_SERIALIZATION_FILE/u);
  assert.match(patchText, /TQS_NATIVE_WIRE_SEMANTIC_FILE/u);
  assert.match(patchText, /appendNativeWireSemanticRecord/u);
  assert.match(patchText, /nativeWireSemanticAudience/u);
  assert.match(patchText, /cbor_load/u);
  assert.match(patchText, /inbound-reply/u);
  assert.match(patchText, /safeCommand = scope == "inbound-reply" \? "Reply"/u);
  assert.doesNotMatch(patchText, /cbor_describe|stdout|stderr/u,
    'semantic native QA hook must not retain or print payloads');

  if (!existsSync(path.join(upstream, '.git'))) {
    t.skip('pinned native source checkout is not prepared');
    return;
  }
  const root = mkdtempSync(path.join(os.tmpdir(), 'tqs-card-wire-native-boundary-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'freekill-asio');
  extractPinnedNativeSource(source);
  for (const patchFile of productionPatches) {
    try { applyPatch(source, patchFile); } catch { /* source may already carry the production patch */ }
  }
  assert.doesNotThrow(() => applyPatch(source, nativeBoundaryPatch, true),
    'QA native boundary patch must apply cleanly to the prepared upstream source');
});


test('native socket patches apply after the complete production patch sequence', (t) => {
  if (!existsSync(path.join(upstream, '.git'))) {
    t.skip('pinned native source checkout is not prepared');
    return;
  }
  const root = mkdtempSync(path.join(os.tmpdir(), 'tqs-native-stream-source-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const source = path.join(root, 'freekill-asio');
  extractPinnedNativeSource(source);
  const patchDir = path.dirname(candidatePatch);
  for (const patchFile of [...productionPatches, candidatePatch,
    path.join(patchDir, 'tqs-card-wire-snapshot-compression.patch'),
    path.join(patchDir, 'tqs-client-socket-stream.patch'),
    path.join(patchDir, 'tqs-native-socket-lifecycle.patch')]) {
    applyPatch(source, patchFile, true);
    applyPatch(source, patchFile);
  }
  const socket = readFileSync(path.join(source, 'src/network/client_socket.cpp'), 'utf8');
  assert.ok(socket.includes('handled = builder.handled;'));
  assert.ok(socket.includes('cborBuffer.erase(cborBuffer.begin(), cborBuffer.begin() + real_consumed);'));
  assert.ok(!socket.includes('real_consumed < len'));
  for (const name of ['tqs-client-socket-stream.patch', 'tqs-native-socket-lifecycle.patch']) {
    execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
      '-i', path.join(patchDir, name)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const validation = path.join(patchDir, 'tqs-native-packet-validation.patch');
  applyPatch(source, validation, true);
  applyPatch(source, validation);
  const noDelayPatch = path.join(patchDir, 'tqs-native-tcp-no-delay.patch');
  applyPatch(source, noDelayPatch, true);
  applyPatch(source, noDelayPatch);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', noDelayPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const hardened = readFileSync(path.join(source, 'src/network/client_socket.cpp'), 'utf8');
  assert.match(hardened, /m_socket\.set_option\(tcp::no_delay\(true\), option_error\)/u);
  assert.match(hardened, /maxPacketBytes = 4 \* 1024 \* 1024/u);
  assert.match(hardened, /!builder.accepted/u);
  assert.doesNotMatch(hardened, /cbor_describe/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', validation], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const routerPatch = path.join(patchDir, 'tqs-native-router-request.patch');
  applyPatch(source, routerPatch, true);
  applyPatch(source, routerPatch);
  const router = readFileSync(path.join(source, 'src/network/router.cpp'), 'utf8');
  const util = readFileSync(path.join(source, 'src/core/util.cpp'), 'utf8');
  assert.match(router, /expectedReplyId == 0/u);
  assert.match(router, /steady_clock::now/u);
  assert.match(util, /maxDecompressedBytes = 8 \* 1024 \* 1024/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', routerPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const rpcPatch = path.join(patchDir, 'tqs-native-rpc-wire.patch');
  applyPatch(source, rpcPatch, true);
  applyPatch(source, rpcPatch);
  const rpc = readFileSync(path.join(source, 'src/server/rpc-lua/rpc-lua.cpp'), 'utf8');
  const wire = readFileSync(path.join(source, 'src/server/rpc-lua/rpc-wire.cpp'), 'utf8');
  assert.match(rpc, /takeRpcPacket\(cborBuffer, packetStorage, received_pkt\)/u);
  assert.match(wire, /maxRpcPacketBytes = 16 \* 1024 \* 1024/u);
  assert.match(rpc, /failTransport\(\)/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', rpcPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const shutdownPatch = path.join(patchDir, 'tqs-native-main-shutdown.patch');
  applyPatch(source, shutdownPatch, true);
  applyPatch(source, shutdownPatch);
  const mainCall = readFileSync(path.join(source, 'src/server/main-context-call.h'), 'utf8');
  const server = readFileSync(path.join(source, 'src/server/server.cpp'), 'utf8');
  const shutdownRouter = readFileSync(path.join(source, 'src/network/router.cpp'), 'utf8');
  assert.match(shutdownRouter, /dispatchMainAndWait\(main_ctx, \[weak = socket->weak_from_this\(\), msg\]/u);
  assert.doesNotMatch(shutdownRouter, /asio::use_future|f\.wait\(\)/u);
  assert.match(mainCall, /context\.stopped\(\)/u);
  assert.match(mainCall, /state->cancelled = true/u);
  assert.match(server, /thread->stopAndJoin\(\);\s*\}\s*m_threads\.clear\(\)/u);
  for (const name of ['tqs-native-packet-validation.patch', 'tqs-native-router-request.patch', 'tqs-native-main-shutdown.patch']) {
    execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
      '-i', path.join(patchDir, name)], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const bindingPatch = path.join(patchDir, 'tqs-native-router-binding.patch');
  applyPatch(source, bindingPatch, true);
  applyPatch(source, bindingPatch);
  const boundRouter = readFileSync(path.join(source, 'src/network/router.cpp'), 'utf8');
  assert.match(boundRouter, /socketBinding->active = false/u);
  assert.match(boundRouter, /getSocketBinding\(\) != binding/u);
  assert.match(boundRouter, /if \(!binding->active\) return/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', bindingPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const taskPatch = path.join(patchDir, 'tqs-native-task-ownership.patch');
  applyPatch(source, taskPatch, true);
  applyPatch(source, taskPatch);
  const taskManager = readFileSync(path.join(source, 'src/server/task/task_manager.cpp'), 'utf8');
  const task = readFileSync(path.join(source, 'src/server/task/task.cpp'), 'utf8');
  const taskServer = readFileSync(path.join(source, 'src/server/server.cpp'), 'utf8');
  assert.match(taskManager, /std::shared_ptr<Task> TaskManager::getTask/u);
  assert.match(taskManager, /tasks.swap\(task_map\)/u);
  assert.match(task, /retired.exchange\(true\)/u);
  assert.match(taskServer, /thread->stopAndJoin\(\);\s*\}\s*m_task_manager->clear\(\);\s*m_threads.clear\(\)/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', taskPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  const registryPatch = path.join(patchDir, 'tqs-native-registry-ownership.patch');
  applyPatch(source, registryPatch, true);
  applyPatch(source, registryPatch);
  const users = readFileSync(path.join(source, 'src/server/user/user_manager.cpp'), 'utf8');
  const rooms = readFileSync(path.join(source, 'src/server/room/room_manager.cpp'), 'utf8');
  const room = readFileSync(path.join(source, 'src/server/room/room.cpp'), 'utf8');
  const registryServer = readFileSync(path.join(source, 'src/server/server.cpp'), 'utf8');
  assert.match(users, /entry->second == removed/u);
  assert.match(users, /removed.swap\(players_map\)/u);
  assert.match(rooms, /removed.swap\(rooms\)/u);
  assert.match(room, /retired.exchange\(true\)/u);
  assert.match(registryServer, /thread->stopAndJoin\(\);\s*m_task_manager->clear\(\);/u);
  assert.match(registryServer, /m_room_manager->destroy\(\);\s*m_user_manager->clear\(\);/u);
  execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
    '-i', registryPatch], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });

  const botNamesPatch = path.join(patchDir, 'tqs-bot-model-names.patch');
  applyPatch(source, botNamesPatch, true);
  applyPatch(source, botNamesPatch);
  const namedRoom = readFileSync(path.join(source, 'src/server/room/room.cpp'), 'utf8');
  assert.match(namedRoom, /void Room::addRobot[\s\S]*?nextBotName\(players, um\)[\s\S]*?robot.setScreenName\(name\);\s*addPlayer\(robot\);/u);
  assert.match(namedRoom, /ServerPlayer &Room::addNpc[\s\S]*?nextBotName\(players, um\)[\s\S]*?robot.setScreenName\(name\);\s*players.push_back/u);
  for (const patchFile of [registryPatch, botNamesPatch]) {
    execFileSync('patch', ['--dry-run', '--force', '--reverse', '-p1', '-d', source,
      '-i', patchFile], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }

  const probe = path.join(root, 'bot-model-names.cpp');
  writeFileSync(probe, `#include "server/room/bot_model_names.h"
#include <cassert>
#include <set>
int main() {
  const std::set<std::string> pool(std::begin(Tqs::botModelNames), std::end(Tqs::botModelNames));
  assert(pool.size() == std::size(Tqs::botModelNames));
  assert(pool.size() >= 8);
  std::mt19937 random(20261201);
  std::set<std::string> firstNames;
  for (int room = 0; room < 100; ++room) {
    std::vector<std::string> names{"Gemini 4 Carbon"};
    for (int bot = 0; bot < 7; ++bot) {
      auto name = Tqs::pickBotModelName(names, random);
      assert(pool.contains(name));
      assert(std::find(names.begin(), names.end(), name) == names.end());
      if (bot == 0) firstNames.insert(name);
      names.push_back(name);
    }
  }
  assert(firstNames.size() > 1);
  std::vector<std::string> full(pool.begin(), pool.end());
  full.push_back("AI Bot 2");
  assert(Tqs::pickBotModelName(full, random) == "AI Bot 3");
}
`);
  const binary = path.join(root, 'bot-model-names');
  execFileSync(process.env.CXX || 'c++', ['-std=c++20', '-Wall', '-Wextra', '-Werror',
    '-I', path.join(source, 'src'), probe, '-o', binary], { encoding: 'utf8', stdio: 'pipe' });
  execFileSync(binary, [], { encoding: 'utf8', stdio: 'pipe' });

});
