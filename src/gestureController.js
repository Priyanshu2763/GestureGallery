const MODE_TOUCH = "touch";
const MODE_GESTURE = "gesture";

export class GestureController {
  constructor(videoEl, onGesture, onModeChange) {
    this.videoEl = videoEl;
    this.onGesture = onGesture;
    this.onModeChange = onModeChange;
    this.mode = MODE_TOUCH;
    this.isRunning = false;
    this.hands = null;
    this.frameRequest = 0;
    this.lastError = "";
    this.handVisibleSince = 0;
    this.lastSeen = 0;
    this.lastFrameTs = 0;
    this.targetFps = /Mobi|Android/i.test(navigator.userAgent) ? 16 : 22;
    this.debug = true;
    this.state = "idle";
    this.prevHandCenter = null;
    this.smoothDelta = { x: 0, y: 0 };
    this.prevPinchDistance = null;
    this.fistStartTs = 0;
    this.fistPaused = false;
    this.prevIndexZ = null;
    this.lastSelectTs = 0;
    this.stateSince = 0;
    this.lastNonIdleTs = 0;
  }

  async init() {
    this.log("init started");
    const HandsCtor = globalThis.Hands || globalThis.hands?.Hands;
    let ActiveHandsCtor = HandsCtor;
    if (!ActiveHandsCtor) {
      this.log("global Hands missing, trying dynamic import");
      try {
        const mod = await import("https://cdn.jsdelivr.net/npm/@mediapipe/hands/hands.js");
        ActiveHandsCtor = mod.Hands || globalThis.Hands || globalThis.hands?.Hands;
      } catch (e) {
        this.lastError = `MediaPipe import failed: ${e?.message || "unknown error"}`;
        this.log(this.lastError, e);
        return false;
      }
    }
    if (!ActiveHandsCtor) {
      this.lastError = "MediaPipe Hands constructor unavailable";
      this.log(this.lastError);
      return false;
    }
    this.hands = new ActiveHandsCtor({
      locateFile: (file) => `https://cdn.jsdelivr.net/npm/@mediapipe/hands/${file}`,
    });
    this.hands.setOptions({
      maxNumHands: 2,
      modelComplexity: 0,
      minDetectionConfidence: 0.62,
      minTrackingConfidence: 0.58,
    });
    this.hands.onResults(this.onResults);
    this.lastError = "";
    this.log("init complete");
    return true;
  }

  getErrorMessage() {
    return this.lastError || "Gesture unavailable";
  }

