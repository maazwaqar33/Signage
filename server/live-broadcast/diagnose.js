'use strict';

const { guardedRequest } = require('../lib/ssrf-guard');

const PLAYLIST_TYPE = /^(application\/(vnd\.apple\.mpegurl|x-mpegurl)|audio\/mpegurl)(;|$)/i;
const SEGMENT_TYPE = /^(video\/(mp2t|mp4)|audio\/(aac|mp4)|application\/octet-stream)(;|$)/i;
const SAFE_MEDIA_PATH = /^\/[A-Za-z0-9_-]+\/streams\/[A-Za-z0-9_.\/-]+$/;

function approved(uri, initial) {
  if (typeof uri !== 'string' || !uri || uri.length > 1024 || /[\\\u0000-\u0020]/.test(uri)) return null;
  const target = URL.parse(uri, initial);
  const path = initial.pathname.replace(/[^/]+$/, '');
  if (!target || target.origin !== initial.origin || target.username || target.password ||
      target.search || target.hash || !target.pathname.startsWith(path) || !SAFE_MEDIA_PATH.test(target.pathname)) return null;
  return target;
}

function issue(error) {
  const cause = error.cause?.code || error.code;
  if (/CERT|TLS|SSL|SELF_SIGNED|UNABLE_TO_VERIFY/i.test(cause || '')) {
    return 'TLS validation failed. Check hostname, trust roots, certificate expiry and intermediate chain.';
  }
  if (['dns-fail', 'no-address'].includes(error.reason) || ['ENOTFOUND', 'EAI_AGAIN'].includes(cause)) return 'DNS lookup failed on ScreenTinker.';
  if ((error.statusCode >= 300 && error.statusCode < 400) || error.code === 'too-many-redirects') {
    return 'Redirect refused. Check reverse proxy routing and the canonical HTTPS origin.';
  }
  if (error.code === 'ssrf') return 'Destination blocked. Check the approved outbound hostname and egress policy.';
  if (error.code === 'size-limit') return 'Response exceeded the probe limit. Check whether the proxy ignores byte-range requests.';
  return 'Request failed. Check ScreenTinker DNS, outbound allowlist, TLS trust, proxy routing and connectivity.';
}

async function diagnose(initial, origin, request = guardedRequest) {
  const steps = [];
  const options = { timeoutMs: 3500, idleTimeoutMs: 2000, maxRedirects: 0, acceptAnyStatus: true };
  const headers = origin ? { Origin: origin } : {};
  const codecs = new Set();
  const checkResponse = (result, stage, type) => {
    const contentType = String(result.headers['content-type'] || '').split(';')[0].slice(0, 70);
    const allowedOrigin = result.headers['access-control-allow-origin'];
    const cors = Boolean(origin && (allowedOrigin === '*' || allowedOrigin === origin));
    const ok = [200, 206].includes(result.statusCode);
    steps.push({ stage, status: result.statusCode, expectedContentType: type.test(contentType), cors, ok });
    if (result.statusCode === 401 || result.statusCode === 403) steps.push({ stage, message: 'Check playback authorization and proxy ACLs.' });
    if (result.statusCode === 404) steps.push({ stage, message: 'Check live publisher, application, HLS muxing and manifest filename.' });
    if (ok && !cors && origin && origin !== initial.origin) steps.push({ stage, message: 'Allow this player origin on manifests and media segments for JavaScript HLS.' });
    return ok;
  };

  try {
    let target = initial;
    let media;
    for (let depth = 0; depth < 2; depth++) {
      const stage = depth ? 'variant' : 'playlist';
      const response = await request(target.href, { ...options, headers, maxBytes: 256 * 1024, responseType: 'text' });
      if (!checkResponse(response, stage, PLAYLIST_TYPE)) return { steps, codecs: [...codecs] };
      if (!/^\uFEFF?#EXTM3U(?:\r?\n|$)/.test(response.text)) {
        steps.push({ stage, message: 'Response is not an HLS playlist. Check proxy rewrites and upstream errors.' });
        return { steps, codecs: [...codecs] };
      }
      for (const match of response.text.matchAll(/CODECS="([A-Za-z0-9 .,\-]{1,200})"/g)) {
        for (const codec of match[1].split(',')) codecs.add(codec.trim());
      }
      const links = response.text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
      const variant = response.text.includes('#EXT-X-STREAM-INF:') && links.find(link => /\.m3u8(?:$|\?)/i.test(link));
      if (variant && depth === 0) {
        const next = approved(variant, initial);
        if (next) { target = next; continue; }
        steps.push({ stage, message: 'Variant URL outside the approved stream directory or contains query parameters.' });
        return { steps, codecs: [...codecs] };
      }
      media = links.find(link => !/\.m3u8(?:$|\?)/i.test(link));
      break;
    }
    const segment = approved(media, initial);
    if (segment) {
      // Ask for one byte. A proxy that ignores Range must still respect the local body bound.
      const result = await request(segment.href, {
        ...options, headers: { ...headers, Range: 'bytes=0-0' }, maxBytes: 128 * 1024, responseType: 'buffer',
      });
      checkResponse(result, 'segment', SEGMENT_TYPE);
    } else {
      steps.push({ stage: 'segment', message: 'No accessible sample segment within the approved stream directory.' });
    }
  } catch (error) {
    steps.push({ stage: 'network', message: issue(error) });
  }
  return { steps, codecs: [...codecs] };
}

module.exports = { diagnose, approved };
