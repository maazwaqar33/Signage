'use strict';

const { profileFor, normalize, hlsUrl } = require('./config');
const { diagnose } = require('./diagnose');

async function main() {
  const [profileId, workspaceId, application, streamId, playerOrigin, adaptive] = process.argv.slice(2);
  if (!profileId || !workspaceId || !application || !streamId) {
    process.stderr.write('Usage: node live-broadcast/probe.js PROFILE WORKSPACE APP STREAM [PLAYER_ORIGIN] [adaptive]\n');
    process.exitCode = 2;
    return;
  }
  const profile = profileFor(profileId, workspaceId);
  if (!profile?.hls) throw new Error('Select an approved HLS profile for this workspace');
  const origin = playerOrigin && URL.parse(playerOrigin);
  if (playerOrigin && (!origin || origin.origin !== playerOrigin || origin.protocol !== 'https:')) {
    throw new Error('Player origin must be an HTTPS origin without a path');
  }
  const settings = normalize({
    name: 'HLS diagnostics', application, streamId, protocol: 'hls', audio: false,
    volume: 0, display: 'fit', reconnect: false, hlsFallback: false, adaptive: adaptive === 'adaptive',
  }, profile);
  const result = await diagnose(hlsUrl(profile, settings), origin?.origin);
  process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  if (!result.steps.some(step => step.stage === 'segment' && step.ok && step.expectedContentType) ||
      result.steps.some(step => step.ok === false || step.message)) process.exitCode = 1;
}

main().catch(error => {
  process.stderr.write(error.message + '\n');
  process.exitCode = 2;
});
