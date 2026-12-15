const STREAM_ID = /^[A-Za-z0-9_-]{1,128}$/;

// True when the text has the shape of an Ant Media playback link (an HTTPS play page or a WSS
// signaling address). It only decides which form path to take; resolveAntMediaLink still validates
// the link and ties it to an approved server profile.
export function looksLikeAntMediaLink(value) {
  let link;
  try { link = new URL(String(value || '').trim()); } catch { return false; }
  return (link.protocol === 'https:' && /^\/[A-Za-z0-9_-]+\/(?:play|player)\.html$/.test(link.pathname)) ||
    (link.protocol === 'wss:' && /^\/[A-Za-z0-9_-]+\/websocket\/?$/.test(link.pathname));
}

export function resolveAntMediaLink(value, profiles) {
  let link;
  try { link = new URL(value.trim()); } catch { return { error: 'invalid_link' }; }
  if (link.username || link.password || link.hash || !['https:', 'wss:'].includes(link.protocol)) {
    return { error: 'invalid_link' };
  }
  const websocket = link.protocol === 'wss:';
  const path = (websocket
    ? /^\/([A-Za-z0-9_-]+)\/websocket\/?$/
    : /^\/([A-Za-z0-9_-]+)\/(?:play|player)\.html$/).exec(link.pathname);
  if (!path) return { error: 'invalid_link' };
  const allowedKeys = websocket ? ['streamId'] : ['id', 'name', 'playOrder'];
  if ([...link.searchParams.keys()].some(key => !allowedKeys.includes(key))) return { error: 'link_parameters' };
  const ids = (websocket ? ['streamId'] : ['id', 'name']).flatMap(key => link.searchParams.getAll(key));
  if (ids.length !== 1 || !STREAM_ID.test(ids[0])) return { error: 'invalid_link' };
  const playOrder = link.searchParams.getAll('playOrder');
  if (playOrder.length > 1 || (playOrder.length && playOrder[0] !== 'webrtc')) return { error: 'invalid_link' };
  const origin = websocket ? 'https://' + link.host : link.origin;
  const application = path[1];
  const profile = profiles.find(candidate => candidate.origin === origin && candidate.applications.includes(application));
  if (!profile) return { error: 'link_profile' };
  return { profileId: profile.id, application, streamId: ids[0] };
}
