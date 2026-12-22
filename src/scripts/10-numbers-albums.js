/* ============================================================
   ANALYTICS — compute and render statistics about the chat
   ============================================================ */

// Emoji regex covering most Unicode emoji ranges (incl. surrogate pairs)
const EMOJI_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;

/* Memories (formerly "Chat analytics"): opens on the page the reader was
   last on in this chat, at the same scroll position. */
function openAnalytics(page) {
  if (!state.messages.length) return;
  // Hide the back pill if it was up — clicking it brings us here, so by the
  // time we're rendering Memories again the affordance is redundant.
  hideChatBackPill();
  if (page) _mem.page = page;
  statsPrefill();                           // Numbers' per-message counts, in idle time while Memories is read (39)
  $('an-body').innerHTML = '<div class="an-loading">' + escapeHtml(t('analytics.computing')) + '</div>';
  $('analytics').classList.add('open');
  holdFocusIn($('analytics'));            // keyboard stays in Memories (audit UI-03)
  // Defer to next frame so the overlay paints first
  requestAnimationFrame(() => {
    setTimeout(() => {
      if (!$('analytics').classList.contains('open')) return;
      $('mem-sub').textContent = memSubtitle();
      renderMemNav();
      renderMemPage();
      if (typeof memAnimatePage === 'function') memAnimatePage($('an-body'));
      $('an-body').scrollTop = _mem.scroll[_mem.page] || 0;
    }, 30);
  });
}
function closeAnalytics() {
  if ($('analytics').classList.contains('open')) _mem.scroll[_mem.page] = $('an-body').scrollTop;
  if (typeof yrClose === 'function') yrClose(true);    // Year in review: reopened on "Back to Memories" when left for the chat
  releaseFocusFrom($('analytics'));
  $('analytics').classList.remove('open');
  if (_memIO) _memIO.disconnect();
}
/* Re-render the open page after a correction, keeping the scroll. */
function refreshAnalyticsBody() {
  const body = $('an-body'), panel = $('analytics');
  const y1 = body.scrollTop, y2 = panel.scrollTop;
  $('mem-sub').textContent = memSubtitle();
  renderMemNav();
  renderMemPage();
  body.scrollTop = y1; panel.scrollTop = y2;
}

/* ============================================================
   BUNDLE GALLERY — opened when the user clicks an album bubble
   ============================================================ */
function openBundleGallery(bundle) {
  const body = $('bg-body');
  body.innerHTML = '';
  const first = state.messages[bundle.firstIdx];
  $('bg-title').textContent = t('album.title') + ' · ' + (getResolvedDisplayName(first.sender) || first.sender || '');
  $('bg-meta').textContent = t('album.photos', { n: bundle.count }) + ' · ' + formatDate(first.date);
  const grid = document.createElement('div');
  grid.className = 'bg-grid';
  const shown = bundle.members || [];
  for (let n = 0; n < shown.length; n++) {
    const i = shown[n];
    const m = state.messages[i];
    if (!m || !m.attachment) continue;
    const tile = document.createElement('div');
    tile.className = 'bg-tile';
    tile.title = t('album.openFull');
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.alt = '';
    if (hasMedia(m.attachment)) {
      getPreviewUrl(m.attachment).then(u => { if (u) img.src = u; else tile.classList.add('bg-tile-missing'); });
    } else { tile.classList.add('bg-tile-missing'); img.alt = '?'; }
    tile.appendChild(img);
    // Number badge in the corner
    const num = document.createElement('div');
    num.className = 'bg-tile-num';
    num.textContent = `${n + 1} / ${bundle.count}`;
    tile.appendChild(num);
    tile.addEventListener('click', () => {
      // Hide the album view; closeLightbox will reopen this exact bundle
      // via returnTo='album' + the captured bundle reference.
      closeBundleGallery();
      openLightboxFor(m.attachment, { returnTo: 'album', returnBundle: bundle });
    });
    grid.appendChild(tile);
  }
  body.appendChild(grid);
  $('bundle-gallery').classList.add('open');
  holdFocusIn($('bundle-gallery'));       // audit UI-03
}
function closeBundleGallery() { releaseFocusFrom($('bundle-gallery')); $('bundle-gallery').classList.remove('open'); }
$('bg-close').addEventListener('click', closeBundleGallery);

/* CJK-aware word count for Numbers analytics.
   Latin/space-delimited text uses fast whitespace splitting; messages with
   Han characters use Intl.Segmenter('zh', { granularity: 'word' }) (reusing
   _memSegmenter() from 11-memories.js), falling back to Han-char + Latin-word
   counting when Segmenter is absent. O(|text|). */
function _countWords(text) {
  const s = String(text || '').trim();
  if (!s) return 0;
  if (typeof _MEM_HAN !== 'undefined' && _MEM_HAN.test(s)) {
    const seg = typeof _memSegmenter === 'function' ? _memSegmenter() : null;
    if (seg) {
      let n = 0;
      for (const g of seg.segment(s)) if (g.isWordLike) n++;
      return n;
    }
    const han = (s.match(/[\u3400-\u9FFF\uF900-\uFAFF]/g) || []).length;
    const rest = s.replace(/[\u3400-\u9FFF\uF900-\uFAFF]+/g, ' ').trim();
    return han + (rest ? rest.split(/\s+/).filter(Boolean).length : 0);
  }
  return s.split(/\s+/).filter(Boolean).length;
}

