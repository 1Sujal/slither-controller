// Run on the official Slither Play screen before joining.
// Left stick: heading packets. A/Start: Play. B/right trigger: boost packets.
// X: toggle graphics. D-pad left/right: low/high. Y: black background.
// LB/RB or D-pad down/up: zoom out/in. Mouse wheel also adjusts zoom.
// Stop with slitherGamepadStop(). This never sends mouse events.
(() => {
  window.slitherGamepadStop?.();
  const NativeWebSocket = window.WebSocket;
  let socket, nativeSend, joined = false, lastPlay = false, lastBoost = false;
  let lastHeading = -1, lastHeadingAt = 0;
  let smoothedAngle = null, lastStickAt = 0, stickActive = false;
  const STICK_ENTER = 0.20, STICK_EXIT = 0.14;
  const STEERING_SMOOTHING_MS = 22, MIN_SEND_MS = 25;
  let lowGraphics = true;
  let blackBackground = true;
  let zoom = Number.isFinite(window.gsc) && window.gsc > 0 ? window.gsc : 0.9;
  const previousGraphics = {
    renderMode: window.render_mode,
    wantQuality: window.want_quality,
    highQuality: window.high_quality,
    gsc: window.gsc
  };
  let previousQual = null;
  try { previousQual = localStorage.getItem('qual'); } catch {}
  const buttonWasDown = new Map();
  const originalPatterns = CanvasRenderingContext2D.prototype.createPattern;
  const originalHtmlBackground = document.documentElement.style.backgroundColor;
  const originalBodyBackground = document.body.style.backgroundColor;
  const blackTile = document.createElement('canvas');
  blackTile.width = blackTile.height = 64;
  const blackContext = blackTile.getContext('2d');
  blackContext.fillStyle = '#000000';
  blackContext.fillRect(0, 0, 64, 64);
  CanvasRenderingContext2D.prototype.createPattern = function (image, repeat) {
    return originalPatterns.call(
      this, blackBackground ? blackTile : image, repeat
    );
  };
  const webglClearColors = [];
  for (const type of [window.WebGLRenderingContext, window.WebGL2RenderingContext]) {
    if (!type?.prototype) continue;
    const original = type.prototype.clearColor;
    webglClearColors.push([type.prototype, original]);
    type.prototype.clearColor = function (...args) {
      return original.apply(this, blackBackground ? [0, 0, 0, 1] : args);
    };
  }
  function setBlackBackground(enabled) {
    blackBackground = enabled;
    document.documentElement.style.backgroundColor =
      enabled ? '#000000' : originalHtmlBackground;
    document.body.style.backgroundColor =
      enabled ? '#000000' : originalBodyBackground;
    console.info('Black background:', enabled ? 'on' : 'off');
  }
  function setGraphics(low) {
    lowGraphics = low;
    window.render_mode = low ? 1 : 2;
    window.want_quality = low ? 0 : 2;
    window.high_quality = !low;
    try { localStorage.setItem('qual', low ? '0' : '1'); } catch {}
    console.info('Graphics:', low ? 'low' : 'high');
  }
  function setZoom(next) {
    zoom = Math.min(3, Math.max(0.15, next));
    console.info('Zoom:', zoom.toFixed(2));
  }
  let zoomFrame = 0;
  function syncZoom() {
    if (typeof window.gsc === 'number') window.gsc = zoom;
    zoomFrame = requestAnimationFrame(syncZoom);
  }
  zoomFrame = requestAnimationFrame(syncZoom);
  function wheelZoom(event) {
    event.preventDefault();
    setZoom(zoom * (event.deltaY < 0 ? 1.1 : 0.9));
  }
  window.addEventListener('wheel', wheelZoom, { passive: false });
  function risingButton(pad, index) {
    const current = down(pad.buttons[index]);
    const prior = buttonWasDown.get(index) || false;
    buttonWasDown.set(index, current);
    return current && !prior;
  }
  setGraphics(true);
  setBlackBackground(true);
  console.info('Graphics: X toggle, D-pad left/right low/high; Y black background; LB/RB zoom.');
  function restoreVisuals() {
    cancelAnimationFrame(zoomFrame);
    window.removeEventListener('wheel', wheelZoom);
    setBlackBackground(false);
    CanvasRenderingContext2D.prototype.createPattern = originalPatterns;
    for (const [proto, original] of webglClearColors) proto.clearColor = original;
    window.render_mode = previousGraphics.renderMode;
    window.want_quality = previousGraphics.wantQuality;
    window.high_quality = previousGraphics.highQuality;
    window.gsc = previousGraphics.gsc;
    try {
      if (previousQual === null) localStorage.removeItem('qual');
      else localStorage.setItem('qual', previousQual);
    } catch {}
  }

  function bytes(data) {
    if (data instanceof ArrayBuffer) return new Uint8Array(data);
    if (ArrayBuffer.isView(data)) {
      return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
    }
    return null;
  }
  function attach(ws) {
    if (socket === ws) return;
    socket = ws;
    nativeSend = ws.send.bind(ws);
    joined = false;
    lastHeading = -1;
    lastHeadingAt = 0;
    smoothedAngle = null;
    stickActive = false;
    lastBoost = false;
    // The official client sends hello, challenge answer, join and ping.
    // Suppress its steering/boost after join so the gamepad has control.
    ws.send = function (data) {
      const b = bytes(data);
      if (b?.length >= 28 && b[0] === 0x73) joined = true;
      if (joined && b?.length === 1 &&
          (b[0] <= 250 || b[0] === 253 || b[0] === 254)) return;
      return nativeSend(data);
    };
    console.info('Slither gameplay socket:', ws.url);
  }
  function CapturingWebSocket(url, protocols) {
    const ws = protocols === undefined
      ? new NativeWebSocket(url)
      : new NativeWebSocket(url, protocols);
    if (/\/slither(?:[?#]|$)/.test(String(url))) attach(ws);
    return ws;
  }
  CapturingWebSocket.prototype = NativeWebSocket.prototype;
  for (const name of ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED']) {
    CapturingWebSocket[name] = NativeWebSocket[name];
  }
  window.WebSocket = CapturingWebSocket;
  if (window.ws instanceof NativeWebSocket &&
      /\/slither(?:[?#]|$)/.test(window.ws.url)) attach(window.ws);

  const down = b => Boolean(b && (b.pressed || b.value > 0.5));
  function send(value) {
    if (joined && socket?.readyState === NativeWebSocket.OPEN) {
      nativeSend(new Uint8Array([value]));
    }
  }
  function play() {
    if (typeof window.play_btn?.btnf?.click === 'function') {
      window.play_btn.btnf.click();
      return;
    }
    for (const el of document.querySelectorAll('button, [role="button"], a, div')) {
      if (el.children.length === 0 && el.getClientRects().length &&
          /^(play|play again)$/i.test(el.textContent?.trim() || '')) {
        el.click();
        return;
      }
    }
    console.warn('Play control not found. Click Play once on the page.');
  }
  function tick() {
    let pad;
    try {
      pad = [...navigator.getGamepads()].find(Boolean);
    } catch (error) {
      console.error('Gamepad API unavailable:', error);
      window.slitherGamepadStop();
      return;
    }
    if (!pad) {
      if (lastBoost) send(0xFE);
      lastBoost = false;
      stickActive = false;
      smoothedAngle = null;
      buttonWasDown.clear();
      return;
    }
    const playDown = down(pad.buttons[0]) || down(pad.buttons[9]);
    if (playDown && !lastPlay && !window.playing) play();
    lastPlay = playDown;

    const x = Number(pad.axes[0] || 0);
    const y = Number(pad.axes[1] || 0);
    const magnitude = Math.hypot(x, y);
    stickActive = magnitude > (stickActive ? STICK_EXIT : STICK_ENTER);
    if (stickActive) {
      const now = performance.now();
      const targetAngle = Math.atan2(y, x);
      if (smoothedAngle === null) {
        smoothedAngle = targetAngle;
      } else {
        // Follow the shortest arc across -PI/PI; snap to deliberate sharp turns.
        const difference = Math.atan2(
          Math.sin(targetAngle - smoothedAngle),
          Math.cos(targetAngle - smoothedAngle)
        );
        const elapsed = Math.max(0, now - lastStickAt);
        const blend = Math.abs(difference) > Math.PI / 4
          ? 1 : 1 - Math.exp(-elapsed / STEERING_SMOOTHING_MS);
        smoothedAngle += difference * blend;
      }
      lastStickAt = now;
      const fullTurn = 2 * Math.PI;
      const angle = ((smoothedAngle % fullTurn) + fullTurn) % fullTurn;
      const heading = Math.floor(angle * 250 / (2 * Math.PI));
      const sinceSend = now - lastHeadingAt;
      if ((heading !== lastHeading && sinceSend >= MIN_SEND_MS) || sinceSend >= 200) {
        send(heading); // one binary byte, 0..249
        lastHeading = heading;
        lastHeadingAt = now;
      }
    } else {
      smoothedAngle = null;
    }
    const boost = down(pad.buttons[1]) || down(pad.buttons[7]);
    if (boost !== lastBoost) {
      send(boost ? 0xFD : 0xFE);
      lastBoost = boost;
    }
    if (risingButton(pad, 2)) setGraphics(!lowGraphics); // X / Square
    if (risingButton(pad, 3)) setBlackBackground(!blackBackground); // Y / Triangle
    if (risingButton(pad, 14)) setGraphics(true); // D-pad left
    if (risingButton(pad, 15)) setGraphics(false); // D-pad right
    const zoomOutBumper = risingButton(pad, 4);
    const zoomOutDpad = risingButton(pad, 13);
    const zoomInBumper = risingButton(pad, 5);
    const zoomInDpad = risingButton(pad, 12);
    const zoomOut = zoomOutBumper || zoomOutDpad;
    const zoomIn = zoomInBumper || zoomInDpad;
    if (zoomOut !== zoomIn) setZoom(zoom * (zoomIn ? 1.1 : 0.9));
  }
  if (typeof navigator.getGamepads !== 'function') {
    window.WebSocket = NativeWebSocket;
    restoreVisuals();
    console.error('Gamepad API is unavailable on this page.');
    return;
  }
  const timer = setInterval(tick, 16);
  window.slitherGamepadStop = () => {
    clearInterval(timer);
    if (lastBoost) send(0xFE);
    if (socket && nativeSend) socket.send = nativeSend;
    window.WebSocket = NativeWebSocket;
    restoreVisuals();
    delete window.slitherGamepadStop;
  };
  console.info('Packet controller ready. Press a controller button, then A to Play.');
})();
