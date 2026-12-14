import { api } from '../../api.js';
import { esc } from '../../utils.js';
import { t } from '../../i18n.js';
import { openDialog } from './dialog.js';
import { resolveAntMediaLink } from './ant-media-link.js';

const endpoint = '/live-broadcasts';
const defaults = { protocol: 'auto', display: 'fit', audio: false, volume: 100,
  reconnect: true, hlsFallback: false, adaptive: false };

export async function openLiveBroadcast({ id, folderId, onSaved, preview = false }) {
  const dialog = openDialog({ title: t('live_broadcast.title'), size: 'lg' });
  try {
    const [options, initial] = await Promise.all([
      api.get(endpoint + '/options'),
      id ? api.get(endpoint + '/' + encodeURIComponent(id)) : {},
    ]);
    if (dialog.closed) return;
    if (!options.canWrite || !options.profiles.length) {
      dialog.body.textContent = t('live_broadcast.not_configured');
      return;
    }
    mount(dialog, options, { ...defaults, ...initial }, { id, folderId, onSaved, preview });
  } catch (error) {
    if (!dialog.closed) dialog.body.textContent = error.message;
  }
}

function mount(dialog, options, settings, actions) {
  const option = (value, label) => `<option value="${esc(value)}">${esc(label)}</option>`;
  const choices = (key, values) => values.map(value => option(value, t('live_broadcast.' + key + '.' + value))).join('');
  const profileChoices = options.profiles.map(profile => option(profile.id, profile.name)).join('');
  const imageChoices = options.fallbackImages.map(image => option(image.id, image.filename)).join('');
  dialog.body.innerHTML = `
    <form class="lib-form">
      <div class="lib-field" data-live-link-section>
        <label for="stLiveLink">${esc(t('live_broadcast.link'))}</label>
        <input class="input" id="stLiveLink" type="url" autocomplete="off" placeholder="https://ams.example.test/live/play.html?id=demo">
        <button type="button" class="btn btn-secondary" data-live-apply-link>${esc(t('live_broadcast.apply_link'))}</button>
      </div>
      <div class="lib-field">
        <label for="stLiveName">${esc(t('live_broadcast.name'))}</label>
        <input class="input" id="stLiveName" name="name" maxlength="160" required>
      </div>
      <div class="lib-field">
        <label for="stLiveProfile">${esc(t('live_broadcast.profile'))}</label>
        <select class="input" id="stLiveProfile" name="profileId">${profileChoices}</select>
        <div class="lib-field-help" data-live-auth></div>
      </div>
      <div class="lib-field">
        <label for="stLiveApp">${esc(t('live_broadcast.application'))}</label>
        <select class="input" id="stLiveApp" name="application"></select>
      </div>
      <div class="lib-field">
        <label for="stLiveStream">${esc(t('live_broadcast.stream_id'))}</label>
        <input class="input" id="stLiveStream" name="streamId" maxlength="128" pattern="[A-Za-z0-9_\\-]+" required>
      </div>
      <div class="lib-field">
        <label for="stLiveProtocol">${esc(t('live_broadcast.protocol'))}</label>
        <select class="input" id="stLiveProtocol" name="protocol"></select>
      </div>
      <div class="lib-field">
        <label for="stLiveDisplay">${esc(t('live_broadcast.display'))}</label>
        <select class="input" id="stLiveDisplay" name="display">${choices('display', ['fit', 'fill', 'stretch'])}</select>
      </div>
      <div class="lib-field">
        <label for="stLiveVolume">${esc(t('live_broadcast.volume'))}</label>
        <input class="input" type="number" id="stLiveVolume" name="volume" min="0" max="100" required>
      </div>
      <label class="lib-field"><span><input type="checkbox" name="audio"> ${esc(t('live_broadcast.audio'))}</span></label>
      <label class="lib-field"><span><input type="checkbox" name="reconnect"> ${esc(t('live_broadcast.reconnect'))}</span></label>
      <label class="lib-field" data-live-fallback><span><input type="checkbox" name="hlsFallback"> ${esc(t('live_broadcast.hls_fallback'))}</span></label>
      <label class="lib-field" data-live-adaptive><span><input type="checkbox" name="adaptive"> ${esc(t('live_broadcast.adaptive'))}</span></label>
      <div class="lib-field">
        <label for="stLiveFallbackImage">${esc(t('live_broadcast.fallback_image'))}</label>
        <select class="input" id="stLiveFallbackImage" name="fallbackImageId">${option('', t('live_broadcast.no_fallback_image'))}${imageChoices}</select>
      </div>
      <div class="lib-dialog-actions">
        <button type="button" class="btn btn-secondary" data-live-preview>${esc(t('live_broadcast.preview'))}</button>
        <button type="button" class="btn btn-secondary" data-live-probe>${esc(t('live_broadcast.check_hls'))}</button>
        <button type="button" class="btn btn-secondary" data-live-diagnostics>${esc(t('live_broadcast.diagnostics'))}</button>
        <button type="submit" class="btn btn-primary">${esc(t('live_broadcast.save'))}</button>
      </div>
      <p role="status" data-live-status></p>
      <div data-live-result></div>
    </form>`;
  const body = dialog.body;
  const form = body.querySelector('form');
  const field = name => form.elements.namedItem(name);
  const hide = (selector, hidden) => { body.querySelector(selector).hidden = hidden; };
  const status = body.querySelector('[data-live-status]');
  const result = body.querySelector('[data-live-result]');
  for (const key of ['name', 'profileId', 'streamId', 'display', 'volume', 'fallbackImageId']) {
    if (settings[key] !== undefined) field(key).value = settings[key];
  }
  for (const key of ['audio', 'reconnect', 'hlsFallback', 'adaptive']) field(key).checked = settings[key];
  if (!field('profileId').value) field('profileId').selectedIndex = 0;
  hide('[data-live-diagnostics]', !options.statsInterval);
  hide('[data-live-link-section]', !options.profiles.some(profile => profile.origin));
  const currentProfile = () => options.profiles.find(profile => profile.id === field('profileId').value);

  function updateHls() {
    const hls = currentProfile().hls;
    const fallback = hls && field('protocol').value === 'auto';
    if (!fallback) field('hlsFallback').checked = false;
    hide('[data-live-fallback]', !fallback);
    const adaptive = hls && (field('hlsFallback').checked || field('protocol').value === 'hls');
    if (!adaptive) field('adaptive').checked = false;
    hide('[data-live-adaptive]', !adaptive);
    hide('[data-live-probe]', !hls);
  }

  function updateProfile(application, protocol) {
    const profile = currentProfile();
    field('application').innerHTML = profile.applications.map(app => option(app, app)).join('');
    field('protocol').innerHTML = choices('protocol', profile.mock ? ['auto'] : profile.hls ? ['auto', 'webrtc', 'hls'] : ['auto', 'webrtc']);
    if (profile.applications.includes(application)) field('application').value = application;
    if ([...field('protocol').options].some(item => item.value === protocol)) field('protocol').value = protocol;
    body.querySelector('[data-live-auth]').textContent = t('live_broadcast.auth.' + (profile.mock ? 'mock' : profile.authentication));
    updateHls();
  }

  updateProfile(settings.application, settings.protocol);
  field('profileId').addEventListener('change', () => updateProfile());
  field('protocol').addEventListener('change', updateHls);
  field('hlsFallback').addEventListener('change', updateHls);
  body.querySelector('[data-live-apply-link]').addEventListener('click', () => {
    const input = body.querySelector('#stLiveLink');
    const parsed = resolveAntMediaLink(input.value, options.profiles);
    input.value = '';
    if (parsed.error) {
      status.textContent = t('live_broadcast.' + parsed.error);
      return;
    }
    field('profileId').value = parsed.profileId;
    updateProfile(parsed.application, 'webrtc');
    field('streamId').value = parsed.streamId;
    status.textContent = '';
  });
  const read = () => ({
    name: field('name').value, profileId: field('profileId').value, application: field('application').value,
    streamId: field('streamId').value, protocol: field('protocol').value, display: field('display').value,
    volume: Number(field('volume').value), audio: field('audio').checked, reconnect: field('reconnect').checked,
    hlsFallback: field('hlsFallback').checked, adaptive: field('adaptive').checked,
    fallbackImageId: field('fallbackImageId').value || null,
  });
  let busy = false;
  async function run(task, validate = true) {
    if (busy || (validate && !form.reportValidity())) return;
    busy = true;
    status.textContent = t('live_broadcast.working');
    result.replaceChildren();
    try {
      await task();
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      busy = false;
    }
  }
  async function preview() {
    const { url } = await api.post(endpoint + '/preview', read());
    if (!/^\/live-broadcast\/player#grant=[A-Za-z0-9_.%-]+$/.test(url)) throw new Error(t('live_broadcast.preview_failed'));
    if (dialog.closed) return;
    const frame = document.createElement('iframe');
    frame.title = t('live_broadcast.preview');
    frame.allow = 'autoplay; fullscreen';
    frame.width = '100%';
    frame.height = '270';
    frame.src = url; // security-ok(url-sink): validated as the local preview route with a base64url grant fragment.
    result.replaceChildren(frame);
  }
  form.addEventListener('submit', event => {
    event.preventDefault();
    void run(async () => {
      const input = { ...read(), folder_id: actions.folderId };
      const saved = actions.id
        ? await api.updateLiveBroadcast(actions.id, input)
        : await api.post(endpoint, input);
      dialog.close();
      actions.onSaved?.(saved);
    });
  });
  body.querySelector('[data-live-preview]').addEventListener('click', () => void run(preview));
  body.querySelector('[data-live-probe]').addEventListener('click', () => void run(async () => {
    const data = await api.post(endpoint + '/diagnose', read());
    const entries = data.steps.map(step => step.message ||
      t('live_broadcast.probe_result', { stage: step.stage, status: step.status, mime: tick(step.expectedContentType), cors: tick(step.cors) }));
    if (data.codecs.length) entries.push(t('live_broadcast.codecs', { codecs: data.codecs.join(', ') }));
    appendList(result, entries);
  }));
  body.querySelector('[data-live-diagnostics]').addEventListener('click', () => void run(async () => {
    const { devices } = await api.get(endpoint + '/diagnostics');
    if (devices.length) renderDiagnostics(result, devices);
    else result.textContent = t('live_broadcast.no_diagnostics');
  }, false));
  if (actions.preview) void run(preview);
}

function tick(value) {
  return t(value ? 'live_broadcast.ok' : 'live_broadcast.check');
}

function appendList(container, rows) {
  const list = document.createElement('ul');
  for (const value of rows) {
    const row = document.createElement('li');
    row.textContent = value;
    list.appendChild(row);
  }
  container.replaceChildren(list);
}

function renderDiagnostics(container, rows) {
  const table = document.createElement('table');
  table.className = 'table';
  const headers = table.createTHead().insertRow();
  for (const field of ['display', 'broadcast', 'playback', 'quality', 'device', 'updated']) {
    const header = document.createElement('th');
    header.scope = 'col';
    header.textContent = t('live_broadcast.table.' + field);
    headers.appendChild(header);
  }
  const body = table.createTBody();
  for (const row of rows) {
    const line = body.insertRow();
    for (const value of formatDevice(row)) line.insertCell().textContent = value || '–';
  }
  container.replaceChildren(table);
}

function formatDevice(row) {
  const m = row.metrics;
  const quality = [
    m.width && m.height ? `${m.width} × ${m.height}` : '',
    ...Object.entries({ fps: 'fps', bitrateKbps: 'bitrate', packetsLost: 'loss', jitterMs: 'jitter',
      rttMs: 'rtt', droppedFrames: 'dropped', reconnections: 'reconnects' }).map(([key, label]) =>
      m[key] == null ? null : t('live_broadcast.metric.' + label, { value: m[key] })),
  ];
  const cpu = Number.isFinite(row.cpu_usage) && t('live_broadcast.metric.cpu', { value: row.cpu_usage });
  const ram = Number.isFinite(row.ram_free_mb) && row.ram_total_mb > 0 &&
    t('live_broadcast.metric.ram', { used: row.ram_total_mb - row.ram_free_mb, total: row.ram_total_mb });
  const error = m.error && t('live_broadcast.error.' + m.error);
  const localeTime = epoch => new Date(epoch * 1000).toLocaleString();
  const lastPlayed = row.last_playing_at && t('live_broadcast.last_playing', { value: localeTime(row.last_playing_at) });
  const values = items => items.filter(Boolean).join(' · ');
  return [row.device, row.broadcast, values([m.state, m.protocol?.toUpperCase(), error]), values(quality),
    values([row.device_status, cpu, ram, row.device_reported_at && localeTime(row.device_reported_at)]),
    values([localeTime(row.updated_at), lastPlayed])];
}
