import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";

const ENCRYPTION_VERSION = "v1";
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;

export class CryptoConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CryptoConfigurationError";
  }
}

function decodeKey(keyBase64: string): Buffer {
  if (!keyBase64) {
    throw new CryptoConfigurationError("FIELD_ENCRYPTION_KEY is not configured.");
  }
  const key = Buffer.from(keyBase64, "base64");
  if (key.length !== 32) {
    throw new CryptoConfigurationError(
      "FIELD_ENCRYPTION_KEY must decode to exactly 32 bytes for AES-256-GCM."
    );
  }
  return key;
}

export function encryptSensitiveField(
  plaintext: string,
  keyBase64: string,
  aadContext = "veyoph-private-field"
): string {
  const key = decodeKey(keyBase64);
  const iv = randomBytes(IV_LENGTH_BYTES);
  const cipher = createCipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  cipher.setAAD(Buffer.from(aadContext, "utf8"));

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    ENCRYPTION_VERSION,
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

export function decryptSensitiveField(
  encodedPayload: string,
  keyBase64: string,
  aadContext = "veyoph-private-field"
): string {
  const key = decodeKey(keyBase64);
  const parts = encodedPayload.split(":");
  if (parts.length !== 4 || parts[0] !== ENCRYPTION_VERSION) {
    throw new Error("Unsupported or malformed encrypted payload.");
  }

  const [, ivB64, tagB64, dataB64] = parts;
  if (!ivB64 || !tagB64 || dataB64 === undefined) {
    throw new Error("Incomplete encrypted payload.");
  }

  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(tagB64, "base64");
  const ciphertext = Buffer.from(dataB64, "base64");

  if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
    throw new Error("Invalid IV or authentication tag length.");
  }

  const decipher = createDecipheriv("aes-256-gcm", key, iv, {
    authTagLength: AUTH_TAG_LENGTH_BYTES,
  });
  decipher.setAAD(Buffer.from(aadContext, "utf8"));
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(ciphertext),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString("base64url");
}

export function signCookiePayload(token: string, signingSecret: string): string {
  if (!signingSecret || signingSecret.length < 32) {
    throw new CryptoConfigurationError(
      "SESSION_SIGNING_SECRET must be at least 32 characters."
    );
  }
  const mac = createHmac("sha256", signingSecret)
    .update(token, "utf8")
    .digest("base64url");
  return `${token}.${mac}`;
}

export function verifyCookiePayload(
  signedCookie: string,
  signingSecret: string
): string | null {
  if (!signingSecret || signingSecret.length < 32) {
    return null;
  }
  const dotIndex = signedCookie.lastIndexOf(".");
  if (dotIndex <= 0) {
    return null;
  }
  const token = signedCookie.slice(0, dotIndex);
  const providedMac = signedCookie.slice(dotIndex + 1);
  if (!token || !providedMac) {
    return null;
  }

  const expectedMac = createHmac("sha256", signingSecret)
    .update(token, "utf8")
    .digest("base64url");

  const a = Buffer.from(providedMac, "utf8");
  const b = Buffer.from(expectedMac, "utf8");
  if (a.length !== b.length) {
    return null;
  }
  return timingSafeEqual(a, b) ? token : null;
}

export function generateRequestCode(): string {
  const year = new Date().getUTCFullYear();
  const suffix = randomBytes(3).toString("hex").toUpperCase();
  return `REQ-${year}-${suffix}`;
}
