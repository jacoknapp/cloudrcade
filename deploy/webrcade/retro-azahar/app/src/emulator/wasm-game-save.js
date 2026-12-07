const DIRECTORIES = 'azahar-directories-v1.json';
const ROOT = /^sdmc\/Nintendo 3DS\/[a-f0-9]{32}\/[a-f0-9]{32}\/(?:title\/[a-f0-9]{8}\/[a-f0-9]{8}\/data\/00000001(?:\.metadata)?|extdata\/[a-f0-9]{8}\/[a-f0-9]{8}\/(?:user|metadata|icon))$/i;

function validPath(path) {
  return typeof path === 'string' && !/[\\\0]/.test(path) &&
    path.split('/').every(part => part && part !== '.' && part !== '..');
}

// The default 3DS app also saves NAND and other SD files. Update only
// the mounted archives represented in this guest save.
function mergeSave(files, { entries, directories, roots }) {
  const paths = roots.flat();
  if (!paths.length || !paths.every(path => ROOT.test(path))) throw new Error('Invalid 3DS save paths.');
  const owns = name => paths.some(path => name.toLowerCase() === path.toLowerCase() ||
    name.toLowerCase().startsWith(path.toLowerCase() + '/'));
  if (!entries.every(file => validPath(file.name) && owns(file.name)) ||
      !directories.every(path => validPath(path) && owns(path))) throw new Error('Invalid 3DS save contents.');
  const manifest = files.find(file => file.name === DIRECTORIES);
  const existing = manifest ? JSON.parse(new TextDecoder().decode(manifest.content)) : [];
  if (!Array.isArray(existing) || !existing.every(validPath)) throw new Error('Invalid stored 3DS save directories.');
  return [
    ...files.filter(file => file.name !== DIRECTORIES && !owns(file.name)),
    ...entries.map(file => ({ name: file.name, content: new Uint8Array(file.content) })),
    { name: DIRECTORIES, content: new TextEncoder().encode(JSON.stringify(
      [...new Set([...existing.filter(path => !owns(path)), ...directories])].sort())) },
  ];
}

export function createWasmGameSave(manager, path, loadStatus, saveStatus) {
  let files = [];
  let queue = Promise.resolve();
  let retry = false;
  return {
    async load() {
      await queue.catch(() => {});
      files = (await manager.load(path, loadStatus)) || [];
      await manager.checkFilesChanged(files);
      return files;
    },
    save(snapshot) {
      const request = queue.catch(() => {}).then(async () => {
        if (manager.gameSavesDisabled) throw new Error('CloudRcade game saves are disabled.');
        const next = mergeSave(files, snapshot);
        if (!await manager.checkFilesChanged(next) && !retry) return;
        files = next;
        retry = true;
        if (await manager.save(path, files, saveStatus) === false) {
          throw new Error('Cloud sync is pending. CloudRcade kept the local save.');
        }
        retry = false;
      });
      queue = request;
      return request;
    },
    flush() {
      queue = queue.catch(() => {}).then(async () => {
        if (retry) {
          retry = await manager.save(path, files, saveStatus) === false;
        }
      });
      return queue;
    },
  };
}
