'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, openSync, closeSync, readFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { setTimeout: sleep } = require('node:timers/promises');
const { io } = require('socket.io-client');
const { freePort } = require('./helpers/free-port');

test('Live Broadcast through the real dashboard API and authenticated playlist delivery', { timeout: 100_000 }, async t => {
  const dir = mkdtempSync(path.join(tmpdir(), 'st-live-'));
  const port = await freePort();
  const base = 'http://127.0.0.1:' + port;
  const log = path.join(dir, 'boot.log');
  const fd = openSync(log, 'w');
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'), stdio: ['ignore', fd, fd],
    env: { ...process.env, DATA_DIR: dir, NODE_ENV: 'test', SELF_HOSTED: 'true', ST_SKIP_DEP_PREFLIGHT: '1',
      ST_SQLITE_DRIVER: 'node', ST_LIVE_BROADCAST_MOCK: '1', ST_LIVE_BROADCAST_PROFILES_FILE: '',
      ST_LIVE_BROADCAST_STATS_SECONDS: '15', ST_BIND_LOOPBACK: '1', ST_DISABLE_GHCR_POLL: '1', PORT: String(port), APP_URL: base },
  });
  closeSync(fd);
  t.after(() => server.kill());
  let online = false;
  for (let index = 0; index < 100; index++) {
    online = await fetch(base + '/api/status').then(res => res.ok).catch(() => false);
    if (online || server.exitCode !== null) break;
    await sleep(200);
  }
  assert.ok(online, readFileSync(log, 'utf8').slice(-2500));

  function request(route, { token, workspace, method = 'GET', body } = {}) {
    const headers = {};
    if (token) headers.Authorization = 'Bearer ' + token;
    if (workspace) headers['X-Workspace-Id'] = workspace;
    if (body) headers['Content-Type'] = 'application/json';
    return fetch(base + route, { method, headers, body: body ? JSON.stringify(body) : undefined });
  }

  const registered = await request('/api/auth/register', { method: 'POST', body: {
    name: 'Dummy ScreenTinker Operator', email: 'operator@example.test', password: randomUUID() + 'aA1!',
  } });
  assert.ok(registered.ok, await registered.clone().text());
  const auth = await registered.json();
  const token = auth.token;
  const workspace = auth.current_workspace_id;
  assert.ok(token && workspace);
  const api = '/api/live-broadcasts';
  const draft = { name: 'Dummy broadcast', profileId: 'mock', application: 'live', streamId: 'demo',
    protocol: 'auto', display: 'fit', volume: 70, audio: false, reconnect: true, hlsFallback: false, adaptive: false };
  const admin = { token, workspace };
  assert.equal((await request(api + '/options')).status, 401);
  assert.equal((await request(api, { ...admin, method: 'POST', body: { ...draft, application: '..' } })).status, 400);
  const created = await request(api, { ...admin, method: 'POST', body: draft });
  assert.equal(created.status, 201, await created.clone().text());
  const broadcast = await created.json();
  assert.equal(broadcast.mime_type, 'application/x-st-live-broadcast');
  const listing = await (await request('/api/content?type=live', admin)).json();
  assert.match(JSON.stringify(listing), new RegExp(broadcast.id));
  assert.equal((await request(api + '/' + broadcast.id, { ...admin, method: 'PUT', body: { ...draft, display: 'fill' } })).status, 200);
  const previewRequest = await request(api + '/preview', { ...admin, method: 'POST', body: draft });
  assert.equal(previewRequest.status, 200, await previewRequest.clone().text());
  const preview = await previewRequest.json();
  const previewUrl = new URL(preview.url, base);
  assert.equal(previewUrl.origin, base);
  const previewGrant = new URLSearchParams(previewUrl.hash.slice(1)).get('grant');
  const previewSession = await request('/live-broadcast/session', { token: previewGrant, method: 'POST', body: {} });
  assert.equal(previewSession.status, 200, await previewSession.clone().text());
  assert.deepEqual((await previewSession.json()).protocols, ['mock']);

  const raw = new DatabaseSync(path.join(dir, 'db', 'remote_display.db'));
  t.after(() => raw.close());
  raw.exec('PRAGMA busy_timeout=3000');
  const user = raw.prepare('SELECT id FROM users WHERE email = ?').get('operator@example.test');
  const otherResponse = await request('/api/auth/register', { method: 'POST', body: {
    name: 'Dummy Workspace Viewer', email: 'viewer@example.test', password: randomUUID() + 'aA1!',
  } });
  assert.ok(otherResponse.ok, await otherResponse.clone().text());
  const outsider = await otherResponse.json();
  assert.equal((await request(api + '/' + broadcast.id, { token: outsider.token, workspace })).status, 404);
  const viewer = raw.prepare('SELECT id FROM users WHERE email = ?').get('viewer@example.test');
  raw.prepare("INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (?, ?, 'workspace_viewer')").run(workspace, viewer.id);
  const viewAccess = { token: outsider.token, workspace };
  assert.equal((await request(api + '/' + broadcast.id, viewAccess)).status, 200);
  assert.equal((await request(api + '/' + broadcast.id, { ...viewAccess, method: 'PUT', body: draft })).status, 403);
  const imageId = randomUUID();
  raw.prepare(`INSERT INTO content (id, user_id, workspace_id, filename, filepath, mime_type, file_size)
    VALUES (?, ?, ?, 'Dummy image', 'image.png', 'image/png', 1)`).run(imageId, user.id, workspace);
  const playlistResponse = await request('/api/playlists', { ...admin, method: 'POST', body: { name: 'Dummy playlist' } });
  assert.equal(playlistResponse.status, 201, await playlistResponse.clone().text());
  const playlist = (await playlistResponse.json()).id;
  for (const content_id of [broadcast.id, imageId]) {
    const item = await request('/api/playlists/' + playlist + '/items', { ...admin, method: 'POST', body: { content_id, duration_sec: 60 } });
    assert.equal(item.status, 201, await item.clone().text());
  }
  const published = await request('/api/playlists/' + playlist + '/publish', { ...admin, method: 'POST', body: {} });
  assert.ok(published.ok, await published.clone().text());
  const deviceId = randomUUID();
  const deviceToken = randomUUID();
  raw.prepare(`INSERT INTO devices (id, name, user_id, workspace_id, device_token,
    capabilities, client_type) VALUES (?, 'Dummy display', ?, ?, ?, ?, 'web')`)
    .run(deviceId, user.id, workspace, deviceToken, JSON.stringify(['playback.widget', 'playback.image']));
  const assignment = await request('/api/playlists/' + playlist + '/assign', { ...admin, method: 'POST', body: { device_id: deviceId } });
  assert.ok(assignment.ok, await assignment.clone().text());
  const socket = io(base + '/device', { transports: ['websocket'], autoConnect: false, reconnection: false });
  t.after(() => socket.close());
  const payload = new Promise((resolve, reject) => {
    socket.on('connect_error', reject);
    socket.on('connect', () => socket.emit('device:register', { device_id: deviceId, device_token: deviceToken }));
    socket.once('device:playlist-update', resolve);
  });
  socket.connect();
  const delivered = await Promise.race([payload, sleep(7500, null, { ref: false })]);
  assert.ok(delivered, 'device did not receive a playlist');
  const live = delivered.assignments.find(item => item.content_id === broadcast.id);
  assert.equal(live?.widget_id, 'live-' + broadcast.id);
  assert.ok(live.widget_panel && live.widget_panel !== deviceToken);
  assert.equal(delivered.assignments.find(item => item.content_id === imageId)?.mime_type, 'image/png');

  const page = new URL('/api/widgets/' + live.widget_id + '/render', base);
  page.searchParams.set('device', deviceId);
  page.hash = new URLSearchParams({ panel: live.widget_panel });
  const rendered = await fetch(page);
  assert.equal(rendered.status, 200);
  assert.match(rendered.headers.get('content-security-policy'), /frame-ancestors 'self'/);
  assert.match(await rendered.text(), /\/live-broadcast\/player\.mjs/);
  const info = { deviceId, contentId: broadcast.id };
  const scoped = { token: live.widget_panel, method: 'POST', body: info };
  assert.equal((await request('/live-broadcast/session', { ...scoped, token: deviceToken })).status, 404);
  assert.equal((await request('/live-broadcast/session', { ...scoped, body: { ...info, contentId: imageId } })).status, 404);
  const authorized = await request('/live-broadcast/session', scoped);
  assert.equal(authorized.status, 200, await authorized.clone().text());
  assert.equal((await authorized.json()).display, 'fill');
  assert.equal((await request('/live-broadcast/stats', { ...scoped, body: { ...info, metrics: {
    state: 'playing', protocol: 'mock', fps: 5, privateUrl: 'https://example.test',
  } } })).status, 204);
  raw.prepare('INSERT INTO device_telemetry (device_id, cpu_usage, ram_free_mb, ram_total_mb) VALUES (?, ?, ?, ?)')
    .run(deviceId, 12.5, 512, 1024);
  const diagnostics = await (await request(api + '/diagnostics', admin)).json();
  assert.deepEqual(diagnostics.devices[0].metrics, { state: 'playing', protocol: 'mock', fps: 5 });
  assert.equal(diagnostics.devices[0].cpu_usage, 12.5);
  assert.equal(diagnostics.devices[0].ram_free_mb, 512);
  assert.equal((await request(api + '/diagnostics', { token: live.widget_panel })).status, 401);

  const browserPath = process.env.ST_LIVE_TEST_BROWSER;
  if (browserPath) {
    socket.close();
    await verifyBrowser(t, browserPath, base, page, auth, { deviceId, deviceToken });
  }

  raw.prepare("UPDATE devices SET playlist_id = NULL, playlist_source = 'none' WHERE id = ?").run(deviceId);
  assert.equal((await request('/live-broadcast/heartbeat', scoped)).status, 404);
});

