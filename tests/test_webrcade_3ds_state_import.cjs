const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const core = path.join(__dirname, '../deploy/webrcade/retro-azahar');
const source = readFileSync(path.join(core, 'app/src/emulator/state-import.js'), 'utf8');
const revision = readFileSync(path.join(core, 'build.sh'), 'utf8').match(/^AZAHAR=([0-9a-f]{40})/m)[1];
const nativeLoadPath = '/home/web_user/retroarch/userdata/states/import.cst';

function header(hash = revision) {
  const bytes = Buffer.alloc(272);
  bytes.writeUInt32BE(0x4353541b, 0);
  bytes.set(Buffer.from(hash, 'hex'), 12);
  bytes.writeUInt32BE(0x28b52ffd, 256);
  return bytes;
}

(async () => {
  const { openAzaharState } = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
  const file = new Blob([header()]);
  assert.deepEqual(Buffer.from(await openAzaharState(file, revision)), header());
  await assert.rejects(openAzaharState(new Blob([header().subarray(0, 256)]), revision), /truncated/);
  await assert.rejects(openAzaharState(new Blob([Buffer.alloc(272)]), revision), /\.cst/);
  const damaged = header();
  damaged[256] = 0;
  await assert.rejects(openAzaharState(new Blob([damaged]), revision), /compressed machine data/);
  const otherRevision = new Blob([header('ab'.repeat(20))]);
  otherRevision.arrayBuffer = () => assert.fail('Incompatible state must not read its payload.');
  await assert.rejects(openAzaharState(otherRevision, revision), /different Azahar revision/);

  const operations = [];
  const Module = {
    _toggleMainLoop: mode => operations.push(['loop', mode]),
    FS: {
      writeFile: (name, bytes, options) => operations.push(['write', name, bytes, options.canOwn]),
      unlink: name => operations.push(['unlink', name]),
    },
  };
  const wrapper = readFileSync(path.join(core, 'app/src/emulator/index.js'), 'utf8');
  const method = wrapper.match(/  async importAzaharState\(file\) \{[\s\S]*?\n  }/)[0];
  const Emulator = vm.runInNewContext('(class { ' + method + ' })', {
    window: { Module },
    openAzaharState,
    AZAHAR_STATE_REVISION: revision,
    IMPORT_STATE_PATH: nativeLoadPath,
  });
  const emulator = new Emulator();
  emulator.started = emulator.paused = true;
  emulator.requestCoreStateLoad = async name => {
    operations.push(['load', name]);
    throw new Error('Native refusal');
  };
  await assert.rejects(emulator.importAzaharState(otherRevision), /different Azahar revision/);
  assert.deepEqual(operations, []);
  await assert.rejects(emulator.importAzaharState(file), /Native refusal/);
  const [write, ...steps] = operations;
  assert.deepEqual([write[0], write[1], write[3]], ['write', nativeLoadPath, true]);
  assert.deepEqual(Buffer.from(write[2]), header());
  assert.deepEqual(steps, [['loop', 1], ['load', nativeLoadPath], ['loop', 0], ['unlink', nativeLoadPath]]);
  console.log('PASS Azahar state preflight, unchanged native payload, native refusal and temporary file cleanup');
})().catch(error => { console.error(error); process.exitCode = 1; });
