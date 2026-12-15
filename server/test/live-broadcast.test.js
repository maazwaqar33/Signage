'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const jwt = require('jsonwebtoken');
const { normalize, playback } = require('../live-broadcast/config');
const { diagnose } = require('../live-broadcast/diagnose');

test('Ant Media link import accepts WebRTC for an approved application only', async () => {
  const { resolveAntMediaLink } = await import('../../frontend/js/components/library/ant-media-link.js');
  const profiles = [{ id: 'demo', origin: 'https://ams.example.test:5443', applications: ['live'] }];
  const expected = { profileId: 'demo', application: 'live', streamId: 'demo_1' };
  assert.deepEqual(resolveAntMediaLink('https://ams.example.test:5443/live/play.html?name=demo_1', profiles), expected);
  assert.deepEqual(resolveAntMediaLink('wss://ams.example.test:5443/live/websocket?streamId=demo_1', profiles), expected);
  assert.deepEqual(resolveAntMediaLink('https://ams.example.test:5443/private/play.html?name=demo_1', profiles), { error: 'link_profile' });
  assert.deepEqual(resolveAntMediaLink('https://ams.example.test:5443/live/play.html?name=demo_1&token=dummy', profiles), { error: 'link_parameters' });
  assert.deepEqual(resolveAntMediaLink('https://ams.example.test:5443/live/play.html?name=demo_1&id=another', profiles), { error: 'invalid_link' });
});

test('Live stream form detects Ant Media links and the reported QA link resolves to its profile', async () => {
  const { looksLikeAntMediaLink, resolveAntMediaLink } = await import('../../frontend/js/components/library/ant-media-link.js');
  const link = 'https://ams.example.test:5443/WebRTCAppEE/play.html?id=sports&playOrder=webrtc';
  assert.equal(looksLikeAntMediaLink(link), true);
  assert.equal(looksLikeAntMediaLink('wss://ams.example.test:5443/WebRTCAppEE/websocket?streamId=sports'), true);
  for (const other of ['https://example.test/live/channel.m3u8', 'rtsp://10.0.0.5/stream', 'https://example.test/video.mp4',
    'http://ams.example.test:5080/live/play.html?id=demo', 'not a link', '']) {
    assert.equal(looksLikeAntMediaLink(other), false, other);
  }
  const profiles = [{ id: 'qa', origin: 'https://ams.example.test:5443', applications: ['WebRTCAppEE'] }];
  assert.deepEqual(resolveAntMediaLink(link, profiles), { profileId: 'qa', application: 'WebRTCAppEE', streamId: 'sports' });
  assert.deepEqual(resolveAntMediaLink(link, []), { error: 'link_profile' });
});

const profile = { id: 'qa', origin: 'https://ams.example.test:5443', applications: ['live'],
  hls: true, iceServers: [] };
const input = { name: '  Demo  ', application: 'live', streamId: 'stream_1', protocol: 'auto',
  audio: false, volume: 80, display: 'fit', reconnect: true, hlsFallback: true, adaptive: true };

test('profile fixes signaling, application, media URLs and JWT claims', () => {
  const settings = normalize(input, profile);
  assert.equal(settings.name, 'Demo');
  const active = playback(profile, settings);
  assert.deepEqual(active.protocols, ['webrtc', 'hls']);
  assert.equal(active.websocket, 'wss://ams.example.test:5443/live/websocket');
  assert.equal(active.hls, 'https://ams.example.test:5443/live/streams/stream_1_adaptive.m3u8');
  assert.deepEqual(active.iceServers, []);
  const key = 'development-only-example-key-32-bytes';
  const secured = { ...profile, hls: false, key };
  const result = playback(secured, normalize({ ...input, hlsFallback: false, adaptive: false }, secured));
  const claims = jwt.verify(result.token, key, { algorithms: ['HS256'] });
  assert.equal(claims.streamId, input.streamId);
  assert.equal(claims.type, 'play');
  assert.ok(claims.exp <= Math.floor(Date.now() / 1000) + 90);
  assert.equal(result.hls, undefined);
  assert.throws(() => normalize(input, secured), { status: 400 });
  assert.throws(() => normalize({ ...input, streamId: 'constructor' }, profile), { status: 400 });
  assert.throws(() => normalize({ ...input, streamId: '../private' }, profile), { status: 400 });
});

test('HLS inspection follows the approved variant and checks a sample segment', async () => {
  const hits = [];
  const origin = 'https://display.example.test';
  const initial = new URL(profile.origin + '/live/streams/stream_1_adaptive.m3u8');
  const result = await diagnose(initial, origin, async (url, options) => {
    hits.push(url);
    assert.equal(options.maxRedirects, 0);
    assert.equal(options.headers.Origin, origin);
    const headers = { 'content-type': 'application/vnd.apple.mpegurl', 'access-control-allow-origin': origin };
    if (url === initial.href) return { statusCode: 200, headers, text: '#EXTM3U\n#EXT-X-STREAM-INF:CODECS="avc1.42e01e,mp4a.40.2"\nvariant.m3u8' };
    if (url.endsWith('variant.m3u8')) return { statusCode: 200, headers, text: '#EXTM3U\n#EXTINF:4\nsample.ts' };
    assert.equal(options.headers.Range, 'bytes=0-0');
    return { statusCode: 206, headers: { ...headers, 'content-type': 'video/mp2t' } };
  });
  assert.equal(hits.length, 3);
  assert.ok(result.steps.every(step => step.ok && step.expectedContentType && step.cors));
  assert.deepEqual(result.codecs, ['avc1.42e01e', 'mp4a.40.2']);
});

test('HLS inspection never fetches playlist references on unapproved origins', async () => {
  const initial = new URL(profile.origin + '/live/streams/safe.m3u8');
  let requests = 0;
  const result = await diagnose(initial, null, async (url) => {
    requests++;
    assert.equal(url, initial.href);
    return { statusCode: 200, headers: {}, text: '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=1000\nhttps://other.example.test/other.m3u8' };
  });
  assert.equal(requests, 1);
  assert.match(result.steps[1].message, /outside the approved/);
});

test('recovery bounds transport attempts and tears down before failing over', async () => {
  const { recovery } = await import('../live-broadcast/public/recovery.mjs');
  const connections = [];
  const states = [];
  let event;
  let pending;
  const timers = {
    setTimeout(fn, delay) { pending = { fn, delay }; return pending; },
    clearTimeout() { pending = null; },
  };
  const player = recovery(async () => ({ protocols: ['webrtc', 'hls'], reconnect: true }),
    (protocol, _config, events) => {
      event = events;
      connections.push('start:' + protocol);
      return () => { connections.push('stop:' + protocol); };
    }, state => states.push(state), timers);
  await player.start();
  const stale = event;
  for (let retry = 0; retry < 3; retry++) {
    event.failed();
    assert.ok(pending.delay >= 1000 && pending.delay < 10000);
    await pending.fn();
  }
  stale.failed();
  event.playing();
  assert.deepEqual(connections, [
    'start:webrtc', 'stop:webrtc', 'start:webrtc', 'stop:webrtc', 'start:webrtc', 'stop:webrtc', 'start:hls',
  ]);
  assert.equal(states.at(-1), 'playing');
  player.stop();
  assert.equal(connections.at(-1), 'stop:hls');
  assert.equal(pending, null);
});