function renderAnalytics() {
  // Messages people said — system lines, calls, notices and pins excluded
  // (they used to inflate the total and skew the averages/percentages).
  // Periods the user chose to hide (Phase 3) are left out of every card.
  const periods = hiddenPeriodsMs();
  let total = state.saidCount || 0;
  if (periods) {
    total = 0;
    for (const m of state.messages) if (!m.isSystem && !isEventKind(m) && !inHiddenPeriod(m, periods)) total++;
  }
  const senders = {};
  const dayCounts = {};
  const hourCounts = new Array(24).fill(0);
  const dowCounts = new Array(7).fill(0);
  const heatmapCounts = new Array(7).fill(0).map(() => new Array(24).fill(0));
  const monthCounts = {};
  const emojiCounts = new Map();
  const senderEmojiCounts = {};
  const msgTypes = { text: 0, media: 0, link: 0, deleted: 0 };
  // No mood scoring (Phase 4): a word list called "I miss you" negative.
  let totalLen = 0, mediaCount = 0;
  let totalWords = 0;
  let linksShared = 0;
  const urlRe = /(https?:\/\/[^\s]+)/g;

  /* ---- Fused-pass aggregators ----------------------------------------
     Previously three separate full-message scans (links dashboard, social
     dynamics, response times) each ran after this main loop. They've been
     folded in here — same per-message work, but one trip through the
     messages array instead of four. On a 123k-message chat that saves
     ~3 × (loop overhead + cache miss cost) ≈ several hundred ms on
     Analytics-open.

     Pass 5 (response times) was also algorithm-rewritten: the original
     used a nested back-walk for each message to find the previous
     cross-sender reply. The forward-walk below maintains a running
     `_prevMsgSender` / `_prevMsgTs` and detects the same edge condition
     at the moment the *next* msg arrives — equivalent result, no inner
     loop, guaranteed O(n). */
  // Pass 2: link domain dashboard. URLs extracted once per message via
  // `urlRe` (the same regex run is reused for msgTypes.link and the
  // domain extraction — was previously called .match() THREE times on
  // the same text per message).
  const domainMap = {};
  // Pass 4: social-dynamics windows (initiation gap = 24h, double-text
  // gap = 10m). Same constants the original computeSocialDynamics used.
  const GAP_INITIATIVE_MS = 24 * 3600 * 1000;
  const GAP_DOUBLE_MS = 10 * 60 * 1000;
  const socialStats = {};
  // Pass 5: response-time deltas, bucketed by sender of the reply.
  const RT_WINDOW_MS = 6 * 3600 * 1000;
  const responseDeltas = new Map();
  // Shared "last non-system message" state — drives both pass 4 and pass 5.
  let _prevMsgSender = null;
  let _prevMsgTs = 0;

  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (m.isSystem || isEventKind(m) || m.hiddenCopy) continue;   // calls, pins, notices: not "said"; a hidden copy: said once
    if (periods && inHiddenPeriod(m, periods)) continue;
    const sender = m.sender || '?';
    senders[sender] = (senders[sender] || 0) + 1;
    dayCounts[m.date] = (dayCounts[m.date] || 0) + 1;
    // Month key (e.g. 2026-05) from parsed timestamp
    const ts = parseDateMs(m.date);
    if (ts) {
      const d = new Date(ts);
      dowCounts[d.getDay()]++;
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
      monthCounts[key] = (monthCounts[key] || 0) + 1;
    }
    // Hour: parse hour from time string. Look for Chinese prefix.
    let hour = parseHour(m.time);
    if (hour !== null) {
      hourCounts[hour]++;
      if (ts) {
        heatmapCounts[new Date(ts).getDay()][hour]++;
      }
    }

    // ---- Fused passes 4 + 5: social dynamics + response times ----
    // Both gates: m must have a real sender. (The old standalone passes
    // bailed on senderless messages with `if (!m.sender) continue` —
    // here we just skip this block but keep the rest of the main pass.)
    if (m.sender) {
      const tNow = _msgTimestampMs(m);
      if (!socialStats[m.sender]) {
        socialStats[m.sender] = { initiations: 0, doubleTexts: 0, ghostMaxMs: 0 };
      }
      if (_prevMsgSender !== null) {
        const dt = tNow - _prevMsgTs;
        if (dt >= 0) {
          if (m.sender === _prevMsgSender) {
            // Same sender chain — possible double-text (only counts in
            // the band between "rapid reply" and "fresh conversation").
            if (dt > GAP_DOUBLE_MS && dt < GAP_INITIATIVE_MS) {
              socialStats[m.sender].doubleTexts++;
            }
          } else {
            // Cross-sender hop.
            if (dt > GAP_INITIATIVE_MS) socialStats[m.sender].initiations++;
            if (dt > socialStats[_prevMsgSender].ghostMaxMs) {
              socialStats[_prevMsgSender].ghostMaxMs = dt;
            }
            // Response-time pass: record dt as our reply latency,
            // provided we're inside the response window. Forward-walk
            // equivalent of the original back-walk: the previous
            // non-system message IS the most recent cross-sender msg
            // (any same-sender chain in between just keeps updating
            // _prevMsgSender to the same value, so when we get here
            // dt is measured from the most recent OTHER sender).
            if (dt <= RT_WINDOW_MS) {
              let bucket = responseDeltas.get(m.sender);
              if (!bucket) { bucket = []; responseDeltas.set(m.sender, bucket); }
              bucket.push(dt);
            }
          }
        }
      } else {
        // First non-system msg from this sender in the chat ≡ initiation.
        socialStats[m.sender].initiations++;
      }
      _prevMsgSender = m.sender;
      _prevMsgTs = tNow;
    }

    // Skip text/emoji/length analysis for deleted messages — their stored
    // text is the "X deleted this message" placeholder, not original content.
    if (m.isDeleted) {
      msgTypes.deleted++;
      continue;
    }
    const text = m.text || '';
    // Single .match(urlRe) call — reused for msgTypes.link classification,
    // linksShared counter, AND pass-2 domain extraction. Was previously
    // three separate matches against the same text.
    const links = (text.length ? text.match(urlRe) : null);

    if (m.attachment) {
      mediaCount++;
      msgTypes.media++;
    } else if (links) {
      msgTypes.link++;
    } else {
      msgTypes.text++;
    }

    if (text.length) {
      totalLen += text.length;

      totalWords += _countWords(text);

      if (links) {
        linksShared += links.length;
        // ---- Fused pass 2: domain extraction ----
        for (let url of links) {
          url = url.replace(/[.,;:!?)\]}>'"`]+$/, '');
          try {
            const u = new URL(url);
            const domain = u.hostname.replace(/^www\./, '');
            if (!domainMap[domain]) domainMap[domain] = new Set();
            domainMap[domain].add(url);
          } catch (_) { /* malformed URL → skip */ }
        }
      }

      // Emoji
      const emojis = text.match(EMOJI_RE);
      if (emojis) {
        if (!senderEmojiCounts[sender]) senderEmojiCounts[sender] = new Map();
        for (const e of emojis) {
          emojiCounts.set(e, (emojiCounts.get(e) || 0) + 1);
          senderEmojiCounts[sender].set(e, (senderEmojiCounts[sender].get(e) || 0) + 1);
        }
      }
    }
  }

  // ---- Post-process fused pass 5 ----
  // Match the shape the response-time card expects: sorted by median asc,
  // filtered to senders with ≥3 samples (so the median has any meaning).
  const responseStatsFused = [];
  for (const [sender, deltas] of responseDeltas) {
    if (deltas.length < 3) continue;
    deltas.sort((a, b) => a - b);
    const median = deltas[Math.floor(deltas.length / 2)];
    responseStatsFused.push({ sender, medianMs: median, sampleSize: deltas.length });
  }
  responseStatsFused.sort((a, b) => a.medianMs - b.medianMs);

  const avgLen = total > 0 ? (totalLen / Math.max(1, total - mediaCount)).toFixed(1) : 0;
  const avgWords = total > 0 ? (totalWords / Math.max(1, total - mediaCount)).toFixed(1) : 0;
  const totalDays = Object.keys(dayCounts).length;
  const msgPerDay = totalDays > 0 ? (total / totalDays).toFixed(1) : 0;

  // Longest streak
  let maxStreak = 0;
  let currentStreak = 0;
  let prevTime = 0;
  const sortedDays = Object.keys(dayCounts).map(d => parseDateMs(d)).filter(t => t > 0).sort((a,b) => a - b);
  for (let i = 0; i < sortedDays.length; i++) {
    const t = sortedDays[i];
    if (i === 0) {
      currentStreak = 1;
      maxStreak = 1;
    } else {
      const daysDiff = Math.round((t - prevTime) / 86400000);
      if (daysDiff === 1) {
        currentStreak++;
        if (currentStreak > maxStreak) maxStreak = currentStreak;
      } else if (daysDiff > 1) {
        currentStreak = 1;
      }
    }
    prevTime = t;
  }

  // Top senders → bar chart
  const senderList = Object.entries(senders).sort((a, b) => b[1] - a[1]);
  const maxSender = senderList[0] ? senderList[0][1] : 0;

  // Top days
  const dayList = Object.entries(dayCounts).sort((a, b) => b[1] - a[1]).slice(0, 8);
  const maxDay = dayList[0] ? dayList[0][1] : 0;

  // Months sorted chronologically
  const monthList = Object.entries(monthCounts).sort();
  const maxMonth = Math.max(0, ...monthList.map(x => x[1]));

  // Emojis
  const emojiList = [...emojiCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 24);

  // Hour: find max for scaling
  const maxHour = Math.max(...hourCounts);

  // The chat in numbers, friendly and clickable, above the detailed charts (39-stats-corner.js).
  let html = statsCorner({ hourCounts, dowCounts, responseStats: responseStatsFused, emojiList, senderEmojiCounts });
  // Distribution Bar
  const totalTypes = msgTypes.text + msgTypes.media + msgTypes.link + msgTypes.deleted;
  if (totalTypes > 0) {
    const pText = (msgTypes.text / totalTypes) * 100;
    const pMedia = (msgTypes.media / totalTypes) * 100;
    const pLink = (msgTypes.link / totalTypes) * 100;
    const pDel = (msgTypes.deleted / totalTypes) * 100;
    
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.msgTypes')) || 'Message Types'}</h4>`;
    html += `<div style="display:flex; height: 12px; border-radius: 6px; overflow: hidden; margin-bottom: 12px; box-shadow: inset 0 1px 2px rgba(0,0,0,0.1);">`;
    if (pText > 0) html += `<div style="width: ${pText}%; background: var(--accent); transition: width 0.3s;" title="${escapeHtml(t('analytics.msgText'))}: ${msgTypes.text.toLocaleString()}"></div>`;
    if (pMedia > 0) html += `<div style="width: ${pMedia}%; background: #3498db; transition: width 0.3s;" title="${escapeHtml(t('analytics.msgMedia'))}: ${msgTypes.media.toLocaleString()}"></div>`;
    if (pLink > 0) html += `<div style="width: ${pLink}%; background: #e67e22; transition: width 0.3s;" title="${escapeHtml(t('analytics.msgLinks'))}: ${msgTypes.link.toLocaleString()}"></div>`;
    if (pDel > 0) html += `<div style="width: ${pDel}%; background: #95a5a6; transition: width 0.3s;" title="${escapeHtml(t('analytics.msgDeleted'))}: ${msgTypes.deleted.toLocaleString()}"></div>`;
    html += `</div>`;
    
    html += `<div style="display:flex; justify-content: space-between; font-size: 11px; color: var(--text-dim); margin-bottom: 4px; padding: 0 4px;">
      ${pText>0? `<div><span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:var(--accent); margin-right:4px;"></span>${escapeHtml(t('an.labelPct', { label: t('analytics.msgText'), p: Math.round(pText) }))}</div>` : ''}
      ${pMedia>0? `<div><span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#3498db; margin-right:4px;"></span>${escapeHtml(t('an.labelPct', { label: t('analytics.msgMedia'), p: Math.round(pMedia) }))}</div>` : ''}
      ${pLink>0? `<div><span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#e67e22; margin-right:4px;"></span>${escapeHtml(t('an.labelPct', { label: t('analytics.msgLinks'), p: Math.round(pLink) }))}</div>` : ''}
      ${pDel>0? `<div><span style="display:inline-block; width:8px; height:8px; border-radius:50%; background:#95a5a6; margin-right:4px;"></span>${escapeHtml(t('an.labelPct', { label: t('analytics.msgDeleted'), p: Math.round(pDel) }))}</div>` : ''}
    </div></div>`;
  }

  // Top headline cards
  html += '<div class="an-cards">';
  html += `<div class="an-card"><div class="an-stat-num">${total.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.totalMessages'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${totalDays.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.daysWithRate', { rate: msgPerDay }))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${maxStreak.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.longestStreak'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${totalWords.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.totalWords'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${avgWords}</div><div class="an-stat-sub">${escapeHtml(t('analytics.avgWords'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${linksShared.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.linksShared'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${mediaCount.toLocaleString()}</div><div class="an-stat-sub">${escapeHtml(t('analytics.mediaItems'))}</div></div>`;
  html += `<div class="an-card"><div class="an-stat-num">${avgLen}</div><div class="an-stat-sub">${escapeHtml(t('analytics.avgChars'))}</div></div>`;
  html += '</div>';

  html += '<div class="an-charts-grid">';

  // Senders
  html += `<div class="an-card"><h4>${escapeHtml(t('analytics.byPerson'))}</h4>`;
  for (const [name, count] of senderList) {
    const pct = maxSender > 0 ? (count / maxSender * 100) : 0;
    const overall = total > 0 ? (count / total * 100).toFixed(1) : 0;
    const isMe = name === state.myName;
    html += `<div class="an-row"><div class="an-row-label">${escapeHtml(getResolvedDisplayName(name) || name)}</div><div class="an-row-bar"><div class="an-row-bar-fill ${isMe ? '' : 'them'}" style="width:${pct}%"></div></div><div class="an-row-value">${count.toLocaleString()} (${overall}%)</div></div>`;
  }
  html += '</div>';

  // Response-time analytics — uses the fused-pass result computed above.
  const responseStats = responseStatsFused;
  if (responseStats.length) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.responseTimes'))}</h4>`;
    html += `<div class="an-card-sub">${escapeHtml(t('analytics.responseTimesSub'))}</div>`;
    const maxMs = Math.max(...responseStats.map(r => r.medianMs));
    for (const r of responseStats) {
      const pct = maxMs > 0 ? (r.medianMs / maxMs * 100) : 0;
      const name = getResolvedDisplayName(r.sender) || r.sender;
      html += `<div class="an-row"><div class="an-row-label">${escapeHtml(name)}</div>` +
              `<div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div>` +
              `<div class="an-row-value">${humaniseDuration(r.medianMs)}</div></div>`;
    }
    html += '</div>';
  }

  // Social Dynamics
  if (state.senders.length > 1) {
    const dynamics = socialStats;     // computed above in the fused main pass
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.dynamics'))}</h4>`;
    
    const renderMetric = (key, labelKey, isTime) => {
      const list = Object.entries(dynamics).map(([s, d]) => ({ name: s, val: d[key] })).filter(x => x.val > 0).sort((a, b) => b.val - a.val);
      if (!list.length) return '';
      const maxVal = list[0].val;
      let res = `<div class="an-subhead">${escapeHtml(t(labelKey))}</div>`;
      for (const item of list) {
        const pct = maxVal > 0 ? (item.val / maxVal * 100) : 0;
        const dispVal = isTime ? humaniseDuration(item.val) : item.val.toLocaleString();
        const name = getResolvedDisplayName(item.name) || item.name;
        res += `<div class="an-row"><div class="an-row-label">${escapeHtml(name)}</div><div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div><div class="an-row-value">${escapeHtml(dispVal)}</div></div>`;
      }
      return res;
    };

    html += renderMetric('initiations', 'analytics.initiations', false);
    html += renderMetric('doubleTexts', 'analytics.doubleTexts', false);
    html += renderMetric('ghostMaxMs', 'analytics.longestDelay', true);
    
    html += '</div>';
  }

  // Links Dashboard — domainMap was populated during the fused main pass.
  const sortedDomains = Object.entries(domainMap).map(([d, urls]) => ({ domain: d, count: urls.size, urls: Array.from(urls) })).sort((a,b) => b.count - a.count);
  
  if (sortedDomains.length > 0) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.linksDashboard'))}</h4>`;
    html += `<div class="an-card-sub">${escapeHtml(t('analytics.linksTopDomains'))}</div>`;
    const maxDomains = 10;
    for (let i=0; i<Math.min(sortedDomains.length, maxDomains); i++) {
      const item = sortedDomains[i];
      const pct = (item.count / sortedDomains[0].count) * 100;
      html += `<div class="an-row"><div class="an-row-label">${escapeHtml(item.domain)}</div><div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div><div class="an-row-value">${item.count}</div></div>`;
      const sampleLinks = item.urls.slice(0, 3);
      html += `<div class="an-sample-links">`;
      for (const link of sampleLinks) {
        html += `<a href="${escapeHtml(link)}" target="_blank" class="an-sample-link">${escapeHtml(link)}</a>`;
      }
      if (item.urls.length > 3) html += `<div class="an-more-links">${escapeHtml(t('analytics.moreLinks', { n: (item.urls.length - 3).toLocaleString() }))}</div>`;
      html += `</div>`;
    }
    html += '</div>';
  }

  // Emoji Profiling
  if (state.senders.length > 1) {
    let hasEmojis = false;
    let emojiHtml = `<div class="an-card"><h4>${escapeHtml(t('analytics.emojiProfiling')) || 'Emoji Profiling'}</h4>`;
    emojiHtml += `<div class="an-card-sub">${escapeHtml(t('analytics.emojiSignature')) || 'Top signature emojis per person'}</div>`;
    
    const sendersList = Object.keys(senderEmojiCounts).sort((a,b) => senders[b] - senders[a]);
    for (const s of sendersList) {
      const topEmojis = [...senderEmojiCounts[s].entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
      if (topEmojis.length === 0) continue;
      hasEmojis = true;
      emojiHtml += `<div class="an-row"><div class="an-row-label">${escapeHtml(getResolvedDisplayName(s) || s)}</div>`;
      emojiHtml += `<div class="an-row-value" style="font-size: 16px; flex: 1; text-align: right;">`;
      for (const [em, count] of topEmojis) {
        emojiHtml += `<span title="${count.toLocaleString()} uses" style="margin-left: 6px;">${em}</span>`;
      }
      emojiHtml += `</div></div>`;
    }
    emojiHtml += `</div>`;
    if (hasEmojis) html += emojiHtml;
  }

  // Hour-of-day
  html += `<div class="an-card"><h4>${escapeHtml(t('analytics.hourOfDay'))}</h4><div class="hour-grid" style="margin-bottom:24px">`;
  for (let h = 0; h < 24; h++) {
    const pct = maxHour > 0 ? (hourCounts[h] / maxHour * 100) : 0;
    html += `<div class="hour-bar" style="height:${Math.max(pct, 1)}%" data-h="${h % 6 === 0 ? h : ''}" title="${h}:00 — ${hourCounts[h]} msgs"></div>`;
  }
  html += '</div></div>';

  // Day of Week Distribution
  const dowNames = [
    t('analytics.dowSun'), t('analytics.dowMon'), t('analytics.dowTue'),
    t('analytics.dowWed'), t('analytics.dowThu'), t('analytics.dowFri'), t('analytics.dowSat')
  ];
  const maxDow = Math.max(...dowCounts);
  if (maxDow > 0) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.dayOfWeek'))}</h4>`;
    // We can start Monday (1) or Sunday (0), standard is Sunday = 0
    for (let i = 0; i < 7; i++) {
      const count = dowCounts[i];
      const pct = maxDow > 0 ? (count / maxDow * 100) : 0;
      html += `<div class="an-row"><div class="an-row-label">${escapeHtml(dowNames[i])}</div><div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div><div class="an-row-value">${count.toLocaleString()}</div></div>`;
    }
    html += '</div>';
  }

  // Top days
  if (dayList.length) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.busiestDays'))}</h4>`;
    for (const [d, c] of dayList) {
      const pct = maxDay > 0 ? (c / maxDay * 100) : 0;
      html += `<div class="an-row"><div class="an-row-label" style="min-width:90px">${escapeHtml(formatDate(d))}</div><div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div><div class="an-row-value">${c.toLocaleString()}</div></div>`;
    }
    html += '</div>';
  }

  // Top emojis
  if (emojiList.length) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.mostEmojis'))}</h4><div class="an-emoji-grid">`;
    for (const [e, c] of emojiList) {
      html += `<div class="an-emoji"><span>${e}</span><span class="an-emoji-count">${c.toLocaleString()}</span></div>`;
    }
    html += '</div></div>';
  }

  html += '</div>';

  // Activity over time (months) — full-width card
  if (monthList.length > 1) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.activity'))}</h4>`;
    for (const [k, c] of monthList) {
      const pct = maxMonth > 0 ? (c / maxMonth * 100) : 0;
      html += `<div class="an-row"><div class="an-row-label">${escapeHtml(k)}</div><div class="an-row-bar"><div class="an-row-bar-fill" style="width:${pct}%"></div></div><div class="an-row-value">${c.toLocaleString()}</div></div>`;
    }
    html += '</div>';
  }

  // Heatmap — full-width card
  let maxHeat = 0;
  for (let d = 0; d < 7; d++) {
    for (let h = 0; h < 24; h++) {
      if (heatmapCounts[d][h] > maxHeat) maxHeat = heatmapCounts[d][h];
    }
  }

  if (maxHeat > 0) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.heatmap'))}</h4>`;
    html += `<div class="an-heatmap-container">`;
    // Header for hours
    html += `<div class="an-heatmap-row"><div class="an-heatmap-label"></div>`;
    for(let h=0; h<24; h++) html += `<div class="an-heatmap-header">${h%6===0?h:''}</div>`;
    html += `</div>`;
    
    for (let d = 0; d < 7; d++) {
      html += `<div class="an-heatmap-row">`;
      let dowShort = dowNames[d];
      if (dowShort.length > 3 && !dowShort.includes('周')) dowShort = dowShort.substring(0,3);
      html += `<div class="an-heatmap-label">${escapeHtml(dowShort)}</div>`;
      for (let h = 0; h < 24; h++) {
        const count = heatmapCounts[d][h];
        const intensity = maxHeat > 0 ? count / maxHeat : 0;
        let bgStyle = '';
        if (intensity > 0) {
           bgStyle = `background-color: var(--accent); opacity: ${Math.max(0.15, intensity)};`;
        }
        html += `<div class="an-heatmap-cell" title="${dowNames[d]} ${h}:00 - ${count} msgs" style="${bgStyle}"></div>`;
      }
      html += `</div>`;
    }
    html += `</div></div>`;
  }

  // Response-time analytics moved up

  // ----- Reply network (group chats only, ≥3 senders) -----
  // Visualises who replies to whom. A "reply" here is a non-system message
  // whose nearest preceding message in the last 10 minutes was from someone
  // else — credit that someone with the outgoing edge.
  if (isGroupChat()) {
    const replyMatrix = computeReplyNetwork();
    if (replyMatrix && replyMatrix.totalEdges > 0) {
      html += `<div class="an-card"><h4>${escapeHtml(t('analytics.replyNetwork'))}</h4>`;
      html += renderReplyNetworkSVG(replyMatrix);
      html += `<div style="font-size:11px;color:var(--text-faint);margin-top:8px;font-style:italic">${escapeHtml(t('analytics.replyNetworkSub'))}</div>`;
      html += '</div>';
    }
  }

  // ----- Word cloud / top words -----
  // The word engine's words (41-word-stats.js), the same as "What you say
  // most" above: filled in when its background reading is done (statsSay),
  // so the two never disagree and the page doesn't count words twice.
  const wsr = typeof wordStatsReady === 'function' ? wordStatsReady() : null;
  html += `<div id="an-cloud">${wsr ? anWordCloud(wsr.all.words.slice(0, 80)) : ''}</div>`;

  // Calendar → the Days page; Rewind → the Today page (Phase 4).
  return html;
}
/* The word cloud: each word sized by frequency, coloured deterministically
   by hash → palette. '' when there are no words. */
