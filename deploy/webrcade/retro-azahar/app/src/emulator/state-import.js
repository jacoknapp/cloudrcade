const CST_HEADER_SIZE = 256;
const MAX_STATE_BYTES = 128 * 1024 * 1024;

// Core revision is pinned at packaging time. A .cst's revision describes
// its serialized object graph and must travel with the bytes unchanged.
export async function openAzaharState(file, expectedRevision) {
  if (file.size <= CST_HEADER_SIZE + 4 || file.size > MAX_STATE_BYTES) {
    throw new Error('The Azahar state file is truncated or larger than 128 MiB.');
  }
  const header = new DataView(await file.slice(0, CST_HEADER_SIZE + 4).arrayBuffer());
  if (header.getUint32(0) !== 0x4353541b) {
    throw new Error('Choose an Azahar .cst file.');
  }
  if (header.getUint32(CST_HEADER_SIZE) !== 0x28b52ffd) {
    throw new Error('The Azahar state is missing its compressed machine data.');
  }
  const revision = Array.from(new Uint8Array(header.buffer, 12, 20),
    byte => byte.toString(16).padStart(2, '0')).join('');
  if (revision !== expectedRevision) {
    throw new Error('This state uses a different Azahar revision. CloudRcade requires a state from its compatible build.');
  }
  return new Uint8Array(await file.arrayBuffer());
}
