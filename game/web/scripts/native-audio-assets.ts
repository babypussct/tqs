import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { DECLARATION_REPAIRS, UPSTREAM_PACKAGES, type UpstreamPackageSpec } from './upstream-packages';

function git(root: string, args: string[], input?: string, localOnly = false): Buffer {
  return execFileSync('git', ['-c', 'http.version=HTTP/1.1', ...args], {
    cwd: root, input, maxBuffer: 128 * 1024 * 1024, timeout: 180_000,
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', ...(localOnly ? { GIT_NO_LAZY_FETCH: '1' } : {}) },
  });
}

function audioFiles(root: string, spec: UpstreamPackageSpec) {
  return git(root, ['ls-tree', '-rz', spec.commit, 'audio']).toString().split('\0')
    .map(line => /^(?:100644|100755) blob ([a-f0-9]{40})\t(.+\.mp3)$/.exec(line))
    .filter((match): match is RegExpExecArray => match !== null)
    .map(match => ({ hash: match[1], file: match[2] }));
}

function missingBlobs(root: string, hashes: string[]): string[] {
  if (!hashes.length) return [];
  return git(root, ['cat-file', '--batch-check'], hashes.join('\n') + '\n', true)
    .toString().trim().split('\n').filter(line => line.endsWith(' missing')).map(line => line.split(' ')[0]);
}

function readAudioBlobs(root: string, hashes: string[]): Map<string, Buffer> {
  const unique = [...new Set(hashes)];
  const missing = missingBlobs(root, unique);
  // Sparse CI checkouts contain source text only. Fetch just the selected MP3
  // objects, in bounded groups, without archiving unrelated package assets.
  for (let offset = 0; offset < missing.length; offset += 64) {
    let pending = missing.slice(offset, offset + 64);
    for (let attempt = 0; attempt < 3 && pending.length; attempt++) {
      try {
        git(root, ['fetch', 'origin', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--filter=blob:none', '--stdin'], pending.join('\n') + '\n');
      } catch {
        // A partial transfer may still have restored some objects.
      }
      pending = missingBlobs(root, pending);
    }
    if (pending.length) throw new Error(`Missing pinned audio blobs in ${root}: ${pending.join(', ')}`);
  }
  const result = new Map<string, Buffer>();
  const bytes = git(root, ['cat-file', '--batch'], unique.join('\n') + '\n', true);
  let offset = 0;
  for (const hash of unique) {
    const headerEnd = bytes.indexOf(10, offset);
    const [actual, kind, sizeText] = bytes.subarray(offset, headerEnd).toString().split(' ');
    const size = Number(sizeText);
    const start = headerEnd + 1;
    if (headerEnd < offset || actual !== hash || kind !== 'blob' || !Number.isSafeInteger(size) || size <= 0 || bytes[start + size] !== 10) {
      throw new Error(`Invalid pinned audio blob ${hash} in ${root}`);
    }
    const blob = bytes.subarray(start, start + size);
    const digest = createHash('sha1').update(`blob ${size}\0`).update(blob).digest('hex');
    if (digest !== hash) throw new Error(`Pinned audio checksum mismatch: ${hash}`);
    result.set(hash, blob);
    offset = start + size + 1;
  }
  return result;
}

/**
 * Ship the complete pinned Hegemony sound bank and dependency clips referenced
 * by its Lua source (including dynamically broadcast names and general names).
 * Read the immutable Git objects without changing a sparse/dirty checkout.
 */
export function collectNativeAudio(upstreamRoot: string): Map<string, Buffer> {
  const hegemony = UPSTREAM_PACKAGES.find(spec => spec.name === 'hegemony')!;
  const hegRoot = path.join(upstreamRoot, hegemony.sourceDirectory);
  const source = git(hegRoot, ['grep', '-h', '-I', '-e', '.', hegemony.commit, '--', '*.lua']).toString();
  const identifiers = new Set((source.match(/[A-Za-z0-9_]+/g) ?? []).map(name => name.toLowerCase()));
  for (const repair of DECLARATION_REPAIRS) identifiers.add(repair.toSkill.toLowerCase());
  const output = new Map<string, Buffer>();
  for (const spec of UPSTREAM_PACKAGES) {
    const root = path.join(upstreamRoot, spec.sourceDirectory);
    const files = audioFiles(root, spec).filter(({ file }) => {
      if (spec.name === 'hegemony' || file.startsWith('audio/card/')) return true;
      const stem = path.basename(file, '.mp3').toLowerCase();
      const base = stem.replace(/\d+$/, '');
      return identifiers.has(stem) || identifiers.has(base);
    });
    if (!files.length) continue;
    const blobs = readAudioBlobs(root, files.map(file => file.hash));
    for (const { file, hash } of files) {
      output.set(`packages/${spec.name}/${file}`, blobs.get(hash)!);
    }
  }
  return output;
}
