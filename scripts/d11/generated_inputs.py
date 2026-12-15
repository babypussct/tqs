"""F06 offline generated-input rehearsal and real Lua module-load probe.

No game server, ticket secret, native admission, or calibration attempt is created.
"""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

import calibration
import execution_inputs as inputs
from tree_probe import LUA, LUA_SHA

CONFIG = 'freekill.server.config.json'
MODULE_PATHS = {
    'socket': 'rocks54/share/lua/5.4/socket.lua',
    'socket.core': 'rocks54/lib/lua/5.4/socket/core.so',
    'lfs': 'rocks54/lib/lua/5.4/lfs.so',
    'measurement_clock': 'collector/measurement_clock.so',
}


def config_bytes(reference):
    """Construct an isolated QA config without importing production configuration."""
    config = {
        'banWords': [], 'description': 'D11 isolated QA', 'iconUrl': 'default',
        'capacity': 10, 'tempBanTime': 5, 'motd': 'D11 isolated QA',
        'hiddenPacks': [], 'enableBots': True, 'enableWhitelist': False,
        'tqsAuthRequired': True, 'tqsAuthSecret': '', 'tqsLockedPacks': [],
        'tqsCardWire': {'enabled': True, 'version': 1, 'admission': 'v1'},
        'roomCountPerThread': 32, 'maxPlayersPerDevice': 2, 'tqsAiMatchTelemetry': True,
        'tqsQa': {'enabled': True, 'allowedUsers': ['tqs_cup_qa_30', 'tqs_cup_qa_31', 'tqs_cup_qa_32'],
                  'maxPlayers': 7, 'maxActiveRooms': 1, 'maxRunsPerProcess': 1,
                  'maxDurationSeconds': 1440, 'cardWireVersion': 1},
    }
    keys = {'enableBots', 'tqsAiMatchTelemetry', 'tqsAuthRequired',
            'tqsCardWire', 'tqsLockedPacks', 'tqsQa'}
    nested = {'tqsCardWire': {'enabled', 'version'},
              'tqsQa': {'cardWireVersion', 'enabled', 'maxActiveRooms', 'maxDurationSeconds',
                        'maxPlayers', 'maxRunsPerProcess'}}
    inputs.fail(type(reference) is dict and set(reference) == keys, 'invalid frozen config reference schema')
    for key, value in reference.items():
        observed = config[key]
        if key in nested:
            inputs.fail(type(value) is dict and set(value) == nested[key], 'invalid frozen nested config schema')
            observed = {field: observed[field] for field in nested[key]}
        inputs.fail(json.dumps(observed, sort_keys=True) == json.dumps(value, sort_keys=True),
                    'generated QA config differs from frozen reference')
    return (json.dumps(config, sort_keys=True, separators=(',', ':')) + '\n').encode()


def module_environment(root):
    """Exact environment for the Lua module probe, without inherited search paths."""
    inputs.fail(root.is_absolute() and root.resolve(strict=True) == root, 'redirected module root')
    return {'LANG': 'C', 'LC_ALL': 'C', 'PATH': '/usr/bin:/bin',
            'LUA_PATH': str(root/'rocks54/share/lua/5.4/?.lua') + ';' + str(root/'rocks54/share/lua/5.4/?/init.lua'),
            'LUA_CPATH': str(root/'collector/?.so') + ';' + str(root/'rocks54/lib/lua/5.4/?.so')}


LUA_PROBE = r'''
assert(_VERSION == "Lua 5.4")
local root = assert(arg[1]) .. "/"
for i = 2, #package.searchers do
    local search = package.searchers[i]
    package.searchers[i] = function(name)
        local loader, path = search(name)
        if type(loader) == "function" then
            assert(type(path) == "string" and path:sub(1, #root) == root)
            print(name .. "\t" .. path:sub(#root + 1))
        end
        return loader, path
    end
end
assert(require("socket"))
assert(require("lfs"))
local clock = assert(require("measurement_clock"))
assert(type(clock.wall()) == "number")
'''


def load_modules(root, expected):
    calibration.pinned(LUA, LUA_SHA)
    result = subprocess.run([str(LUA), '-', str(root)],
                            input=LUA_PROBE, cwd=root, env=module_environment(root),
                            stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, timeout=15)
    inputs.fail(result.returncode == 0, 'staged Lua module probe failed, exit ' + str(result.returncode))
    calibration.pinned(LUA, LUA_SHA)
    return module_records(result.stdout, expected)


def module_records(output, expected):
    loaded = {}
    for line in output.splitlines():
        fields = line.split('\t')
        inputs.fail(len(fields) == 2, 'invalid module probe record')
        name, relative = fields
        inputs.fail(name not in loaded and MODULE_PATHS.get(name) == relative and relative in expected,
                    'unbound module probe record')
        loaded[name] = {'path': relative, 'sha256': expected[relative]['sha256']}
    inputs.fail(set(loaded) == set(MODULE_PATHS), 'required module missing')
    return loaded


def rehearsal():
    sources, expected, _ = inputs.source_inventory()
    with tempfile.TemporaryDirectory(prefix='d11-generated-inputs-') as folder:
        root = Path(folder).resolve()
        for name, source in sources.items():
            path = root/name
            path.parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(source, path)
            path.chmod(0o700 if expected[name]['executable'] else 0o600)
        reference = json.loads((root/'reference/sanitized-config.json').read_bytes())
        config = config_bytes(reference)
        path = root/CONFIG
        with path.open('xb') as stream:
            stream.write(config)
        path.chmod(0o600)
        expected[CONFIG] = {'sha256': hashlib.sha256(config).hexdigest(), 'executable': False}
        proof = inputs.verify_stage(root, expected)
        loaded = load_modules(root, expected)
        inputs.verify_stage(root, expected, proof)
    inputs.fail(not root.exists(), 'generated-input rehearsal stage remains')
    return {'scope': 'GENERATED_CONFIG_AND_LUA_MODULE_PROBE_ONLY', 'count': proof['count'],
            'manifest_sha256': proof['manifest_sha256'], 'config_sha256': expected[CONFIG]['sha256'],
            'lua_sha256': LUA_SHA, 'modules': loaded, 'stage_removed': True,
            'native_attempts': 0, 'native_admission': 'HOLD'}


if __name__ == '__main__':
    print(json.dumps(rehearsal(), indent=2, sort_keys=True))
