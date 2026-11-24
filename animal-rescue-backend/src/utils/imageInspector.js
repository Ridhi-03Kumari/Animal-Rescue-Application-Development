const crypto = require('crypto');
const zlib = require('zlib');

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
const MIN_DIMENSION_PX = 32;

const SUPPORTED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const MIME_ALIASES = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png',
  'image/x-webp': 'image/webp',
  'image/heic-sequence': 'image/heic',
  'image/heif-sequence': 'image/heif',
};

const FORMAT_TO_EXTENSION = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/heif': 'heif',
};

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1', 'heif']);

// Only explicit AI generator software markers, never ordinary camera or photo editors.
const AI_GENERATOR_PATTERNS = [
  { label: 'ComfyUI', regex: /\bcomfyui\b/i },
  { label: 'AUTOMATIC1111 / Stable Diffusion WebUI', regex: /\bautomatic1111\b|\bnegative prompt:\s*[\s\S]{0,400}\bsteps:\s*\d+/i },
  { label: 'Stable Diffusion', regex: /\bstable\s*diffusion\b/i },
  { label: 'Midjourney', regex: /\bmidjourney\b/i },
  { label: 'DALL-E', regex: /\bdall-?e(?:\s*[23])?\b/i },
  { label: 'Adobe Firefly', regex: /\badobe\s*firefly\b/i },
  { label: 'InvokeAI', regex: /\binvokeai\b/i },
  { label: 'NovelAI', regex: /\bnovelai\b/i },
  { label: 'Leonardo.Ai', regex: /\bleonardo\.ai\b/i },
  { label: 'C2PA trainedAlgorithmicMedia', regex: /trainedAlgorithmicMedia/i },
];

function normalizeMimeType(mimeType) {
  if (typeof mimeType !== 'string') return '';
  const cleaned = mimeType.split(';')[0].trim().toLowerCase();
  if (!cleaned) return '';
  return MIME_ALIASES[cleaned] || cleaned;
}

function findAiMetadataMatches(textChunks) {
  if (!textChunks || textChunks.length === 0) return [];
  const combined = textChunks.join('\n').slice(0, 65536);
  const matches = [];
  for (const rule of AI_GENERATOR_PATTERNS) {
    if (rule.regex.test(combined)) {
      matches.push(rule.label);
    }
  }
  return matches;
}

function detectSignature(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return { format: 'empty', detectedMime: null };
  }
  if (buffer.length < 12) {
    return { format: 'too_small', detectedMime: null };
  }

  const headAscii = buffer.subarray(0, Math.min(buffer.length, 64)).toString('latin1');
  if (headAscii.startsWith('GIF87a') || headAscii.startsWith('GIF89a')) {
    return { format: 'gif', detectedMime: 'image/gif' };
  }
  if (headAscii.startsWith('%PDF-')) {
    return { format: 'pdf', detectedMime: 'application/pdf' };
  }
  if (headAscii.startsWith('BM')) {
    return { format: 'bmp', detectedMime: 'image/bmp' };
  }
  if (buffer[0] === 0x50 && buffer[1] === 0x4b && (buffer[2] === 0x03 || buffer[2] === 0x05)) {
    return { format: 'zip', detectedMime: 'application/zip' };
  }

  const trimmedStart = buffer
    .subarray(0, Math.min(buffer.length, 256))
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trimStart()
    .toLowerCase();
  if (trimmedStart.startsWith('<svg') || (trimmedStart.startsWith('<?xml') && trimmedStart.includes('<svg'))) {
    return { format: 'svg', detectedMime: 'image/svg+xml' };
  }
  if (
    trimmedStart.startsWith('<!doctype html') ||
    trimmedStart.startsWith('<html') ||
    trimmedStart.startsWith('{')
  ) {
    return { format: 'text_or_html', detectedMime: 'text/plain' };
  }

  // JPEG: SOI (FF D8 FF)
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { format: 'jpeg', detectedMime: 'image/jpeg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { format: 'png', detectedMime: 'image/png' };
  }

  // WebP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { format: 'webp', detectedMime: 'image/webp' };
  }

  // ISO BMFF / HEIC / HEIF: ....ftyp<brand>
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const ftypSize = buffer.readUInt32BE(0);
    if (ftypSize >= 16 && ftypSize <= buffer.length) {
      const brands = [buffer.subarray(8, 12).toString('ascii').toLowerCase()];
      for (let i = 16; i + 4 <= Math.min(ftypSize, 128); i += 4) {
        brands.push(buffer.subarray(i, i + 4).toString('ascii').toLowerCase());
      }
      if (brands.some((b) => HEIC_BRANDS.has(b))) {
        const primary = brands[0];
        const mime = primary === 'heif' || primary === 'mif1' ? 'image/heif' : 'image/heic';
        return { format: primary === 'heif' ? 'heif' : 'heic', detectedMime: mime };
      }
    }
    return { format: 'isobmff_unsupported', detectedMime: null };
  }

  return { format: 'unknown', detectedMime: null };
}

