import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import dgram from 'node:dgram';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  NATIVE_ADMIN_HTTP_PORT,
  PACKET_COMPRESSED,
  PacketStream,
  ProbeClient,
  assertCleanNativeShutdown,
  assertNetworkIsolation,
  assertValidAdminPort,
  assertValidGamePort,
  assertZeroLeaks,
  bytesContainUtf8,
  canRemoveStaging,
  checkTcpPortFree,
  checkUdpPortFree,
  classifyNativeShutdown,
  connectManagedClients,
  encodeCbor,
  encodePacket,
  hasNonLoopbackInterfaces,
  loadExpectedBaseline,
  parseArgs,
  qCompress,
  sha256File,
  verifyBuildManifest,
} from './room-password-live-probe.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, '../../..');
const buildScript = path.resolve(here, '../scripts/build-candidate-linux.sh');
const VALID_MARKER_CONTENT = 'schemaVersion=1\ncreatedBy=build-candidate-linux.sh\n';

test('R1 & F5: admin port stays fixed at 9000 and game port obeys native 1024..65535 non-colliding contract', () => {
  assert.equal(NATIVE_ADMIN_HTTP_PORT, 9000);
  assert.equal(assertValidAdminPort(9000), 9000);
  assert.throws(() => assertValidAdminPort(9001), /hardcodes Admin HTTP on port 9000/u);
  assert.throws(() => parseArgs(['--admin-port', '9001']), /hardcodes Admin HTTP on port 9000/u);
  assert.equal(parseArgs(['--admin-port', '9000']).adminPort, 9000);

  // F5: valid game ports
  assert.equal(assertValidGamePort(1024), 1024);
  assert.equal(assertValidGamePort(19686), 19686);
  assert.equal(assertValidGamePort(65535), 65535);
  assert.equal(parseArgs(['--port', '19686']).port, 19686);

  // F5: invalid game ports must be rejected before any network or spawn call
  for (const bad of [0, 80, 1023, 65536, 1.5, Number.NaN, -1]) {
    assert.throws(() => assertValidGamePort(bad), /Invalid game port/u);
  }
  assert.throws(() => assertValidGamePort(9000), /collides with hardcoded Admin HTTP port 9000/u);
  for (const raw of ['0', '9000', '65536', '1.5', 'NaN', 'abc', '-5']) {
    assert.throws(() => parseArgs(['--port', raw]), /Invalid (--port|game port)/u);
  }
});

test('P1.1: network isolation refuses non-loopback hosts unless explicitly opted in', () => {
  const loopbackOnly = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
  };
  const publicHost = {
    lo: [{ address: '127.0.0.1', family: 'IPv4', internal: true }],
    eth0: [{ address: '203.0.113.10', family: 'IPv4', internal: false }],
  };

  assert.equal(hasNonLoopbackInterfaces(loopbackOnly), false);
  assert.equal(assertNetworkIsolation({ interfaces: loopbackOnly }), 'loopback-only-netns');

  assert.equal(hasNonLoopbackInterfaces(publicHost), true);
  assert.throws(
    () => assertNetworkIsolation({ interfaces: publicHost }),
    /isolated network namespace/u,
  );
  assert.equal(
    assertNetworkIsolation({ interfaces: publicHost, allowNonIsolatedHost: true }),
    'explicit-non-isolated-host',
  );
});

test('R3, R4 & F6: native shutdown classification rejects forced termination, crashes, and open streams', () => {
  const clean = { processExited: true, streamsClosed: true, forcedTermination: false, exitCode: 0, signalCode: null };
  assert.equal(classifyNativeShutdown(clean), 'clean');
  assert.equal(assertCleanNativeShutdown(clean), 'clean');

  const forced = { processExited: true, streamsClosed: true, forcedTermination: true, exitCode: null, signalCode: 'SIGTERM' };
  assert.equal(classifyNativeShutdown(forced), 'forced_termination');
  assert.throws(() => assertCleanNativeShutdown(forced), /forced_termination/u);

  const crashed = { processExited: true, streamsClosed: true, forcedTermination: false, exitCode: 139, signalCode: null };
  assert.equal(classifyNativeShutdown(crashed), 'abnormal_exit');
  assert.throws(() => assertCleanNativeShutdown(crashed), /abnormal_exit/u);

  const openStream = { processExited: true, streamsClosed: false, forcedTermination: false, exitCode: 0, signalCode: null };
  assert.equal(classifyNativeShutdown(openStream), 'incomplete');
  assert.throws(() => assertCleanNativeShutdown(openStream), /incomplete/u);

  const enc = new TextEncoder();
  const cleanClient = {
    name: 'clean',
    endedCleanly: true,
    streamError: null,
    socketError: null,
    stream: { pending: new Uint8Array(0) },
    rawChunks: [enc.encode('safe')],
    packets: [{ command: 'EnterRoom', data: enc.encode('safe') }],
  };
  assertZeroLeaks({ clients: [cleanClient], stdoutChunks: [enc.encode('ok')], stderrChunks: [], procState: clean, secrets: ['Sec#1!'] });

  assert.throws(
    () => assertZeroLeaks({ clients: [cleanClient], stdoutChunks: [], stderrChunks: [], procState: openStream, secrets: ['Sec#1!'] }),
    /stdout\/stderr streams had not closed/u,
  );

  const incompleteClient = { ...cleanClient, name: 'cut', endedCleanly: false };
  assert.throws(
    () => assertZeroLeaks({ clients: [incompleteClient], stdoutChunks: [], stderrChunks: [], procState: clean, secrets: ['Sec#1!'] }),
    /client socket did not drain cleanly/u,
  );
});

test('R5: staging removal is blocked unless PID, streams, and all 3 ports are clean', () => {
  const okProc = { processExited: true, streamsClosed: true };
  const okPorts = { tcpPortFree: true, udpPortFree: true, adminPortFree: true };

  assert.equal(canRemoveStaging({ procState: okProc, portState: okPorts }), true);
  assert.equal(canRemoveStaging({ procState: { processExited: true, streamsClosed: false }, portState: okPorts }), false);
  assert.equal(canRemoveStaging({ procState: { processExited: false, streamsClosed: true }, portState: okPorts }), false);
  assert.equal(canRemoveStaging({ procState: okProc, portState: { ...okPorts, tcpPortFree: false } }), false);
  assert.equal(canRemoveStaging({ procState: okProc, portState: { ...okPorts, udpPortFree: false } }), false);
  assert.equal(canRemoveStaging({ procState: okProc, portState: { ...okPorts, adminPortFree: false } }), false);
});

test('F3, R7 & P2.2: T8 catches interleaved stdout/stderr splits, TCP chunk splits, zlib packets, and pending bytes', () => {
  const enc = new TextEncoder();
  const okProc = { processExited: true, streamsClosed: true };
  const cleanClient = {
    name: 'clean',
    endedCleanly: true,
    streamError: null,
    socketError: null,
    stream: { pending: new Uint8Array(0) },
    rawChunks: [enc.encode('safe')],
    packets: [],
  };

  // F3: Secret split across stdout chunks while stderr interleaves noise between them!
  assert.throws(
    () => assertZeroLeaks({
      clients: [cleanClient],
      stdoutChunks: [enc.encode('line1 Sec'), enc.encode('retInterleaved#3! end')],
      stderrChunks: [enc.encode('[WARN] interleaved stderr noise')],
      procState: okProc,
      secrets: ['SecretInterleaved#3!'],
    }),
    /Native stdout leaked room password/u,
  );

  // F3: Secret split across stderr chunks while stdout interleaves noise
  assert.throws(
    () => assertZeroLeaks({
      clients: [cleanClient],
      stdoutChunks: [enc.encode('[INFO] normal stdout')],
      stderrChunks: [enc.encode('err Secret'), enc.encode('Stderr#4! tail')],
      procState: okProc,
      secrets: ['SecretStderr#4!'],
    }),
    /Native stderr leaked room password/u,
  );

  // Secret split across two TCP chunks
  const splitClient = {
    ...cleanClient,
    name: 'split',
    rawChunks: [enc.encode('prefix-Secret'), enc.encode('Split#1!-suffix')],
  };
  assert.throws(
    () => assertZeroLeaks({ clients: [splitClient], stdoutChunks: [], stderrChunks: [], procState: okProc, secrets: ['SecretSplit#1!'] }),
    /Contiguous raw TCP stream leaked/u,
  );

  // Secret hidden ONLY inside a Qt/zlib-compressed packet (absent from raw wire bytes!)
  const compressedSecret = 'ZlibOnlySecret#99!';
  const innerPayload = encodeCbor({
    padding: 'A'.repeat(256),
    settings: { gameMode: 'new_heg_mode', leaked: compressedSecret },
  });
  const compressedData = qCompress(innerPayload);
  const wireBytes = encodePacket('Observe', compressedData, 0x400 | 0x020 | 0x001 | PACKET_COMPRESSED);
  assert.equal(bytesContainUtf8(wireBytes, compressedSecret), false);
  const stream = new PacketStream();
  const packets = stream.push(wireBytes);
  assert.equal(packets.length, 1);
  assert.throws(
    () => assertZeroLeaks({
      clients: [{
        name: 'zlibClient',
        endedCleanly: true,
        streamError: null,
        socketError: null,
        stream,
        rawChunks: [wireBytes],
        packets,
      }],
      stdoutChunks: [],
      stderrChunks: [],
      procState: okProc,
      secrets: [compressedSecret],
    }),
    /Decoded\/decompressed packet Observe leaked room password/u,
  );

  // Unprocessed bytes left in PacketStream
  const pendingClient = {
    ...cleanClient,
    name: 'pending',
    stream: { pending: Uint8Array.of(0x84, 0x01) },
  };
  assert.throws(
    () => assertZeroLeaks({ clients: [pendingClient], stdoutChunks: [], stderrChunks: [], procState: okProc, secrets: ['SecretSplit#1!'] }),
    /unprocessed bytes remaining/iu,
  );
});

