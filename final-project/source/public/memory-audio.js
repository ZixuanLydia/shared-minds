// Quiet Contemplation Meditation by NaturesEye provides the background music.
// Music and the small spatial interaction effects start only from Sound.
// The bundled recording is loaded on demand; no recording or media input is used.
const NOTES = [174.614, 196, 220, 261.626, 293.665, 349.228];
const clamp = (value, low, high) => Math.max(low, Math.min(high, value));
const positionOf = value => {
  const source = value?.position ?? value;
  if (Array.isArray(source)) return [0, 1, 2].map(index => Number.isFinite(source[index]) ? source[index] : 0);
  return [source?.x ?? 0, source?.y ?? 0, source?.z ?? 0];
};
const hash = value => {
  let result = 2166136261;
  for (const character of String(value ?? 'memory')) result = Math.imul(result ^ character.charCodeAt(0), 16777619);
  return result >>> 0;
};

export function createMemoryAudio({ AudioContextClass = globalThis.AudioContext ?? globalThis.webkitAudioContext,
  AudioClass = globalThis.Audio, volume = .24, musicVolume = .28,
  musicURL = new URL('./assets/audio/quiet-contemplation-meditation.m4a', import.meta.url).href,
  setTimer = globalThis.setTimeout, clearTimer = globalThis.clearTimeout } = {}) {
  volume = clamp(Number.isFinite(volume) ? volume : .24, 0, .5);
  // Leave the piano behind the reading experience; events retain their own gain.
  musicVolume = clamp(Number.isFinite(musicVolume) ? musicVolume : .28, 0, .5);
  let context = null, master = null, compressor = null, music = null;
  let enabled = false, disposed = false, toggleVersion = 0, lastUpdate = -Infinity;
  let duckVersion = 0, duckSerial = 0, volumeTimer = null, duckTarget = musicVolume;
  const ducks = new Map();
  const events = new Set(), parameterTargets = new WeakMap(), lastEvents = new Map();

  function smooth(parameter, value, constant = .08) {
    if (!parameter || !context || !Number.isFinite(value)) return;
    if (Math.abs((parameterTargets.get(parameter) ?? Infinity) - value) < .001) return;
    const now = context.currentTime;
    if (parameter.cancelAndHoldAtTime) parameter.cancelAndHoldAtTime(now);
    else parameter.cancelScheduledValues(now);
    parameter.setTargetAtTime(value, now, constant);
    parameterTargets.set(parameter, value);
  }
  function setPosition(panner, position, instant = false) {
    const [x, y, z] = positionOf(position);
    if (panner.positionX) {
      if (instant) {
        panner.positionX.setValueAtTime(x, context.currentTime);
        panner.positionY.setValueAtTime(y, context.currentTime);
        panner.positionZ.setValueAtTime(z, context.currentTime);
      } else {
        smooth(panner.positionX, x, .045); smooth(panner.positionY, y, .045); smooth(panner.positionZ, z, .045);
      }
    } else panner.setPosition(x, y, z);
  }
  function makePanner(position = [0, 1, 0], foreground = false) {
    const panner = context.createPanner();
    panner.panningModel = 'HRTF'; panner.distanceModel = 'inverse';
    panner.refDistance = 3.5; panner.maxDistance = 35;
    // Opening is interface feedback: retain its direction without losing it in the distance.
    panner.rolloffFactor = foreground ? 0 : .75;
    panner.coneInnerAngle = 360; panner.coneOuterAngle = 360;
    setPosition(panner, position, true);
    return panner;
  }
  function initialise() {
    if (!music) {
      if (!AudioClass) throw new Error('Music is unavailable in this browser.');
      music = new AudioClass();
      music.preload = 'none'; music.loop = true; music.volume = musicVolume;
      music.muted = true; music.src = musicURL;
    }
    if (context || !AudioContextClass) return;
    context = new AudioContextClass({ latencyHint: 'interactive' });
    master = context.createGain(); master.gain.value = 0;
    compressor = context.createDynamicsCompressor();
    compressor.threshold.value = -20; compressor.knee.value = 20; compressor.ratio.value = 8;
    compressor.attack.value = .02; compressor.release.value = .3;
    master.connect(compressor); compressor.connect(context.destination);
  }
  function stopEvents() {
    events.forEach(group => {
      group.released = true;
      group.oscillators.forEach(oscillator => { try { oscillator.stop(); } catch { /* already stopped */ } });
      group.nodes.forEach(node => node.disconnect()); group.panner.disconnect();
    });
    events.clear();
  }
  function resetMusicVolume() {
    duckVersion++;
    ducks.forEach(duck => clearTimer(duck.timer));
    ducks.clear();
    if (volumeTimer !== null) clearTimer(volumeTimer);
    volumeTimer = null; duckTarget = musicVolume;
    if (music) music.volume = musicVolume;
  }
  function fadeMusicVolume(target, duration) {
    const version = ++duckVersion;
    if (volumeTimer !== null) clearTimer(volumeTimer);
    volumeTimer = null;
    if (!music || !enabled || disposed) return;
    const start = music.volume, steps = Math.ceil(duration / 30);
    let step = 0;
    function advance() {
      if (!enabled || disposed || version !== duckVersion) return;
      volumeTimer = null;
      const amount = ++step / steps;
      // Smoothstep keeps both ends soft rather than stepping the piano level.
      const eased = amount * amount * (3 - 2 * amount);
      music.volume = start + (target - start) * eased;
      if (step < steps) volumeTimer = setTimer(advance, duration / steps);
    }
    volumeTimer = setTimer(advance, duration / steps);
  }
  function updateDuckTarget(recoveryDuration = 600) {
    const ratio = Math.min(1, ...Array.from(ducks.values(), duck => duck.ratio));
    const target = musicVolume * ratio;
    if (target === duckTarget) return;
    const duration = target < duckTarget ? ratio <= .2 ? 75 : 180 : recoveryDuration;
    duckTarget = target;
    fadeMusicVolume(target, duration);
  }
  function duckMusicForCue(type) {
    if (!music || !enabled || disposed) return;
    const opening = type === 'focus' || type === 'bloom';
    const previous = ducks.get(type);
    if (previous) clearTimer(previous.timer);
    const serial = ++duckSerial;
    const duck = { serial, ratio: opening ? .1 : .55, timer: null };
    ducks.set(type, duck);
    // Each cue owns its hold. A quieter fusion cannot lift an active opening duck.
    duck.timer = setTimer(() => {
      if (!enabled || disposed || ducks.get(type)?.serial !== serial) return;
      ducks.delete(type);
      updateDuckTarget(opening ? 600 : 450);
    }, 1800);
    updateDuckTarget();
  }
  function silenceMusic() {
    if (!music) return;
    // Muting is immediate even if an earlier play() is still pending.
    music.muted = true; music.pause();
    resetMusicVolume();
  }
  function suspendEffects() {
    if (context && context.state !== 'closed') {
      try { return Promise.resolve(context.suspend()).catch(() => {}); }
      catch { /* A closed context needs no further suspension. */ }
    }
    return Promise.resolve();
  }
  function updateListener(camera) {
    if (!camera) return;
    const listener = context.listener, [x, y, z] = positionOf(camera);
    const matrix = camera.matrixWorld?.elements;
    const forward = matrix ? [-matrix[8], -matrix[9], -matrix[10]] : [0, 0, -1];
    const up = matrix ? [matrix[4], matrix[5], matrix[6]] : [0, 1, 0];
    if (listener.positionX) {
      smooth(listener.positionX, x); smooth(listener.positionY, y); smooth(listener.positionZ, z);
      smooth(listener.forwardX, forward[0]); smooth(listener.forwardY, forward[1]); smooth(listener.forwardZ, forward[2]);
      smooth(listener.upX, up[0]); smooth(listener.upY, up[1]); smooth(listener.upZ, up[2]);
    } else {
      listener.setPosition(x, y, z); listener.setOrientation(...forward, ...up);
    }
  }
  function state() {
    return { enabled, available: Boolean(AudioClass), contextState: context?.state ?? 'off',
      voices: 0, activeEvents: events.size,
      musicState: !music ? 'off' : enabled && !music.paused && !music.muted ? 'playing' : 'paused',
      musicCurrentTime: Number(music?.currentTime) || 0, musicReadyState: music?.readyState ?? 0,
      musicSource: music ? musicURL : null, musicLoop: music?.loop ?? false,
      musicVolume: music?.volume ?? musicVolume, musicDuckTarget: duckTarget };
  }

  return {
    get state() { return state(); },
    async setEnabled(value) {
      if (disposed) return state();
      const version = ++toggleVersion;
      enabled = Boolean(value);
      if (enabled) {
        let resumePromise;
        try {
          initialise();
          // Invoke both methods in the click's user activation, before awaiting.
          resumePromise = context ? Promise.resolve(context.resume()).then(() => {
            if (!enabled || disposed) return suspendEffects();
          }) : Promise.resolve();
          music.muted = false;
          const playPromise = Promise.resolve(music.play()).then(() => {
            if (!enabled || disposed) silenceMusic();
          });
          await Promise.all([resumePromise, playPromise]);
          if (version !== toggleVersion || disposed) {
            if (!enabled || disposed) silenceMusic();
            return state();
          }
          if (master) smooth(master.gain, volume, .08);
        } catch (error) {
          resumePromise?.catch(() => {});
          // A rejected old play request must not mute a newer enabled request.
          if (version !== toggleVersion || disposed) {
            if (!enabled || disposed) silenceMusic();
            return state();
          }
          enabled = false; silenceMusic(); stopEvents();
          if (master) smooth(master.gain, 0, .04);
          await suspendEffects();
          throw error;
        }
      } else {
        silenceMusic(); stopEvents();
        if (master) smooth(master.gain, 0, .035);
        await suspendEffects();
      }
      return state();
    },
    update({ camera, time } = {}) {
      if (!enabled || disposed || !context || context.state !== 'running') return;
      const now = Number.isFinite(time) ? time : performance.now() * .001;
      if (now - lastUpdate < 1 / 30 && now >= lastUpdate) return;
      lastUpdate = now;
      updateListener(camera);
    },
    event(type, position = [0, 1, 0], seed = 0) {
      if (!enabled || disposed || !context || context.state !== 'running' || events.size >= 8) return false;
      const now = context.currentTime;
      const spacing = type === 'drag' ? .24 : type === 'bloom' ? .45 : .16;
      if (now - (lastEvents.get(type) ?? -Infinity) < spacing) return false;
      lastEvents.set(type, now);
      const note = NOTES[(Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : hash(seed)) % NOTES.length];
      const patterns = {
        plant: [[1, 0, .055], [1.5, .13, .037], [2, .27, .025]],
        focus: [[2, 0, .038], [3, .09, .012]],
        bloom: [[1.5, 0, .025], [2, .14, .015]],
        fusion: [[1, 0, .045], [1.5, .08, .037], [2, .16, .025], [2.5, .24, .014]],
        drag: [[2, 0, .009]],
      };
      if (!patterns[type]) return false;
      // Opening cues sit in the foreground while retaining the rounded sine envelope.
      const openingCue = type === 'focus' || type === 'bloom';
      const eventStrength = openingCue ? 5 : type === 'fusion' ? 1.6 : 1;
      if (openingCue || type === 'fusion') duckMusicForCue(type);
      const panner = makePanner(position, openingCue); panner.connect(master);
      const nodes = [], oscillators = [], group = { nodes, oscillators, panner, released: false };
      function cleanup() {
        if (group.released) return;
        group.released = true;
        nodes.forEach(node => node.disconnect()); panner.disconnect(); events.delete(group);
      }
      patterns[type].forEach(([multiple, delay, strength], index) => {
        const oscillator = context.createOscillator(), gain = context.createGain();
        oscillator.type = 'sine'; oscillator.frequency.setValueAtTime(note * multiple * .998, now + delay);
        oscillator.frequency.exponentialRampToValueAtTime(note * multiple, now + delay + .18);
        gain.gain.setValueAtTime(0, now);
        gain.gain.setValueAtTime(.00001, now + delay);
        gain.gain.exponentialRampToValueAtTime(strength * eventStrength, now + delay + .035);
        gain.gain.exponentialRampToValueAtTime(.00001, now + delay + (type === 'drag' ? .4 : 1.7));
        oscillator.connect(gain); gain.connect(panner); oscillator.start(now + delay);
        oscillator.stop(now + delay + 1.8);
        if (index === patterns[type].length - 1) oscillator.onended = cleanup;
        nodes.push(oscillator, gain); oscillators.push(oscillator);
      });
      events.add(group);
      return true;
    },
    dispose() {
      if (disposed) return;
      disposed = true; enabled = false; toggleVersion++;
      silenceMusic(); stopEvents();
      if (music) {
        music.removeAttribute('src'); music.load();
      }
      master?.disconnect(); compressor?.disconnect();
      if (context && context.state !== 'closed') context.close().catch(() => {});
    },
  };
}