function parseJpeg(buffer) {
  let offset = 2;
  let width = null;
  let height = null;
  let hasSof = false;
  let hasSos = false;
  let hasEoi = false;
  let hasExif = false;
  let corrupted = false;
  const textChunks = [];

  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) {
      corrupted = true;
      break;
    }
    while (offset < buffer.length && buffer[offset] === 0xff) {
      offset += 1;
    }
    if (offset >= buffer.length) {
      corrupted = true;
      break;
    }

    const marker = buffer[offset];
    offset += 1;

    if (marker === 0xd9) {
      hasEoi = true;
      break;
    }
    // RST0..RST7, TEM, SOI, stuffed 0x00 carry no length word
    if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
      continue;
    }
    if (offset + 2 > buffer.length) {
      corrupted = true;
      break;
    }

    const segLen = buffer.readUInt16BE(offset);
    if (segLen < 2 || offset + segLen > buffer.length) {
      corrupted = true;
      break;
    }

    const isSof =
      (marker >= 0xc0 && marker <= 0xc3) ||
      (marker >= 0xc5 && marker <= 0xc7) ||
      (marker >= 0xc9 && marker <= 0xcb) ||
      (marker >= 0xcd && marker <= 0xcf);

    if (isSof) {
      if (segLen < 7) {
        corrupted = true;
        break;
      }
      height = buffer.readUInt16BE(offset + 3);
      width = buffer.readUInt16BE(offset + 5);
      hasSof = true;
    } else if (marker === 0xe1) {
      const seg = buffer.subarray(offset + 2, offset + segLen);
      if (seg.subarray(0, 6).toString('ascii') === 'Exif\x00\x00') {
        hasExif = true;
      }
      if (seg.length <= 65536) {
        textChunks.push(seg.toString('latin1'));
      }
    } else if ((marker >= 0xe0 && marker <= 0xef) || marker === 0xfe) {
      const seg = buffer.subarray(offset + 2, offset + segLen);
      if (seg.length <= 65536) {
        textChunks.push(seg.toString('latin1'));
      }
    } else if (marker === 0xda) {
      hasSos = true;
      const scanStart = offset + segLen;
      if (scanStart >= buffer.length) {
        corrupted = true;
        break;
      }
      // Verify EOI (FF D9) exists in entropy scan stream
      const eoiPos = buffer.indexOf(Buffer.from([0xff, 0xd9]), scanStart);
      if (eoiPos !== -1) {
        hasEoi = true;
      }
      break;
    }

    offset += segLen;
  }

  const valid =
    !corrupted &&
    hasSof &&
    hasSos &&
    hasEoi &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0;

  return {
    corrupted: !valid,
    width,
    height,
    hasExif,
    aiMetadataMatches: findAiMetadataMatches(textChunks),
  };
}

function parsePng(buffer) {
  let offset = 8;
  let width = null;
  let height = null;
  let hasIhdr = false;
  let hasIdat = false;
  let hasIend = false;
  let hasExif = false;
  let corrupted = false;
  const textChunks = [];

  while (offset < buffer.length) {
    if (offset + 12 > buffer.length) {
      corrupted = true;
      break;
    }
    const length = buffer.readUInt32BE(offset);
    const type = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    const nextOffset = dataEnd + 4; // +4 CRC

    if (length > 0x7fffffff || nextOffset > buffer.length) {
      corrupted = true;
      break;
    }

    const data = buffer.subarray(dataStart, dataEnd);
    if (!hasIhdr && type !== 'IHDR') {
      corrupted = true;
      break;
    }

    if (type === 'IHDR') {
      if (length < 13) {
        corrupted = true;
        break;
      }
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      hasIhdr = true;
    } else if (type === 'IDAT') {
      if (length > 0) hasIdat = true;
    } else if (type === 'eXIf') {
      hasExif = true;
      textChunks.push(data.subarray(0, 65536).toString('latin1'));
    } else if (type === 'tEXt' || type === 'iTXt') {
      textChunks.push(data.subarray(0, 65536).toString('utf8'));
    } else if (type === 'zTXt') {
      const nul = data.indexOf(0);
      if (nul !== -1 && nul + 2 < data.length) {
        const key = data.subarray(0, nul).toString('latin1');
        try {
          const inflated = zlib.inflateSync(data.subarray(nul + 2), { maxOutputLength: 65536 });
          textChunks.push(`${key}: ${inflated.toString('utf8')}`);
        } catch {
          // Ignore corrupt optional text chunk
        }
      }
    } else if (type === 'IEND') {
      hasIend = true;
      break;
    }

    offset = nextOffset;
  }

  const valid =
    !corrupted &&
    hasIhdr &&
    hasIdat &&
    hasIend &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0;

  return {
    corrupted: !valid,
    width,
    height,
    hasExif,
    aiMetadataMatches: findAiMetadataMatches(textChunks),
  };
}

