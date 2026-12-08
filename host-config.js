/* Host-managed runtime configuration.
   The public app only talks to its same-origin server. Server-only keys stay in server/.env. */
(function () {
  'use strict';
  const CONFIG_KEY = 'lockom-cloud-config-v1';
  const host = { ready: false, data: null };

  function saveSameOriginConfig(data) {
    if (typeof cfg === 'undefined') return;
    const next = { ...cfg, api: '/', mapKey: '' };
    if (data?.firebaseWebConfig) next.firebase = data.firebaseWebConfig;
    cfg = next;
    try { localStorage.setItem(CONFIG_KEY, JSON.stringify(next)); } catch {}
  }

  function fieldByText(text) {
    return [...document.querySelectorAll('#cloud-config label')].find(label => label.textContent.includes(text));
  }

  function hostedStatus() {
    const status = document.querySelector('#cloud-status');
    if (status) status.innerHTML = '<strong>Hosted mode</strong><br>Lockom uses this server automatically. API, database, Firebase and Maps secrets stay on the host.';
  }

  function renderHostedMap() {
    const map = document.querySelector('#cloud-map');
    if (!map) return;
    const center = (typeof realMapCenter !== 'undefined' && realMapCenter) ? realMapCenter : { lat: 11.2588, lng: 75.7804 };
    const zoom = (typeof realMapZoom !== 'undefined' && realMapZoom) ? realMapZoom : 13;
    const embed = 'https://www.google.com/maps?q=' + encodeURIComponent(center.lat + ',' + center.lng) + '&z=' + zoom + '&output=embed';
    map.innerHTML = '<div class="hosted-map-card hosted-map-real"><iframe class="hosted-map-frame" title="Real Google map" src="' + embed + '" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe><strong>Real Google map</strong><small>Google Maps is loaded directly in the hosted map view. Public venue search stays on the server.</small><button type="button" class="btn primary" id="hosted-find-places">Find public cafés</button><div id="hosted-place-list" class="hosted-place-list"></div></div>';
    const status = document.querySelector('#cloud-status');
    if (status) status.textContent = 'Live Google Maps view · public venue search remains server-managed.';
    const note = map.nextElementSibling;
    if (note?.matches('p')) note.textContent = 'Live Google Maps view. GPS is optional; your exact location is never stored or shown to other users.';
    document.querySelector('#hosted-find-places')?.addEventListener('click', findPlaces);
  }

  async function findPlaces() {
    const list = document.querySelector('#hosted-place-list');
    if (!list) return;
    if (!navigator.geolocation) { list.innerHTML = '<small>Location is unavailable in this browser.</small>'; return; }
    list.innerHTML = '<small>Requesting a one-time approximate location…</small>';
    navigator.geolocation.getCurrentPosition(async position => {
      try {
        const token = typeof user !== 'undefined' && user ? await user.getIdToken() : null;
        const headers = token ? { Authorization: 'Bearer ' + token } : {};
        const params = new URLSearchParams({ lat: position.coords.latitude.toFixed(3), lng: position.coords.longitude.toFixed(3), radius: '1500' });
        const response = await fetch('/api/venues/nearby?' + params, { headers, credentials: 'same-origin', signal: AbortSignal.timeout(15000) });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.error || 'Venue lookup failed.');
        list.innerHTML = data.venues?.length ? data.venues.map(venue => `<div class="hosted-place"><strong>${esc(venue.name)}</strong><small>${esc(venue.address || 'Public venue')}</small>${venue.mapsUrl ? `<a href="${esc(venue.mapsUrl)}" target="_blank" rel="noopener noreferrer">Open map ↗</a>` : ''}</div>`).join('') : '<small>No public venues found nearby.</small>';
      } catch (error) {
        list.innerHTML = `<small>${esc(error.message)} Sign in first if the host requires Firebase authentication.</small>`;
      }
    }, error => { list.innerHTML = `<small>${esc(error.message || 'Location permission was not granted.')}</small>`; }, { enableHighAccuracy: false, timeout: 12000, maximumAge: 60000 });
  }

  function patchCloudLab() {
    if (!window.LockomCloud || window.LockomCloud.__hostPatched) return;
    const originalOpen = window.LockomCloud.open;
    window.LockomCloud.open = function (tab) {
      const result = originalOpen.call(this, tab);
      setTimeout(() => {
        if (tab === 'setup') {
          fieldByText('Firebase web configuration')?.setAttribute('hidden', '');
          fieldByText('Google Maps browser API key')?.setAttribute('hidden', '');
          fieldByText('Google Maps map ID')?.setAttribute('hidden', '');
          fieldByText('Trusted API origin')?.setAttribute('hidden', '');
          hostedStatus();
        }
        if (tab === 'map') renderHostedMap();
      }, 0);
      return result;
    };
    const originalLoadMap = window.LockomCloud.loadMap;
    window.LockomCloud.loadMap = function () { renderHostedMap(); return Promise.resolve(); };
    window.LockomCloud.__hostPatched = true;
    window.LockomCloud.__originalLoadMap = originalLoadMap;
  }

  async function boot() {
    try {
      const response = await fetch('/api/config', { cache: 'no-store', credentials: 'same-origin' });
      if (!response.ok) return;
      host.data = await response.json();
      host.ready = true;
      saveSameOriginConfig(host.data);
      patchCloudLab();
      window.dispatchEvent(new CustomEvent('lockom:host-ready', { detail: host.data }));
    } catch {}
  }

  window.LockomHostConfig = { host, findPlaces, renderHostedMap };
  patchCloudLab();
  boot();
})();
