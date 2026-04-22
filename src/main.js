import { GalleryRenderer } from "./renderer.js";
import { GestureController } from "./gestureController.js";
import { InputController } from "./inputController.js";
import { ImageLoader, createImageManifest } from "./imageLoader.js";

const canvas = document.getElementById("scene-canvas");
const lightbox = document.getElementById("lightbox");
const lightboxImage = document.getElementById("lightbox-image");
const lightboxClose = document.getElementById("lightbox-close");
const modeIndicator = document.getElementById("mode-indicator");
const layoutIndicator = document.getElementById("layout-indicator");
const perfIndicator = document.getElementById("perf-indicator");
const cameraToggle = document.getElementById("camera-toggle");
const gestureHints = document.getElementById("gesture-hints");
const cameraPreview = document.getElementById("camera-preview");
const layoutButtons = [...document.querySelectorAll(".layout-btn")];

const isMobile = /Mobi|Android/i.test(navigator.userAgent);
const defaultLayout = isMobile ? "grid" : "sphere";

let imageManifest = [];
let loader;
let renderer;
let input;
let gesture;

bootstrap();

async function bootstrap() {
  try {
    imageManifest = await createImageManifest();
  } catch (_e) {
    modeIndicator.textContent = "No images found";
    perfIndicator.textContent = "Check love/manifest.json";
    return;
  }

  loader = new ImageLoader(imageManifest, {
    maxActive: 30,
    visibleRadius: 30,
    buffer: 8,
  });

  renderer = new GalleryRenderer(canvas, loader, {
    layout: defaultLayout,
    images: imageManifest,
  });

  input = new InputController(canvas, {
    onDrag: (dx, dy) => renderer.drag(dx, dy),
    onZoom: (delta) => renderer.zoomBy(delta),
    onTap: onTapPick,
  });

  gesture = new GestureController(
    cameraPreview,
    (evt) => {
      if (evt.type === "rotate") renderer.drag(evt.value, 0);
      if (evt.type === "zoom") renderer.zoomBy(evt.value);
      if (evt.type === "pause") renderer.setAutoRotate(!evt.value);
      if (evt.type === "drag") renderer.drag(evt.dx, evt.dy);
      if (evt.type === "scroll") renderer.drag(evt.dx, evt.dy);
      if (evt.type === "select") onTapPick(evt.x, evt.y);
    },
    (mode) => {
      input.setMode(mode);
      modeIndicator.textContent = mode === "gesture" ? "Gesture Mode Active" : "Touch Mode";
      modeIndicator.style.background = mode === "gesture" ? "rgba(15,120,115,0.9)" : "rgba(31,57,92,0.9)";
      if (mode === "touch") renderer.setAutoRotate(true);
    },
  );

  init();
}

function init() {
  input.mount();
  updateLayoutUi(defaultLayout);
  for (const btn of layoutButtons) {
    btn.addEventListener("click", () => {
      const nextLayout = btn.dataset.layout;
      renderer.setLayout(nextLayout);
      updateLayoutUi(nextLayout);
    });
  }
  canvas.addEventListener("click", (e) => input.handleTap(e.clientX, e.clientY), { passive: true });
  window.addEventListener("resize", () => renderer.resize(), { passive: true });
  lightboxClose.addEventListener("click", closeLightbox);
  lightbox.addEventListener("click", (e) => {
    if (e.target === lightbox) closeLightbox();
  });

  cameraToggle.classList.remove("hidden");
  if (!isMobile) gestureHints.classList.remove("hidden");
  cameraToggle.addEventListener("click", enableGestures);

  requestAnimationFrame(loop);
}

async function enableGestures() {
  console.log("[main] Enable Gestures clicked");
  if (gesture?.isRunning) return;
  cameraToggle.textContent = "Starting camera...";
  cameraToggle.disabled = true;
  const ok = await gesture.start();
  console.log("[main] gesture start result:", ok);
  if (!ok) {
    cameraToggle.textContent = "Gesture unavailable";
    perfIndicator.textContent = gesture.getErrorMessage();
    console.error("[main] gesture unavailable reason:", gesture.getErrorMessage());
    cameraToggle.disabled = false;
    return;
  }
  cameraToggle.classList.add("hidden");
  perfIndicator.textContent = "Gesture camera active";
}

async function onTapPick(nx, ny) {
  const imageId = renderer.pick(nx, ny);
  if (!imageId) return;
  try {
    const tex = await loader.getFullTexture(imageId);
    lightboxImage.src = tex.image.currentSrc || tex.image.src || loader.getById(imageId)?.full;
  } catch (_e) {
    lightboxImage.src = loader.getById(imageId)?.full;
  }
  lightbox.classList.remove("hidden");
}

function closeLightbox() {
  lightbox.classList.add("hidden");
  lightboxImage.src = "";
}

function loop() {
  if (!renderer) return;
  const fps = renderer.update();
  if (fps) {
    perfIndicator.textContent = `${fps} FPS`;
    gesture.adaptToFps(fps);
  }
  requestAnimationFrame(loop);
}

function updateLayoutUi(layout) {
  layoutIndicator.textContent = `Layout: ${capitalize(layout)}`;
  for (const btn of layoutButtons) btn.classList.toggle("active", btn.dataset.layout === layout);
}

function capitalize(value) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}