async function verifyBrowser(t, executablePath, base, playerUrl, auth, device) {
  const browser = await require('puppeteer-core').launch({ executablePath, headless: true,
    args: ['--disable-background-networking', '--no-first-run'] });
  t.after(() => browser.close());
  const player = await browser.newPage();
  const outbound = [];
  await player.setRequestInterception(true);
  player.on('request', request => {
    const url = request.url();
    if (url.startsWith(base + '/') || url.startsWith('data:') || url.startsWith('blob:')) void request.continue();
    else { outbound.push(new URL(url).origin); void request.abort(); }
  });
  const started = performance.now();
  await player.goto(playerUrl.href);
  await player.waitForFunction(() => document.querySelector('#standby').hidden && document.querySelector('video').videoWidth === 960);
  t.diagnostic('Mock player navigation to first visible video: ' + Math.round(performance.now() - started) + ' ms');
  assert.deepEqual(outbound, []);
  const signage = await browser.newPage();
  await signage.evaluateOnNewDocument((origin, identity) => {
    if (window === window.top && location.origin === origin) {
      localStorage.setItem('rd_web_player', JSON.stringify({ ...identity, serverUrl: origin, paired: true }));
    }
  }, base, device);
  await signage.goto(base + '/player');
  await signage.waitForFunction(() => {
    const frame = document.querySelector('iframe[src*="/api/widgets/live-"]');
    return frame?.contentDocument?.querySelector('#standby')?.hidden === true;
  });
  const dashboard = await browser.newPage();
  await dashboard.evaluateOnNewDocument((token, user) => {
    localStorage.setItem('token', token);
    localStorage.setItem('user', JSON.stringify(user));
  }, auth.token, auth.user);
  await dashboard.goto(base + '/app/#/content');
  await dashboard.waitForSelector('#libAddBtn', { visible: true });
  await dashboard.click('#libAddBtn');
  await dashboard.waitForSelector('[data-source="live-broadcast"]', { visible: true });
  await dashboard.click('[data-source="live-broadcast"]');
  await dashboard.waitForSelector('#stLiveName', { visible: true });
  await dashboard.type('#stLiveName', 'Browser preview');
  await dashboard.type('#stLiveStream', 'demo');
  await dashboard.click('[data-live-preview]');
  await dashboard.waitForFunction(() => document.querySelector('[data-live-result] iframe')?.contentDocument
    ?.querySelector('#standby')?.hidden === true);
}
