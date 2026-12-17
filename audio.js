/* Ballz Bounce — Silky Pentatonic Chime SFX & Chill Ambient Synth BGM (Web Audio API) */
(() => {
  'use strict';

  const KEY_MUSIC = 'ballz_bounce_music_v1';
  const KEY_SFX = 'ballz_bounce_sfx_v1';

  let ctx = null;
  let musicOn = localStorage.getItem(KEY_MUSIC) !== '0';
  let sfxOn = localStorage.getItem(KEY_SFX) !== '0';
  let bgmTimer = null;
  let bgmStep = 0;
  let lastPingTime = 0;

  // Dreamy Major Pentatonic frequencies (C5..E7)
  const CHIMES = [
    523.25, 587.33, 659.25, 783.99, 880.00,
    1046.50, 1174.66, 1318.51, 1567.98, 1760.00,
    2093.00, 2349.32
  ];

  // Warm lo-fi chord progression (Fmaj7 -> Em7 -> Dm7 -> Cmaj7)
  const CHORDS = [
    [174.61, 220.00, 261.63, 329.63],
    [164.81, 196.00, 246.94, 293.66],
    [146.83, 174.61, 220.00, 261.63],
    [130.81, 164.81, 196.00, 246.94]
  ];

  function ensureCtx() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  function playPadNote(freq, dur, vol) {
    const c = ensureCtx();
    if (!c || !musicOn) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(vol, now + 0.35);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain);
    gain.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.05);
  }

  function startBgm() {
    if (bgmTimer || !musicOn) return;
    const tick = () => {
      if (!musicOn) { stopBgm(); return; }
      const chord = CHORDS[bgmStep % CHORDS.length];
      chord.forEach((f, idx) => {
        playPadNote(f, 2.5, idx === 0 ? 0.022 : 0.013);
      });
      bgmStep++;
    };
    tick();
    bgmTimer = setInterval(tick, 2400);
  }

  function stopBgm() {
    if (bgmTimer) { clearInterval(bgmTimer); bgmTimer = null; }
  }

  window.BallzAudio = {
    unlock() {
      ensureCtx();
      if (musicOn) startBgm();
    },
    isMusicOn() { return musicOn; },
    isSfxOn() { return sfxOn; },
    toggleMusic() {
      musicOn = !musicOn;
      try { localStorage.setItem(KEY_MUSIC, musicOn ? '1' : '0'); } catch (_) {}
      if (musicOn) { ensureCtx(); startBgm(); }
      else stopBgm();
    },
    toggleSfx() {
      sfxOn = !sfxOn;
      try { localStorage.setItem(KEY_SFX, sfxOn ? '1' : '0'); } catch (_) {}
    },
    playHit(comboIdx) {
      if (!sfxOn) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      // Throttle slightly so 100 balls hitting sound crisp & musical without clipping
      if (now - lastPingTime < 0.026) return;
      lastPingTime = now;

      const freq = CHIMES[Math.min(CHIMES.length - 1, comboIdx % CHIMES.length)];
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(0.075, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.15);
    },
    playBreak() {
      if (!sfxOn) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(660, now);
      osc.frequency.exponentialRampToValueAtTime(1320, now + 0.12);
      gain.gain.setValueAtTime(0.09, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    },
    playPickup() {
      if (!sfxOn) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      [880, 1174.66].forEach((f, i) => {
        const osc = c.createOscillator();
        const gain = c.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(f, now + i * 0.045);
        gain.gain.setValueAtTime(0.07, now + i * 0.045);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.045 + 0.16);
        osc.connect(gain);
        gain.connect(c.destination);
        osc.start(now + i * 0.045);
        osc.stop(now + i * 0.045 + 0.18);
      });
    },
    playLaser() {
      if (!sfxOn) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(240, now + 0.14);
      gain.gain.setValueAtTime(0.045, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.16);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.17);
    },
    playBomb() {
      if (!sfxOn) return;
      const c = ensureCtx();
      if (!c) return;
      const now = c.currentTime;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(160, now);
      osc.frequency.exponentialRampToValueAtTime(36, now + 0.34);
      gain.gain.setValueAtTime(0.16, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);
      osc.connect(gain);
      gain.connect(c.destination);
      osc.start(now);
      osc.stop(now + 0.38);
    }
  };
})();
