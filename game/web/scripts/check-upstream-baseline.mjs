#!/usr/bin/env node

// Verify that browser preparation and the native installer consume the same
// immutable upstream baseline and the same native patch inputs. This is a
// source/configuration gate; it does not contact upstream or mutate a checkout.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { unzipSync } from 'fflate';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  UPSTREAM_BASELINE_ID,
  UPSTREAM_BASELINE_PATH,
  UPSTREAM_PACKAGES,
  UPSTREAM_RUNTIME_OVERLAY_BUNDLE_HASH,
  UPSTREAM_RUNTIME_OVERLAY_FILE_COUNT,
  UPSTREAM_RUNTIME_OVERLAY_ID,
  UPSTREAM_RUNTIME_OVERLAY_SHA256,
  UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH,
  UPSTREAM_RUNTIME_SOURCE_PATCH_FILE_COUNT,
  UPSTREAM_RUNTIME_SOURCE_PATCH_ID,
  UPSTREAM_RUNTIME_SOURCE_PATCH_PATH,
  UPSTREAM_RUNTIME_SOURCE_PATCH_SHA256,
} from './upstream-packages.ts';

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.resolve(here, '../../..');
const deployDir = path.join(repo, 'deploy/freekill-native');
const versionsPath = path.join(deployDir, 'versions.env');
const baseline = fs.readFileSync(UPSTREAM_BASELINE_PATH, 'utf8');
const versions = fs.readFileSync(versionsPath, 'utf8');

assert.equal(UPSTREAM_BASELINE_ID, 'tqsvn-production-2026-11-15');
assert.equal(UPSTREAM_RUNTIME_OVERLAY_ID, 'tqsvn-production-bundle-2026-11-15');
assert.equal(UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH, `artifacts/${UPSTREAM_RUNTIME_OVERLAY_ID}.zip`);
assert.match(UPSTREAM_RUNTIME_OVERLAY_SHA256, /^[a-f0-9]{64}$/u);
assert.match(UPSTREAM_RUNTIME_OVERLAY_BUNDLE_HASH, /^[a-f0-9]{16}$/u);
const overlayArchive = fs.readFileSync(path.join(deployDir, UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH));
assert.equal(createHash('sha256').update(overlayArchive).digest('hex'), UPSTREAM_RUNTIME_OVERLAY_SHA256,
  'bundled runtime overlay archive differs from the production pin');
assert.equal(createHash('sha1').update(overlayArchive).digest('hex').slice(0, 16), UPSTREAM_RUNTIME_OVERLAY_BUNDLE_HASH,
  'bundled runtime overlay archive has a different gateway bundle hash');
assert.equal(UPSTREAM_RUNTIME_OVERLAY_FILE_COUNT, '5338');
assert.equal(UPSTREAM_RUNTIME_SOURCE_PATCH_ID, 'tqsvn-production-native-qml-2026-11-15');
assert.equal(UPSTREAM_RUNTIME_SOURCE_PATCH_PATH, 'patches/upstream-runtime/tqsvn-production-2026-11-15-qml.patch');
assert.match(UPSTREAM_RUNTIME_SOURCE_PATCH_SHA256, /^[a-f0-9]{64}$/u);
assert.equal(UPSTREAM_RUNTIME_SOURCE_PATCH_FILE_COUNT, '25');
assert.match(versions, /source "\$VERSIONS_DIR\/upstream-baseline\.env"/u,
  'versions.env must source the canonical upstream baseline');
assert.equal(UPSTREAM_PACKAGES.length, 14, 'the production baseline must contain 14 packages');
assert.equal(new Set(UPSTREAM_PACKAGES.map(({ name }) => name)).size, 14,
  'upstream package names must be unique');
