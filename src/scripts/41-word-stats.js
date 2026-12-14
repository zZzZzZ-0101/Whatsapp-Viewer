/* ============================================================
   NUMBERS — "WHAT YOU SAY MOST" UI (backed by MemCore, 45-mem-core.js).

   All tokenisation, variant merging, phrase discovery, the count order
   (one list, both languages; the 中文 / English pills only filter it,
   2026-12-14), expression counting, and instant ✕ hide propagation live in MemCore
   (45-mem-core.js). This file provides the compatibility wrappers
   (wordStats, wordStatsReady) and renders the Numbers card
   with compact bilingual filter pills, ≠ split-spelling affordance, and
   transparent salience tooltips.
   ============================================================ */

const _WS_EMOJI_TEST = /[\p{Extended_Pictographic}\p{Regional_Indicator}\u20E3]/u;
const _WS_ISEMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}|\u20E3/u;
function _wsEmojiShow(k) {
  if (k.indexOf('\u20E3') > 0) return k.replace('\u20E3', '\uFE0F\u20E3');
  return [...k].length === 1 && !/\p{Emoji_Presentation}/u.test(k) ? k + '\uFE0F' : k;
}

function wordStatsReady() {
  const gen = dataGen();
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  if (!mc) return null;
  const lang = _mem.stLang || 'all';
  if (_mem.ws && _mem.wsGen === gen && _mem.wsLang === lang) return _mem.ws;
  _mem.ws = mc.toWordStats(lang);
  _mem.wsGen = gen;
  _mem.wsLang = lang;
  return _mem.ws;
}

function wordStats() {
  const ready = wordStatsReady();
  if (ready) return Promise.resolve(ready);
  const gen = dataGen();
  if (_mem.wsJob && _mem.wsJobGen === gen) return _mem.wsJob;
  _mem.wsJobGen = gen; _mem.wsPct = 0;
  _mem.wsJob = memCore().then(mc => {
    if (_mem.wsJobGen === gen) _mem.wsJob = null;
    return mc && gen === dataGen() ? wordStatsReady() : null;
  }).catch(e => {
    console.error('[numbers] word statistics failed', e);
    if (_mem.wsJobGen === gen) _mem.wsJob = null;
    return null;
  });
  return _mem.wsJob;
}