function anWordCloud(topWords) {
  let html = '';
  if (topWords.length) {
    html += `<div class="an-card"><h4>${escapeHtml(t('analytics.topWords'))}</h4>`;
    html += `<div class="word-cloud">`;
    const maxFreq = topWords[0][1];
    for (const [w, f] of topWords) {
      const ratio = f / maxFreq;
      const size = (12 + ratio * 22).toFixed(1);     // 12..34 px
      const c = getSenderColors(w);                  // deterministic from word
      const opacity = (0.55 + ratio * 0.45).toFixed(2);
      const hoverCSS = `onmouseover="this.style.transform='scale(1.1)'" onmouseout="this.style.transform='scale(1)'"`;
      html += `<span class="wc-word" style="font-size:${size}px;color:${c.label};opacity:${opacity};cursor:pointer;display:inline-block;transition:transform 0.15s" title="${escapeHtml(t('analytics.wordTitle', { n: f.toLocaleString() }))}" ${hoverCSS} onclick="closeAnalytics(); const s = document.getElementById('search-input'); s.value=this.innerText; s.focus(); doSearch(this.innerText)">${escapeHtml(w)}</span>`;
    }
    html += `</div>`;
    html += `<div class="corr-hint wc-hint">${escapeHtml(t('corr.wordHint'))}</div>`;
    html += '</div>';
  }
  return html;
}

