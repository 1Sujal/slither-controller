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
