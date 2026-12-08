'use strict';

/* Drop Home keeps the hosted-drop experiment separate from the broader prototype.
   It uses the existing local state and matching/chat primitives, and becomes cloud-ready
   without claiming that a live backend exists. */
const dropFlowEnsure = () => {
  const current = S.dropFlow && S.dropFlow.version === 1 ? S.dropFlow : {
    version: 1,
    featured: {
      id: 'board-game-friday',
      title: 'Board-game night',
      schedule: 'Friday · 6–8 pm',
      venue: 'v1',
      prompt: 'What’s one game you’d teach someone over coffee?',
      visibility: 'Only people who join this drop and accept a mutual chat can see your answer.',
      disappears: 'Answers disappear when this drop closes, after the scheduled session.',
      joined: false,
      answer: '',
      matched: false,
      answerAt: 0,
      closedAt: 0
    },
    metrics: { joins: 0, answers: 0, mutualChats: 0, replies: 0, returnIntent: null }
  };
  current.featured = {
    id: 'board-game-friday',
    title: 'Board-game night',
    schedule: 'Friday · 6–8 pm',
    venue: 'v1',
    prompt: 'What’s one game you’d teach someone over coffee?',
    visibility: 'Only people who join this drop and accept a mutual chat can see your answer.',
    disappears: 'Answers disappear when this drop closes, after the scheduled session.',
    joined: false,
    answer: '',
    matched: false,
    answerAt: 0,
    closedAt: 0,
    ...current.featured
  };
  current.metrics = { joins: 0, answers: 0, mutualChats: 0, replies: 0, returnIntent: null, ...current.metrics };
  S.dropFlow = current;
  return current;
};

// The reference home screen is the photo-first Discover deck. Drop Home remains available as a focused secondary flow.
let dropFlowMode = 'swipe';
const dropFlowVenue = () => venue(dropFlowEnsure().featured.venue) || demoVenues[0];
const dropFlowButton = (label, action, cls = '', icon = '') => button(label, action, cls, icon);

function dropFlowServerConfig() {
  try {
    const config = JSON.parse(localStorage.getItem('lockom-cloud-config-v1') || '{}');
    return config && typeof config.api === 'string' && config.api ? config : null;
  } catch {
    return null;
  }
}