function parseWebp(buffer) {
  if (buffer.length < 20) {
    return { corrupted: true, width: null, height: null, hasExif: false, aiMetadataMatches: [] };
  }
  const riffSize = buffer.readUInt32LE(4);
  if (riffSize < 12 || riffSize + 8 > buffer.length) {
    return { corrupted: true, width: null, height: null, hasExif: false, aiMetadataMatches: [] };
  }

  const limit = riffSize + 8;
  let offset = 12;
  let width = null;
  let height = null;
  let hasImageData = false;
  let hasExif = false;
  let corrupted = false;
  const textChunks = [];

  while (offset < limit) {
    if (offset + 8 > limit) {
      corrupted = true;
      break;
    }
    const fourCc = buffer.subarray(offset, offset + 4).toString('ascii');
    const chunkSize = buffer.readUInt32LE(offset + 4);
    const dataStart = offset + 8;
    const dataEnd = dataStart + chunkSize;
    if (dataEnd > limit) {
      corrupted = true;
      break;
    }
    const payload = buffer.subarray(dataStart, dataEnd);

    if (fourCc === 'VP8 ' && payload.length >= 10) {
      if (payload[3] === 0x9d && payload[4] === 0x01 && payload[5] === 0x2a) {
        width = payload.readUInt16LE(6) & 0x3fff;
        height = payload.readUInt16LE(8) & 0x3fff;
        hasImageData = true;
      }
    } else if (fourCc === 'VP8L' && payload.length >= 5) {
      if (payload[0] === 0x2f) {
        const b1 = payload[1];
        const b2 = payload[2];
        const b3 = payload[3];
        const b4 = payload[4];
        width = 1 + (((b2 & 0x3f) << 8) | b1);
        height = 1 + (((b4 & 0x0f) << 10) | (b3 << 2) | ((b2 & 0xc0) >> 6));
        hasImageData = true;
      }
    } else if (fourCc === 'VP8X' && payload.length >= 10) {
      width = 1 + (payload[4] | (payload[5] << 8) | (payload[6] << 16));
      height = 1 + (payload[7] | (payload[8] << 8) | (payload[9] << 16));
      hasImageData = true;
    } else if (fourCc === 'EXIF') {
      hasExif = true;
      textChunks.push(payload.subarray(0, 65536).toString('latin1'));
    } else if (fourCc === 'XMP ') {
      textChunks.push(payload.subarray(0, 65536).toString('utf8'));
    }

    offset = dataEnd + (chunkSize % 2);
  }

  const valid =
    !corrupted &&
    hasImageData &&
    Number.isInteger(width) &&
    Number.isInteger(height) &&
    width > 0 &&
    height > 0;

  return {
    corrupted: !valid,
    width,
    height,
    hasExif,
    aiMetadataMatches: findAiMetadataMatches(textChunks),
  };
}

function parseHeic(buffer) {
  let offset = 0;
  let hasFtyp = false;
  let hasMediaPayload = false;
  let corrupted = false;
  let width = null;
  let height = null;
  let hasExif = false;

  while (offset < buffer.length) {
    if (offset + 8 > buffer.length) {
      corrupted = true;
      break;
    }
    let boxSize = buffer.readUInt32BE(offset);
    const boxType = buffer.subarray(offset + 4, offset + 8).toString('ascii');
    if (boxSize === 0) {
      boxSize = buffer.length - offset;
    } else if (boxSize === 1 && offset + 16 <= buffer.length) {
      const big = Number(buffer.readBigUInt64BE(offset + 8));
      boxSize = big;
    }
    if (!Number.isFinite(boxSize) || boxSize < 8 || offset + boxSize > buffer.length) {
      corrupted = true;
      break;
    }
    if (boxType === 'ftyp') hasFtyp = true;
    if (boxType === 'mdat' || boxType === 'meta') hasMediaPayload = true;
    offset += boxSize;
  }

  // Locate primary 'ispe' spatial extents box and EXIF marker inside meta
  const ispePos = buffer.indexOf(Buffer.from('ispe'));
  if (ispePos >= 4 && ispePos + 16 <= buffer.length) {
    const ispeSize = buffer.readUInt32BE(ispePos - 4);
    if (ispeSize >= 20) {
      width = buffer.readUInt32BE(ispePos + 8);
      height = buffer.readUInt32BE(ispePos + 12);
    }
  }
  if (buffer.indexOf(Buffer.from('Exif')) !== -1) {
    hasExif = true;
  }
  const printableSample = buffer.subarray(0, Math.min(buffer.length, 65536)).toString('latin1');
  const aiMetadataMatches = findAiMetadataMatches([printableSample]);

  const valid = !corrupted && hasFtyp && hasMediaPayload;
  return {
    corrupted: !valid,
    width,
    height,
    hasExif,
    aiMetadataMatches,
  };
}