/* ---- The card on the Numbers page -------------------------------------- */
const _WS_TABS = ['words', 'phrases', 'sent', 'emoji', 'expr'];
function _wsList(list, opts = {}) {
  if (!list.length) return '';
  const max = list[0][1] || 1;
  const anyApart = list.some(x => x[2] && x[2].apart);         // then every line keeps the ≠ place, so the bars line up
  return `<ol class="st-rank${opts.cls ? ' ' + opts.cls : ''}">` + list.map(([w, n, x]) => {
    const pct = Math.max(4, Math.round(n / max * 100));
    const show = truncateText(w, 40) + (x && x.fam ? ' …' : '');
    const vars = x && x.vars ? `<span class="st-vars">${x.vars.map(v => _ME(truncateText(v[0], 24))).join(' · ')}</span>` : '';
    const open = x && x.apart && _mem.stApart === x.key;
    const baseTip = t(x && x.vars ? 'st.say.searchAll' : 'mem.words.searchIt');
    const tip = x && x.why ? `${x.why} · ${baseTip}` : baseTip;
    let h = `<li${x && (x.fam || open) ? ' class="st-more"' : ''}><button type="button" class="mem-phrase" data-mem-search="${_ME(x ? x.q : w)}" title="${_ME(tip)}">${_ME(show)}${vars}</button>` +
      `<span class="st-bar" aria-hidden="true"><i style="width:${pct}%"></i></span><span class="st-n">${n.toLocaleString()}</span>`;
    if (x && x.apart) h += `<button type="button" class="mem-x st-apart-btn" data-ws-apart-open="${_ME(x.key)}" aria-expanded="${open ? 'true' : 'false'}" title="${_ME(t('st.say.apartQ'))}" aria-label="${_ME(t('st.say.apartQ'))}">≠</button>`;
    else if (anyApart) h += '<span class="st-apart-btn" aria-hidden="true"></span>';
    if (opts.hide !== false) h += memHideBtn('data-mem-hide-word', x ? x.hide : w, 'mem.words.hide');
    if (x && x.fam) h += '<div class="st-fam mem-chips">' + x.fam.map(([tail, fn, q]) => `<button type="button" class="mem-chip" data-mem-search="${_ME(q)}">${_ME(truncateText(tail, 24))} <span class="mem-dim">${fn.toLocaleString()}</span></button>`).join('') + '</div>';
    if (open) h += `<div class="st-apart mem-chips"><span class="mem-dim">${_ME(t('st.say.apartLead'))}</span>` + x.apart.map(([s, a]) => `<button type="button" class="mem-chip" data-ws-apart="${_ME(a)}">${_ME(truncateText(s, 24))}</button>`).join('') + '</div>';
    return h + '</li>';
  }).join('') + '</ol>';
}
function _wsBody(b, tab) {
  const none = `<p class="mem-dim">${_ME(t('st.say.none'))}</p>`;
  if (tab === 'words') return _wsList(b.words.slice(0, 15)) || none;
  if (tab === 'phrases') return _wsList(b.phrases) || none;
  if (tab === 'sent') return _wsList(b.sent) || none;
  if (tab === 'emoji') {
    if (!b.emoji.length) return none;
    return '<div class="st-emoji">' + b.emoji.map(([e, n]) => `<button type="button" class="st-e" data-mem-search="${_ME(e)}" title="${_ME(t('analytics.wordTitle', { n: n.toLocaleString() }))}"><span class="st-e-g">${_ME(e)}</span><span class="mem-dim">${n.toLocaleString()}</span></button>`).join('') + '</div>' +
      (b.combos.length ? `<h4 class="st-sub">${_ME(t('st.say.combos'))}</h4>` + _wsList(b.combos, { cls: 'st-rank-emoji', hide: false }) : '');
  }
  let h = '';
  if (b.laughs.n) h += `<h4 class="st-sub">${_ME(t('st.say.laughs', { n: b.laughs.n.toLocaleString() }))}</h4>` + _wsList(b.laughs.top, { hide: false });
  if (b.cries.n) h += `<h4 class="st-sub">${_ME(t('st.say.cries', { n: b.cries.n.toLocaleString() }))}</h4>` + _wsList(b.cries.top, { hide: false });
  if (b.smash.n) h += `<h4 class="st-sub">${_ME(t('st.say.smash', { n: b.smash.n.toLocaleString() }))}</h4>` + _wsList(b.smash.top, { hide: false });
  if (b.repeats.length) h += `<h4 class="st-sub">${_ME(t('st.say.repeats'))}</h4>` + _wsList(b.repeats);
  if (b.stretched.length) h += `<h4 class="st-sub">${_ME(t('st.say.stretched'))}</h4>` + _wsList(b.stretched);
  if (b.particles.length) h += `<h4 class="st-sub">${_ME(t('st.say.particles'))}</h4>` + _wsList(b.particles);
  return h || none;
}
function statsSayInner() {
  const r = wordStatsReady();
  if (!r) return `<p class="mem-dim" id="st-say-pct" role="status">${_ME(t('st.say.reading', { pct: _mem.wsPct || 0 }))}</p>`;
  const tab = _WS_TABS.includes(_mem.stTab) ? _mem.stTab : 'words';
  const who = _mem.stWho >= 0 && _mem.stWho < r.by.length ? _mem.stWho : -1;
  const labels = { words: 'st.say.words', phrases: 'st.say.phrases', sent: 'st.say.sent', emoji: 'st.say.emoji', expr: 'st.say.expr' };
  let h = `<div class="mem-tabs st-tabs" role="tablist" aria-label="${_ME(t('st.say.title'))}">` + _WS_TABS.map(k =>
    `<button type="button" role="tab" class="mem-tab${k === tab ? ' on' : ''}" aria-selected="${k === tab}" data-st-tab="${k}">${_ME(t(labels[k]))}</button>`).join('') + '</div>';
  const showLang = r.isBilingual && (tab === 'words' || tab === 'phrases');
  if (r.by.length || showLang) {
    h += '<div class="mem-filter-row">';
    if (r.by.length) h += '<div class="mem-chips st-who">' + [-1, ...r.by.map((_, g) => g)].map(g =>
      `<button type="button" class="mem-chip${g === who ? ' on' : ''}" aria-pressed="${g === who}" data-st-who="${g}">${_ME(g < 0 ? t('mem.words.tabAll') : _stName(r.by[g].name))}</button>`).join('') + '</div>';
    if (showLang) {
      const curL = _mem.stLang || 'all';
      h += '<div class="mem-lang-pills" role="group">' +
        [['all', 'mem.lang.all'], ['zh', 'mem.lang.zh'], ['en', 'mem.lang.en']]
          .map(([k, lk]) => `<button type="button" class="mem-lang-pill" aria-pressed="${curL === k}" data-st-lang="${k}">${_ME(t(lk))}</button>`)
          .join('') + '</div>';
    }
    h += '</div>';
  }
  return h + `<div class="st-say-body" role="tabpanel">${_wsBody(who < 0 ? r.all : r.by[who].b, tab)}</div>`;
}
/* The card; starts the reading when it is not done yet, and fills itself in
   when it is (if the Numbers page is still the one open). */
