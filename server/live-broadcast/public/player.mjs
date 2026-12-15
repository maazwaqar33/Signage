import { recovery } from './recovery.mjs';

// The Ant Media SDK's browser bundle registers a video-effects plugin on every adaptor, and its
// constructor calls MediaPipe's SelfieSegmentation (a script Ant Media's own pages load from a CDN).
// Playback never uses effects and this page's CSP forbids the CDN, so without an inert stand-in the
// adaptor throws before it opens the signaling socket and no WebRTC stream can start.
if (!globalThis.SelfieSegmentation) {
  globalThis.SelfieSegmentation = class { setOptions() {} onResults() {} close() {} };
}

const video = document.getElementById('video');
const standby = document.getElementById('standby');
const audio = document.getElementById('audio');
const fallback = document.getElementById('fallback-image');
const params = new URLSearchParams(location.hash.slice(1));
const grant = params.get('grant') || params.get('panel') || '';
const identity = {
  contentId: /^\/api\/widgets\/live-([0-9a-f-]+)\/render$/i.exec(location.pathname)?.[1],
  deviceId: new URLSearchParams(location.search).get('device') || undefined,
};
// Clear preview links after use. Existing signage players use the widget URL to
// identify the active item and retain only its scoped panel capability.
if (params.has('grant')) history.replaceState(null, '', location.pathname);
let telemetry = false;
let activeStatus;
let activeProtocol;
let activeError;
let reconnections = 0;
let statTimer;
let activePeer;
let previousStats;
let heartbeat;
let missedHeartbeats = 0;
let fallbackEnabled = false;
let fallbackUrl;
let presentation = 0;
let revision;
const labels = {
  connecting: 'Connecting to live broadcast…',
  reconnecting: 'Reconnecting to live broadcast…',
  standby: 'Live broadcast temporarily unavailable',
  failed: 'Live broadcast unavailable',
  denied: 'Live broadcast authorization required',
};

async function call(endpoint, body, signal) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timeout = setTimeout(abort, 8000);
  if (signal?.aborted) abort();
  signal?.addEventListener('abort', abort, { once: true });
  try {
    return await fetch('/live-broadcast/' + endpoint, { // security-ok(ssrf-outbound): browser request to a fixed same-origin route prefix with redirect disabled.
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + grant },
      body: JSON.stringify({ ...identity, ...body }),
      cache: 'no-store',
      credentials: 'omit',
      redirect: 'error',
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
    signal?.removeEventListener('abort', abort);
  }
}

function report(status, protocol, reason) {
  activeStatus = status;
  activeProtocol = protocol;
  activeError = reason;
  if (status === 'reconnecting') reconnections++;
  standby.hidden = status === 'playing';
  standby.textContent = labels[status] || '';
  const version = ++presentation;
  if (status === 'playing' || status === 'denied') hideFallback();
  if (fallbackEnabled && ['failed', 'standby'].includes(status) && !fallbackUrl) {
    void showFallback(version).catch(() => {});
  }
  if (telemetry) void sendStats();
}

function hideFallback() {
  fallback.hidden = true;
  fallback.removeAttribute('src');
  if (fallbackUrl) URL.revokeObjectURL(fallbackUrl);
  fallbackUrl = undefined;
}

async function showFallback(version) {
  const response = await call('fallback-image', {});
  if (!response.ok) return;
  const blob = await response.blob();
  if (version !== presentation) return;
  fallbackUrl = URL.createObjectURL(blob);
  fallback.src = fallbackUrl;
  fallback.hidden = false;
}

async function configure(signal) {
  const response = await call('session', {}, signal);
  if (!response.ok) {
    const error = new Error('Session unavailable');
    error.denied = [400, 401, 403, 404].includes(response.status);
    throw error;
  }
  const config = await response.json();
  fallbackEnabled = config.fallbackImage;
  if (!fallbackEnabled) hideFallback();
  revision = config.revision;
  telemetry = Boolean(config.statsSeconds);
  clearInterval(statTimer);
  if (telemetry) statTimer = setInterval(sendStats, config.statsSeconds * 1000);
  missedHeartbeats = 0;
  clearInterval(heartbeat);
  heartbeat = setInterval(checkAuthorization, 30_000);
  video.className = config.display;
  video.volume = config.volume / 100;
  return config;
}