function inspectImageBuffer(buffer, declaredMimeType = '') {
  const declaredMime = normalizeMimeType(declaredMimeType);

  if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
    return {
      ok: false,
      corrupted: false,
      tooSmallDimensions: false,
      errorCode: 'EMPTY_IMAGE',
      errorReason: 'The uploaded file is empty. Please attach a real animal photograph.',
      declaredMime,
      detectedMime: null,
      extension: null,
      format: 'empty',
      bytes: 0,
      width: null,
      height: null,
      sha256: null,
      hasExif: false,
      aiMetadataMatches: [],
    };
  }

  if (buffer.length > MAX_IMAGE_BYTES) {
    return {
      ok: false,
      corrupted: false,
      tooSmallDimensions: false,
      errorCode: 'IMAGE_TOO_LARGE',
      errorReason: 'Photo is larger than 10 MB. Please choose a smaller photo.',
      declaredMime,
      detectedMime: null,
      extension: null,
      format: 'oversized',
      bytes: buffer.length,
      width: null,
      height: null,
      sha256: null,
      hasExif: false,
      aiMetadataMatches: [],
    };
  }

  const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const sig = detectSignature(buffer);

  if (!sig.detectedMime || !SUPPORTED_IMAGE_MIME_TYPES.has(sig.detectedMime)) {
    const label = sig.format && sig.format !== 'unknown' ? sig.format.toUpperCase() : 'unrecognized';
    return {
      ok: false,
      corrupted: sig.format === 'too_small',
      tooSmallDimensions: false,
      errorCode: 'UNSUPPORTED_BINARY_FORMAT',
      errorReason: `This file (${label}) is not a valid JPG, PNG, WebP, or HEIC camera photograph.`,
      declaredMime,
      detectedMime: sig.detectedMime,
      extension: null,
      format: sig.format,
      bytes: buffer.length,
      width: null,
      height: null,
      sha256,
      hasExif: false,
      aiMetadataMatches: [],
    };
  }

  let parsed;
  if (sig.format === 'jpeg') parsed = parseJpeg(buffer);
  else if (sig.format === 'png') parsed = parsePng(buffer);
  else if (sig.format === 'webp') parsed = parseWebp(buffer);
  else parsed = parseHeic(buffer);

  if (parsed.corrupted) {
    return {
      ok: false,
      corrupted: true,
      tooSmallDimensions: false,
      errorCode: 'CORRUPTED_IMAGE',
      errorReason: 'The image file appears corrupted or incomplete and cannot be decoded.',
      declaredMime,
      detectedMime: sig.detectedMime,
      extension: FORMAT_TO_EXTENSION[sig.detectedMime] || 'jpg',
      format: sig.format,
      bytes: buffer.length,
      width: parsed.width,
      height: parsed.height,
      sha256,
      hasExif: Boolean(parsed.hasExif),
      aiMetadataMatches: parsed.aiMetadataMatches || [],
    };
  }

  if (declaredMime && declaredMime !== sig.detectedMime) {
    return {
      ok: false,
      corrupted: false,
      tooSmallDimensions: false,
      errorCode: 'MIME_MISMATCH',
      errorReason: 'The file content does not match its declared image file type.',
      declaredMime,
      detectedMime: sig.detectedMime,
      extension: FORMAT_TO_EXTENSION[sig.detectedMime] || 'jpg',
      format: sig.format,
      bytes: buffer.length,
      width: parsed.width,
      height: parsed.height,
      sha256,
      hasExif: Boolean(parsed.hasExif),
      aiMetadataMatches: parsed.aiMetadataMatches || [],
    };
  }

  const tooSmallDimensions =
    (Number.isInteger(parsed.width) && parsed.width < MIN_DIMENSION_PX) ||
    (Number.isInteger(parsed.height) && parsed.height < MIN_DIMENSION_PX);

  return {
    ok: true,
    corrupted: false,
    tooSmallDimensions,
    errorCode: null,
    errorReason: null,
    declaredMime,
    detectedMime: sig.detectedMime,
    extension: FORMAT_TO_EXTENSION[sig.detectedMime] || 'jpg',
    format: sig.format,
    bytes: buffer.length,
    width: parsed.width,
    height: parsed.height,
    sha256,
    hasExif: Boolean(parsed.hasExif),
    aiMetadataMatches: parsed.aiMetadataMatches || [],
  };
}

module.exports = {
  MAX_IMAGE_BYTES,
  MIN_DIMENSION_PX,
  SUPPORTED_IMAGE_MIME_TYPES,
  normalizeMimeType,
  detectSignature,
  inspectImageBuffer,
};
