import { crc32 } from 'node:zlib';

/**
 * Writes a zip archive, uncompressed. A bundle is almost all video, which does not compress, and writing it here means
 * no `zip` program has to be installed.
 */
export const zip = (files: ReadonlyArray<{ name: string; data: Uint8Array }>): Uint8Array => {
  const parts: Array<Uint8Array> = [];
  const directory: Array<Uint8Array> = [];
  let offset = 0;
  for (const { name, data } of files) {
    const encoded = Buffer.from(name, 'utf8');
    const checksum = crc32(data);
    // The fields both headers share. Times are left at zip's epoch, so the same files always make the same archive.
    const shared = Buffer.alloc(26);
    shared.writeUInt16LE(20, 0); // Version needed.
    shared.writeUInt16LE(0x0800, 2); // Names are UTF-8.
    shared.writeUInt16LE(0x21, 8); // 1 January 1980.
    shared.writeUInt32LE(checksum, 10);
    shared.writeUInt32LE(data.length, 14);
    shared.writeUInt32LE(data.length, 18);
    shared.writeUInt16LE(encoded.length, 22);
    const local = Buffer.concat([Buffer.from('PK\x03\x04', 'latin1'), shared, encoded]);
    const rest = Buffer.alloc(14);
    rest.writeUInt32LE(offset, 10);
    directory.push(Buffer.concat([Buffer.from('PK\x01\x02\x14\x00', 'latin1'), shared, rest, encoded]));
    parts.push(local, data);
    offset += local.length + data.length;
  }
  const central = Buffer.concat(directory);
  const end = Buffer.alloc(22);
  end.write('PK\x05\x06', 0, 'latin1');
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(central.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, end]);
};