function startVideo(config) {
  video.muted = !config.audio;
  video.play().then(() => { audio.hidden = true; }).catch(error => {
    if (!config.audio || error.name !== 'NotAllowedError') return;
    video.muted = true;
    video.play().catch(() => {});
    audio.hidden = false;
  });
}

audio.addEventListener('click', () => {
  video.muted = false;
  video.play().then(() => { audio.hidden = true; }).catch(() => { video.muted = true; });
});

function connectLocalRtc(stream, config, events) {
  const publisher = new RTCPeerConnection({ iceServers: [] });
  const receiver = new RTCPeerConnection({ iceServers: [] });
  const abort = new AbortController();
  activePeer = receiver;
  receiver.addEventListener('track', event => {
    if (abort.signal.aborted) return;
    video.srcObject = event.streams[0];
    startVideo(config);
  });
  async function advertise(peer, description) {
    await peer.setLocalDescription(description);
    if (peer.iceGatheringState === 'complete') return;
    await new Promise(resolve => {
      const done = () => {
        peer.removeEventListener('icegatheringstatechange', check);
        abort.signal.removeEventListener('abort', done);
        resolve();
      };
      const check = () => { if (peer.iceGatheringState === 'complete') done(); };
      peer.addEventListener('icegatheringstatechange', check);
      abort.signal.addEventListener('abort', done, { once: true });
      if (abort.signal.aborted) done();
    });
  }
  async function start() {
    stream.getTracks().forEach(track => publisher.addTrack(track, stream));
    await advertise(publisher, await publisher.createOffer());
    if (abort.signal.aborted) return;
    await receiver.setRemoteDescription(publisher.localDescription);
    await advertise(receiver, await receiver.createAnswer());
    if (!abort.signal.aborted) await publisher.setRemoteDescription(receiver.localDescription);
  }
  void start().catch(() => { if (!abort.signal.aborted) events.failed('signaling'); });
  return () => { abort.abort(); receiver.close(); publisher.close(); };
}

function connect(protocol, config, events) {
  let closeTransport = () => {};
  let lastProgress = performance.now();
  let lastTime = -1;
  let lastFrames = -1;
  const watchdog = setInterval(() => {
    const frames = video.getVideoPlaybackQuality?.().totalVideoFrames;
    const hasFrames = typeof frames === 'number' && frames > 0;
    if (!video.paused && video.readyState >= 2 && video.videoWidth &&
        (hasFrames ? frames !== lastFrames : video.currentTime !== lastTime)) {
      lastProgress = performance.now();
      lastFrames = frames;
      lastTime = video.currentTime;
      events.playing();
    }
    // The first frame may follow a slow signaling server, so allow longer before any frame has played.
    const firstFrame = lastFrames === -1 && lastTime === -1;
    if (performance.now() - lastProgress > (firstFrame ? 30_000 : 15_000)) events.failed('stall');
  }, 1000);
  const mediaStopped = () => events.failed('media');
  video.addEventListener('error', mediaStopped);
  video.addEventListener('ended', mediaStopped);
  function disconnect() {
    clearInterval(watchdog);
    video.removeEventListener('error', mediaStopped);
    video.removeEventListener('ended', mediaStopped);
    try { closeTransport(); } catch { /* always detach the media element */ }
    activePeer = undefined;
    previousStats = undefined;
    audio.hidden = true;
    video.pause();
    video.srcObject = null;
    video.removeAttribute('src');
    video.load();
  }
  try {
    if (protocol === 'webrtc') {
      const adaptor = new globalThis.webrtc_adaptor.WebRTCAdaptor({
        websocket_url: config.websocket,
        isPlayMode: true,
        dataChannelEnabled: false,
        reconnectIfRequiredFlag: false,
        peerconnection_config: { iceServers: config.iceServers },
        remoteVideoElement: video,
        callback: event => {
          if (event === 'initialized') adaptor.play(config.streamId, config.token || '');
          if (event === 'play_started') {
            activePeer = adaptor.remotePeerConnection[config.streamId];
            startVideo(config);
          }
          if (event === 'play_finished' || event === 'closed') events.failed('signaling');
        },
        callbackError: () => events.failed('signaling'),
      });
      closeTransport = () => {
        try { adaptor.stop(config.streamId); } finally { adaptor.closeWebSocket(); }
      };
    } else if (protocol === 'hls') {
      if (globalThis.Hls?.isSupported()) {
        const hls = new globalThis.Hls({ capLevelToPlayerSize: true, enableWorker: false });
        closeTransport = () => hls.destroy();
        hls.on(globalThis.Hls.Events.ERROR, (_event, error) => {
          if (error.fatal) events.failed('media');
        });
        hls.on(globalThis.Hls.Events.MANIFEST_PARSED, () => startVideo(config));
        hls.attachMedia(video);
        hls.loadSource(config.hls);
      } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = config.hls;
        startVideo(config);
      } else {
        events.failed('unsupported');
      }
    } else if (protocol === 'mock') {
      const canvas = document.createElement('canvas');
      canvas.width = 960;
      canvas.height = 540;
      const draw = canvas.getContext('2d');
      const frame = setInterval(() => {
        draw.fillStyle = '#101a2b';
        draw.fillRect(0, 0, canvas.width, canvas.height);
        draw.fillStyle = '#fff';
        draw.font = '42px sans-serif';
        draw.textAlign = 'center';
        draw.fillText(config.localRtc ? 'ScreenTinker local WebRTC demo' : 'ScreenTinker simulated broadcast', 480, 240);
        draw.fillText(new Date().toLocaleTimeString(), 480, 320);
      }, 200);
      const stream = canvas.captureStream(5);
      let closeRtc = () => {};
      closeTransport = () => {
        closeRtc();
        clearInterval(frame);
        stream.getTracks().forEach(track => track.stop());
      };
      if (config.localRtc) closeRtc = connectLocalRtc(stream, config, events);
      else {
        video.srcObject = stream;
        startVideo(config);
      }
    }
  } catch (error) {
    disconnect();
    throw error;
  }
  return disconnect;
}

