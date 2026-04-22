import * as THREE from "https://cdn.jsdelivr.net/npm/three@0.165.0/build/three.module.js";

export class GalleryRenderer {
  constructor(canvas, imageLoader, opts = {}) {
    this.canvas = canvas;
    this.imageLoader = imageLoader;
    this.layout = opts.layout ?? "cylinder";
    this.autoRotate = true;
    this.rotationY = 0;
    this.targetRotationY = 0;
    this.tiltX = 0;
    this.targetTiltX = 0;
    this.scrollX = 0;
    this.targetScrollX = 0;
    this.scrollY = 0;
    this.targetScrollY = 0;
    this.zoom = 1;
    this.targetZoom = 1;
    this.transitionSpeed = 0.085;
    this.horizontalLoopLength = 1;
    this.verticalLoopLength = 1;
    this.clock = new THREE.Clock();
    this.frames = 0;
    this.lastFpsSample = performance.now();

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0x050813, 40, 140);

    const aspect = canvas.clientWidth / canvas.clientHeight;
    this.camera = new THREE.PerspectiveCamera(56, aspect, 0.1, 250);
    this.camera.position.set(0, 0, 28);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: "high-performance",
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(canvas.clientWidth, canvas.clientHeight, false);
    this.renderer.toneMappingExposure = 1.2;

    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.slots = [];
    this.planes = [];

    this.raycaster = new THREE.Raycaster();
    this.pointer = new THREE.Vector2();

    this.addEnvironment();
    this.buildLayout(opts.images ?? []);
  }

  addEnvironment() {
    const hemi = new THREE.HemisphereLight(0xb1c8ff, 0x0d1429, 1.05);
    const dir = new THREE.DirectionalLight(0xffffff, 1.45);
    dir.position.set(6, 10, 12);
    this.scene.add(hemi, dir);
  }

  buildLayout(images) {
    const geom = new THREE.PlaneGeometry(3.2, 2.2, 1, 1);
    images.forEach((img, i) => {
      const mat = new THREE.MeshStandardMaterial({
        color: 0x446088,
        roughness: 0.55,
        metalness: 0.05,
        emissive: 0x202020,
        side: THREE.DoubleSide,
      });
      const plane = new THREE.Mesh(geom, mat);
      const position = getLayoutPosition(this.layout, i, images.length);
      plane.position.copy(position);
      plane.userData.targetPosition = position.clone();
      orientPlane(this.layout, plane);
      plane.userData.imageId = img.id;
      plane.userData.index = i;
      this.group.add(plane);
      this.slots.push({ id: img.id, position: position.clone() });
      this.planes.push(plane);
      this.imageLoader.getThumbTexture(img.id).then((texture) => {
        if (!plane.material) return;
        plane.material.map = texture;
        plane.material.color.setHex(0xffffff);
        plane.material.needsUpdate = true;
      }).catch(() => {});
    });
    this.updateLoopLengths();
  }

  setMode(mode) {
    this.mode = mode;
  }

  setAutoRotate(isEnabled) {
    this.autoRotate = isEnabled;
  }

  setLayout(layoutName) {
    if (!LAYOUTS[layoutName] || this.layout === layoutName) return;
    this.layout = layoutName;
    const total = this.planes.length;
    this.planes.forEach((plane) => {
      const target = getLayoutPosition(layoutName, plane.userData.index, total);
      plane.userData.targetPosition.copy(target);
      orientPlane(layoutName, plane);
    });
    this.updateLoopLengths();
  }

  drag(deltaX, deltaY) {
    if (this.layout === "sphere") {
      this.targetRotationY += deltaX * 0.0027;
      this.targetTiltX = THREE.MathUtils.clamp(this.targetTiltX + deltaY * 0.0018, -0.7, 0.7);
      return;
    }
    if (this.layout === "cylinder") {
      this.targetRotationY += deltaX * 0.0027;
      return;
    }
    if (this.layout === "horizontal") {
      this.targetScrollX += deltaX * 0.028;
      return;
    }
    if (this.layout === "vertical") {
      this.targetScrollY -= deltaY * 0.028;
      return;
    }
    this.targetScrollY = THREE.MathUtils.clamp(this.targetScrollY - deltaY * 0.028, -120, 120);
  }

  zoomBy(delta) {
    this.targetZoom = THREE.MathUtils.clamp(this.targetZoom + delta, 0.6, 1.9);
  }

  pick(normalizedX, normalizedY) {
    this.pointer.set(normalizedX, normalizedY);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.planes);
    if (!hits.length) return null;
    return hits[0].object.userData.imageId;
  }

  update() {
    const dt = Math.min(this.clock.getDelta(), 0.033);
    if (this.autoRotate && (this.layout === "sphere" || this.layout === "cylinder")) this.targetRotationY += dt * 0.14;
    this.rotationY = THREE.MathUtils.lerp(this.rotationY, this.targetRotationY, 0.12);
    this.tiltX = THREE.MathUtils.lerp(this.tiltX, this.targetTiltX, 0.1);
    this.scrollX = THREE.MathUtils.lerp(this.scrollX, this.targetScrollX, 0.14);
    this.scrollY = THREE.MathUtils.lerp(this.scrollY, this.targetScrollY, 0.14);
    this.zoom = THREE.MathUtils.lerp(this.zoom, this.targetZoom, 0.13);

    this.group.rotation.set(0, 0, 0);
    this.group.position.set(0, 0, 0);
    if (this.layout === "sphere") {
      this.group.rotation.y = this.rotationY;
      this.group.rotation.x = this.tiltX;
    } else if (this.layout === "cylinder") {
      this.group.rotation.y = this.rotationY;
    } else if (this.layout === "vertical" || this.layout === "grid") {
      this.group.position.y = this.scrollY;
    }

    for (let i = 0; i < this.planes.length; i += 1) {
      const plane = this.planes[i];
      if (this.layout === "horizontal") {
        const base = getLayoutPosition("horizontal", plane.userData.index, this.planes.length);
        plane.userData.targetPosition.set(
          wrapValue(base.x + this.scrollX, this.horizontalLoopLength),
          base.y,
          base.z,
        );
      } else if (this.layout === "vertical") {
        const base = getLayoutPosition("vertical", plane.userData.index, this.planes.length);
        plane.userData.targetPosition.set(
          base.x,
          wrapValue(base.y + this.scrollY, this.verticalLoopLength),
          base.z,
        );
      }
      plane.position.lerp(plane.userData.targetPosition, this.transitionSpeed);
    }

    this.camera.position.z = 28 / this.zoom;
    this.group.updateMatrixWorld();
    for (let i = 0; i < this.planes.length; i += 1) {
      const world = this.planes[i].getWorldPosition(tmpVec3);
      this.slots[i].position.copy(world);
    }
    this.imageLoader.maintainVisible(this.camera, this.slots);
    this.renderer.render(this.scene, this.camera);
    return this.calculateFps();
  }

  calculateFps() {
    this.frames += 1;
    const now = performance.now();
    const elapsed = now - this.lastFpsSample;
    if (elapsed >= 900) {
      const fps = Math.round((this.frames * 1000) / elapsed);
      this.frames = 0;
      this.lastFpsSample = now;
      return fps;
    }
    return null;
  }

  resize() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
  }

  dispose() {
    this.planes.forEach((plane) => {
      plane.geometry?.dispose();
      plane.material?.map?.dispose();
      plane.material?.dispose();
    });
    this.renderer.dispose();
    this.imageLoader.disposeAll();
  }

  updateLoopLengths() {
    const total = Math.max(1, this.planes.length);
    this.horizontalLoopLength = total * 3.8;
    this.verticalLoopLength = total * 2.9;
  }
}