/* Top-N words across the chat: MemCore's list when it is ready; before it
   (and if its Worker failed) a plain count by the same rules (2026-12-14).
   Returns [[word, count], …] in count order. */
/* Compact multilingual stopword list: the stop words of the burst labels'
   fallback (memLabelBursts, 11-memories.js). The most-said lists use
   MemCore's visible grammar list (wordGrammarSet) instead. */
const WORD_STOP = new Set([
  // English
  'the','a','an','and','or','but','if','of','at','by','for','with','to','in','on','is','are','was','were','be','been','being','do','does','did','have','has','had','i','you','he','she','it','we','they','me','him','her','us','them','my','your','his','its','our','their','this','that','these','those','what','which','who','whom','where','when','why','how','all','any','both','each','few','more','most','other','some','such','no','nor','not','only','own','same','so','than','too','very','can','will','just','dont','don','should','now','am','ok','okay','yes','no','yeah','yep','nope','hi','hey','hello','bye','lol','haha','hahaha','lmao','omg','wtf','idk','tho','tbh','imo','rn','smh','also','then','as','from','up','down','out','off','about','into','over','after','before','again','really','very','well','one','two','three','four','five','six','seven','eight','nine','ten','say','said','says','get','got','getting','go','goes','went','going','come','came','coming','see','saw','seeing','know','knows','knew','think','thought','want','wanted','take','took','make','made','use','used','find','found','give','gave','tell','told','need','needed','let','lets','still','even','way','thing','things',
  // Chinese function words (one- and two-char)
  '的','了','是','在','我','你','他','她','它','们','和','或','但','如果','也','就','都','一','不','没','有','要','到','上','下','里','中','这','那','什么','怎么','为什么','谁','哪','吗','呢','吧','啊','哦','呀','嗯','哈','哈哈','好的','可以','可','能','会','已','还','又','再','只','很','非常','一些','一个','这个','那个','以','给','对','向','从','把','被','让','使','所以','因为','虽然','但是','如何','怎样','大家','你们','我们','他们','她们','咱们','自己','别','请','谢谢','不客气','早','晚','今天','明天','昨天',
]);
function computeTopWords(n, who) {
  // Unified MemCore engine (45-mem-core.js) once it has read the chat.
  const mc = typeof memCoreReady === 'function' ? memCoreReady() : null;
  if (mc) {
    if (who === undefined) {
      return mc.words({ lang: _mem.stLang || 'all', k: n }).map(w => [w.head, w.count]);
    }
    const gi = mc.shownNames ? mc.shownNames.indexOf(who) : -1;
    if (gi >= 0) return mc.words({ person: gi, lang: _mem.stLang || 'all', k: n }).map(w => [w.head, w.count]);
  }
  const ws = who === undefined && typeof wordStatsReady === 'function' ? wordStatsReady() : null;
  if (ws) return ws.all.words.slice(0, n);
  // The plain count follows the engine's rules: messages that say each word
  // (a word said five times in one message counts once), strictly by count,
  // Chinese and English in one list; grammar words, laughs, numbers and
  // single letters left out; Chinese words of two or more characters cut by
  // the browser's Intl.Segmenter (overlapping pairs only where it is
  // missing — those pairs are pieces of words, 性价 / 价比). O(text).
  // MemCore's visible grammar list (WORD_GRAMMAR_SRC, 45-mem-core.js).
  const STOP = new Set([...wordGrammarSet('en'), ...wordGrammarSet('zh')]);
  const freq = new Map();
  const LATIN_RE = /[a-z][a-z0-9'\u2019]{1,24}/g;
  const CJK_RE = /[\u3400-\u9FFF\uF900-\uFAFF]{2,}/g;
  const LAUGH = typeof _MC_LAUGH_RE !== 'undefined' ? _MC_LAUGH_RE : /^(?:ha){2,}h?$/;
  const HAN_LAUGH = /[哈呵嘻嘿]{2,}|嘎{2,}|笑死|笑哭/g;
  const seg = typeof _memSegmenter === 'function' ? _memSegmenter() : null;
  const hidden = hiddenWords(), periods = hiddenPeriodsMs();   // the user's choices
  if (hidden) for (const w of hidden) STOP.add(w);
  const seen = new Set();
  const add = w => { if (!seen.has(w)) { seen.add(w); freq.set(w, (freq.get(w) || 0) + 1); } };
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (m.isSystem || m.isDeleted || isEventKind(m) || !m.text || m.hiddenCopy) continue;
    if (who !== undefined && m.sender !== who) continue;     // one person's words (the stats corner)
    if (periods && inHiddenPeriod(m, periods)) continue;
    seen.clear();
    let low = m.text.toLowerCase();
    if (low.indexOf('http') >= 0 || low.indexOf('www.') >= 0) low = low.replace(/https?:\/\/\S+|www\.\S+/g, ' ');
    LATIN_RE.lastIndex = 0;
    let lm;
    while ((lm = LATIN_RE.exec(low)) !== null) {
      let w = lm[0].replace(/\u2019/g, "'").replace(/'+$/, '');
      if (w.endsWith("'s") && !STOP.has(w)) w = w.slice(0, -2);           // mom's → mom
      if (w.length < 2 || STOP.has(w) || LAUGH.test(w)) continue;
      add(w);
    }
    const han = low.replace(HAN_LAUGH, ' ');
    CJK_RE.lastIndex = 0;
    let cm;
    while ((cm = CJK_RE.exec(han)) !== null) {
      const run = cm[0];
      if (seg) {
        for (const g of seg.segment(run)) if (g.isWordLike && g.segment.length >= 2 && !STOP.has(g.segment)) add(g.segment);
        continue;
      }
      for (let k = 0; k + 1 < run.length; k++) {
        const bg = run.substr(k, 2);
        if (!STOP.has(bg)) add(bg);
      }
    }
  }
  const arr = [];
  for (const [w, c] of freq) if (c >= 3) arr.push([w, c]);
  arr.sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
  return arr.slice(0, n);
}

/* Convert a date+time pair from a chat message into an absolute ms timestamp.
   Falls back to a heuristic when the time format is unusual (uses hours and
   minutes only — coarse enough for response-time analytics). */
function _msgTimestampMs(m) {
  if (!m) return 0;
  if (m._tsCache !== undefined) return m._tsCache;
  // Reuse parseDateMs for the date portion (already defined elsewhere).
  let base = 0;
  try { base = parseDateMs(m.date) || 0; } catch { base = 0; }
  let h = 0, mi = 0, s = 0;
  if (m.time) {
    const tm = String(m.time).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?/i);
    if (tm) {
      h = parseInt(tm[1], 10) || 0;
      mi = parseInt(tm[2], 10) || 0;
      s = parseInt(tm[3] || '0', 10) || 0;
      const ap = (tm[4] || '').toLowerCase();
      if (ap === 'p' && h < 12) h += 12;
      else if (ap === 'a' && h === 12) h = 0;
    }
  }
  m._tsCache = base + (h * 3600 + mi * 60 + s) * 1000;
  return m._tsCache;
}

