/**
 * PixelCipher client-side LSB steganography + Web Crypto AES-256-GCM engine.
 * All processing happens strictly in memory on ImageData pixels.
 */

export type ChannelMode = 'rgb' | 'r' | 'g' | 'b';

// Binary packet layout:
// [0..3]  ASCII magic "PXCP"
// [4]     Version (0x01)
// [5]     Flags (bit 0 = AES-256-GCM encrypted)
// [6..9]  Payload byte length (uint32 big-endian)
// [10..]  Payload bytes:
//         - Plaintext: UTF-8 message bytes
//         - Encrypted: [16B salt][12B IV][ciphertext + 16B GCM tag]
const MAGIC = [0x50, 0x58, 0x43, 0x50]; // "PXCP"
const VERSION = 0x01;
const FLAG_ENCRYPTED = 0x01;
const HEADER_BYTES = 10;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const GCM_TAG_BYTES = 16;
const CRYPTO_OVERHEAD = SALT_BYTES + IV_BYTES + GCM_TAG_BYTES;
const PBKDF2_ITERATIONS = 120000;

export class StegoError extends Error {
  code: 'CAPACITY' | 'NO_MESSAGE' | 'PASSWORD_REQUIRED' | 'WRONG_PASSWORD' | 'CORRUPTED';

  constructor(
    code: 'CAPACITY' | 'NO_MESSAGE' | 'PASSWORD_REQUIRED' | 'WRONG_PASSWORD' | 'CORRUPTED',
    message: string
  ) {
    super(message);
    this.name = 'StegoError';
    this.code = code;
  }
}

export interface CapacityInfo {
  totalPixels: number;
  maxTotalBytes: number;
  maxPlaintextBytes: number;
  maxEncryptedBytes: number;
}

export interface EncodeResult {
  imageData: ImageData;
  messageBytes: number;
  payloadBytes: number;
  totalBitsWritten: number;
  pixelsTouched: number;
  encrypted: boolean;
}

export interface DecodeResult {
  message: string;
  encrypted: boolean;
  payloadBytes: number;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: false });

export function getUtf8ByteLength(text: string): number {
  return encoder.encode(text).length;
}

export function calculateCapacity(width: number, height: number): CapacityInfo {
  const totalPixels = width * height;
  // 3 channels per pixel (R, G, B), 1 bit per channel
  const totalBits = totalPixels * 3;
  const maxTotalBytes = Math.floor(totalBits / 8);
  const maxPlaintextBytes = Math.max(0, maxTotalBytes - HEADER_BYTES);
  const maxEncryptedBytes = Math.max(0, maxTotalBytes - HEADER_BYTES - CRYPTO_OVERHEAD);
  return {
    totalPixels,
    maxTotalBytes,
    maxPlaintextBytes,
    maxEncryptedBytes,
  };
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function deriveAesKey(password: string, salt: Uint8Array): Promise<CryptoKey> {
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    encoder.encode(password),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  // Copy salt into a fresh ArrayBuffer-backed view to satisfy strict TypeScript BufferSource typing
  const saltBuf = new ArrayBuffer(salt.byteLength);
  new Uint8Array(saltBuf).set(salt);

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: saltBuf,
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

async function encryptPayload(plaintext: Uint8Array, password: string): Promise<Uint8Array> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(password, salt);

  const plainBuf = new ArrayBuffer(plaintext.byteLength);
  new Uint8Array(plainBuf).set(plaintext);

  const ivBuf = new ArrayBuffer(iv.byteLength);
  new Uint8Array(ivBuf).set(iv);

  const ciphertextBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: ivBuf }, key, plainBuf);
  const ciphertext = new Uint8Array(ciphertextBuf);

  const packed = new Uint8Array(SALT_BYTES + IV_BYTES + ciphertext.length);
  packed.set(salt, 0);
  packed.set(iv, SALT_BYTES);
  packed.set(ciphertext, SALT_BYTES + IV_BYTES);
  return packed;
}