function statsSay() {
  if (!wordStatsReady()) wordStats().then(r => {
    const el = document.getElementById('st-say');
    if (el) el.innerHTML = r ? statsSayInner() : `<p class="mem-dim">${_ME(t('st.say.none'))}</p>`;   // a failed reading says so
    // The word cloud lower on the page: the engine's words, or (if the
    // reading failed) the plain count.
    const cloud = document.getElementById('an-cloud');
    if (cloud && !cloud.firstChild) cloud.innerHTML = anWordCloud(r ? r.all.words.slice(0, 80) : computeTopWords(80));
  });
  return `<h3 class="mem-h3">${_ME(t('st.say.title'))}</h3><p class="mem-lead">${_ME(t('st.say.lead'))}</p><div class="an-card st-say" id="st-say">${statsSayInner()}</div>`;
}
$('an-body').addEventListener('click', e => {
  const el = e.target.closest('[data-st-tab],[data-st-who],[data-st-lang],[data-ws-apart-open],[data-ws-apart]');
  if (!el) return;
  const box = document.getElementById('st-say');
  // "Not the same word": these spellings are counted on their own from now on
  // (a correction, with Undo; My corrections lists it). The chat is read again.
  if (el.dataset.wsApart !== undefined) {
    const parts = el.dataset.wsApart.split('|').filter(Boolean);
    _mem.stApart = null;
    changeCorrections(c => { if (!c.apart) c.apart = Object.create(null); for (const p of parts) c.apart[p] = Date.now(); }, t('st.say.apartSaved', { w: parts.join(', ') }));
    return;
  }
  if (el.dataset.wsApartOpen !== undefined) _mem.stApart = _mem.stApart === el.dataset.wsApartOpen ? null : el.dataset.wsApartOpen;
  if (el.dataset.stTab) _mem.stTab = el.dataset.stTab;
  if (el.dataset.stWho !== undefined) _mem.stWho = parseInt(el.dataset.stWho, 10);
  if (el.dataset.stLang !== undefined) _mem.stLang = el.dataset.stLang;
  if (!box) return;
  box.innerHTML = statsSayInner();
  if (el.dataset.stTab || el.dataset.stWho !== undefined || el.dataset.stLang !== undefined) {
    const panel = box.querySelector('.st-say-body');
    if (panel && typeof motionEnter === 'function') motionEnter(panel, 0);
  }
  const sel = el.dataset.stTab ? `[data-st-tab="${el.dataset.stTab}"]` : el.dataset.stWho !== undefined ? `[data-st-who="${el.dataset.stWho}"]` : el.dataset.stLang !== undefined ? `[data-st-lang="${el.dataset.stLang}"]` : `[data-ws-apart-open="${CSS.escape(el.dataset.wsApartOpen)}"]`;
  const again = box.querySelector(sel);
  if (again) again.focus();
});