/* computeSocialDynamics and computeResponseTimes used to live here as
   standalone full-message-scan helpers called by renderAnalytics. Their
   per-message work is now fused into the main aggregation pass inside
   renderAnalytics itself (search for "Fused-pass aggregators") — saving
   two extra passes over the messages array. Pass 5 in particular was
   also algorithm-rewritten from O(n × inner-back-walk) to a single
   forward walk maintaining the previous non-system message. */

/* Format a duration in ms as a short human string: "12s", "4m", "2h 15m",
   "1d 3h". Used by the response-time card. */
/* In the reader's language (2026-12-16: 中文 read "1h 59m" beside "6 小时"):
   English keeps its short "2h 5m"; Chinese says 2 小时 5 分钟. */
function humaniseDuration(ms) {
  if (!ms || ms < 0) return '—';
  const sec = Math.floor(ms / 1000);
  if (sec < 60) return t('dur.s', { n: sec });
  const min = Math.floor(sec / 60);
  if (min < 60) return t('dur.m', { n: min });
  const hr = Math.floor(min / 60);
  const remMin = min % 60;
  if (hr < 24) return remMin ? t('dur.hm', { h: hr, m: remMin }) : t('dur.h', { h: hr });
  const d = Math.floor(hr / 24);
  const remHr = hr % 24;
  return remHr ? t('dur.dh', { d, h: remHr }) : t('dur.d', { d });
}

