'use strict';

const { randomUUID } = require('node:crypto');

async function main() {
  const origin = URL.parse(process.argv[2] || 'http://127.0.0.1:3078');
  if (!origin || !['127.0.0.1', 'localhost', '[::1]'].includes(origin.hostname) ||
      !['https:', 'http:'].includes(origin.protocol) || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) throw new Error('Use a loopback-only development origin');
  const email = process.env.ST_LIVE_DEMO_EMAIL;
  const password = process.env.ST_LIVE_DEMO_PASSWORD;
  if (!email || !password) throw new Error('Set the dummy administrator email and password in the demo environment variables');

  let token;
  async function call(route, body) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (body) headers['Content-Type'] = 'application/json';
    const result = await fetch(new URL(route, origin), { // security-ok(ssrf-outbound): standalone lab seeder checks a loopback origin and uses fixed local API paths.
      method: body ? 'POST' : 'GET',
      headers,
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!result.ok) throw new Error(route + ' returned HTTP ' + result.status);
    return result.json();
  }

  token = (await call('/api/auth/login', { email, password })).token;
  if (!token) throw new Error('A dummy administrator session is required');
  const options = await call('/api/live-broadcasts/options');
  if (!options.canWrite || options.profiles.length !== 1 || !options.profiles[0].mock) {
    throw new Error('Enable only the isolated simulated profile before seeding');
  }
  const label = 'Dummy signage ' + randomUUID().slice(0, 8);
  const broadcast = await call('/api/live-broadcasts', {
    name: label + ' broadcast', profileId: 'mock', application: 'live', streamId: 'demo',
    protocol: 'auto', display: 'fit', volume: 0, audio: false, reconnect: true,
    hlsFallback: false, adaptive: false,
  });
  const playlist = await call('/api/playlists', { name: label + ' playlist' });
  const playlistRoute = '/api/playlists/' + encodeURIComponent(playlist.id);
  await call(playlistRoute + '/items', { content_id: broadcast.id, duration_sec: 60 });
  await call(playlistRoute + '/publish', {});
  const display = await call('/api/devices/web-player', { name: label + ' display' });
  await call(playlistRoute + '/assign', { device_id: display.device.id });
  process.stdout.write('Open this private browser enrollment link once in your local lab:\n' + display.player_url + '\n');
}

main().catch(error => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
});
