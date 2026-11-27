(() => {
  const root = document.documentElement;
  const stub = document.getElementById('stub');
  const hint = document.getElementById('hint');
  const resetBtn = document.getElementById('reset');
  const colorBtn = document.getElementById('color');
  const soundBtn = document.getElementById('sound');

  /* ===== 日付 ===== */
  // 有効期限：今年の年末。本体は yy/MM/dd、半券は yyyy/MM/dd で同じ日付を表示
  const pad = n => String(n).padStart(2, '0');
  const expire = new Date(new Date().getFullYear(), 11, 31);
  const y = expire.getFullYear(), m = pad(expire.getMonth() + 1), d = pad(expire.getDate());
  document.getElementById('expire').textContent = `${String(y).slice(-2)}/${m}/${d}`;
  document.getElementById('today').textContent = `${y}/${m}/${d}\u00a0まで`;

  // 半券にも NAME と同じ文言を表示
  document.getElementById('stub-name').textContent = document.getElementById('name').textContent;

  /* ===== 色 ===== */
  const palettes = [
    ['#f8cdbf', '#efb3a2'], // ピンク
    ['#cfe8d9', '#a9d3bb'], // ミント
    ['#cfe0f2', '#a8c6e6'], // 水色
    ['#f6e6b4', '#ecd28a'], // レモン
    ['#ddd3ee', '#c2b2e0'], // ラベンダー
    ['#fbd6b0', '#f3b985'], // ピーチ
  ];
  let colorIndex = -1;
  function randomColor() {
    let i;
    do { i = Math.floor(Math.random() * palettes.length); } while (i === colorIndex);
    colorIndex = i;
    root.style.setProperty('--paper', palettes[i][0]);
    root.style.setProperty('--paper-dark', palettes[i][1]);
  }
  randomColor();
  colorBtn.addEventListener('click', randomColor);

  /* ===== 音（Web Audio でノイズを合成） =====
     ブラウザは「タップを離した瞬間」などにならないと音を出させてくれない。
     最初の引っぱりはまだ指を離していないので無音になってしまうため、
     ページのどこかを一度タップした時点で音を準備しておく。 */
  let ac, noise, unlocked = false;
  function unlockAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ac) {
      ac = new AC();
      noise = ac.createBuffer(1, ac.sampleRate * 0.5, ac.sampleRate);
      const d = noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    if (ac.state !== 'running') ac.resume();
    // iOS向け：無音を一度鳴らして確実に解錠する
    const s = ac.createBufferSource();
    s.buffer = ac.createBuffer(1, 1, ac.sampleRate);
    s.connect(ac.destination); s.start(0);
    ac.onstatechange = updateSoundBtn;
    setTimeout(updateSoundBtn, 50);
  }
  function updateSoundBtn() {
    unlocked = ac && ac.state === 'running';
    soundBtn.textContent = unlocked ? '🔊 音あり' : '🔇 タップで音をオン';
  }
  ['pointerup', 'touchend', 'click', 'keydown'].forEach(ev =>
    document.addEventListener(ev, unlockAudio, { capture: true, passive: true }));

  function burst(when, dur, freq, q, gain) {
    if (!unlocked) return;
    const src = ac.createBufferSource(); src.buffer = noise;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = freq; bp.Q.value = q;
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(gain, when + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(bp).connect(g).connect(ac.destination);
    src.start(when, Math.random() * 0.4, dur + 0.02);
  }
  // 穴を1つ破るごとの「ぷつっ」
  function tick(i) {
    if (!unlocked) return;
    const t = ac.currentTime + i * 0.014 + Math.random() * 0.006;
    burst(t, 0.03 + Math.random() * 0.03, 1800 + Math.random() * 2600, 0.9, 0.25 + Math.random() * 0.25);
  }
  // 切り離れる瞬間の「ぴりっ」
  function rip() {
    if (!unlocked) return;
    const t = ac.currentTime;
    for (let i = 0; i < 4; i++) burst(t + i * 0.018, 0.08, 2200 + i * 500, 0.7, 0.35);
  }

  /* ===== もぎり ===== */
  const TEAR_LENGTH = 0.5; // 半券の高さの何倍引っぱると切れきるか（小さいほど短いストローク）
  let progress = 0;        // 0〜1：上から何割切れたか（戻らない）
  let dragging = false, detached = false, finished = false;
  let sx = 0, sy = 0, dX = 0, dY = 0, dTheta = 0, theta = 0;

  const H = () => stub.offsetHeight;
  const holeGap = () => stub.offsetWidth / 27 * 2.2; // CSSの --hole-gap と同じ

  function apply(th, tx = 0, ty = 0) {
    // 回転の支点＝裂けている先端。上側だけがめくれて離れていく
    stub.style.transformOrigin = `0px ${progress * H()}px`;
    stub.style.transform = `translate(${tx}px, ${ty}px) rotate(${th}deg)`;
  }

  stub.addEventListener('pointerdown', e => {
    if (finished) return;
    if (e.pointerType === 'mouse') unlockAudio(); // マウスは押した瞬間でも音を出せる
    dragging = true;
    stub.setPointerCapture(e.pointerId);
    stub.classList.add('grabbing');
    stub.style.transition = 'none';
    sx = e.clientX; sy = e.clientY;
  });

  stub.addEventListener('pointermove', e => {
    if (!dragging) return;
    const dx = e.clientX - sx, dy = e.clientY - sy;

    if (!detached) {
      const pull = Math.max(0, dx * 0.75 + dy * 0.65); // 右・下方向への引っぱり量
      const np = Math.min(1, Math.max(0, (pull - 6) / (H() * TEAR_LENGTH)));
      if (np > progress) {
        const gap = holeGap();
        const holes = Math.floor(np * H() / gap) - Math.floor(progress * H() / gap);
        for (let i = 0; i < Math.min(holes, 6); i++) tick(i);
        if (holes > 0 && navigator.vibrate) navigator.vibrate(4);
        progress = np;
      }
      theta = Math.min(pull * 0.16, 2 + progress * 16);
      apply(theta);
      if (progress >= 1) {
        detached = true; dX = dx; dY = dy; dTheta = theta;
        rip();
        if (navigator.vibrate) navigator.vibrate(18);
        hint.textContent = 'とれた！';
      }
    } else {
      const tx = dx - dX, ty = dy - dY; // 切り離れた後は指についてくる
      theta = dTheta + tx * 0.04;
      apply(theta, tx, ty);
    }
  });

  function release(e) {
    if (!dragging) return;
    dragging = false;
    stub.classList.remove('grabbing');
    if (detached) {
      finished = true; // ひらひら落ちる
      const tx = e.clientX - sx - dX, ty = e.clientY - sy - dY;
      stub.style.transition = 'transform 1.1s cubic-bezier(.45,0,.8,.6), opacity 1.1s ease-in';
      apply(theta + 35, tx + 40, ty + window.innerHeight);
      stub.style.opacity = '0';
      resetBtn.hidden = false;
    } else {
      // 途中で離すと切れ目は残したまま少し戻る
      stub.style.transition = 'transform .45s cubic-bezier(.3,1.6,.5,1)';
      apply(progress * 5);
    }
  }
  stub.addEventListener('pointerup', release);
  stub.addEventListener('pointercancel', release);

  resetBtn.addEventListener('click', () => {
    progress = 0; detached = finished = false; theta = 0;
    stub.style.transition = 'none';
    stub.style.opacity = '0';
    apply(0);
    requestAnimationFrame(() => {
      stub.style.transition = 'opacity .4s';
      stub.style.opacity = '1';
    });
    resetBtn.hidden = true;
    hint.textContent = '右の半券をつまんで、右下へ引っぱってみてね';
  });
})();