/* Build a reply matrix for group chats. Each entry counts how often
   `from` replied to `to` (i.e. `from`'s message followed `to`'s within
   the response window). Returns { senders, matrix, outgoing, totalEdges }
   where matrix[i][j] = count of edges from senders[i] → senders[j]. */
function computeReplyNetwork() {
  const WINDOW_MS = 10 * 60 * 1000;
  // Use top-N senders by message count to keep the chart readable.
  const counts = getSenderCounts();
  const topSenders = (state.senders || [])
    .slice()
    .sort((a, b) => (counts.get(b) || 0) - (counts.get(a) || 0))
    .slice(0, 8);                                // top 8 keeps the SVG legible
  if (topSenders.length < 2) return null;
  const idxOf = new Map();
  topSenders.forEach((s, i) => idxOf.set(s, i));
  const N = topSenders.length;
  const matrix = Array.from({ length: N }, () => new Array(N).fill(0));
  const outgoing = new Array(N).fill(0);
  let totalEdges = 0;
  let lastIdx = -1;
  const periods = hiddenPeriodsMs();
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (!m || m.isSystem || isEventKind(m) || !m.sender) continue;
    if (periods && inHiddenPeriod(m, periods)) continue;
    const myI = idxOf.get(m.sender);
    if (myI === undefined) { lastIdx = i; continue; }
    if (lastIdx >= 0) {
      const prev = state.messages[lastIdx];
      const theirI = idxOf.get(prev.sender);
      if (theirI !== undefined && theirI !== myI) {
        const dt = _msgTimestampMs(m) - _msgTimestampMs(prev);
        if (dt >= 0 && dt <= WINDOW_MS) {
          matrix[myI][theirI]++;
          outgoing[myI]++;
          totalEdges++;
        }
      }
    }
    lastIdx = i;
  }
  return { senders: topSenders, matrix, outgoing, totalEdges };
}

