export class InputController {
  constructor(canvas, callbacks) {
    this.canvas = canvas;
    this.cb = callbacks;
    this.mode = "touch";
    this.isDragging = false;
    this.lastX = 0;
    this.lastY = 0;
    this.pinchStart = null;
    this.pointerMap = new Map();
  }

  mount() {
    this.canvas.addEventListener("pointerdown", this.onPointerDown, { passive: false });
    this.canvas.addEventListener("pointermove", this.onPointerMove, { passive: false });
    window.addEventListener("pointerup", this.onPointerUp, { passive: true });
    this.canvas.addEventListener("wheel", this.onWheel, { passive: false });
  }

  setMode(mode) {
    this.mode = mode;
  }

  onPointerDown = (e) => {
    if (this.mode === "gesture") return;
    this.pointerMap.set(e.pointerId, e);
    this.isDragging = true;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  onPointerMove = (e) => {
    if (this.mode === "gesture") return;
    if (!this.pointerMap.has(e.pointerId)) return;
    this.pointerMap.set(e.pointerId, e);
    if (this.pointerMap.size >= 2) {
      const arr = [...this.pointerMap.values()];
      const dist = distance(arr[0], arr[1]);
      if (this.pinchStart == null) this.pinchStart = dist;
      const delta = (dist - this.pinchStart) * 0.0018;
      this.cb.onZoom(delta);
      this.pinchStart = dist;
      return;
    }
    if (!this.isDragging) return;
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    this.cb.onDrag(dx, dy);
  };

  onPointerUp = (e) => {
    this.pointerMap.delete(e.pointerId);
    if (this.pointerMap.size < 2) this.pinchStart = null;
    if (!this.pointerMap.size) this.isDragging = false;
  };

  onWheel = (e) => {
    if (this.mode === "gesture") return;
    e.preventDefault();
    this.cb.onZoom(e.deltaY * 0.0012);
  };

  handleTap(clientX, clientY) {
    if (this.mode === "gesture") return;
    const rect = this.canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / rect.width) * 2 - 1;
    const y = -((clientY - rect.top) / rect.height) * 2 + 1;
    this.cb.onTap(x, y);
  }
}

function distance(a, b) {
  const x = a.clientX - b.clientX;
  const y = a.clientY - b.clientY;
  return Math.sqrt(x * x + y * y);
}