test('F4: malformed wire frame in ProbeClient rejects waiters safely without uncaught EventEmitter throw', async () => {
  const srv = net.createServer((sock) => {
    // Send invalid non-array CBOR byte (0x01 = integer 1, not a 4/6-element array)
    sock.write(Buffer.from([0x01]));
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  try {
    const client = await ProbeClient.connect('badWire', port);
    await assert.rejects(
      client.waitFor(() => true, 'any packet', 0, 2000),
      /Stream decode error: malformed packet header/u,
    );
    assert.ok(client.streamError instanceof Error);
    assert.equal(client.endedCleanly, false);
    assert.throws(
      () => assertZeroLeaks({
        clients: [client],
        stdoutChunks: [],
        stderrChunks: [],
        procState: { processExited: true, streamsClosed: true },
        secrets: ['S'],
      }),
      /client stream decode error/u,
    );
  } finally {
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('R2, F1 & F2: build-candidate-linux.sh blocks production containment both ways, symlink/hardlink markers, and unsafe targets', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-build-guard-test-'));
  try {
    const fakeProd = path.join(tmp, 'custom-prod-root');
    fs.mkdirSync(fakeProd, { recursive: true });
    const prodFile = path.join(fakeProd, 'production-marker-target.txt');
    fs.writeFileSync(prodFile, VALID_MARKER_CONTENT, 'utf8');
    const symlinkToProd = path.join(tmp, 'link-to-prod');
    fs.symlinkSync(fakeProd, symlinkToProd);

    const runValidate = (outDir, extraEnv = {}) => spawnSync(
      'bash',
      [buildScript, '--out-dir', outDir, '--validate-out-dir-only'],
      { encoding: 'utf8', env: { ...process.env, ...extraEnv } },
    );

    // R2: Default production root & caller's custom FREEKILL_INSTALL_ROOT & symlink escape
    assert.notEqual(runValidate('/opt/freekill-hegemony').status, 0);
    assert.notEqual(runValidate('/opt/freekill-hegemony/candidate-sub').status, 0);
    const customDirect = runValidate(path.join(fakeProd, 'new-sub'), { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(customDirect.status, 0);
    assert.equal(fs.existsSync(path.join(fakeProd, 'new-sub')), false);
    assert.notEqual(runValidate(symlinkToProd, { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);
    assert.notEqual(runValidate(path.join(symlinkToProd, 'escaped-sub'), { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);
    assert.equal(fs.existsSync(path.join(fakeProd, 'escaped-sub')), false);

    // F1a: Symlink ownership marker pointing to a file inside production MUST be rejected!
    const symMarkerDir = path.join(tmp, 'sym-marker-dir');
    fs.mkdirSync(symMarkerDir, { recursive: true });
    fs.symlinkSync(prodFile, path.join(symMarkerDir, '.tqs-native-candidate-build-dir'));
    const symMarkerRes = runValidate(symMarkerDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(symMarkerRes.status, 0);
    assert.match(symMarkerRes.stderr, /Refusing symlink ownership marker/u);

    // F1b: Hardlink ownership marker MUST be rejected!
    const hardMarkerDir = path.join(tmp, 'hard-marker-dir');
    fs.mkdirSync(hardMarkerDir, { recursive: true });
    fs.linkSync(prodFile, path.join(hardMarkerDir, '.tqs-native-candidate-build-dir'));
    const hardMarkerRes = runValidate(hardMarkerDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(hardMarkerRes.status, 0);
    assert.match(hardMarkerRes.stderr, /Refusing hardlinked ownership marker/u);

    // F1c: Tampered ownership marker content MUST be rejected!
    const badContentDir = path.join(tmp, 'bad-content-marker');
    fs.mkdirSync(badContentDir, { recursive: true });
    fs.writeFileSync(path.join(badContentDir, '.tqs-native-candidate-build-dir'), 'wrong-content\n', 'utf8');
    const badContentRes = runValidate(badContentDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(badContentRes.status, 0);
    assert.match(badContentRes.stderr, /content mismatch/u);

    // F1d: Symlink candidate-build-manifest.json or symlink src/ MUST be rejected!
    const symManifestDir = path.join(tmp, 'sym-manifest-dir');
    fs.mkdirSync(symManifestDir, { recursive: true });
    fs.writeFileSync(path.join(symManifestDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
    fs.symlinkSync(prodFile, path.join(symManifestDir, 'candidate-build-manifest.json'));
    const symManifestRes = runValidate(symManifestDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(symManifestRes.status, 0);
    assert.match(symManifestRes.stderr, /Refusing symlink build manifest/u);

    const symSrcDir = path.join(tmp, 'sym-src-dir');
    fs.mkdirSync(symSrcDir, { recursive: true });
    fs.writeFileSync(path.join(symSrcDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
    fs.symlinkSync(fakeProd, path.join(symSrcDir, 'src'));
    const symSrcRes = runValidate(symSrcDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(symSrcRes.status, 0);
    assert.match(symSrcRes.stderr, /Refusing symlink managed subdirectory src/u);

    // G1: Regular or hardlinked file at src or build (and symlink at build) MUST be rejected!
    for (const childName of ['src', 'build']) {
      const hardFileDir = path.join(tmp, `hard-file-${childName}`);
      fs.mkdirSync(hardFileDir, { recursive: true });
      fs.writeFileSync(path.join(hardFileDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
      fs.linkSync(prodFile, path.join(hardFileDir, childName));
      const hardFileRes = runValidate(hardFileDir, { FREEKILL_INSTALL_ROOT: fakeProd });
      assert.notEqual(hardFileRes.status, 0);
      assert.match(hardFileRes.stderr, new RegExp(`Refusing non-directory managed path ${childName}`, 'u'));
    }

    const symBuildDir = path.join(tmp, 'sym-build-dir');
    fs.mkdirSync(symBuildDir, { recursive: true });
    fs.writeFileSync(path.join(symBuildDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
    fs.symlinkSync(fakeProd, path.join(symBuildDir, 'build'));
    const symBuildRes = runValidate(symBuildDir, { FREEKILL_INSTALL_ROOT: fakeProd });
    assert.notEqual(symBuildRes.status, 0);
    assert.match(symBuildRes.stderr, /Refusing symlink managed subdirectory build/u);

    // F2: Output directory CONTAINING production root inside outDir/src/nested-prod MUST be rejected!
    const enclosingOutDir = path.join(tmp, 'enclosing-out');
    const nestedProd = path.join(enclosingOutDir, 'src', 'nested-prod');
    fs.mkdirSync(nestedProd, { recursive: true });
    fs.writeFileSync(path.join(enclosingOutDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
    const enclosingRes = runValidate(enclosingOutDir, { FREEKILL_INSTALL_ROOT: nestedProd });
    assert.notEqual(enclosingRes.status, 0);
    assert.match(enclosingRes.stderr, /intersecting production install root/u);

    // G2: FREEKILL_INSTALL_ROOT=/ MUST reject any candidate directory (commonpath === '/')
    const rootProdRes = runValidate(path.join(tmp, 'under-root'), { FREEKILL_INSTALL_ROOT: '/' });
    assert.notEqual(rootProdRes.status, 0);
    assert.match(rootProdRes.stderr, /intersecting production install root \(\/\)/u);

    // G2: Sibling prefix sharing name prefix with prod root (e.g. custom-prod-root-2) is NOT intersecting
    const siblingPrefixDir = path.join(tmp, 'custom-prod-root-2');
    assert.equal(runValidate(siblingPrefixDir, { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);

    // Foreign non-empty directory without marker rejected
    const foreignDir = path.join(tmp, 'foreign-dir');
    fs.mkdirSync(foreignDir, { recursive: true });
    fs.writeFileSync(path.join(foreignDir, 'important.txt'), 'keep-me', 'utf8');
    assert.notEqual(runValidate(foreignDir, { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);

    // Safe new dir & owned dir with exact marker accepted
    const safeNew = path.join(tmp, 'safe-candidate');
    assert.equal(runValidate(safeNew, { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);
    assert.equal(fs.existsSync(safeNew), false);

    const ownedDir = path.join(tmp, 'owned-candidate');
    fs.mkdirSync(ownedDir, { recursive: true });
    fs.writeFileSync(path.join(ownedDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');
    assert.equal(runValidate(ownedDir, { FREEKILL_INSTALL_ROOT: fakeProd }).status, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('R6 & R7: verifyBuildManifest validates binary SHA256, upstream commit, and all 17 patches', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-manifest-test-'));
  try {
    const baseline = loadExpectedBaseline();
    const fakeBin = path.join(tmp, 'freekill-asio');
    fs.writeFileSync(fakeBin, 'fake-native-elf-bytes-v1', 'utf8');
    const manifestPath = path.join(tmp, 'candidate-build-manifest.json');

    const validManifest = {
      schemaVersion: 1,
      binaryPath: 'build/freekill-asio',
      binarySha256: sha256File(fakeBin),
      upstreamAsioCommit: baseline.upstreamAsioCommit,
      patches: baseline.patches,
      compilerVersion: 'g++-14 (Ubuntu 14.2.0) 14.2.0',
      cmakeVersion: 'cmake version 4.1.1',
      builtAtUtc: '2026-12-13T14:00:00Z',
    };
    fs.writeFileSync(manifestPath, JSON.stringify(validManifest, null, 2), 'utf8');

    const verified = verifyBuildManifest({ manifestPath, binaryPath: fakeBin, baseline });
    assert.equal(verified.verified, true);
    assert.equal(verified.binarySha256, validManifest.binarySha256);
    assert.equal(verified.patchCount, baseline.patches.length);

    fs.writeFileSync(fakeBin, 'tampered-binary-bytes', 'utf8');
    assert.throws(() => verifyBuildManifest({ manifestPath, binaryPath: fakeBin, baseline }), /Binary SHA256 mismatch/u);
    fs.writeFileSync(fakeBin, 'fake-native-elf-bytes-v1', 'utf8');

    fs.writeFileSync(manifestPath, JSON.stringify({ ...validManifest, upstreamAsioCommit: '0'.repeat(40) }), 'utf8');
    assert.throws(() => verifyBuildManifest({ manifestPath, binaryPath: fakeBin, baseline }), /upstream commit/u);

    const driftedPatches = baseline.patches.map((p, idx) => (idx === 0 ? { ...p, sha256: 'f'.repeat(64) } : p));
    fs.writeFileSync(manifestPath, JSON.stringify({ ...validManifest, patches: driftedPatches }), 'utf8');
    assert.throws(() => verifyBuildManifest({ manifestPath, binaryPath: fakeBin, baseline }), /patch digest mismatch/u);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('F7: CI build-safety workflow runs room-password-live-probe.test.mjs and syntax-checks the probe', () => {
  const workflow = fs.readFileSync(path.join(repoRoot, '.github/workflows/build-safety.yml'), 'utf8');
  assert.match(workflow, /room-password-live-probe\.mjs/u);
  assert.match(workflow, /room-password-live-probe/u);
  assert.match(workflow, /node --test deploy\/freekill-native\/qa\/\{[^}]*room-password-live-probe[^}]*\}\.test\.mjs/u);
});

test('H1, H1.1 & H1.2: build-candidate-linux.sh validates real Git repos and rejects intersecting repos, worktrees, separate-git-dir, multi-level alternates, symlinked objects, and invalid repos', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-source-repo-guard-test-'));
  const git = (args, cwd) => {
    const res = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'TQS QA',
        GIT_AUTHOR_EMAIL: 'qa@example.invalid',
        GIT_COMMITTER_NAME: 'TQS QA',
        GIT_COMMITTER_EMAIL: 'qa@example.invalid',
      },
    });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const initRealRepo = (dir, sentinelText) => {
    fs.mkdirSync(dir, { recursive: true });
    git(['init', '-q'], dir);
    fs.writeFileSync(path.join(dir, 'sentinel.txt'), sentinelText, 'utf8');
    git(['add', 'sentinel.txt'], dir);
    git(['commit', '-q', '-m', 'init'], dir);
  };

  try {
    const fakeProd = path.join(tmp, 'prod');
    fs.mkdirSync(fakeProd, { recursive: true });

    const outDir = path.join(tmp, 'candidate');
    const repoInSrc = path.join(outDir, 'src', 'input-repo');
    const repoInBuild = path.join(outDir, 'build', 'input-repo');
    const externalRepo = path.join(tmp, 'external-repo');
    const externalSubdir = path.join(externalRepo, 'subdir');
    const externalBareRepo = path.join(tmp, 'external-bare.git');
    const nonGitDir = path.join(tmp, 'plain-non-git-dir');

    initRealRepo(repoInSrc, 'keep-src');
    initRealRepo(repoInBuild, 'keep-build');
    initRealRepo(externalRepo, 'keep-external');
    fs.mkdirSync(externalSubdir, { recursive: true });
    fs.mkdirSync(externalBareRepo, { recursive: true });
    git(['init', '-q', '--bare'], externalBareRepo);
    fs.mkdirSync(nonGitDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');

    const linkToSrcRepo = path.join(tmp, 'link-to-src-repo');
    const linkToBuildRepo = path.join(tmp, 'link-to-build-repo');
    fs.symlinkSync(repoInSrc, linkToSrcRepo);
    fs.symlinkSync(repoInBuild, linkToBuildRepo);

    // H1.1a: Linked worktree OUTSIDE candidate whose main repo metadata is INSIDE candidate/src!
    const linkedWtExternal = path.join(tmp, 'linked-wt-with-meta-in-src');
    git(['worktree', 'add', '-q', '-b', 'wt-in-src', linkedWtExternal], repoInSrc);
    const mainGitHeadBefore = fs.readFileSync(path.join(repoInSrc, '.git', 'HEAD'), 'utf8');

    // H1.1b: Separate-git-dir repo whose worktree is OUTSIDE candidate while metadata is INSIDE candidate/build!
    const sepWorktree = path.join(tmp, 'sep-worktree-outside');
    const sepGitDirInBuild = path.join(outDir, 'build', 'sep-git-meta');
    fs.mkdirSync(sepWorktree, { recursive: true });
    git(['init', '-q', `--separate-git-dir=${sepGitDirInBuild}`], sepWorktree);
    fs.writeFileSync(path.join(sepWorktree, 'sentinel.txt'), 'keep-sep', 'utf8');
    git(['add', 'sentinel.txt'], sepWorktree);
    git(['commit', '-q', '-m', 'sep-init'], sepWorktree);
    const sepGitHeadBefore = fs.readFileSync(path.join(sepGitDirInBuild, 'HEAD'), 'utf8');

    // H1.1c & H1.2a: Direct AND multi-level transitive shared clones referencing alternates inside candidate/src!
    const sharedCloneOutside = path.join(tmp, 'shared-clone-outside');
    git(['clone', '-q', '--shared', repoInSrc, sharedCloneOutside], tmp);
    const sharedLeafOutside = path.join(tmp, 'shared-leaf-outside');
    git(['clone', '-q', '--shared', sharedCloneOutside, sharedLeafOutside], tmp);

    // H1.2b: External Git repo whose .git/objects is a symlink pointing inside candidate/build!
    const symlinkObjRepo = path.join(tmp, 'external-symlink-objects-repo');
    initRealRepo(symlinkObjRepo, 'keep-sym-obj');
    const objectsInBuild = path.join(outDir, 'build', 'symlinked-objects-store');
    fs.renameSync(path.join(symlinkObjRepo, '.git', 'objects'), objectsInBuild);
    fs.symlinkSync(objectsInBuild, path.join(symlinkObjRepo, '.git', 'objects'));

    // H1.2c: External Git repo whose .git/objects/pack is a symlink pointing inside candidate/build!
    const symlinkPackRepo = path.join(tmp, 'external-symlink-pack-repo');
    initRealRepo(symlinkPackRepo, 'keep-sym-pack');
    const packInBuild = path.join(outDir, 'build', 'symlinked-pack-store');
    fs.renameSync(path.join(symlinkPackRepo, '.git', 'objects', 'pack'), packInBuild);
    fs.symlinkSync(packInBuild, path.join(symlinkPackRepo, '.git', 'objects', 'pack'));

    // Independent linked worktree, separate-git-dir, and multi-level shared clone (fully outside candidate)
    const independentWt = path.join(tmp, 'independent-linked-wt');
    git(['worktree', 'add', '-q', '-b', 'wt-ext', independentWt], externalRepo);

    const independentSepWt = path.join(tmp, 'independent-sep-wt');
    const independentSepGit = path.join(tmp, 'independent-sep-git');
    fs.mkdirSync(independentSepWt, { recursive: true });
    git(['init', '-q', `--separate-git-dir=${independentSepGit}`], independentSepWt);

    const independentSharedMid = path.join(tmp, 'independent-shared-mid');
    const independentSharedLeaf = path.join(tmp, 'independent-shared-leaf');
    git(['clone', '-q', '--shared', externalRepo, independentSharedMid], tmp);
    git(['clone', '-q', '--shared', independentSharedMid, independentSharedLeaf], tmp);

    const runValidate = (targetOut, sourceRepo) => spawnSync(
      'bash',
      [buildScript, '--out-dir', targetOut, '--source-repo', sourceRepo, '--validate-out-dir-only'],
      { encoding: 'utf8', env: { ...process.env, FREEKILL_INSTALL_ROOT: fakeProd } },
    );

    // 1. Invalid non-Git directory & non-root subdirectory MUST be rejected
    const nonGitRes = runValidate(outDir, nonGitDir);
    assert.notEqual(nonGitRes.status, 0);
    assert.match(nonGitRes.stderr, /not a valid Git repository/u);

    const subdirRes = runValidate(outDir, externalSubdir);
    assert.notEqual(subdirRes.status, 0);
    assert.match(subdirRes.stderr, /Git repository root, not a subdirectory/u);

    // 2. Normal repo inside outDir/src or outDir/build MUST be rejected (sentinel preserved)
    const inSrcRes = runValidate(outDir, repoInSrc);
    assert.notEqual(inSrcRes.status, 0);
    assert.match(inSrcRes.stderr, /intersecting managed build path/u);
    assert.equal(fs.readFileSync(path.join(repoInSrc, 'sentinel.txt'), 'utf8'), 'keep-src');

    const inBuildRes = runValidate(outDir, repoInBuild);
    assert.notEqual(inBuildRes.status, 0);
    assert.match(inBuildRes.stderr, /intersecting managed build path/u);
    assert.equal(fs.readFileSync(path.join(repoInBuild, 'sentinel.txt'), 'utf8'), 'keep-build');

    // 3. Symlink --source-repo pointing into outDir/src or outDir/build MUST be rejected
    assert.notEqual(runValidate(outDir, linkToSrcRepo).status, 0);
    assert.notEqual(runValidate(outDir, linkToBuildRepo).status, 0);

    // 4. --out-dir inside --source-repo MUST be rejected
    const outInsideRepo = path.join(externalRepo, 'nested-out');
    const nestedOutRes = runValidate(outInsideRepo, externalRepo);
    assert.notEqual(nestedOutRes.status, 0);
    assert.match(nestedOutRes.stderr, /intersecting managed build path/u);

    // 5. H1.1: Linked worktree outside candidate with Git metadata inside candidate/src MUST be rejected
    const wtRes = runValidate(outDir, linkedWtExternal);
    assert.notEqual(wtRes.status, 0);
    assert.match(wtRes.stderr, /intersecting managed build path/u);
    assert.equal(fs.readFileSync(path.join(repoInSrc, '.git', 'HEAD'), 'utf8'), mainGitHeadBefore);
    assert.equal(fs.readFileSync(path.join(linkedWtExternal, 'sentinel.txt'), 'utf8'), 'keep-src');

    // 6. H1.1: Separate-git-dir repo outside candidate with metadata inside candidate/build MUST be rejected
    const sepRes = runValidate(outDir, sepWorktree);
    assert.notEqual(sepRes.status, 0);
    assert.match(sepRes.stderr, /intersecting managed build path/u);
    assert.equal(fs.readFileSync(path.join(sepGitDirInBuild, 'HEAD'), 'utf8'), sepGitHeadBefore);
    assert.equal(fs.readFileSync(path.join(sepWorktree, 'sentinel.txt'), 'utf8'), 'keep-sep');

    // 7. H1.1 & H1.2a: Direct AND multi-level shared clones referencing alternates inside candidate/src MUST be rejected
    const sharedRes = runValidate(outDir, sharedCloneOutside);
    assert.notEqual(sharedRes.status, 0);
    assert.match(sharedRes.stderr, /intersecting managed build path/u);

    const sharedLeafRes = runValidate(outDir, sharedLeafOutside);
    assert.notEqual(sharedLeafRes.status, 0);
    assert.match(sharedLeafRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', sharedLeafOutside, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // 8. H1.2b & H1.2c: External repo with symlinked .git/objects or .git/objects/pack inside candidate/build MUST be rejected
    const symObjRes = runValidate(outDir, symlinkObjRepo);
    assert.notEqual(symObjRes.status, 0);
    assert.match(symObjRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', symlinkObjRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    const symPackRes = runValidate(outDir, symlinkPackRepo);
    assert.notEqual(symPackRes.status, 0);
    assert.match(symPackRes.stderr, /intersecting managed build path/u);

    // 9. Independent valid Git repos (normal, bare, linked worktree, separate-git-dir, multi-level shared) MUST be accepted
    for (const [label, repoPath] of [
      ['normal', externalRepo],
      ['bare', externalBareRepo],
      ['linked worktree', independentWt],
      ['separate-git-dir', independentSepWt],
      ['independent multi-level shared clone', independentSharedLeaf],
    ]) {
      const okRes = runValidate(outDir, repoPath);
      assert.equal(okRes.status, 0, `${label} repo should be accepted: ${okRes.stderr}`);
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('H1.3: build-candidate-linux.sh recursively rejects deep symlinks in loose objects, pack/idx files, refs, alternates, chained dirs, .git pointer, and loops; accepts safe external symlinks and archives before delete', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-h13-git-walk-test-'));
  const git = (args, cwd) => {
    const res = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'TQS QA',
        GIT_AUTHOR_EMAIL: 'qa@example.invalid',
        GIT_COMMITTER_NAME: 'TQS QA',
        GIT_COMMITTER_EMAIL: 'qa@example.invalid',
      },
    });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const initRealRepo = (dir, sentinelText) => {
    fs.mkdirSync(dir, { recursive: true });
    git(['init', '-q'], dir);
    fs.writeFileSync(path.join(dir, 'sentinel.txt'), sentinelText, 'utf8');
    git(['add', 'sentinel.txt'], dir);
    git(['commit', '-q', '-m', 'init'], dir);
  };
  const findLooseObjDir = (objectsDir) => {
    const entry = fs.readdirSync(objectsDir).find((name) => /^[0-9a-f]{2}$/u.test(name));
    assert.ok(entry, `expected a 2-hex loose object directory in ${objectsDir}`);
    return entry;
  };

  try {
    const fakeProd = path.join(tmp, 'prod');
    const outDir = path.join(tmp, 'candidate');
    const buildDir = path.join(outDir, 'build');
    const safeExternal = path.join(tmp, 'safe-external-targets');
    fs.mkdirSync(fakeProd, { recursive: true });
    fs.mkdirSync(buildDir, { recursive: true });
    fs.mkdirSync(safeExternal, { recursive: true });
    fs.writeFileSync(path.join(outDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');

    const runValidate = (sourceRepo) => spawnSync(
      'bash',
      [buildScript, '--out-dir', outDir, '--source-repo', sourceRepo, '--validate-out-dir-only'],
      { encoding: 'utf8', env: { ...process.env, FREEKILL_INSTALL_ROOT: fakeProd } },
    );

    // H1.3a: Symlinked loose object directory .git/objects/<xx>/ -> candidate/build/
    const looseObjRepo = path.join(tmp, 'loose-obj-repo');
    initRealRepo(looseObjRepo, 'loose-obj-sentinel');
    const looseHex = findLooseObjDir(path.join(looseObjRepo, '.git', 'objects'));
    const movedLoose = path.join(buildDir, `loose-${looseHex}`);
    fs.renameSync(path.join(looseObjRepo, '.git', 'objects', looseHex), movedLoose);
    fs.symlinkSync(movedLoose, path.join(looseObjRepo, '.git', 'objects', looseHex));
    assert.equal(spawnSync('git', ['-C', looseObjRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const looseRes = runValidate(looseObjRepo);
    assert.notEqual(looseRes.status, 0, 'symlinked loose object dir into candidate/build MUST be rejected');
    assert.match(looseRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', looseObjRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.3b (pack): Symlinked individual .git/objects/pack/*.pack -> candidate/build/
    const packFileRepo = path.join(tmp, 'pack-file-repo');
    initRealRepo(packFileRepo, 'pack-file-sentinel');
    git(['gc', '-q'], packFileRepo);
    const packDir = path.join(packFileRepo, '.git', 'objects', 'pack');
    const packName = fs.readdirSync(packDir).find((name) => name.endsWith('.pack'));
    assert.ok(packName, 'expected .pack file after git gc');
    const movedPack = path.join(buildDir, packName);
    fs.renameSync(path.join(packDir, packName), movedPack);
    fs.symlinkSync(movedPack, path.join(packDir, packName));
    assert.equal(spawnSync('git', ['-C', packFileRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const packRes = runValidate(packFileRepo);
    assert.notEqual(packRes.status, 0, 'symlinked .pack file into candidate/build MUST be rejected');
    assert.match(packRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', packFileRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.3b (idx): Symlinked individual .git/objects/pack/*.idx -> candidate/build/
    const idxFileRepo = path.join(tmp, 'idx-file-repo');
    initRealRepo(idxFileRepo, 'idx-file-sentinel');
    git(['gc', '-q'], idxFileRepo);
    const idxDir = path.join(idxFileRepo, '.git', 'objects', 'pack');
    const idxName = fs.readdirSync(idxDir).find((name) => name.endsWith('.idx'));
    assert.ok(idxName, 'expected .idx file after git gc');
    const movedIdx = path.join(buildDir, idxName);
    fs.renameSync(path.join(idxDir, idxName), movedIdx);
    fs.symlinkSync(movedIdx, path.join(idxDir, idxName));
    const idxRes = runValidate(idxFileRepo);
    assert.notEqual(idxRes.status, 0, 'symlinked .idx file into candidate/build MUST be rejected');
    assert.match(idxRes.stderr, /intersecting managed build path/u);

    // H1.3c: Symlinked individual branch ref .git/refs/heads/<branch> -> candidate/build/
    const refFileRepo = path.join(tmp, 'ref-file-repo');
    initRealRepo(refFileRepo, 'ref-file-sentinel');
    const branchName = git(['symbolic-ref', '--short', 'HEAD'], refFileRepo);
    const refPath = path.join(refFileRepo, '.git', 'refs', 'heads', branchName);
    const movedRef = path.join(buildDir, `ref-${branchName}`);
    fs.renameSync(refPath, movedRef);
    fs.symlinkSync(movedRef, refPath);
    assert.equal(spawnSync('git', ['-C', refFileRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const refRes = runValidate(refFileRepo);
    assert.notEqual(refRes.status, 0, 'symlinked branch ref into candidate/build MUST be rejected');
    assert.match(refRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', refFileRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.3d (alternate): Symlinked loose object dir inside a transitive alternate object store
    const altBase = path.join(tmp, 'alt-deep-base');
    initRealRepo(altBase, 'alt-deep-sentinel');
    const altBaseHex = findLooseObjDir(path.join(altBase, '.git', 'objects'));
    const movedAltLoose = path.join(buildDir, `alt-loose-${altBaseHex}`);
    fs.renameSync(path.join(altBase, '.git', 'objects', altBaseHex), movedAltLoose);
    fs.symlinkSync(movedAltLoose, path.join(altBase, '.git', 'objects', altBaseHex));
    const altMid = path.join(tmp, 'alt-deep-mid');
    const altLeaf = path.join(tmp, 'alt-deep-leaf');
    git(['clone', '-q', '--shared', altBase, altMid], tmp);
    git(['clone', '-q', '--shared', altMid, altLeaf], tmp);
    assert.equal(spawnSync('git', ['-C', altLeaf, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const altRes = runValidate(altLeaf);
    assert.notEqual(altRes.status, 0, 'symlink inside transitive alternate object store MUST be rejected');
    assert.match(altRes.stderr, /intersecting managed build path/u);

    // H1.3d (chained): .git/objects -> safe external dir, which contains a loose dir symlink -> candidate/build/
    const chainedRepo = path.join(tmp, 'chained-symlink-repo');
    initRealRepo(chainedRepo, 'chained-sentinel');
    const safeObjectsDir = path.join(safeExternal, 'chained-objects');
    fs.renameSync(path.join(chainedRepo, '.git', 'objects'), safeObjectsDir);
    fs.symlinkSync(safeObjectsDir, path.join(chainedRepo, '.git', 'objects'));
    const chainedHex = findLooseObjDir(safeObjectsDir);
    const movedChainedLoose = path.join(buildDir, `chained-${chainedHex}`);
    fs.renameSync(path.join(safeObjectsDir, chainedHex), movedChainedLoose);
    fs.symlinkSync(movedChainedLoose, path.join(safeObjectsDir, chainedHex));
    const chainedRes = runValidate(chainedRepo);
    assert.notEqual(chainedRes.status, 0, 'deep symlink inside symlinked external objects dir MUST be rejected');
    assert.match(chainedRes.stderr, /intersecting managed build path/u);

    // H1.3e (.git pointer symlink): worktree/.git -> candidate/build/dotgit-pointer pointing to safe metadata
    const dotGitPtrRepo = path.join(tmp, 'dotgit-ptr-repo');
    const safeMetaDir = path.join(safeExternal, 'safe-sep-meta');
    fs.mkdirSync(dotGitPtrRepo, { recursive: true });
    git(['init', '-q', `--separate-git-dir=${safeMetaDir}`], dotGitPtrRepo);
    const movedDotGit = path.join(buildDir, 'dotgit-pointer');
    fs.renameSync(path.join(dotGitPtrRepo, '.git'), movedDotGit);
    fs.symlinkSync(movedDotGit, path.join(dotGitPtrRepo, '.git'));
    const dotGitRes = runValidate(dotGitPtrRepo);
    assert.notEqual(dotGitRes.status, 0, 'symlinked .git pointer inside candidate/build MUST be rejected');
    assert.match(dotGitRes.stderr, /intersecting managed build path/u);

    // H1.3e (loop): Symlink loop inside .git/refs/ MUST fail closed (ELOOP)
    const loopRepo = path.join(tmp, 'symlink-loop-repo');
    initRealRepo(loopRepo, 'loop-sentinel');
    fs.symlinkSync('loop-b', path.join(loopRepo, '.git', 'refs', 'loop-a'));
    fs.symlinkSync('loop-a', path.join(loopRepo, '.git', 'refs', 'loop-b'));
    const loopRes = runValidate(loopRepo);
    assert.notEqual(loopRes.status, 0, 'symlink loop inside Git metadata MUST fail closed');
    assert.match(loopRes.stderr, /Unable to resolve Git metadata symlink target/u);

    // H1.3f: Independent repo with SAFE symlinks (loose object dir, .pack, branch ref) outside candidate MUST be accepted
    const safeSymRepo = path.join(tmp, 'safe-sym-repo');
    initRealRepo(safeSymRepo, 'safe-sym-sentinel');
    const safeLooseHex = findLooseObjDir(path.join(safeSymRepo, '.git', 'objects'));
    const safeLooseTarget = path.join(safeExternal, `safe-loose-${safeLooseHex}`);
    fs.renameSync(path.join(safeSymRepo, '.git', 'objects', safeLooseHex), safeLooseTarget);
    fs.symlinkSync(safeLooseTarget, path.join(safeSymRepo, '.git', 'objects', safeLooseHex));
    const safeBranch = git(['symbolic-ref', '--short', 'HEAD'], safeSymRepo);
    const safeRefPath = path.join(safeSymRepo, '.git', 'refs', 'heads', safeBranch);
    const safeRefTarget = path.join(safeExternal, `safe-ref-${safeBranch}`);
    fs.renameSync(safeRefPath, safeRefTarget);
    fs.symlinkSync(safeRefTarget, safeRefPath);
    const safeRes = runValidate(safeSymRepo);
    assert.equal(safeRes.status, 0, `independent repo with safe external symlinks should pass: ${safeRes.stderr}`);
    assert.equal(spawnSync('git', ['-C', safeSymRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.3g: Defense-in-depth script contract: archive pinned commit BEFORE deleting src/build, using portable mktemp
    const scriptSource = fs.readFileSync(buildScript, 'utf8');
    const archiveIdx = scriptSource.indexOf('git -C "$SOURCE_REPO" archive --format=tar --output="$TMP_ARCHIVE" "$FREEKILL_ASIO_SOURCE_COMMIT"');
    const deleteIdx = scriptSource.indexOf('rm -rf "$SRC_DIR" "$BUILD_DIR"', archiveIdx);
    assert.ok(archiveIdx > 0, 'expected git archive into TMP_ARCHIVE');
    assert.ok(deleteIdx > archiveIdx, 'expected git archive to run BEFORE rm -rf "$SRC_DIR" "$BUILD_DIR"');
    assert.match(scriptSource, /mktemp "\$OUT_REAL\/\.src-archive\.tar\.XXXXXX"/u);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('H1.4: build-candidate-linux.sh rejects intermediate symlink hops and path components traversing OUT_REAL even when final targets lie outside, while accepting multi-hop chains wholly outside OUT_REAL', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-h14-transit-symlink-test-'));
  const git = (args, cwd) => {
    const res = spawnSync('git', args, {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        GIT_AUTHOR_NAME: 'TQS QA',
        GIT_AUTHOR_EMAIL: 'qa@example.invalid',
        GIT_COMMITTER_NAME: 'TQS QA',
        GIT_COMMITTER_EMAIL: 'qa@example.invalid',
      },
    });
    assert.equal(res.status, 0, `git ${args.join(' ')} failed: ${res.stderr}`);
    return res.stdout.trim();
  };
  const initRealRepo = (dir, sentinelText) => {
    fs.mkdirSync(dir, { recursive: true });
    git(['init', '-q'], dir);
    fs.writeFileSync(path.join(dir, 'sentinel.txt'), sentinelText, 'utf8');
    git(['add', 'sentinel.txt'], dir);
    git(['commit', '-q', '-m', 'init'], dir);
  };

  try {
    const fakeProd = path.join(tmp, 'prod');
    const outDir = path.join(tmp, 'candidate');
    const buildDir = path.join(outDir, 'build');
    const outsideDir = path.join(tmp, 'outside-safe');
    fs.mkdirSync(fakeProd, { recursive: true });
    fs.mkdirSync(buildDir, { recursive: true });
    fs.mkdirSync(outsideDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT, 'utf8');

    const runValidate = (sourceRepo) => spawnSync(
      'bash',
      [buildScript, '--out-dir', outDir, '--source-repo', sourceRepo, '--validate-out-dir-only'],
      { encoding: 'utf8', env: { ...process.env, FREEKILL_INSTALL_ROOT: fakeProd } },
    );

    // H1.4a: Exact reviewer repro — source/.git/objects/pack/*.pack -> outside.pack -> candidate/build/transit.pack -> original.pack
    const packTransitRepo = path.join(tmp, 'pack-transit-repo');
    initRealRepo(packTransitRepo, 'pack-transit-sentinel');
    git(['gc', '-q'], packTransitRepo);
    const packDir = path.join(packTransitRepo, '.git', 'objects', 'pack');
    const packName = fs.readdirSync(packDir).find((name) => name.endsWith('.pack'));
    assert.ok(packName, 'expected .pack file after git gc');
    const originalPack = path.join(outsideDir, `original-${packName}`);
    const transitPack = path.join(buildDir, `transit-${packName}`);
    const outsideHopPack = path.join(outsideDir, `hop-${packName}`);
    fs.renameSync(path.join(packDir, packName), originalPack);
    fs.symlinkSync(originalPack, transitPack);
    fs.symlinkSync(transitPack, outsideHopPack);
    fs.symlinkSync(outsideHopPack, path.join(packDir, packName));
    assert.equal(spawnSync('git', ['-C', packTransitRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const packTransitRes = runValidate(packTransitRepo);
    assert.notEqual(packTransitRes.status, 0, 'transit .pack symlink through candidate/build MUST be rejected');
    assert.match(packTransitRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', packTransitRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.4b: Intermediate directory component passing through OUT_REAL directly (not even src/build)
    // source/.git/objects/pack -> outside-dir/sub where outside-dir -> candidate/transit-dir and transit-dir/sub -> original-pack-dir
    const dirTransitRepo = path.join(tmp, 'dir-transit-repo');
    initRealRepo(dirTransitRepo, 'dir-transit-sentinel');
    git(['gc', '-q'], dirTransitRepo);
    const origPackDir = path.join(outsideDir, 'orig-pack-dir');
    const transitContainer = path.join(outDir, 'transit-dir');
    fs.mkdirSync(transitContainer, { recursive: true });
    fs.renameSync(path.join(dirTransitRepo, '.git', 'objects', 'pack'), origPackDir);
    fs.symlinkSync(origPackDir, path.join(transitContainer, 'sub'));
    const outsideDirHop = path.join(outsideDir, 'outside-dir-hop');
    fs.symlinkSync(transitContainer, outsideDirHop);
    fs.symlinkSync(path.join(outsideDirHop, 'sub'), path.join(dirTransitRepo, '.git', 'objects', 'pack'));
    assert.equal(spawnSync('git', ['-C', dirTransitRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const dirTransitRes = runValidate(dirTransitRepo);
    assert.notEqual(dirTransitRes.status, 0, 'intermediate directory symlink traversing OUT_REAL MUST be rejected');
    assert.match(dirTransitRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', dirTransitRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.4c: Relative '..' bounce entering candidate/build and stepping back out to a file outside candidate
    const dotDotRepo = path.join(tmp, 'dotdot-bounce-repo');
    initRealRepo(dotDotRepo, 'dotdot-sentinel');
    const dotDotBranch = git(['symbolic-ref', '--short', 'HEAD'], dotDotRepo);
    const dotDotRef = path.join(dotDotRepo, '.git', 'refs', 'heads', dotDotBranch);
    const origRef = path.join(outsideDir, `dotdot-orig-${dotDotBranch}`);
    fs.renameSync(dotDotRef, origRef);
    // Literal un-normalized relative path (path.join would collapse candidate/build/../.. beforehand!)
    fs.symlinkSync(
      `../../../../candidate/build/../../outside-safe/dotdot-orig-${dotDotBranch}`,
      dotDotRef,
    );
    assert.equal(spawnSync('git', ['-C', dotDotRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const dotDotRes = runValidate(dotDotRepo);
    assert.notEqual(dotDotRes.status, 0, 'relative .. path bouncing through candidate/build MUST be rejected');
    assert.match(dotDotRes.stderr, /intersecting managed build path/u);
    assert.equal(spawnSync('git', ['-C', dotDotRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);

    // H1.4d (1): gitdir: pointer passing through transit symlink in candidate/build
    const sepTransitWt = path.join(tmp, 'sep-transit-wt');
    const sepRealMeta = path.join(outsideDir, 'sep-real-meta');
    fs.mkdirSync(sepTransitWt, { recursive: true });
    git(['init', '-q', `--separate-git-dir=${sepRealMeta}`], sepTransitWt);
    fs.writeFileSync(path.join(sepTransitWt, 'sentinel.txt'), 'sep-transit', 'utf8');
    git(['add', 'sentinel.txt'], sepTransitWt);
    git(['commit', '-q', '-m', 'init'], sepTransitWt);
    const transitMeta = path.join(buildDir, 'transit-meta');
    const outsideMetaHop = path.join(outsideDir, 'outside-meta-hop');
    fs.symlinkSync(sepRealMeta, transitMeta);
    fs.symlinkSync(transitMeta, outsideMetaHop);
    fs.writeFileSync(path.join(sepTransitWt, '.git'), `gitdir: ${outsideMetaHop}\n`, 'utf8');
    assert.equal(spawnSync('git', ['-C', sepTransitWt, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const sepTransitRes = runValidate(sepTransitWt);
    assert.notEqual(sepTransitRes.status, 0, 'gitdir: pointer traversing candidate/build MUST be rejected');
    assert.match(sepTransitRes.stderr, /intersecting managed build path/u);

    // H1.4d (2): info/alternates entry passing through transit symlink in candidate/build
    const altBaseSafe = path.join(outsideDir, 'alt-base-safe');
    initRealRepo(altBaseSafe, 'alt-base-safe');
    const altTransitClone = path.join(tmp, 'alt-transit-clone');
    git(['clone', '-q', '--shared', altBaseSafe, altTransitClone], tmp);
    const transitAlt = path.join(buildDir, 'transit-alt-objects');
    const outsideAltHop = path.join(outsideDir, 'outside-alt-hop');
    fs.symlinkSync(path.join(altBaseSafe, '.git', 'objects'), transitAlt);
    fs.symlinkSync(transitAlt, outsideAltHop);
    fs.writeFileSync(
      path.join(altTransitClone, '.git', 'objects', 'info', 'alternates'),
      `${outsideAltHop}\n`,
      'utf8',
    );
    assert.equal(spawnSync('git', ['-C', altTransitClone, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
    const altTransitRes = runValidate(altTransitClone);
    assert.notEqual(altTransitRes.status, 0, 'info/alternates entry traversing candidate/build MUST be rejected');
    assert.match(altTransitRes.stderr, /intersecting managed build path/u);

    // H1.4d (3): local git config [include] passing through transit symlink in candidate/build
    const cfgTransitRepo = path.join(tmp, 'cfg-transit-repo');
    initRealRepo(cfgTransitRepo, 'cfg-transit-sentinel');
    const origExtraCfg = path.join(outsideDir, 'extra-safe.gitconfig');
    const transitCfg = path.join(buildDir, 'transit.gitconfig');
    const outsideCfgHop = path.join(outsideDir, 'hop.gitconfig');
    fs.writeFileSync(origExtraCfg, '[user]\n\tname = Safe Config\n', 'utf8');
    fs.symlinkSync(origExtraCfg, transitCfg);
    fs.symlinkSync(transitCfg, outsideCfgHop);
    fs.appendFileSync(path.join(cfgTransitRepo, '.git', 'config'), `\n[include]\n\tpath = ${outsideCfgHop}\n`, 'utf8');
    const cfgTransitRes = runValidate(cfgTransitRepo);
    assert.notEqual(cfgTransitRes.status, 0, 'local git config [include] traversing candidate/build MUST be rejected');
    assert.match(cfgTransitRes.stderr, /intersecting managed build path/u);

    // H1.4d (4): --source-repo CLI path itself traversing transit symlink in candidate/build
    const cliTransitLink = path.join(buildDir, 'transit-cli-repo');
    const outsideCliHop = path.join(outsideDir, 'outside-cli-repo-hop');
    fs.symlinkSync(altBaseSafe, cliTransitLink);
    fs.symlinkSync(cliTransitLink, outsideCliHop);
    const cliTransitRes = runValidate(outsideCliHop);
    assert.notEqual(cliTransitRes.status, 0, '--source-repo CLI path traversing candidate/build MUST be rejected');
    assert.match(cliTransitRes.stderr, /intersecting managed build path/u);

    // H1.4e: Valid multi-hop file AND directory symlink chains wholly outside OUT_REAL MUST be accepted
    const validChainRepo = path.join(tmp, 'valid-chain-repo');
    initRealRepo(validChainRepo, 'valid-chain-sentinel');
    git(['gc', '-q'], validChainRepo);
    const vcPackDir = path.join(validChainRepo, '.git', 'objects', 'pack');
    const vcPackName = fs.readdirSync(vcPackDir).find((name) => name.endsWith('.pack'));
    assert.ok(vcPackName, 'expected .pack in validChainRepo');
    const safeOrigPack = path.join(outsideDir, `valid-orig-${vcPackName}`);
    const safeHop1 = path.join(outsideDir, `valid-hop1-${vcPackName}`);
    const safeHop2 = path.join(outsideDir, `valid-hop2-${vcPackName}`);
    fs.renameSync(path.join(vcPackDir, vcPackName), safeOrigPack);
    fs.symlinkSync(safeOrigPack, safeHop2);
    fs.symlinkSync(safeHop2, safeHop1);
    fs.symlinkSync(safeHop1, path.join(vcPackDir, vcPackName));

    // Create a fresh loose branch ref after git gc (gc packs the initial branch into packed-refs)
    const vcBranch = 'valid-chain-branch';
    git(['branch', vcBranch, 'HEAD'], validChainRepo);
    const vcRefPath = path.join(validChainRepo, '.git', 'refs', 'heads', vcBranch);
    const safeRefDirReal = path.join(outsideDir, 'safe-ref-dir-real');
    const safeRefDirHop1 = path.join(outsideDir, 'safe-ref-dir-hop1');
    const safeRefDirHop2 = path.join(outsideDir, 'safe-ref-dir-hop2');
    fs.mkdirSync(safeRefDirReal, { recursive: true });
    fs.renameSync(vcRefPath, path.join(safeRefDirReal, vcBranch));
    fs.symlinkSync(safeRefDirReal, safeRefDirHop2);
    fs.symlinkSync(safeRefDirHop2, safeRefDirHop1);
    fs.symlinkSync(path.join(safeRefDirHop1, vcBranch), vcRefPath);

    const validChainRes = runValidate(validChainRepo);
    assert.equal(validChainRes.status, 0, `valid multi-hop external chain should be accepted: ${validChainRes.stderr}`);
    assert.equal(spawnSync('git', ['-C', validChainRepo, 'archive', 'HEAD'], { stdio: 'ignore' }).status, 0);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

function withGitConfigFixture(callback) {
  const tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'tqs-h15-git-config-')));
  try {
    const outDir = path.join(tmp, 'candidate');
    const buildDir = path.join(outDir, 'build');
    const safeDir = path.join(tmp, 'safe');
    const source = path.join(tmp, 'source');
    const prod = path.join(tmp, 'prod');
    for (const dir of [buildDir, safeDir, source, prod]) fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(outDir, '.tqs-native-candidate-build-dir'), VALID_MARKER_CONTENT);
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_AUTHOR_NAME: 'TQS QA', GIT_AUTHOR_EMAIL: 'qa@example.invalid',
      GIT_COMMITTER_NAME: 'TQS QA', GIT_COMMITTER_EMAIL: 'qa@example.invalid',
      FREEKILL_INSTALL_ROOT: prod,
    };
    // Isolate the fixture from any caller repository/command config overrides.
    for (const key of Object.keys(env)) {
      if (/^GIT_(DIR|WORK_TREE|COMMON_DIR|INDEX_FILE|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|CONFIG|CONFIG_COUNT|CONFIG_PARAMETERS|CONFIG_KEY_\d+|CONFIG_VALUE_\d+)$/u.test(key)) delete env[key];
    }
    const git = (args, cwd = source, allowMissing = false) => {
      const res = spawnSync('git', args, { cwd, env, encoding: 'utf8' });
      assert.equal(res.status, allowMissing ? 1 : 0, `git ${args.join(' ')}: ${res.stderr}`);
      return res.stdout.trim();
    };
    const validate = (repo = source, overrides = {}) => spawnSync('bash',
      [buildScript, '--out-dir', outDir, '--source-repo', repo, '--validate-out-dir-only'],
      { encoding: 'utf8', env: { ...env, ...overrides } });
    const assertRejected = (result) => {
      assert.notEqual(result.status, 0, 'Git dependency inside candidate must be rejected');
      assert.match(result.stderr, /intersecting managed build path/u);
    };
    const assertAccepted = (result) => assert.equal(result.status, 0, result.stderr);
    const archiveEntries = (repo = source) => {
      const archive = spawnSync('git', ['archive', 'HEAD'], { cwd: repo, env });
      assert.equal(archive.status, 0, archive.stderr.toString());
      const list = spawnSync('tar', ['-tf', '-'], { input: archive.stdout, encoding: 'utf8' });
      assert.equal(list.status, 0, list.stderr);
      return list.stdout.trim().split('\n');
    };
    git(['init', '-q']);
    fs.writeFileSync(path.join(source, 'demo.txt'), 'demo\n');
    fs.writeFileSync(path.join(source, 'keep.txt'), 'keep\n');
    git(['add', '.']);
    git(['commit', '-qm', 'fixture']);
    callback({ tmp, source, buildDir, safeDir, git, validate, assertRejected, assertAccepted, archiveEntries });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

test('H1.5a: effective main and linked worktree config includes and includeIf paths are audited', () => {
  withGitConfigFixture(({ tmp, source, buildDir, safeDir, git, validate, assertRejected, assertAccepted }) => {
    git(['config', 'extensions.worktreeConfig', 'true']);
    const included = path.join(buildDir, 'included.cfg');
    const safeConfig = path.join(safeDir, 'included.cfg');
    fs.writeFileSync(included, '[tqs]\n\tvalue = 12\n');
    git(['config', '--worktree', 'include.path', '../../candidate/build/included.cfg']);
    assert.equal(git(['config', '--get', 'tqs.value']), '12');
    assertRejected(validate());
    fs.renameSync(included, safeConfig);
    assert.equal(git(['config', '--get', 'tqs.value'], source, true), '');
    git(['config', '--worktree', 'include.path', '../../safe/included.cfg']);
    assert.equal(git(['config', '--get', 'tqs.value']), '12');
    assertAccepted(validate());

    const linked = path.join(tmp, 'linked');
    git(['worktree', 'add', '-qb', 'h15-qa', linked]);
    const gitDir = git(['rev-parse', '--absolute-git-dir'], linked);
    const hop = path.join(safeDir, 'hop.cfg');
    const transit = path.join(buildDir, 'transit.cfg');
    fs.symlinkSync(safeConfig, transit);
    fs.symlinkSync(transit, hop);
    const includeKey = 'includeIf.onbranch:h15-qa.path';
    git(['config', '--worktree', includeKey, path.relative(gitDir, hop)], linked);
    assert.equal(git(['config', '--get', 'tqs.value'], linked), '12');
    assertRejected(validate(linked));
    fs.unlinkSync(hop);
    fs.symlinkSync(safeConfig, hop);
    assert.equal(git(['config', '--get', 'tqs.value'], linked), '12');
    assertAccepted(validate(linked));
    // GIT_CONFIG affects the config CLI alone, not the archive command.
    const override = path.join(safeDir, 'empty.cfg');
    fs.writeFileSync(override, '');
    fs.unlinkSync(hop);
    fs.symlinkSync(transit, hop);
    assertRejected(validate(linked, { GIT_CONFIG: override }));
  });
});

test('H1.5b: relative core.attributesFile is resolved at the Git command cwd, verified by git archive', () => {
  withGitConfigFixture(({ source, buildDir, safeDir, git, validate, assertRejected, assertAccepted, archiveEntries }) => {
    const attr = path.join(buildDir, 'attributes');
    const safeAttr = path.join(safeDir, 'attributes');
    // Keep the setting in an included file outside .git, where the include
    // origin and the command cwd are demonstrably different directories.
    const configDir = path.join(safeDir, 'config');
    fs.mkdirSync(configDir);
    const config = path.join(configDir, 'extra.cfg');
    const unsafeRelative = '../candidate/build/attributes';
    fs.writeFileSync(config, `[core]\n\tattributesFile = ${unsafeRelative}\n`);
    git(['config', 'include.path', config]);
    fs.writeFileSync(attr, 'demo.txt export-ignore\n');
    assert.equal(git(['check-attr', 'export-ignore', '--', 'demo.txt']), 'demo.txt: export-ignore: set');
    assert.deepEqual(archiveEntries(), ['keep.txt']);
    assertRejected(validate());
    assert.deepEqual(archiveEntries(), ['keep.txt'], 'validation must not alter source or archive');
    fs.renameSync(attr, safeAttr);
    assert.deepEqual(archiveEntries(), ['demo.txt', 'keep.txt'], 'moving attributes changes archive of the same commit');
    fs.writeFileSync(config, '[core]\n\tattributesFile = ../safe/attributes\n');
    assert.deepEqual(archiveEntries(), ['keep.txt']);
    assertAccepted(validate());
    const transit = path.join(buildDir, 'attributes-hop');
    const hop = path.join(safeDir, 'attributes-hop');
    fs.symlinkSync(safeAttr, transit);
    fs.symlinkSync(transit, hop);
    fs.writeFileSync(config, '[core]\n\tattributesFile = ../safe/attributes-hop\n');
    assert.deepEqual(archiveEntries(), ['keep.txt']);
    assertRejected(validate());
    fs.unlinkSync(hop);
    fs.symlinkSync(safeAttr, hop);
    assertAccepted(validate());
    assert.deepEqual(archiveEntries(), ['keep.txt']);
    // Command-scope configuration is also read by git archive and validation.
    fs.writeFileSync(config, '[core]\n\tattributesFile = ../safe/attributes\n');
    assertRejected(validate(source, {
      GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.attributesFile', GIT_CONFIG_VALUE_0: '../candidate/build/attributes-hop',
    }));
  });
});

test('G3: connectManagedClients registers each client immediately so mid-sequence failure still cleans up earlier sockets', async () => {
  const srv = net.createServer((sock) => {
    sock.on('end', () => sock.end());
  });
  await new Promise((resolve) => srv.listen(0, '127.0.0.1', resolve));
  const port = srv.address().port;
  const clients = [];
  try {
    await assert.rejects(
      connectManagedClients(
        ['host', 'guest', 'observer', 'midObs'],
        async (name) => {
          if (name === 'observer') throw new Error('simulated mid-sequence connect failure');
          return ProbeClient.connect(name, port);
        },
        clients,
      ),
      /simulated mid-sequence connect failure/u,
    );
    // Earlier clients MUST already be registered for finally-block cleanup!
    assert.deepEqual(clients.map((c) => c.name), ['host', 'guest']);
    await Promise.all(clients.map((c) => c.drainAndClose(2000)));
    assert.equal(clients.every((c) => c.endedCleanly), true);
  } finally {
    await Promise.all(clients.map((c) => c.drainAndClose(500).catch(() => {})));
    await new Promise((resolve) => srv.close(resolve));
  }
});

test('TCP and UDP port checks detect bound ports accurately', async () => {
  const tcpSrv = net.createServer();
  await new Promise((resolve) => tcpSrv.listen(0, '127.0.0.1', resolve));
  const tcpPort = tcpSrv.address().port;
  try {
    assert.equal(await checkTcpPortFree(tcpPort, '127.0.0.1'), false);
  } finally {
    await new Promise((resolve) => tcpSrv.close(resolve));
  }
  assert.equal(await checkTcpPortFree(tcpPort, '127.0.0.1'), true);

  const udpSock = dgram.createSocket('udp4');
  await new Promise((resolve) => udpSock.bind(0, '127.0.0.1', resolve));
  const udpPort = udpSock.address().port;
  try {
    assert.equal(await checkUdpPortFree(udpPort, 'udp4'), false);
  } finally {
    await new Promise((resolve) => udpSock.close(resolve));
  }
  assert.equal(await checkUdpPortFree(udpPort, 'udp4'), true);
});
