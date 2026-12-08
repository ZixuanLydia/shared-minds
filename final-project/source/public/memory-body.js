// Memory Garden reuses the existing local detector. Frames never leave this browser.
(() => {
  "use strict";

  const sampleLifetime = 360;

  function setup() {
    const byId = id => document.getElementById(id);
    const toggle = byId("body-toggle");
    const panel = byId("body-panel");
    const enable = byId("body-enable");
    const pause = byId("body-pause");
    const close = byId("body-close");
    const status = byId("body-status");
    const guidance = byId("body-guidance");
    const preview = byId("body-preview");
    const marker = byId("body-preview-dot");
    const video = byId("body-video");
    const demoAllowed = new URLSearchParams(location.search).get("hand-demo") === "1";
    let demoButton = byId("body-demo");
    if (demoAllowed && !demoButton) {
      demoButton = document.createElement("button");
      demoButton.id = "body-demo";
      demoButton.type = "button";
      demoButton.className = "outline-button";
      demoButton.textContent = "Use recorded hand demo";
      enable.parentElement.append(demoButton);
    }
    if (demoButton) demoButton.hidden = !demoAllowed;
    let sourceMode = "camera";
    let opened = false;
    let context = "garden";
    let interactionVersion = 0;
    let state = "idle";
    let activated = false;
    let generation = 0;
    let stream = null;
    let detector = null;
    let request = 0;
    let sample = null;
    const tracker = window.GardenHandShape.createTracker();
    let feedbackUntil = 0;
    let lastFrame = -1;
    let inference = null;
    let videoFrame = 0;
    let videoRequest = null;

    function showControls() {
      const compact = activated && (state === "active" || state === "paused" || state === "requesting");
      panel.hidden = !opened || context === "blocked";
      panel.dataset.state = state;
      panel.dataset.context = context;
      panel.dataset.variant = compact ? "compact" : "full";
      toggle.disabled = context === "blocked";
      toggle.setAttribute("aria-expanded", String(!panel.hidden));
      enable.hidden = state === "active" || state === "requesting";
      const enableLabel = state === "paused" ? (sourceMode === "demo" ? "Resume hand demo" : "Resume camera") : "Start camera";
      enable.textContent = compact && state === "paused" ? "Resume" : enableLabel;
      enable.setAttribute("aria-label", enableLabel);
      if (demoButton) demoButton.hidden = !demoAllowed || state === "active" || state === "requesting";
      const pauseLabel = sourceMode === "demo" ? "Pause hand demo" : "Pause camera";
      pause.textContent = compact ? "Pause" : pauseLabel;
      pause.setAttribute("aria-label", pauseLabel);
      pause.hidden = state !== "active" && state !== "requesting";
      preview.hidden = state !== "active";
      guidance.textContent = context === "focus" || context === "grow"
        ? "Open to bloom · Fist to close"
        : context === "connections"
          ? "Pinch a flower · Bring it to the main flower"
          : "Pinch to move · Release to place";
      panel.dataset.source = sourceMode === "demo" ? "recorded-hand-demo" : "camera";
    }

    function report(message) {
      if (status.textContent !== message) status.textContent = message;
    }

    function clearSample() {
      interactionVersion++;
      sample = null;
      tracker.reset();
      feedbackUntil = 0;
      marker.hidden = true;
      panel.removeAttribute("data-tracking");
      delete panel.dataset.handState;
      delete panel.dataset.pinch;
      delete panel.dataset.openness;
      delete panel.dataset.tilt;
      delete panel.dataset.hands;
      delete panel.dataset.grabbing;
      delete panel.dataset.feedback;
      delete marker.dataset.grabbing;
    }

    function stop(nextState, message, releaseDetector = false) {
      generation++;
      cancelAnimationFrame(request);
      request = 0;
      if (videoRequest !== null) video.cancelVideoFrameCallback(videoRequest);
      videoRequest = null;
      clearSample();
      const previous = stream;
      stream = null;
      video.pause();
      video.srcObject = null;
      video.removeAttribute("src");
      video.load();
      for (const track of previous?.getTracks() ?? []) track.stop();
      if (releaseDetector && detector) {
        detector.close();
        detector = null;
      }
      if (nextState === "error") activated = false;
      state = nextState;
      report(message);
      showControls();
    }

    function cameraError(error) {
      if (error?.name === "NotAllowedError" || error?.name === "SecurityError") {
        return "Camera access was denied. You can still use the mouse.";
      }
      if (error?.name === "NotFoundError" || error?.name === "NotReadableError") {
        return "Camera unavailable. You can still use the mouse.";
      }
      return "Hand tracking couldn’t start. Try again or use the mouse.";
    }

    async function detect(attempt, now) {
      const version = interactionVersion;
      const currentDetector = detector;
      const pending = Promise.resolve().then(() => currentDetector.detect(video, now));
      inference = pending;
      try {
        const result = await pending;
        if (attempt !== generation || state !== "active" || version !== interactionVersion) return;
        // Completion time keeps a valid inference from arriving already stale.
        const completed = performance.now();
        const next = tracker.update(result, completed);
        sample = next && { ...next, source: sourceMode === "demo" ? "recorded-hand-demo" : "camera" };
        if (sample) {
          const { openness, pinch, tilt, grabbing, hands } = sample;
          panel.dataset.tracking = "";
          panel.dataset.handState = grabbing ? "pinching" : openness < .23 ? "closed" : openness > .77 ? "open" : "partial";
          panel.dataset.openness = openness.toFixed(3);
          panel.dataset.pinch = pinch.toFixed(3);
          panel.dataset.tilt = tilt.toFixed(3);
          panel.dataset.hands = String(hands.filter(hand => hand.tracking).length);
          panel.dataset.grabbing = String(hands.some(hand => hand.grabbing));
          marker.dataset.grabbing = String(grabbing);
          const prefix = sourceMode === "demo" ? "Recorded demo · " : "";
          if (completed >= feedbackUntil) report(prefix + (!sample.tracking ? "Keep your hand in view"
              : grabbing ? "Pinch held" : (context === "focus" || context === "grow") && openness < .23 ? "Hand closed" : "Hand ready"));
        } else {
          marker.hidden = true;
          panel.removeAttribute("data-tracking");
          panel.dataset.hands = "0";
          panel.dataset.grabbing = "false";
          if (completed >= feedbackUntil) report("Show your hand to the camera");
        }
      } catch (error) {
        if (attempt === generation && version === interactionVersion) {
          stop("error", "Hand tracking stopped. Try again or use the mouse.", true);
        }
      } finally {
        if (inference === pending) inference = null;
      }
    }

    function track(now) {
      if (state !== "active") return;
      const frame = video.requestVideoFrameCallback ? videoFrame : video.currentTime;
      if (!inference && video.readyState >= 2 && frame !== lastFrame) {
        lastFrame = frame;
        void detect(generation, performance.now());
      }
      if (sample && now - sample.at > sampleLifetime) {
        clearSample();
        report("Show your hand to the camera");
      }
      request = requestAnimationFrame(track);
    }

    function watchVideoFrame() {
      if (state !== "active") return;
      videoFrame++;
      videoRequest = video.requestVideoFrameCallback(watchVideoFrame);
    }

    async function start(mode = sourceMode) {
      sourceMode = mode === "demo" && demoAllowed ? "demo" : "camera";
      if (!opened || context === "blocked" || document.hidden || state === "active" || state === "requesting") return;
      if (sourceMode === "camera" && !navigator.mediaDevices?.getUserMedia) {
        stop("error", "Open the local page in Chrome to use the camera. Mouse controls still work.");
        return;
      }
      const attempt = ++generation;
      state = "requesting";
      report(sourceMode === "demo" ? "Opening the local recorded hand demo…" : "Allow camera access to start");
      showControls();
      try {
        if (sourceMode === "demo") {
          video.srcObject = null;
          video.src = new URL("assets/hand-demo.mp4", document.baseURI).href;
          video.loop = true;
          video.muted = true;
        } else {
          const camera = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30, max: 30 } }
          });
          if (attempt !== generation) {
            for (const track of camera.getTracks()) track.stop();
            return;
          }
          stream = camera;
          for (const track of camera.getVideoTracks()) {
            track.addEventListener("ended", () => {
              if (stream === camera) stop("error", "Camera disconnected. You can still use the mouse.");
            }, { once: true });
          }
          video.removeAttribute("src");
          video.loop = false;
          video.srcObject = camera;
        }
        report("Loading hand tracking…");
        await video.play();
        if (attempt !== generation) return;
        if (inference) await inference.catch(() => {});
        if (attempt !== generation) return;
        if (!detector) {
          const loaded = await window.GardenHandDetector.create({ numHands: 1 });
          if (attempt !== generation) {
            loaded.close();
            return;
          }
          detector = loaded;
        }
        state = "active";
        activated = true;
        lastFrame = -1;
        videoFrame = 0;
        if (video.requestVideoFrameCallback) videoRequest = video.requestVideoFrameCallback(watchVideoFrame);
        report(sourceMode === "demo" ? "Recorded hand demo · local hand tracking" : "Show your hand to the camera");
        showControls();
        request = requestAnimationFrame(track);
      } catch (error) {
        if (attempt === generation) stop("error", cameraError(error), true);
      }
    }

    function pauseCamera(message = "Camera paused. Mouse controls are available.") {
      if (state === "active" || state === "requesting") stop("paused", message);
    }

    function dismiss(restoreFocus = true) {
      opened = false;
      activated = false;
      stop("idle", "Camera is off", true);
      if (restoreFocus && !toggle.disabled) toggle.focus({ preventScroll: true });
    }

    toggle.addEventListener("click", () => {
      if (opened) dismiss();
      else {
        opened = true;
        showControls();
        enable.focus({ preventScroll: true });
      }
    });
    enable.addEventListener("click", () => start(state === "paused" ? sourceMode : "camera"));
    demoButton?.addEventListener("click", () => start("demo"));
    pause.addEventListener("click", () => {
      pauseCamera();
      enable.focus({ preventScroll: true });
    });
    close.addEventListener("click", () => dismiss());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) pauseCamera("Camera paused while the garden was out of view.");
    });
    window.addEventListener("pagehide", () => dismiss(false));

    showControls();
    return {
      get active() { return state === "active"; },
      get state() { return { active: state === "active", state, source: sourceMode, backend: detector?.backend ?? null }; },
      dispose() { dismiss(false); },
      read(now) { return sample && now - sample.at <= sampleLifetime ? sample : null; },
      feedback(mode, message) {
        panel.dataset.feedback = mode ?? "idle";
        if (message) {
          feedbackUntil = performance.now() + 1100;
          report(message);
        }
      },
      display(position) {
        marker.hidden = state !== "active" || !position || position.opacity < 0.06;
        if (marker.hidden) return;
        const bounds = preview.getBoundingClientRect();
        const ratio = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3;
        const width = Math.min(bounds.width, bounds.height * ratio);
        const height = Math.min(bounds.height, bounds.width / ratio);
        marker.style.left = (bounds.width - width) / 2 + position.x * width + "px";
        marker.style.top = (bounds.height - height) / 2 + position.y * height + "px";
        marker.style.opacity = position.opacity;
      },
      setContext(next) {
        if (context === next) return;
        context = next;
        clearSample();
        if (context === "blocked") pauseCamera("Camera paused while planting. Resume in the garden.");
        else if (state === "active") report("Show your hand to the camera");
        showControls();
      }
    };
  }

  window.MemoryBodyCamera = { setup };
})();
