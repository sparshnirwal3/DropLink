class DropLinkCrypto {
  constructor() {
    this.keyPair = null;
    this.sharedKey = null;
  }

  async generateKeyPair() {
    this.keyPair = await window.crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,
      ["deriveKey"]
    );
    const publicKeyRaw = await window.crypto.subtle.exportKey("raw", this.keyPair.publicKey);
    return this.arrayBufferToBase64(publicKeyRaw);
  }

  async deriveSharedKey(peerPublicKeyBase64) {
    const peerPublicKeyRaw = this.base64ToArrayBuffer(peerPublicKeyBase64);
    const peerPublicKey = await window.crypto.subtle.importKey(
      "raw",
      peerPublicKeyRaw,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    );
    this.sharedKey = await window.crypto.subtle.deriveKey(
      { name: "ECDH", public: peerPublicKey },
      this.keyPair.privateKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    return true;
  }

  async encrypt(data) {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const encrypted = await window.crypto.subtle.encrypt(
      { name: "AES-GCM", iv: iv },
      this.sharedKey,
      data
    );
    const result = new Uint8Array(iv.length + encrypted.byteLength);
    result.set(iv, 0);
    result.set(new Uint8Array(encrypted), iv.length);
    return result.buffer;
  }

  async decrypt(data) {
    const dataArray = new Uint8Array(data);
    const iv = dataArray.slice(0, 12);
    const encrypted = dataArray.slice(12);
    return await window.crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv },
      this.sharedKey,
      encrypted
    );
  }

  arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    let binary = "";
    bytes.forEach(function(b) { binary += String.fromCharCode(b); });
    return btoa(binary);
  }

  base64ToArrayBuffer(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  }
}

var dropCrypto = new DropLinkCrypto();
console.log("Crypto module loaded");