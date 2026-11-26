const zlib = require('zlib');

// Pure-Node PNG CRC32 table so generated test PNGs pass strict decoders cleanly
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

/**
 * Generates a valid RGB PNG buffer (default 64x64) with optional tEXt metadata chunk.
 */
function createValidPng({ width = 64, height = 64, textChunks = [] } = {}) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const rowStride = 1 + width * 3;
  const raw = Buffer.alloc(rowStride * height);
  for (let y = 0; y < height; y += 1) {
    const base = y * rowStride;
    raw[base] = 0; // filter none
    for (let x = 0; x < width; x += 1) {
      raw[base + 1 + x * 3] = (x * 4) % 255;
      raw[base + 2 + x * 3] = (y * 4) % 255;
      raw[base + 3 + x * 3] = 120;
    }
  }
  const idat = zlib.deflateSync(raw);

  const chunks = [pngChunk('IHDR', ihdr)];
  for (const { keyword, value } of textChunks) {
    chunks.push(pngChunk('tEXt', Buffer.from(`${keyword}\x00${value}`, 'utf8')));
  }
  chunks.push(pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0)));
  return Buffer.concat([signature, ...chunks]);
}

/**
 * Builds a structurally valid minimal JPEG header+SOF0+SOS+EOI container for mock unit tests.
 */
function createMinimalJpeg({ width = 128, height = 96, app1Text = '' } = {}) {
  const segments = [Buffer.from([0xff, 0xd8])];

  // APP0 JFIF
  segments.push(
    Buffer.from([
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01,
      0x00, 0x00,
    ])
  );

  if (app1Text) {
    const textBuf = Buffer.from(app1Text, 'utf8');
    const lenBuf = Buffer.alloc(4);
    lenBuf[0] = 0xff;
    lenBuf[1] = 0xe1;
    lenBuf.writeUInt16BE(textBuf.length + 2, 2);
    segments.push(lenBuf, textBuf);
  }

  // SOF0 baseline DCT: 11 bytes payload + 2 len = 13 bytes
  const sof = Buffer.alloc(19);
  sof[0] = 0xff;
  sof[1] = 0xc0;
  sof.writeUInt16BE(17, 2);
  sof[4] = 8; // sample precision
  sof.writeUInt16BE(height, 5);
  sof.writeUInt16BE(width, 7);
  sof[9] = 3; // 3 components
  sof[10] = 1; sof[11] = 0x11; sof[12] = 0;
  sof[13] = 2; sof[14] = 0x11; sof[15] = 1;
  sof[16] = 3; sof[17] = 0x11; sof[18] = 1;
  segments.push(sof);

  // SOS header + minimal scan payload + EOI
  segments.push(
    Buffer.from([0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00]),
    Buffer.from([0x12, 0x34, 0x56, 0x78, 0x9a, 0xbc]),
    Buffer.from([0xff, 0xd9])
  );

  return Buffer.concat(segments);
}

module.exports = {
  createValidPng,
  createMinimalJpeg,
};