/* Render a reply network as inline SVG. Layout: senders arranged in a
   circle. Edges drawn as quadratic curves with thickness proportional
   to the reply count. Self-loops are skipped. */
function renderReplyNetworkSVG(data) {
  const { senders, matrix } = data;
  const N = senders.length;
  const W = 480, H = 360;
  const cx = W / 2, cy = H / 2;
  const R = Math.min(W, H) / 2 - 60;
  const nodes = senders.map((s, i) => {
    const a = (i / N) * Math.PI * 2 - Math.PI / 2;
    return { sender: s, x: cx + Math.cos(a) * R, y: cy + Math.sin(a) * R };
  });
  // Find max edge weight for thickness scaling.
  let maxEdge = 0;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) if (matrix[i][j] > maxEdge) maxEdge = matrix[i][j];
  const edges = [];
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      if (i === j) continue;
      const w = matrix[i][j];
      if (w < 2) continue;                       // skip noise
      const thickness = 0.6 + (w / maxEdge) * 4.5;
      const opacity = 0.25 + (w / maxEdge) * 0.65;
      const a = nodes[i], b = nodes[j];
      // Quadratic curve bowed toward the center for readability.
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      const towardCenter = 0.45;
      const ctrlX = mx + (cx - mx) * towardCenter;
      const ctrlY = my + (cy - my) * towardCenter;
      const fromName = getResolvedDisplayName(senders[i]) || senders[i];
      const toName = getResolvedDisplayName(senders[j]) || senders[j];
      edges.push(`<path d="M ${a.x.toFixed(1)} ${a.y.toFixed(1)} Q ${ctrlX.toFixed(1)} ${ctrlY.toFixed(1)} ${b.x.toFixed(1)} ${b.y.toFixed(1)}" ` +
                 `fill="none" stroke="var(--sh-bg, var(--accent))" stroke-opacity="${opacity.toFixed(2)}" ` +
                 `stroke-width="${thickness.toFixed(1)}" stroke-linecap="round">` +
                 `<title>${escapeHtml(fromName + ' → ' + toName + ': ' + w + ' replies')}</title></path>`);
    }
  }
  // Render nodes: a coloured circle + initial letter + name underneath.
  const nodeMarkup = nodes.map((n, i) => {
    const c = getSenderColors(n.sender);
    const name = getResolvedDisplayName(n.sender) || n.sender;
    const initial = initialOf(name);
    const labelDx = (n.x - cx) * 0.18;
    const labelDy = (n.y - cy) * 0.18;
    return `<g class="rn-node">` +
           `<circle cx="${n.x.toFixed(1)}" cy="${n.y.toFixed(1)}" r="20" fill="${c.bg}" stroke="${c.bg2}" stroke-width="2"/>` +
           `<text x="${n.x.toFixed(1)}" y="${(n.y + 5).toFixed(1)}" text-anchor="middle" fill="#fff" font-size="14" font-weight="700">${escapeHtml(initial)}</text>` +
           `<text x="${(n.x + labelDx).toFixed(1)}" y="${(n.y + labelDy + 38).toFixed(1)}" text-anchor="middle" fill="var(--text-dim)" font-size="11" font-weight="600">${escapeHtml(name.length > 14 ? graphemeCut(name, 13) + '…' : name)}</text>` +
           `</g>`;
  }).join('');
  return `<svg class="reply-network" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:${W}px;display:block;margin:6px auto 0" aria-label="${escapeHtml(t('aria.replyNetwork'))}">${edges.join('')}${nodeMarkup}</svg>`;
}

/* Pick `n` distinct, non-system, non-deleted, non-empty messages at random. */
function pickRewindMessages(n) {
  // Cache: re-opening the Analytics panel should show the SAME set of
  // memories you closed last time — until the user explicitly hits the
  // Shuffle button, which clears the cache to force a fresh pick.
  //
  // Validation: if the chat was reloaded between opens (different file,
  // different message array), the cached `msg` references would be stale.
  // We compare msg-by-reference to state.messages[idx] as a cheap sanity
  // check — if any pointer drifted, treat the cache as invalid and re-pick.
  const periods = hiddenPeriodsMs();
  let keep = [];
  if (state.rewindCache && state.rewindCache.length > 0
      && state.rewindCache.length <= n
      && state.rewindCache.every(p => state.messages[p.idx] === p.msg)) {
    // A memory the user just hid (or a corrected message that is no longer
    // something someone said) is replaced; the others stay where they were.
    keep = state.rewindCache.filter(p => !p.msg.isSystem && !p.msg.hiddenCopy && !isEventKind(p.msg) && !isRewindHidden(p.idx) && !(periods && inHiddenPeriod(p.msg, periods)));
    if (keep.length === state.rewindCache.length) return state.rewindCache;
  }
  const kept = new Set(keep.map(p => p.idx));
  const hid = hiddenRewindFps();
  const pool = [];
  for (let i = 0; i < state.messages.length; i++) {
    const m = state.messages[i];
    if (m.isSystem || m.isDeleted || m.hiddenCopy || isEventKind(m)) continue;
    if (kept.has(i) || (hid.size && hid.has(state.fps[i])) || (periods && inHiddenPeriod(m, periods))) continue;   // the user's choice
    if (!m.text && !m.attachment) continue;
    pool.push(i);
  }
  if (pool.length === 0 && !keep.length) { state.rewindCache = []; return []; }
  const target = Math.min(n - keep.length, pool.length);
  // Fisher-Yates partial shuffle for the first `target` slots.
  for (let k = 0; k < target; k++) {
    const j = k + Math.floor(Math.random() * (pool.length - k));
    [pool[k], pool[j]] = [pool[j], pool[k]];
  }
  const picks = keep.concat(pool.slice(0, target).map(idx => ({ msg: state.messages[idx], idx })));
  state.rewindCache = picks;
  return picks;
}