async function sendStats() {
  if (!grant || !activeStatus) return;
  const details = { state: activeStatus, protocol: activeProtocol, error: activeError, reconnections };
  if (activeStatus === 'playing') {
    details.width = video.videoWidth;
    details.height = video.videoHeight;
    details.droppedFrames = video.getVideoPlaybackQuality?.().droppedVideoFrames;
    try {
      const rtc = await activePeer?.getStats();
      rtc?.forEach(stat => {
        if (stat.type === 'candidate-pair' && stat.nominated && stat.state === 'succeeded') {
          details.rttMs = stat.currentRoundTripTime * 1000;
        }
        if (stat.type !== 'inbound-rtp' || stat.kind !== 'video') return;
        details.fps = stat.framesPerSecond;
        details.packetsLost = Math.max(0, stat.packetsLost);
        details.jitterMs = stat.jitter * 1000;
        if (previousStats?.id === stat.id && stat.timestamp > previousStats.timestamp && stat.bytesReceived >= previousStats.bytesReceived) {
          details.bitrateKbps = (stat.bytesReceived - previousStats.bytesReceived) * 8 / (stat.timestamp - previousStats.timestamp);
        }
        previousStats = stat;
      });
    } catch {
      // A peer may have closed while its stats were being read.
    }
  }
  try {
    await call('stats', { metrics: details });
  } catch {
    // Diagnostics failure must not stop playback.
  }
}

async function checkAuthorization() {
  if (activeStatus === 'denied') return;
  try {
    const result = await call('heartbeat', { revision });
    if ([401, 403, 404].includes(result.status)) {
      stop();
      report('denied', undefined, 'authorization');
      return;
    }
    if (result.status === 409) {
      stop();
      void player.start();
      return;
    }
    if (!result.ok) throw new Error('Heartbeat unavailable');
    missedHeartbeats = 0;
  } catch {
    if (++missedHeartbeats < 3) return;
    stop();
    report('reconnecting', activeProtocol, 'heartbeat');
    void player.start();
  }
}

function stop() {
  presentation++;
  hideFallback();
  clearInterval(heartbeat);
  clearInterval(statTimer);
  telemetry = false;
  player.stop();
}

const player = recovery(configure, connect, report);
window.addEventListener('pagehide', stop);
window.addEventListener('pageshow', event => { if (event.persisted) void player.start(); });
void player.start();
