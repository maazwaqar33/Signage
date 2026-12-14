const RETRIES = { webrtc: 3, hls: 2, mock: 3 };
const STANDBY_MS = 60_000;
const HEALTHY_MS = 30_000;

export function recovery(configure, connect, report, timers = globalThis) {
  let generation = 0;
  let cleanup = () => {};
  let timer;
  let failures = 0;
  let started = 0;
  let candidates = [];
  let lastProtocol;
  let reconnect = true;

  function stop() {
    generation++;
    timers.clearTimeout(timer);
    cleanup();
    cleanup = () => {};
  }

  function failed(reason) {
    if (started && Date.now() - started >= HEALTHY_MS) failures = 0;
    stop();
    started = 0;
    failures++;
    const protocol = candidates[0] || lastProtocol;
    if (candidates.length && failures >= (reconnect ? RETRIES[protocol] : 1)) {
      candidates.shift();
      failures = 0;
    }

    if (!candidates.length && !reconnect) {
      report('failed', protocol, reason);
      return;
    }
    const delay = candidates.length ? Math.min(8000, 1000 * 2 ** failures) : STANDBY_MS;
    const jitter = Math.floor(Math.random() * delay / 5); // security-ok(insecure-random): retry staggering with no security purpose.
    report(candidates.length ? 'reconnecting' : 'standby', protocol, reason);
    timer = timers.setTimeout(attempt, delay + jitter);
  }

  async function attempt() {
    const current = ++generation;
    const abort = new AbortController();
    cleanup = () => abort.abort();
    let config;
    try {
      config = await configure(abort.signal);
    } catch (error) {
      if (current !== generation) return;
      if (error.denied) {
        stop();
        report('denied', undefined, 'authorization');
        return;
      }
      failed('session');
      return;
    }
    if (current !== generation) return;
    reconnect = config.reconnect;
    if (!candidates.length) candidates = [...config.protocols];
    candidates = candidates.filter(protocol => config.protocols.includes(protocol));
    if (!candidates.length) candidates = [...config.protocols];
    const protocol = candidates[0];
    lastProtocol = protocol;
    report('connecting', protocol);
    try {
      const disconnect = connect(protocol, config, {
        playing() {
          if (generation !== current || started) return;
          started = Date.now();
          report('playing', protocol);
        },
        failed(reason = 'transport') {
          if (generation === current) failed(reason);
        },
      });
      if (generation === current) cleanup = disconnect;
      else disconnect();
    } catch {
      if (generation === current) failed('transport');
    }
  }

  return {
    start: attempt,
    stop() {
      stop();
      candidates = [];
      failures = 0;
      started = 0;
      lastProtocol = undefined;
      reconnect = true;
    },
  };
}
