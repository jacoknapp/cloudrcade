'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname,
  '../deploy/webrcade/retro-azahar/app/src/emulator/wasm-game-save.js'), 'utf8');
const createHost = vm.runInNewContext(source.replace('export function', 'function') + '\ncreateWasmGameSave',
  { TextEncoder, TextDecoder });
const root = 'sdmc/Nintendo 3DS/' + '0'.repeat(32) + '/' + '0'.repeat(32);
const title = root + '/title/00040000/00123400/data/00000001';
const extdata = root + '/extdata/00000000/00004567';
const manifest = 'azahar-directories-v1.json';
const slot = '/wrc/retro-azahar/fixture/sav';
const file = (name, bytes) => ({ name, content: Uint8Array.from(bytes) });
const directories = values => file(manifest, new TextEncoder().encode(JSON.stringify(values)));

(async () => {
  const records = [];
  let returned = false;
  const original = [file(title + '/old', [1]), file(extdata + '/boss/data', [2]),
    file('nand/data/profile', [3]), directories([title + '/old-empty', extdata + '/boss/keep'])];
  const manager = {
    async load(path) { assert.equal(path, slot); return original; },
    async checkFilesChanged() { return !records.length; },
    async save(path, files) { assert.equal(path, slot); records.push(files); return returned; },
  };
  const host = createHost(manager, slot);
  assert.equal(await host.load(), original);
  const snapshot = { entries: [file(title + '/main', [41]), file(extdata + '/user/index', [42])],
    directories: [title + '/empty'], roots: [[title], [extdata + '/user']] };
  await assert.rejects(host.save(snapshot), /Cloud sync is pending/);
  returned = true;
  await host.flush();
  assert.equal(records.length, 2);
  const saved = new Map(records[1].map(({name, content}) => [name, Uint8Array.from(content)]));
  assert.equal(saved.has(title + '/old'), false);
  assert.deepEqual([...saved.get(title + '/main')], [41]);
  assert.deepEqual([...saved.get(extdata + '/user/index')], [42]);
  assert.deepEqual([...saved.get(extdata + '/boss/data')], [2]);
  assert.deepEqual([...saved.get('nand/data/profile')], [3]);
  assert.deepEqual(JSON.parse(new TextDecoder().decode(saved.get(manifest))).sort(),
    [title + '/empty', extdata + '/boss/keep'].sort());
  await assert.rejects(host.save({ ...snapshot, entries:[file('nand/data/profile', [99])] }), /Invalid 3DS save contents/);
  assert.equal(records.length, 2);
  console.log('3DS WASM uses the existing save slot, preserves other archives and retries failed cloud sync');
})().catch(error => { console.error(error); process.exitCode = 1; });
