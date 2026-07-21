import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";

export class ImageLoader {
  constructor(items, options = {}) {
    this.items = items;
    this.textureLoader = new THREE.TextureLoader();
    this.maxActive = options.maxActive ?? 30;
    this.visibleRadius = options.visibleRadius ?? 28;
    this.buffer = options.buffer ?? 12;
    this.active = new Map();
    this.pending = new Map();
  }

  getById(id) {
    return this.items.find((item) => item.id === id);
  }

  async ensureTexture(id, type = "thumb") {
    const key = `${id}:${type}`;
    if (this.active.has(key)) return this.active.get(key);
    if (this.pending.has(key)) return this.pending.get(key);
    const item = this.getById(id);
    const url = type === "full" ? item.full : item.thumb;
    const promise = new Promise((resolve, reject) => {
      this.textureLoader.load(
        url,
        (tex) => {
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.generateMipmaps = true;
          tex.minFilter = THREE.LinearMipmapLinearFilter;
          this.active.set(key, tex);
          this.pending.delete(key);
          this.trimCache();
          resolve(tex);
        },
        undefined,
        (err) => {
          this.pending.delete(key);
          reject(err);
        },
      );
    });
    this.pending.set(key, promise);
    return promise;
  }

  async getFullTexture(id) {
    return this.ensureTexture(id, "full");
  }

  getThumbTexture(id) {
    return this.ensureTexture(id, "thumb");
  }

  maintainVisible(camera, slots) {
    const visibleIds = new Set();
    const camPos = camera.position.clone();
    for (const slot of slots) {
      const distance = slot.position.distanceTo(camPos);
      if (distance <= this.visibleRadius + this.buffer) visibleIds.add(slot.id);
    }
    for (const id of visibleIds) {
      this.getThumbTexture(id).catch(() => {});
    }
    this.evictInvisible(visibleIds);
  }

  evictInvisible(visibleIds) {
    for (const key of this.active.keys()) {
      const [id, type] = key.split(":");
      if (type === "full") continue;
      if (!visibleIds.has(id)) this.disposeKey(key);
    }
  }

  trimCache() {
    if (this.active.size <= this.maxActive) return;
    const keys = [...this.active.keys()];
    const overflow = this.active.size - this.maxActive;
    for (let i = 0; i < overflow; i += 1) this.disposeKey(keys[i]);
  }

  disposeKey(key) {
    const texture = this.active.get(key);
    if (!texture) return;
    texture.dispose();
    this.active.delete(key);
  }

  disposeAll() {
    for (const texture of this.active.values()) texture.dispose();
    this.active.clear();
    this.pending.clear();
  }
}

export async function createImageManifest() {
  const manifestUrl = new URL("love/manifest.json", window.location.href);
  const response = await fetch(manifestUrl, { cache: "no-store" });
  if (!response.ok) throw new Error("Unable to load love/manifest.json");
  const json = await response.json();
  const source = Array.isArray(json) ? json : json?.images;
  if (!Array.isArray(source)) throw new Error("love/manifest.json must be an array or contain an images array");
  const items = source
    .map((item, i) => ({
      id: item.id ?? `photo-${i + 1}`,
      thumb: normalizePath(item.thumb || item.full),
      full: normalizePath(item.full),
    }))
    .filter((item) => item.thumb && item.full);
  if (!items.length) throw new Error("No valid images found in love/manifest.json");
  return items;
}

function normalizePath(path) {
  if (typeof path !== "string") return "";
  if (path.startsWith("http://") || path.startsWith("https://")) return path;
  return path.replace(/^\/+/, "");
}