  async start() {
    this.log("start requested");
    if (!this.hands) {
      const ok = await this.init();
      if (!ok) return false;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      this.lastError = window.isSecureContext
        ? "Camera API is not supported by this browser"
        : "Camera requires HTTPS (or localhost)";
      this.log(this.lastError);
      return false;
    }
    try {
      this.log("requesting camera permission");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: 640, height: 480, facingMode: "user" },
        audio: false,
      });
      this.log("camera permission granted");
      this.videoEl.srcObject = stream;
      await this.videoEl.play();
      this.videoEl.classList.remove("hidden");
    } catch (e) {
      this.lastError = e?.message || "Camera permission denied or unavailable";
      this.log(`camera failed: ${this.lastError}`, e);
      return false;
    }
    this.isRunning = true;
    this.frameLoop();
    this.log("gesture loop started");
    return true;
  }

  stop() {
    this.log("stop requested");
    this.isRunning = false;
    if (this.frameRequest) cancelAnimationFrame(this.frameRequest);
    this.frameRequest = 0;
    this.videoEl.classList.add("hidden");
    const stream = this.videoEl.srcObject;
    if (stream) stream.getTracks().forEach((t) => t.stop());
    this.videoEl.srcObject = null;
    if (this.mode !== MODE_TOUCH) this.setMode(MODE_TOUCH);
  }

  onResults = (results) => {
    if (!this.isRunning) return;
    const hands = results.multiHandLandmarks ?? [];
    const now = performance.now();
    if (hands.length > 0) {
      this.lastSeen = now;
      if (!this.handVisibleSince) this.handVisibleSince = now;
      if (this.mode === MODE_TOUCH && now - this.handVisibleSince > 500) this.setMode(MODE_GESTURE);
      this.emitGesture(hands);
    } else {
      this.handVisibleSince = 0;
      this.state = "idle";
      this.prevHandCenter = null;
      this.prevPinchDistance = null;
      this.prevIndexZ = null;
      if (this.fistPaused) {
        this.onGesture({ type: "pause", value: false });
        this.fistPaused = false;
      }
      if (this.mode === MODE_GESTURE && now - this.lastSeen > 450) this.setMode(MODE_TOUCH);
    }
  };

  emitGesture(hands) {
    if (this.mode !== MODE_GESTURE) return;
    const primary = hands[0];
    const now = performance.now();
    const classification = classifyHand(primary);
    const nextState = this.resolveState(classification);
    if (nextState !== this.state) {
      this.log(`state ${this.state} -> ${nextState}`);
      this.state = nextState;
      this.stateSince = now;
      if (nextState !== "idle") this.lastNonIdleTs = now;
    }

    if (this.state === "fist") {
      this.handleFist(primary, now);
      return;
    }
    if (this.fistPaused) {
      this.onGesture({ type: "pause", value: false });
      this.fistPaused = false;
    }
    this.fistStartTs = 0;

    if (this.state === "pinch") {
      this.handlePinch(primary);
      return;
    }

    this.prevPinchDistance = null;
    if (this.state === "palm") {
      this.handlePalmScroll(primary);
      return;
    }

    this.prevHandCenter = null;
    this.smoothDelta.x = 0;
    this.smoothDelta.y = 0;
    this.handleAirTap(primary, classification, now);
    if (classification.fingerCount >= 1 && classification.fingerCount <= 3) {
      const wrist = primary[0];
      const centerX = wrist.x - 0.5;
      this.onGesture({ type: "rotate", value: centerX * 24 });
    }
  }

  setMode(mode) {
    this.mode = mode;
    this.onModeChange(mode);
  }

  adaptToFps(fps) {
    if (!fps) return;
    if (/Mobi|Android/i.test(navigator.userAgent) && fps < 28) {
      this.targetFps = 14;
      if (fps < 20 && this.mode === MODE_GESTURE) this.setMode(MODE_TOUCH);
    }
  }

  async frameLoop() {
    if (!this.isRunning) return;
    const now = performance.now();
    if (now - this.lastFrameTs >= 1000 / this.targetFps) {
      this.lastFrameTs = now;
      try {
        await this.hands.send({ image: this.videoEl });
      } catch (e) {
        this.lastError = e?.message || "Gesture processing failed";
        this.log(`frame processing failed: ${this.lastError}`, e);
      }
    }
    this.frameRequest = requestAnimationFrame(() => this.frameLoop());
  }

  log(message, err) {
    if (!this.debug) return;
    if (err) {
      console.error(`[GestureController] ${message}`, err);
      return;
    }
    console.log(`[GestureController] ${message}`);
  }

  resolveState(classification) {
    if (classification.isFist) return "fist";
    if (classification.isPinch) return "pinch";
    if (classification.isOpenPalm) return "palm";
    return "idle";
  }

  handleFist(hand, now) {
    const center = getHandCenter(hand);
    if (!this.fistStartTs) this.fistStartTs = now;
    if (!this.fistPaused && now - this.fistStartTs >= 360) {
      this.fistPaused = true;
      this.onGesture({ type: "pause", value: true });
    }
    if (!this.fistPaused) return;
    const delta = this.computeSmoothedDelta(center, 0.38);
    if (Math.abs(delta.x) < 0.0012 && Math.abs(delta.y) < 0.0012) return;
    this.onGesture({ type: "drag", dx: delta.x * 280, dy: delta.y * 280 });
  }

  handlePalmScroll(hand) {
    const center = getHandCenter(hand);
    const delta = this.computeSmoothedDelta(center, 0.24);
    const deadZone = 0.0035;
    const dx = Math.abs(delta.x) < deadZone ? 0 : delta.x;
    const dy = Math.abs(delta.y) < deadZone ? 0 : delta.y;
    if (!dx && !dy) return;
    this.onGesture({ type: "scroll", dx: dx * 180, dy: dy * 180 });
  }

  handlePinch(hand) {
    const pinchDist = distance(hand[4], hand[8]);
    if (this.prevPinchDistance == null) {
      this.prevPinchDistance = pinchDist;
      return;
    }
    const delta = this.prevPinchDistance - pinchDist;
    this.prevPinchDistance = pinchDist;
    if (Math.abs(delta) < 0.0025) return;
    this.onGesture({ type: "zoom", value: delta * 2.2 });
  }

  handleAirTap(hand, classification, now) {
    if (this.state !== "idle") return;
    if (now - this.stateSince < 120) return;
    if (now - this.lastNonIdleTs < 260) return;
    if (!classification.isIndexOnly) {
      this.prevIndexZ = hand[8].z;
      return;
    }
    const center = getHandCenter(hand);
    if (this.prevHandCenter) {
      const driftX = Math.abs(center.x - this.prevHandCenter.x);
      const driftY = Math.abs(center.y - this.prevHandCenter.y);
      if (driftX > 0.02 || driftY > 0.02) {
        this.prevIndexZ = hand[8].z;
        this.prevHandCenter = center;
        return;
      }
    }
    this.prevHandCenter = center;
    const currentZ = hand[8].z;
    if (this.prevIndexZ == null) {
      this.prevIndexZ = currentZ;
      return;
    }
    const velocityZ = this.prevIndexZ - currentZ;
    this.prevIndexZ = currentZ;
    const debounceMs = 320;
    if (now - this.lastSelectTs < debounceMs) return;
    if (velocityZ > 0.02) {
      this.lastSelectTs = now;
      this.onGesture({
        type: "select",
        x: hand[8].x * 2 - 1,
        y: -(hand[8].y * 2 - 1),
      });
      this.log("air tap select");
    }
  }

  computeSmoothedDelta(center, smoothingAlpha) {
    if (!this.prevHandCenter) {
      this.prevHandCenter = center;
      return { x: 0, y: 0 };
    }
    const rawX = center.x - this.prevHandCenter.x;
    const rawY = center.y - this.prevHandCenter.y;
    this.prevHandCenter = center;
    this.smoothDelta.x = this.smoothDelta.x * (1 - smoothingAlpha) + rawX * smoothingAlpha;
    this.smoothDelta.y = this.smoothDelta.y * (1 - smoothingAlpha) + rawY * smoothingAlpha;
    return { x: this.smoothDelta.x, y: this.smoothDelta.y };
  }
}