const tmpVec3 = new THREE.Vector3();
const LAYOUTS = {
  sphere: globePosition,
  cylinder: cylinderPosition,
  horizontal: horizontalPosition,
  vertical: verticalPosition,
  grid: gridPosition,
};

function getLayoutPosition(layout, index, total) {
  const fn = LAYOUTS[layout] ?? cylinderPosition;
  return fn(index, total);
}

function orientPlane(layout, plane) {
  if (layout === "sphere" || layout === "cylinder") {
    plane.lookAt(0, 0, 0);
    return;
  }
  plane.rotation.set(0, 0, 0);
}

function cylinderPosition(index, total) {
  const radius = 12.5;
  const ySteps = 8;
  const theta = (index / total) * Math.PI * 2;
  const y = ((index % ySteps) - ySteps / 2) * 2.4;
  return new THREE.Vector3(Math.cos(theta) * radius, y, Math.sin(theta) * radius);
}

function globePosition(index, total) {
  const i = index + 0.5;
  const phi = Math.acos(1 - (2 * i) / total);
  const theta = Math.PI * (1 + Math.sqrt(5)) * i;
  const radius = 12;
  return new THREE.Vector3(
    Math.cos(theta) * Math.sin(phi) * radius,
    Math.cos(phi) * radius,
    Math.sin(theta) * Math.sin(phi) * radius,
  );
}

function horizontalPosition(index, total) {
  const spacing = 3.8;
  const x = (index - (total - 1) / 2) * spacing;
  const z = (index % 2) * -0.6;
  return new THREE.Vector3(x, 0, z);
}

function verticalPosition(index, total) {
  const spacing = 2.9;
  const y = ((total - 1) / 2 - index) * spacing;
  return new THREE.Vector3(0, y, 0);
}

function gridPosition(index, total) {
  const cols = Math.max(4, Math.ceil(Math.sqrt(total)));
  const x = ((index % cols) - (cols - 1) / 2) * 3.8;
  const rows = Math.ceil(total / cols);
  const y = ((rows - 1) / 2 - Math.floor(index / cols)) * 2.9;
  return new THREE.Vector3(x, y, 0);
}

function wrapValue(value, period) {
  const half = period * 0.5;
  return ((((value + half) % period) + period) % period) - half;
}