async function dropFlowServerRequest(path, options = {}) {
  const config = dropFlowServerConfig();
  if (!config) return null;
  const base = new URL(config.api);
  if (!['http:', 'https:'].includes(base.protocol) || base.username || base.password || base.search || base.hash || base.pathname !== '/') return null;
  const headers = { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) };
  if (typeof user !== 'undefined' && user) headers.Authorization = 'Bearer ' + await user.getIdToken();
  const response = await fetch(base.origin + path, { method: options.method || 'GET', headers, body: options.body ? JSON.stringify(options.body) : undefined, credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(12000) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Server request failed.');
  return data;
}

function dropFlowSync(path, options = {}) {
  if (!dropFlowServerConfig()) return;
  dropFlowServerRequest(path, options).catch(error => console.warn('Lockom server sync unavailable:', error.message));
}

function dropFlowHome() {
  const f = dropFlowEnsure();
  const v = dropFlowVenue();
  const answered = Boolean(f.featured.answer);
  const matched = Boolean(f.featured.matched);
  const nextAction = matched ? dropFlowButton('Open your mutual chat', `dropFlowOpenChat()`, 'primary wide', 'chat') : answered ? dropFlowButton('See a mutual chat preview', `dropFlowConnect()`, 'primary wide', 'chat') : dropFlowButton('Join the drop', `dropFlowJoin()`, 'primary wide', 'pin');
  return hero('HOME / THE DROP', f.featured.title, 'Find a public venue, answer one good prompt, and chat only if you both want to.', dropFlowButton('Open map', "go('explore')", '', 'map')) + `<div class="drop-home-grid"><div class="stack"><section class="card drop-feature-card"><div class="row between wrap"><div><span class="pill pink">NEXT SCHEDULED DROP</span><h2>${esc(f.featured.title)} · ${esc(f.featured.schedule)}</h2></div><span class="drop-feature-mark">🎲</span></div><div class="drop-venue-line"><span class="drop-venue-icon">☕</span><div><strong>${esc(v.name)}</strong><div class="mini muted">${esc(v.type)} · public venue</div></div><span class="pill">Venue only</span></div><div class="drop-prompt-card"><div class="eyebrow">THE PROMPT</div><p>${esc(f.featured.prompt)}</p></div><div class="drop-privacy-grid"><div><strong>Who sees your answer</strong><p class="mini muted">${esc(f.featured.visibility)}</p></div><div><strong>When it disappears</strong><p class="mini muted">${esc(f.featured.disappears)}</p></div></div>${answered ? `<div class="notice">Your answer is saved for this drop. You can edit it until the session closes.</div>` : ''}${nextAction}<p class="mini muted drop-safe-note">No exact location or live distance is shown. GPS is optional and never required to join this hosted event.</p></section><section class="card stack"><div class="row between wrap"><div><div class="eyebrow">ONE COMPLETE FLOW</div><h2>Answer first. Chat second.</h2></div><span class="pill">Prototype path</span></div><div class="drop-flow-steps"><div class="drop-flow-step ${f.featured.joined ? 'done' : 'active'}"><span>1</span><div><strong>Join the public drop</strong><small>See the venue and privacy terms before you share.</small></div></div><div class="drop-flow-step ${answered ? 'done' : ''}"><span>2</span><div><strong>Answer the prompt</strong><small>Respond to the idea, not a face.</small></div></div><div class="drop-flow-step ${matched ? 'done' : ''}"><span>3</span><div><strong>Open a mutual chat</strong><small>The original prompt stays at the top of the conversation.</small></div></div></div>${matched ? `<div class="row wrap"><span class="pill">Mutual chat opened</span>${dropFlowButton('Would you come back?', `dropFlowReturnQuestion()`, 'soft', 'heart')}</div>` : ''}</section></div><aside class="rail"><section class="card stack"><div class="eyebrow">SAFETY BEFORE JOINING</div><h2>Public by design.</h2><p class="muted mini">Lockom shows the venue, never somebody’s exact location or live distance. Block and Report stay available inside every chat.</p>${dropFlowButton('Read safety centre', "go('safety')", 'wide', 'shield')}${dropFlowButton('View map as a secondary view', "go('explore')", 'wide', 'map')}</section><section class="card stack"><div class="row between"><div><div class="eyebrow">TEST METRICS</div><h2>Drop health</h2></div>${dropFlowButton('Export', 'dropFlowExportMetrics()', '', 'arrow')}</div><div class="drop-metric-grid"><div><strong>${f.metrics.joins}</strong><small>joined</small></div><div><strong>${f.metrics.answers}</strong><small>answered</small></div><div><strong>${f.metrics.mutualChats}</strong><small>mutual chats</small></div><div><strong>${f.metrics.replies}</strong><small>replied</small></div></div><p class="mini muted">These are local prototype metrics. Connect a real API before using them for a venue test.</p></section><section class="card stack"><span class="pill pink">KEEP IN PROTOTYPE</span><h2>More ways to connect.</h2><p class="muted mini">Swiping, AI Wingman, Experiences, Safety, Plus, admin, maps and audit tools are still available while this drop test stays focused.</p>${dropFlowButton('Keep swiping', 'dropFlowOpenSwipe()', 'wide', 'heart')}${dropFlowButton('Open Plus', "go('premium')", 'wide', 'spark')}</section></aside></div>`;
}

function dropFlowJoin() {
  const f = dropFlowEnsure();
  const v = dropFlowVenue();
  modal('Join the public drop', `<div class="stack"><div class="drop-join-summary"><span class="pill pink">${esc(f.featured.schedule)}</span><h2>${esc(f.featured.title)}</h2><p class="muted">${esc(v.name)} · public venue</p></div><div class="notice"><strong>Before you join</strong><br>We show the public venue only. We never publish your exact location or live distance. GPS is optional for this event.</div><div class="drop-privacy-grid"><div><strong>Your answer</strong><p class="mini muted">${esc(f.featured.visibility)}</p></div><div><strong>Data lifetime</strong><p class="mini muted">${esc(f.featured.disappears)}</p></div></div><form class="form" onsubmit="dropFlowStartAnswer(event)"><label><input type="checkbox" name="privacy" required> I understand the venue and answer visibility.</label><button class="btn primary wide" type="submit">Continue to the prompt</button></form></div>`);
}

function dropFlowStartAnswer(e) {
  e.preventDefault();
  const f = dropFlowEnsure();
  const firstJoin = !f.featured.joined;
  f.featured.joined = true;
  if (firstJoin) f.metrics.joins += 1;
  persist();
  dropFlowSync('/api/drops/board-game-friday/join', { method: 'POST' });
  const existing = f.featured.answer;
  modal('Answer the prompt', `<div class="stack"><span class="pill pink">${esc(f.featured.title)} · ${esc(f.featured.schedule)}</span><div class="drop-prompt-card"><div class="eyebrow">ONE QUESTION</div><p>${esc(f.featured.prompt)}</p></div><form class="form" onsubmit="dropFlowSubmitAnswer(event)"><label>Your answer<textarea name="answer" maxlength="500" minlength="4" required placeholder="A short answer gives someone a natural way to start.">${esc(existing)}</textarea></label><p class="mini muted">Your answer is visible to people in this drop after mutual acceptance. It expires with the scheduled session.</p><button class="btn primary wide" type="submit">Save answer</button></form></div>`);
}

function dropFlowSubmitAnswer(e) {
  e.preventDefault();
  const value = String(new FormData(e.target).get('answer') || '').trim();
  if (value.length < 4) return toast('Give the prompt a little more of your answer.');
  const f = dropFlowEnsure();
  const firstAnswer = !f.featured.answer;
  f.featured.joined = true;
  f.featured.answer = value;
  f.featured.answerAt = now();
  if (firstAnswer) f.metrics.answers += 1;
  persist();
  dropFlowSync('/api/drops/board-game-friday/join', { method: 'POST' });
  dropFlowSync('/api/drops/board-game-friday/answer', { method: 'POST', body: { answer: value } });
  closeModal();
  render();
  toast('Answer saved for the public drop.');
}

function dropFlowConnect() {
  const f = dropFlowEnsure();
  if (!f.featured.answer) return dropFlowJoin();
  if (f.featured.matched) return dropFlowOpenChat();
  const p = profiles.find(x => x.id === 'maya' && !S.blocked.includes(x.id)) || profiles.find(x => eligible(x));
  if (!p) return toast('No sample participant is available in this local preview.');
  let m = S.matches.find(x => x.dropFlowId === f.featured.id && canChat(x));
  if (!m) {
    m = makeMatch(p, 'Hosted drop · Board-game night', false);
    m.dropFlowId = f.featured.id;
    m.dropPrompt = f.featured.prompt;
    m.dropVenue = dropFlowVenue().name;
    m.messages = [
      { from: 'system', text: 'Drop prompt · ' + f.featured.prompt, time: now() },
      { from: 'them', text: 'Your answer made me curious. Want to play sometime?', time: now() }
    ];
  }
  f.featured.matched = true;
  f.metrics.mutualChats += 1;
  persist();
  dropFlowServerRequest('/api/drops/board-game-friday/interest', { method: 'POST' }).then(data => {
    if (data?.matchId) {
      m.serverMatchId = data.matchId;
      persist();
    }
  }).catch(error => console.warn('Lockom server sync unavailable:', error.message));
  closeModal();
  openChat(m.id);
  toast('Mutual acceptance opened a chat.');
}

function dropFlowOpenChat() {
  const f = dropFlowEnsure();
  const m = S.matches.find(x => x.dropFlowId === f.featured.id);
  if (!m) return dropFlowConnect();
  activeMatch = m.id;
  go('matches');
}

function dropFlowOpenSwipe() {
  dropFlowMode = 'swipe';
  page = 'discover';
  closeModal();
  render();
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function dropFlowReturnQuestion() {
  const f = dropFlowEnsure();
  modal('Would you come back?', `<div class="stack"><p class="muted">Keep this separate from the swipe and Plus tests so the drop itself can be measured.</p><div class="row wrap">${dropFlowButton('Yes, I would', "dropFlowVote('yes')", 'primary')}${dropFlowButton('Maybe', "dropFlowVote('maybe')", 'soft')}${dropFlowButton('Not yet', "dropFlowVote('no')", '')}</div><p class="mini muted">Your response is stored only in this local prototype.</p></div>`);
}

function dropFlowVote(value) {
  const f = dropFlowEnsure();
  f.metrics.returnIntent = value;
  persist();
  closeModal();
  toast('Return intent recorded locally.');
  render();
}

function dropFlowExportMetrics() {
  const f = dropFlowEnsure();
  const payload = { drop: f.featured, metrics: f.metrics, exportedAt: new Date().toISOString(), mode: 'local prototype' };
  const a = document.createElement('a');
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  a.href = url;
  a.download = 'lockom-drop-metrics.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  toast('Drop metrics exported.');
}

function dropFlowDecorate() {
  const nav = document.querySelector('.nav button[onclick="go(\'discover\')"] span');
  if (nav) nav.textContent = 'Home';
  const bottom = document.querySelector('.bottomnav button[onclick="go(\'discover\')"]');
  if (bottom) bottom.lastChild.textContent = 'Home';
  if (dropFlowMode === 'swipe' && page === 'discover') {
    const content = document.querySelector('.content');
    if (content && !content.querySelector('.drop-home-return')) {
      const back = document.createElement('div');
      back.className = 'drop-home-return card';
      back.innerHTML = `<div><div class="eyebrow">DROP HOME</div><strong>Keep the hosted drop as your main test.</strong><p class="mini muted">Swiping stays available in the prototype while you measure the drop flow separately.</p></div>${dropFlowButton('Back to drop home', "dropFlowMode='home';render()", 'soft', 'pin')}`;
      content.prepend(back);
    }
  }
  const m = S.matches.find(x => x.id === activeMatch);
  const chatCard = document.querySelector('.chatlayout .card:last-child');
  if (!chatCard || !m) return;
  if (m.dropPrompt && !chatCard.querySelector('.drop-prompt-banner')) {
    const body = chatCard.querySelector('.chatbody');
    if (body) {
      const prompt = document.createElement('div');
      prompt.className = 'drop-prompt-banner';
      prompt.innerHTML = `<span class="pill pink">ORIGINAL DROP PROMPT</span><strong>${esc(m.dropPrompt)}</strong><small>${esc(m.dropVenue || 'Public venue')} · answers expire with the drop</small>`;
      body.prepend(prompt);
    }
  }
  if (!chatCard.querySelector('.drop-chat-safety')) {
    const form = chatCard.querySelector('form');
    const safety = document.createElement('div');
    safety.className = 'drop-chat-safety';
    safety.innerHTML = `<div><strong>Keep this conversation comfortable.</strong><small>Block or report from inside the chat. Meet only at a public venue.</small></div><div class="row wrap">${dropFlowButton('Block', `blockPerson('${m.person}')`, 'danger')}${dropFlowButton('Report', `reportModal('${m.person}')`, '', 'flag')}</div>`;
    if (form) form.before(safety); else chatCard.append(safety);
  }
}

dropFlowEnsure();
const dropFlowOriginalDiscover = renderDiscover;
renderDiscover = function () {
  return dropFlowMode === 'swipe' ? `<div class="drop-swipe-shell">${dropFlowOriginalDiscover()}</div>` : dropFlowHome();
};
const dropFlowOriginalGo = go;
go = function (target) {
  if (target === 'discover') dropFlowMode = 'swipe';
  return dropFlowOriginalGo(target);
};
const dropFlowOriginalSend = sendMessage;
sendMessage = function (e, id) {
  const m = S.matches.find(x => x.id === id);
  dropFlowOriginalSend(e, id);
  if (m?.dropFlowId) {
    const f = dropFlowEnsure();
    f.metrics.replies += 1;
    persist();
    if (m.serverMatchId) dropFlowSync('/api/matches/' + encodeURIComponent(m.serverMatchId) + '/messages', { method: 'POST', body: { text: m.messages.at(-1)?.text || '' } });
  }
};
const dropFlowOriginalRender = render;
render = function () {
  dropFlowOriginalRender();
  dropFlowDecorate();
};
dropFlowEnsure();
if (typeof S !== 'undefined' && S.session) render();