for (const spec of UPSTREAM_PACKAGES) {
  assert.match(spec.commit, /^[a-f0-9]{40}$/u, `${spec.name} must use a full commit SHA`);
  assert.match(spec.url, /^https:\/\//u, `${spec.name} must use an HTTPS source URL`);
}

const nativeValues = execFileSync('bash', [
  '-c',
  'set -Eeuo pipefail; source "$1"; printf "%s\\n" "$FREEKILL_ASIO_SOURCE_COMMIT" "$FREEKILL_CORE_COMMIT" "$UTILITY_COMMIT" "$HEGEMONY_COMMIT" "$GAMEMODE_COMMIT" "$STANDARD_EX_COMMIT" "$SHZL_COMMIT" "$YJ_COMMIT" "$MOBILE_COMMIT" "$SP_COMMIT" "$TENYEAR_COMMIT" "$OVERSEAS_COMMIT" "$MOUGONG_COMMIT" "$JSRG_COMMIT" "$OL_COMMIT" "$TQS_UPSTREAM_RUNTIME_OVERLAY_ID" "$TQS_UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH" "$TQS_UPSTREAM_RUNTIME_OVERLAY_SHA256" "$TQS_UPSTREAM_RUNTIME_OVERLAY_BUNDLE_HASH" "$TQS_UPSTREAM_RUNTIME_OVERLAY_FILE_COUNT" "$TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_ID" "$TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_PATH" "$TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_SHA256" "$TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_FILE_COUNT"',
  'check-upstream-baseline',
  versionsPath,
], { encoding: 'utf8' }).trim().split(/\r?\n/u);

assert.equal(nativeValues.length, 24, 'native versions.env must expose ASIO, 14 package commits, the production overlay identity and the native source patch identity');
assert.equal(nativeValues[0], 'b8a2ad48305aea7b55ccca325fcbeb100cb8a01a', 'native ASIO source drifted');
assert.deepEqual(nativeValues.slice(1, 15), UPSTREAM_PACKAGES.map(({ commit }) => commit),
  'native installer and browser preparation use different package pins');
assert.deepEqual(nativeValues.slice(15), [
  UPSTREAM_RUNTIME_OVERLAY_ID,
  UPSTREAM_RUNTIME_OVERLAY_ARCHIVE_PATH,
  UPSTREAM_RUNTIME_OVERLAY_SHA256,
  UPSTREAM_RUNTIME_OVERLAY_BUNDLE_HASH,
  UPSTREAM_RUNTIME_OVERLAY_FILE_COUNT,
  UPSTREAM_RUNTIME_SOURCE_PATCH_ID,
  UPSTREAM_RUNTIME_SOURCE_PATCH_PATH,
  UPSTREAM_RUNTIME_SOURCE_PATCH_SHA256,
  UPSTREAM_RUNTIME_SOURCE_PATCH_FILE_COUNT,
], 'native installer and browser preparation use different production overlay identity');

const patchInputs = [
  ['TQS_UPSTREAM_PATCH_RECONNECT_PATH', 'TQS_UPSTREAM_PATCH_RECONNECT_SHA256'],
  ['TQS_UPSTREAM_PATCH_COMPILER_PATH', 'TQS_UPSTREAM_PATCH_COMPILER_SHA256'],
  ['TQS_UPSTREAM_PATCH_GAME_ACCESS_PATH', 'TQS_UPSTREAM_PATCH_GAME_ACCESS_SHA256'],
  ['TQS_UPSTREAM_PATCH_CARD_WIRE_PATH', 'TQS_UPSTREAM_PATCH_CARD_WIRE_SHA256'],
  ['TQS_UPSTREAM_PATCH_CARD_WIRE_SNAPSHOT_PATH', 'TQS_UPSTREAM_PATCH_CARD_WIRE_SNAPSHOT_SHA256'],
  ['TQS_UPSTREAM_PATCH_CLIENT_SOCKET_STREAM_PATH', 'TQS_UPSTREAM_PATCH_CLIENT_SOCKET_STREAM_SHA256'],
  ['TQS_UPSTREAM_PATCH_SOCKET_LIFECYCLE_PATH', 'TQS_UPSTREAM_PATCH_SOCKET_LIFECYCLE_SHA256'],
  ['TQS_UPSTREAM_PATCH_TCP_NO_DELAY_PATH', 'TQS_UPSTREAM_PATCH_TCP_NO_DELAY_SHA256'],
  ['TQS_UPSTREAM_PATCH_PACKET_VALIDATION_PATH', 'TQS_UPSTREAM_PATCH_PACKET_VALIDATION_SHA256'],
  ['TQS_UPSTREAM_PATCH_ROUTER_REQUEST_PATH', 'TQS_UPSTREAM_PATCH_ROUTER_REQUEST_SHA256'],
  ['TQS_UPSTREAM_PATCH_RPC_WIRE_PATH', 'TQS_UPSTREAM_PATCH_RPC_WIRE_SHA256'],
  ['TQS_UPSTREAM_PATCH_MAIN_SHUTDOWN_PATH', 'TQS_UPSTREAM_PATCH_MAIN_SHUTDOWN_SHA256'],
  ['TQS_UPSTREAM_PATCH_ROUTER_BINDING_PATH', 'TQS_UPSTREAM_PATCH_ROUTER_BINDING_SHA256'],
  ['TQS_UPSTREAM_PATCH_TASK_OWNERSHIP_PATH', 'TQS_UPSTREAM_PATCH_TASK_OWNERSHIP_SHA256'],
  ['TQS_UPSTREAM_PATCH_REGISTRY_OWNERSHIP_PATH', 'TQS_UPSTREAM_PATCH_REGISTRY_OWNERSHIP_SHA256'],
  ['TQS_UPSTREAM_PATCH_BOT_NAMES_PATH', 'TQS_UPSTREAM_PATCH_BOT_NAMES_SHA256'],
  ['TQS_UPSTREAM_PATCH_ROOM_PASSWORD_SANITIZE_PATH', 'TQS_UPSTREAM_PATCH_ROOM_PASSWORD_SANITIZE_SHA256'],
  ['TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_PATH', 'TQS_UPSTREAM_RUNTIME_SOURCE_PATCH_SHA256'],
];
const baselineValues = Object.fromEntries(
  [...baseline.matchAll(/^([A-Z0-9_]+)="([^"\\]*)"$/gmu)].map(([, key, value]) => [key, value]),
);
for (const [pathKey, digestKey] of patchInputs) {
  const patchPath = path.join(deployDir, baselineValues[pathKey]);
  assert.equal(fs.existsSync(patchPath), true, `missing native patch input: ${patchPath}`);
  const digest = createHash('sha256').update(fs.readFileSync(patchPath)).digest('hex');
  assert.equal(digest, baselineValues[digestKey], `${pathKey} digest drifted`);
}

console.log(`PASS upstream baseline ${UPSTREAM_BASELINE_ID}: 14/14 package pins, ${patchInputs.length - 1}/${patchInputs.length - 1} native patches and 1/1 native source patch digests are synchronized`);

// The checked-in legacy runtime is also used by source/browser fixtures.
// Guard its Hegemony inventory against stale rules while preserving its
// explicitly reviewed compatibility files until the legacy core is retired.
const hegemonyPrefix = 'packages/hegemony/';
const legacyRuntime = path.join(repo, 'runtime');
const normalizedDigest = (bytes) => createHash('sha256')
  .update(Buffer.from(bytes).toString('utf8').replace(/\r\n/g, '\n')).digest('hex');
const legacyExceptions = new Map([
  // M7 ledger: PreCardEffect may target a card with no recipient player.
  ['pkg/standard/skills/huoshui.lua', 'e89d80aedff29448af12a59dfb8aa83c96b9abda2267a63292b78debfc2d61a6'],
  ['pkg/gamemodes/new_hegemony_mode.lua', 'e06f8c399f684e7d4e0874172ab0445b8fbeaf6f65f919d85d4c87d86a26dabd'],
  ['util.lua', '8ad2ebd74c6e8f1744d12d33f7dd24cc3f0ca56f41e8c607500df7d7007b37eb'],
  ['utilevent/events/remove_general.lua', 'dfd313b468bba92e97b8e2f5a2cb908170c7857e5bc9e3da9e371d04ef89db02'],
  ['pkg/jin_zfxp/skills/liaoye.lua', 'c461786bf8fb44ed731857bad6010dcff2e0c5778ef7a1ca636f1a0af507aeb0'],
]);
// Reviewed SmartAI compatibility changes. Undeclared Lua edits
// still need to match the archived baseline byte-for-byte after normalization.
const legacySmartAiOverlays = new Map([
  ['pkg/formation/skills/qiluan.lua', 'd305b4fb2ec6faaf60c5fc178fce3b4acf8c83a9359a8b99259ab5c1f774566e'],
  ['pkg/jin_zqdl/skills/shangshi.lua', '1d38abea171f02b1fdede87d3b81f2eaf8f2910f43a95eadc2e56d78c788dfc0'],
  ['pkg/jin_zqdl/skills/yidu.lua', 'e63421cc7e1a2188709fa1406e9bbf2280844ec9091d8e104e08601e09e31b74'],
  ['pkg/lord_cards/skills/blood_seal.lua', '28176e35153ddb9e18cc47395861cf153bb66e614cebac4fcf1749d81d01cec9'],
  ['pkg/lord_cards/skills/dragon_phoenix.lua', '2d3029d456a1b39b2595dd1a1a788a4379e3191f73e9fb80e27a59ec094febf8'],
  ['pkg/lord_cards/skills/luminous_pearl.lua', '767a268cd6c1ae89ea7b5c63423490277d6a113e4f042a9373c92a02e333658c'],
  ['pkg/lord_cards/skills/yan_blood_armor.lua', '18c56af3e7f7336f8f3fb786229c319f4555c975fefccf0b241e7eeb52a8ba08'],
  ['pkg/mobile_heg/skills/fenxun.lua', '0c38748e4277d8f8304e23dde9c4c432cdf9560d5dee2c1a89ba096c916402eb'],
  ['pkg/momentum/skills/duanxie.lua', '00771687bcd92f9cfff864edc300d9c590b91e0e7cbdb306cdfe66a3316daabf'],
  ['pkg/momentum/skills/hengjiang.lua', '7ee880d32f26fe67b9679ade61d14ace75bb88463d62cb9ed4225e7a467739fd'],
  ['pkg/momentum/skills/yongjue.lua', '47ad801315a2527afdfefdc0803c92b760a98eab83337a10f06db26b9ecb3cf6'],
  ['pkg/nine_variations/skills/amiantus_robe.lua', '5a1585275602b8392682b0d513371de670987466a462dad3d2283ee8f787e6c2'],
  ['pkg/nine_variations/skills/dunjia_book.lua', '80cd47f3ecc93b72148cf89d7cbbe05fddf5b20859f144289b93539c52be7773'],
  ['pkg/nine_variations/skills/overbearing.lua', 'c4ae881d61e73cb23f2337e430afe5649826e641348fdfb9cb1d85137b33f133'],
  ['pkg/nine_variations/skills/part_ways.lua', '8cad2fbf99d1ca3af089553dd3d0fc82f061cb6a0cddc08cef991f2bec28b5a3'],
  ['pkg/nine_variations/skills/reveal_intention.lua', 'cae27ccf9d7e27ea3473847667d9d32af43ce6b0de67896570066599f2995bb8'],
  ['pkg/nine_variations/skills/rob__jink.lua', 'f8f9b2f23920da0724ecdd98d2daad6ccd4029bbf89f208378ebcef91b061903'],
  ['pkg/nine_variations/skills/tricky_heist.lua', '1a9e5aec887ad2bb095743a283b4ea341eaea13eaa560af786fa3e86cabbf317'],
  ['pkg/nine_variations/skills/turban_shell_cup.lua', 'afe5b359efab181199711f972980cbfa6c811d6fce60a43a7df8cee3e7ebcd80'],
  ['pkg/nine_variations/skills/unworthy_continuation.lua', '13f734c20258620244d7e8f840e00f37821249445c7aef8fac8298fd63765800'],
  ['pkg/standard/skills/fenxun.lua', 'ae77f916953e3affb68cc05f9cac64615c4b5e941d6182c7cdc93126156f7e03'],
  ['pkg/standard/skills/jianxiong.lua', 'bfc5bbe98b1cd9b2b1d71db75ef560f5aadeb9dea0423655a82f147aeb1e75fc'],
  ['pkg/standard/skills/xiaoji.lua', '8ef1030570d1a70347e9feafb14a48430b44e6eec6afdd074cd3f2672d78eac3'],
  ['pkg/standard/skills/xiongyi.lua', 'eadf3fc01a31d04d5f9ca7ce99159e0d3c93c01d46c0ef8e376bfb40bba50624'],
  ['pkg/standard_cards/skills/await_exhausted.lua', '1a3bbf221e9b3cd425eeb9aa85f15ddad0f59f901b25052da1e31367aa470cbc'],
  ['pkg/standard_cards/skills/hegNullification.lua', '6caacd1d8bfb93bb0d7380392ea71805c678b4387c32c9d763ba25b4da0e5434'],
  ['pkg/standard_cards/skills/known_both.lua', '44a28d5fe4d1c4f45eab731ba7c53cf2dbbc658e3bf922a01c92ef15f05d6187'],
  ['pkg/standard_cards/skills/triblade.lua', 'c8cad7aa66445bb6e18d26239f404ae744882df3363a459d43c08a40762ddc0e'],
  ['pkg/strategic_advantage/skills/alliance_feast.lua', '23a182fe3f2997bb7738ebd60d47951995023c31cb5e28cf8a9f498fe05548e3'],
  ['pkg/strategic_advantage/skills/breastplate.lua', '93ca2df5eefdf850010172bb146c9c7a9511d79eca2f76d846d147224cc376c5'],
  ['pkg/strategic_advantage/skills/burning_camps.lua', '5b53280e2792860f7018a3e5696ecccbb261d1860b71499bc671a2c38de572bf'],
  ['pkg/strategic_advantage/skills/drowning.lua', 'f1ef0e70c0bb0194f09fc1c410c1073bc057cb8fe8f88357bbfcdbffa9354660'],
  ['pkg/strategic_advantage/skills/fight_together.lua', '260e397483c072ae14189c0d2387e329f4d8899a495b26f2d7e073165bd2fdb8'],
  ['pkg/strategic_advantage/skills/alliance.lua', '8c632242df8ee86f491764dc4b26e719e0a06a12b3bbc5c13e467f831274b4ae'],
  ['pkg/strategic_advantage/skills/halberd.lua', 'c5bfaa155045e772fc9b7e621cfd10625bfe75602431bec785a81b97515e6995'],
  ['pkg/strategic_advantage/skills/imperial_order.lua', 'b9fa0bf1d1f2b1b6119cdf3ec33fbee09113b06bd1253b0316e85500772a2edf'],
  ['pkg/strategic_advantage/skills/jade_seal.lua', 'c80c295e83fbf4f334827f44d45aa5c315daa7bbbf6fa39b8311d9959e8dfc72'],
  ['pkg/strategic_advantage/skills/lure_tiger.lua', 'bc0f145d14aed7f09cfd02621391223fd78719331b8646c7207ca1b7e668717b'],
  ['pkg/strategic_advantage/skills/threaten_emperor.lua', '6fc156f7e6079277096f0c2a93edb3f60e26a230f1fa68b7e8650211433ca672'],
  ['pkg/strategic_advantage/skills/wooden_ox.lua', '56e79521da417c8122df1bc30510b246e25cbe7a02e6a9bf666e9f333d9ff143'],
  ['pkg/transformation/skills/diancai.lua', 'fcd642a80275236d974ac4ba1d90cb1429033dcb3bf29d480dabc83f370623d0'],
  ['pkg/transformation/skills/sanyao.lua', '61d1212f4e40951e4d934591828683ef65216b5d78c69f9d204a83608c923414'],
  ['pkg/transformation/skills/xiongsuan.lua', '921187e06db3be044fb17831eccb5b75b28ba6b767b7db71d7270a2c3b91ab98'],
]);
const coreRuleFiles = ['packages/freekill-core/ltk/core/events/usecard.lua'];
const overlayEntries = unzipSync(overlayArchive, {
  filter: ({ name }) => (name.startsWith(hegemonyPrefix) && name.endsWith('.lua')) || coreRuleFiles.includes(name),
});
const legacyEntries = fs.readdirSync(path.join(legacyRuntime, hegemonyPrefix), { recursive: true })
  .filter((name) => name.endsWith('.lua')).map((name) => hegemonyPrefix + name.split(path.sep).join('/'));
assert.deepEqual(legacyEntries.sort(), Object.keys(overlayEntries).filter((name) => name.startsWith(hegemonyPrefix)).sort(), 'legacy Hegemony Lua inventory drifted');
const legacyManifest = new Map(fs.readFileSync(path.join(legacyRuntime, 'flist.txt'), 'utf8')
  .trim().split(';').filter(Boolean).map((entry) => entry.split('=')));
assert.deepEqual([...legacyManifest.keys()].filter((name) => name.startsWith(hegemonyPrefix) && name.endsWith('.lua')).sort(),
  legacyEntries, 'legacy Hegemony manifest inventory drifted');
for (const name of [...legacyEntries, ...coreRuleFiles]) {
  const bytes = fs.readFileSync(path.join(legacyRuntime, name));
  const relative = name.slice(hegemonyPrefix.length);
  const expected = legacyExceptions.get(relative) ?? legacySmartAiOverlays.get(relative)
    ?? normalizedDigest(overlayEntries[name]);
  assert.equal(normalizedDigest(bytes), expected, `legacy Hegemony source drift: ${name}`);
  assert.equal(createHash('md5').update(bytes).digest('hex'), legacyManifest.get(name), `legacy manifest drift: ${name}`);
}
console.log(`Legacy Hegemony parity PASS: ${legacyEntries.length} Lua files, ${legacyExceptions.size} reviewed compatibility exceptions, ${legacySmartAiOverlays.size} reviewed SmartAI overlays; ${coreRuleFiles.length} shared core rule file.`);