async function decryptPayload(packed: Uint8Array, password: string): Promise<Uint8Array> {
  if (packed.length < CRYPTO_OVERHEAD) {
    throw new StegoError('CORRUPTED', 'The encrypted payload appears truncated or damaged.');
  }
  const salt = packed.slice(0, SALT_BYTES);
  const iv = packed.slice(SALT_BYTES, SALT_BYTES + IV_BYTES);
  const ciphertext = packed.slice(SALT_BYTES + IV_BYTES);
  const key = await deriveAesKey(password, salt);

  const ivBuf = new ArrayBuffer(iv.byteLength);
  new Uint8Array(ivBuf).set(iv);

  const cipherBuf = new ArrayBuffer(ciphertext.byteLength);
  new Uint8Array(cipherBuf).set(ciphertext);

  try {
    const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ivBuf }, key, cipherBuf);
    return new Uint8Array(plainBuf);
  } catch {
    throw new StegoError(
      'WRONG_PASSWORD',
      'Incorrect password. Decryption failed — verify the passphrase and try again.'
    );
  }
}

function buildPacket(payload: Uint8Array, encrypted: boolean): Uint8Array {
  const packet = new Uint8Array(HEADER_BYTES + payload.length);
  packet.set(MAGIC, 0);
  packet[4] = VERSION;
  packet[5] = encrypted ? FLAG_ENCRYPTED : 0x00;

  const view = new DataView(packet.buffer);
  view.setUint32(6, payload.length, false);
  packet.set(payload, HEADER_BYTES);
  return packet;
}

function readBytesFromLsb(data: Uint8ClampedArray, byteCount: number, startByte = 0): Uint8Array {
  const out = new Uint8Array(byteCount);
  const startBit = startByte * 8;
  const totalBits = byteCount * 8;

  for (let i = 0; i < totalBits; i++) {
    const bitIndex = startBit + i;
    const pixelIndex = Math.floor(bitIndex / 3);
    const channelOffset = bitIndex % 3; // 0 = R, 1 = G, 2 = B
    const dataIdx = pixelIndex * 4 + channelOffset;
    const bit = data[dataIdx] & 1;

    const targetByte = Math.floor(i / 8);
    const targetBit = 7 - (i % 8);
    if (bit) {
      out[targetByte] |= 1 << targetBit;
    }
  }
  return out;
}

export async function encodeMessage(
  source: ImageData,
  message: string,
  password: string
): Promise<EncodeResult> {
  const rawMessage = encoder.encode(message);
  const useEncryption = password.length > 0;
  const capacity = calculateCapacity(source.width, source.height);

  const estimatedPayload = useEncryption ? rawMessage.length + CRYPTO_OVERHEAD : rawMessage.length;
  if (estimatedPayload + HEADER_BYTES > capacity.maxTotalBytes) {
    const maxAllowed = useEncryption ? capacity.maxEncryptedBytes : capacity.maxPlaintextBytes;
    throw new StegoError(
      'CAPACITY',
      `Message is too large for this image (${formatBytes(rawMessage.length)} of ${formatBytes(maxAllowed)} available). Use a larger image or shorten the message.`
    );
  }

  const payload = useEncryption ? await encryptPayload(rawMessage, password) : rawMessage;
  const packet = buildPacket(payload, useEncryption);
  const totalBits = packet.length * 8;

  const output = new ImageData(new Uint8ClampedArray(source.data), source.width, source.height);
  const pixels = output.data;

  for (let i = 0; i < totalBits; i++) {
    const byteIdx = Math.floor(i / 8);
    const bitShift = 7 - (i % 8);
    const bit = (packet[byteIdx] >> bitShift) & 1;

    const pixelIdx = Math.floor(i / 3);
    const channelOffset = i % 3;
    const dataIdx = pixelIdx * 4 + channelOffset;
    pixels[dataIdx] = (pixels[dataIdx] & 0xfe) | bit;
  }

  return {
    imageData: output,
    messageBytes: rawMessage.length,
    payloadBytes: payload.length,
    totalBitsWritten: totalBits,
    pixelsTouched: Math.ceil(totalBits / 3),
    encrypted: useEncryption,
  };
}