function countExtendedFingers(hand) {
  if (!hand) return 0;
  const tips = [8, 12, 16, 20];
  let c = 0;
  for (const idx of tips) if (hand[idx].y < hand[idx - 2].y) c += 1;
  const thumbOpen = hand[4].x > hand[3].x;
  if (thumbOpen) c += 1;
  return c;
}

function distance(a, b) {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

function getHandCenter(hand) {
  const wrist = hand[0];
  const middleMcp = hand[9];
  return {
    x: (wrist.x + middleMcp.x) * 0.5,
    y: (wrist.y + middleMcp.y) * 0.5,
  };
}

function classifyHand(hand) {
  const fingerCount = countExtendedFingers(hand);
  const pinchDistance = distance(hand[4], hand[8]);
  const isPinch = pinchDistance < 0.048;
  const isFist = fingerCount <= 1 && compactness(hand) < 0.075;
  const isOpenPalm = fingerCount >= 4;
  const isIndexOnly = isFingerExtended(hand, 8) && !isFingerExtended(hand, 12) && !isFingerExtended(hand, 16) && !isFingerExtended(hand, 20);
  return { fingerCount, isPinch, isFist, isOpenPalm, isIndexOnly };
}

function isFingerExtended(hand, tipIdx) {
  return hand[tipIdx].y < hand[tipIdx - 2].y;
}

function compactness(hand) {
  const wrist = hand[0];
  const tips = [4, 8, 12, 16, 20];
  let total = 0;
  for (const tip of tips) total += distance(wrist, hand[tip]);
  return total / tips.length;
}
