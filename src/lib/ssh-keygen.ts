/**
 * Browser-Side Zero-Knowledge OpenSSH Ed25519 Keypair Generator
 *
 * Generates an Ed25519 SSH keypair directly inside the user's browser via WebCrypto.
 * Only the public `ssh-ed25519 AAAA...` line is sent to Veyoph for container injection;
 * the OpenSSH private key stays exclusively in the user's browser for local download.
 */

function writeUint32BE(val: number): Uint8Array {
  const buf = new Uint8Array(4);
  buf[0] = (val >>> 24) & 0xff;
  buf[1] = (val >>> 16) & 0xff;
  buf[2] = (val >>> 8) & 0xff;
  buf[3] = val & 0xff;
  return buf;
}

function concatBytes(arrays: Uint8Array[]): Uint8Array {
  const totalLen = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(totalLen);
  let offset = 0;
  for (const arr of arrays) {
    out.set(arr, offset);
    offset += arr.length;
  }
  return out;
}

function sshString(bytes: Uint8Array): Uint8Array {
  return concatBytes([writeUint32BE(bytes.length), bytes]);
}

function sshText(text: string): Uint8Array {
  return sshString(new TextEncoder().encode(text));
}

function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]!);
  }
  if (typeof btoa === "function") {
    return btoa(bin);
  }
  return Buffer.from(bytes).toString("base64");
}

function wrapPemBody(base64: string, width = 70): string {
  const lines: string[] = [];
  for (let i = 0; i < base64.length; i += width) {
    lines.push(base64.slice(i, i + width));
  }
  return lines.join("\n");
}

export interface BrowserGeneratedSshKeypair {
  publicKeyOpenSsh: string;
  privateKeyPem: string;
  filename: string;
}

export async function generateEd25519SshKeypairInBrowser(
  comment = "veyoph-gpu"
): Promise<BrowserGeneratedSshKeypair> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new Error("WebCrypto API is unavailable in this browser context.");
  }

  const keyPair = (await subtle.generateKey(
    { name: "Ed25519" },
    true,
    ["sign", "verify"]
  )) as CryptoKeyPair;

  const rawPub = new Uint8Array(await subtle.exportKey("raw", keyPair.publicKey));
  const pkcs8Priv = new Uint8Array(await subtle.exportKey("pkcs8", keyPair.privateKey));

  if (rawPub.length !== 32 || pkcs8Priv.length < 48) {
    throw new Error("Unexpected Ed25519 key buffer length from WebCrypto.");
  }

  const seed32 = pkcs8Priv.slice(pkcs8Priv.length - 32);
  const priv64 = concatBytes([seed32, rawPub]);

  const pubBlob = concatBytes([sshText("ssh-ed25519"), sshString(rawPub)]);
  const publicKeyOpenSsh = `ssh-ed25519 ${bytesToBase64(pubBlob)} ${comment}`;

  const checkBytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(checkBytes);

  const privateBlockUnpadded = concatBytes([
    checkBytes,
    checkBytes,
    sshText("ssh-ed25519"),
    sshString(rawPub),
    sshString(priv64),
    sshText(comment),
  ]);

  const padLen = (8 - (privateBlockUnpadded.length % 8)) % 8;
  const padding = new Uint8Array(padLen);
  for (let i = 0; i < padLen; i++) {
    padding[i] = (i + 1) & 0xff;
  }
  const privateBlock = concatBytes([privateBlockUnpadded, padding]);

  const magic = concatBytes([
    new TextEncoder().encode("openssh-key-v1"),
    new Uint8Array([0]),
  ]);

  const fullOpenSshBlob = concatBytes([
    magic,
    sshText("none"),
    sshText("none"),
    sshString(new Uint8Array(0)),
    writeUint32BE(1),
    sshString(pubBlob),
    sshString(privateBlock),
  ]);

  const pemDash = "-".repeat(5);
  const privateKeyPem = [
    `${pemDash}BEGIN OPENSSH PRIVATE KEY${pemDash}`,
    wrapPemBody(bytesToBase64(fullOpenSshBlob), 70),
    `${pemDash}END OPENSSH PRIVATE KEY${pemDash}`,
    "",
  ].join("\n");

  return {
    publicKeyOpenSsh,
    privateKeyPem,
    filename: "veyoph-gpu-ed25519.pem",
  };
}