export function peekHeader(source: ImageData): { found: boolean; encrypted: boolean; payloadBytes: number } {
  const capacity = calculateCapacity(source.width, source.height);
  if (capacity.maxTotalBytes < HEADER_BYTES) {
    return { found: false, encrypted: false, payloadBytes: 0 };
  }

  const header = readBytesFromLsb(source.data, HEADER_BYTES, 0);
  const matchesMagic =
    header[0] === MAGIC[0] &&
    header[1] === MAGIC[1] &&
    header[2] === MAGIC[2] &&
    header[3] === MAGIC[3];

  if (!matchesMagic || header[4] !== VERSION) {
    return { found: false, encrypted: false, payloadBytes: 0 };
  }

  const view = new DataView(header.buffer);
  const payloadBytes = view.getUint32(6, false);
  const encrypted = (header[5] & FLAG_ENCRYPTED) !== 0;

  if (payloadBytes === 0 || payloadBytes + HEADER_BYTES > capacity.maxTotalBytes) {
    return { found: false, encrypted: false, payloadBytes: 0 };
  }

  return { found: true, encrypted, payloadBytes };
}

export async function decodeMessage(source: ImageData, password: string): Promise<DecodeResult> {
  const header = peekHeader(source);

  if (!header.found) {
    throw new StegoError(
      'NO_MESSAGE',
      'No PixelCipher message found in this image. Make sure it is an unmodified PNG created by this app (JPEG compression strips hidden bits).'
    );
  }

  if (header.encrypted && password.length === 0) {
    throw new StegoError(
      'PASSWORD_REQUIRED',
      'This image holds an encrypted message. Enter the password used when hiding it.'
    );
  }

  const payload = readBytesFromLsb(source.data, header.payloadBytes, HEADER_BYTES);

  if (header.encrypted) {
    const decrypted = await decryptPayload(payload, password);
    return {
      message: decoder.decode(decrypted),
      encrypted: true,
      payloadBytes: header.payloadBytes,
    };
  }

  return {
    message: decoder.decode(payload),
    encrypted: false,
    payloadBytes: header.payloadBytes,
  };
}

/**
 * Generates a high-contrast bit-plane visualization for a chosen channel and bit index (0 = LSB, 7 = MSB).
 */
export function renderBitPlaneImageData(
  source: ImageData,
  channel: ChannelMode,
  bitIndex: number
): ImageData {
  const { width, height, data } = source;
  const out = new ImageData(width, height);
  const dst = out.data;
  const mask = 1 << Math.max(0, Math.min(7, bitIndex));

  for (let i = 0; i < data.length; i += 4) {
    const rBit = (data[i] & mask) !== 0 ? 255 : 0;
    const gBit = (data[i + 1] & mask) !== 0 ? 255 : 0;
    const bBit = (data[i + 2] & mask) !== 0 ? 255 : 0;

    if (channel === 'rgb') {
      // Darkroom teal-tinted luminescence on high contrast black
      dst[i] = Math.round(rBit * 0.28 + gBit * 0.14);
      dst[i + 1] = Math.round(gBit * 0.88 + rBit * 0.12);
      dst[i + 2] = Math.round(bBit * 0.82 + gBit * 0.16);
    } else if (channel === 'r') {
      dst[i] = rBit;
      dst[i + 1] = Math.round(rBit * 0.22);
      dst[i + 2] = Math.round(rBit * 0.18);
    } else if (channel === 'g') {
      dst[i] = Math.round(gBit * 0.18);
      dst[i + 1] = gBit;
      dst[i + 2] = Math.round(gBit * 0.72);
    } else {
      dst[i] = Math.round(bBit * 0.22);
      dst[i + 1] = Math.round(bBit * 0.62);
      dst[i + 2] = bBit;
    }
    dst[i + 3] = 255;
  }

  return out;
}