/* Build the inner HTML for the Rewind card body. Called once on initial
   analytics render and again on every Shuffle click. */
function buildRewindBodyHTML() {
  const picks = pickRewindMessages(6);
  if (!picks.length) {
    return `<div class="an-rewind-empty">${escapeHtml(t('analytics.rewindEmpty'))}</div>`;
  }
  // Helper: short preview text for a context message (before / after the pick)
  const contextSnippet = (m) => {
    if (!m) return null;
    if (m.isSystem || m.isDeleted || isEventKind(m)) return null;
    // A photo, sticker, video or voice message is named as the "where am I"
    // strip names it (📷 Photo, ✨ Sticker, 🎤 Voice message…), not "[Media]".
    let txt = m.attachment ? positionPreview(m) : (m.text || '').trim();
    if (!txt) return null;
    txt = truncateText(txt, 60);
    const who = getResolvedDisplayName(m.sender) || m.sender || '?';
    return { who, txt };
  };
  let html = `<div class="an-rewind-grid">`;
  for (const { msg, idx } of picks) {
    const isMe = msg.sender === state.myName;
    const senderName = getResolvedDisplayName(msg.sender) || msg.sender || '?';
    const avatarSrc = getResolvedAvatar(msg.sender);
    const initial = initialOf(senderName);
    const avatarHTML = avatarSrc
      ? `<img src="${safeImageSrc(avatarSrc)}" alt="" />`
      : escapeHtml(initial);
    const rawText = memOwnText(msg);            // a caption that only repeats the file name is not shown
    // Cap text length per card so one giant message doesn't dominate the grid.
    const text = truncateText(rawText, 280);
    const dateLabel = escapeHtml(formatDate(msg.date));
    const timeLabel = escapeHtml(formatTime(msg.time));
    const senderLabel = escapeHtml(senderName);

    // Find a previous and next non-system, non-empty neighbour for context.
    let prevCtx = null;
    for (let j = idx - 1; j >= Math.max(0, idx - 8); j--) {
      prevCtx = contextSnippet(state.messages[j]);
      if (prevCtx) break;
    }
    let nextCtx = null;
    for (let j = idx + 1; j < Math.min(state.messages.length, idx + 8); j++) {
      nextCtx = contextSnippet(state.messages[j]);
      if (nextCtx) break;
    }

    html += `<div class="an-rewind-card" data-rewind-idx="${idx}">`;
    html += `<button class="an-rewind-hide" type="button" title="${escapeHtml(t('corr.rewindHide'))}" aria-label="${escapeHtml(t('corr.rewindHide'))}">${icon('close')}</button>`;
    html += memKeepBtn(idx);
    html += `<div class="an-rewind-time">${dateLabel} · ${timeLabel}</div>`;
    html += `<div class="an-rewind-row ${isMe ? 'me' : 'them'}">`;
    html += `<div class="an-rewind-avatar">${avatarHTML}</div>`;
    html += `<div class="an-rewind-bubble">`;
    html += `<div class="an-rewind-sender">${senderLabel}</div>`;
    // The photo, sticker, video or voice message itself (2026-11-29), not "[Media]".
    const preview = msg.attachment ? memMediaPreview(msg, 'an-rewind-img') : '';
    if (preview) {
      html += `<div class="an-rewind-pv">${preview}</div>`;
    } else if (msg.attachment && !text) {
      html += `<div class="an-rewind-media">${icon('attach')} ${escapeHtml(t('analytics.rewindMediaOnly'))}</div>`;
    } else if (msg.attachment) {
      html += `<div class="an-rewind-media">${icon('attach')}</div>`;
    }
    if (text) {
      html += `<div class="an-rewind-text">${escapeHtml(text)}</div>`;
    }
    html += `</div></div>`;
    // Context block: previous and next message preview
    if (prevCtx || nextCtx) {
      html += `<div class="an-rewind-context">`;
      if (prevCtx) {
        html += `<div class="an-rewind-context-line">↑ <span class="ctx-sender">${escapeHtml(prevCtx.who)}:</span>${escapeHtml(prevCtx.txt)}</div>`;
      }
      if (nextCtx) {
        html += `<div class="an-rewind-context-line">↓ <span class="ctx-sender">${escapeHtml(nextCtx.who)}:</span>${escapeHtml(nextCtx.txt)}</div>`;
      }
      html += `</div>`;
    }
    html += `</div>`;
  }
  html += `</div>`;
  return html;
}

/* Wire the Shuffle button + per-card click. Called after the analytics HTML
   is injected (and re-called from setupRewindHandlers itself after a reroll
   because innerHTML replaces the cards). */
function setupRewindHandlers() {
  const shuffleBtn = document.getElementById('an-rewind-shuffle');
  if (shuffleBtn && !shuffleBtn._wired) {
    shuffleBtn._wired = true;
    shuffleBtn.addEventListener('click', () => {
      const body = document.getElementById('an-rewind-body');
      if (body) {
        // Clear the cache so pickRewindMessages does a fresh draw. The
        // cache exists to keep re-opens stable; Shuffle is the ONLY way
        // for the user to get a different set, per the product spec.
        state.rewindCache = null;
        body.innerHTML = buildRewindBodyHTML();
        wireRewindCardClicks();
        if (typeof memHydrate === 'function') memHydrate();   // the new set's pictures and videos
      }
    });
  }
  wireRewindCardClicks();
}
function wireRewindCardClicks() {
  document.querySelectorAll('.an-rewind-card[data-rewind-idx]').forEach(card => {
    if (card._wired) return;
    card._wired = true;
    const hide = card.querySelector('.an-rewind-hide');
    if (hide) hide.addEventListener('click', e => {
      e.stopPropagation();
      setRewindHidden(parseInt(card.dataset.rewindIdx, 10), true);
    });
    card.addEventListener('click', e => {
      if (e.target.closest('.mem-keep')) return;      // ♡ is handled by the Memories page
      if (e.target.closest('video, audio, .mem-play, [data-mem-photo]')) return;   // a preview's own controls (Memories opens the photo, plays ▶)
      const idx = parseInt(card.dataset.rewindIdx, 10);
      if (!Number.isFinite(idx)) return;
      // The "← Back to Memories" pill reopens this page — and, because the
      // rewind cache survives across opens, the SAME memory set.
      memGoTo(idx);
    });
  });
}

