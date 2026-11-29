/* ============================================================
   Phase 1 regression scenarios (real Chromium), run by smoke.mjs.
   One scenario per fixed issue, each written to FAIL on the
   pre-Phase-1 file and pass after the fix:

     R-L04a  fonts: no web fonts; System/Serif setting; Outfit/Inter/Roboto migrate
     R-L04b  analytics export = print keepsake (window.print + print stylesheet)
     R-L06   a second chat loaded without reload does not duplicate listeners
     R-L07   response-time card uses humanised durations ("2h 5m", not "125m 3s")
     R-L09   in Chinese, formerly hard-coded messages are Chinese (the static
             check enforces the rest: no English literal in alert/confirm/
             loading/error/title/aria-label without a translation key)
     R-L10   activity logs removed; a stored log is deleted once
     R-L11   a crafted backup cannot run script or make requests
     R-L12   importing a backup updates the real theme tiles
   ============================================================ */
import { openViewer, loadFixture, dropFolder, dropFiles, waitForChat, settle, fromMenu, BROWSER_NAME } from './harness.mjs';

const LOG_KEY = 'wa-viewer-activity-logs';
const SETTINGS_KEY = 'wa-viewer-settings-v1';

async function listenerCounts(page) {
  if (BROWSER_NAME !== 'chromium') {
    return page.evaluate(() => ({ wiredOnce: !!wireChatChromeOnce.done }));
  }
  const cdp = await page.context().newCDPSession(page);
  const targets = {
    document: 'document',
    search: 'document.getElementById("search-input")',
    datePicker: 'document.getElementById("date-picker")',
    softRefresh: 'document.getElementById("soft-refresh-btn")',
    spList: 'document.getElementById("sp-list")',
  };
  const out = {};
  for (const [k, expr] of Object.entries(targets)) {
    const { result } = await cdp.send('Runtime.evaluate', { expression: expr });
    if (!result.objectId) { out[k] = null; continue; }
    const { listeners } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId });
    out[k] = listeners.length;
  }
  await cdp.detach();
  return out;
}

/* Run one scenario; an exception (e.g. a timeout on the unfixed file) is a
   failed check, not a crashed suite. */
async function block(check, fn) {
  try { await fn(); }
  catch (e) { check('scenario ran without exception', false, String(e && e.message || e).split('\n')[0]); }
}

export async function regressionScenarios({ check }) {
  // ---- R-L06 -----------------------------------------------------------------
  await block(check, async () => {
    console.log('\nR-L06 second chat without reload');
    const { browser, page } = await openViewer();
    await loadFixture(page, 'tests/out/fx-ios');
    const first = await listenerCounts(page);
    await dropFolder(page, 'tests/out/fx-zh');
    await dropFolder(page, 'tests/out/fx-ios');
    const third = await listenerCounts(page);
    check('R-L06 listener counts unchanged after two more chats', JSON.stringify(first) === JSON.stringify(third),
      `first=${JSON.stringify(first)} third=${JSON.stringify(third)}`);
    await page.evaluate(() => {
      window.__searches = 0;
      const orig = doSearch;
      doSearch = function () { window.__searches++; return orig.apply(this, arguments); };
    });
    await page.fill('#search-input', 'needle3');
    await page.waitForTimeout(600);
    const n = await page.evaluate(() => window.__searches);
    check('R-L06 one input event runs one search', n === 1, `doSearch calls=${n}`);
    await browser.close();
  });

  // ---- R-L09 -----------------------------------------------------------------
  await block(check, async () => {
    console.log('\nR-L09 Chinese UI');
    const { browser, page } = await openViewer();
    const dialogs = [];
    page.on('dialog', d => { dialogs.push(d.message()); d.accept(); });
    await page.evaluate(() => { if (CURRENT_LANG !== 'zh') toggleLanguage(); });
    // A drop with no chat text → the error explains itself in Chinese.
    await dropFiles(page, [{ name: 'photo.jpg', data: Buffer.from('not a chat') }]);
    const err = await page.waitForSelector('.load-error', { timeout: 10000 }).then(h => h.textContent());
    check('R-L09 load error is Chinese', /[\u4e00-\u9fff]/.test(err) && !/No chat/.test(err), err);
    await page.reload();
    await loadFixture(page, 'tests/out/fx-ios');
    await page.click('#gallery-btn');
    await page.waitForSelector('#gal-body .gal-item');
    const count = await page.textContent('#gal-count');
    check('R-L09 gallery count is Chinese', /项/.test(count) && !/items?/.test(count), count);
    await page.keyboard.press('Escape');
    // Backup import with a wrong file → Chinese alert.
    await fromMenu(page, 'settings-btn');
    await page.setInputFiles('#data-import-file', { name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"type":"something-else"}') });
    await page.waitForTimeout(500);
    const said = await page.evaluate(() => $('corr-toast').classList.contains('open') ? $('corr-toast').textContent : '');
    check('R-L09 the "not a backup" notice is Chinese', dialogs.length === 0 && /[\u4e00-\u9fff]/.test(said), JSON.stringify({ dialogs, said }));
    await browser.close();
  });

  // ---- R-L07 -----------------------------------------------------------------
  await block(check, async () => {
    console.log('\nR-L07 response-time format');
    const { browser, page } = await openViewer();
    // Every reply comes 2 h 5 min 3 s after the other person's message, so
    // the median is 7,503,000 ms: the old formatter printed "125m 3s".
    const lines = [];
    const t0 = new Date(2025, 0, 6, 0, 0, 0).getTime();
    for (let i = 0; i < 12; i++) {
      const d = new Date(t0 + i * 7503000);
      const h = d.getHours(), h12 = ((h + 11) % 12) + 1;
      const stamp = `[${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()}, ${h12}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}]`;
      lines.push(`${stamp} ${i % 2 ? 'Mei Ling' : 'Alex Tan'}: message ${i}`);
    }
    await dropFiles(page, [{ name: '_chat.txt', data: Buffer.from(lines.join('\n') + '\n') }]);
    await waitForChat(page, { timeout: 30000 });
    await page.evaluate(() => openAnalytics('numbers'));
    await page.waitForSelector('.an-row-value', { timeout: 60000 });
    const vals = await page.evaluate(() => {
      const card = [...document.querySelectorAll('#an-body .an-card')].find(c => c.querySelector('h4') && c.querySelector('h4').textContent === t('analytics.responseTimes'));
      return card ? [...card.querySelectorAll('.an-row-value')].map(e => e.textContent.trim()) : null;
    });
    const ok = vals && vals.length === 2 && vals.every(v => v === '2h 5m');
    check('R-L07 response times read like "2h 5m"', ok, JSON.stringify(vals));
    await browser.close();
  });

  // ---- R-L04a fonts ----------------------------------------------------------
  await block(check, async () => {
    console.log('\nR-L04a fonts');
    const { browser, page } = await openViewer();
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify({ fontFamily: 'Outfit', theme: 'bright' })), SETTINGS_KEY);
    await page.reload();
    const r = await page.evaluate(() => ({
      setting: settings.fontFamily,
      options: [...document.querySelectorAll('#set-font-family option')].map(o => o.value),
      font: getComputedStyle(document.body).fontFamily,
      webFonts: [...document.querySelectorAll('link[href]')].map(l => l.href).filter(h => /^https?:/.test(h)),
    }));
    check('R-L04a stored "Outfit" migrates to System', r.setting === 'system', r.setting);
    check('R-L04a Font Family offers System and Serif only', JSON.stringify(r.options) === '["system","serif"]', JSON.stringify(r.options));
    check('R-L04a body uses the system stack with CJK fallbacks', /system-ui/.test(r.font) && /PingFang SC/.test(r.font) && !/Outfit|Inter\b/.test(r.font), r.font);
    check('R-L04a no stylesheet links to the web', r.webFonts.length === 0, r.webFonts.join(', '));
    await fromMenu(page, 'settings-btn');
    await page.waitForSelector('#settings-modal.open');
    await page.selectOption('#set-font-family', 'serif');
    const serif = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
    check('R-L04a Serif applies a serif stack with CJK serif', /Georgia/.test(serif) && /Songti SC/.test(serif), serif);
    await browser.close();
  });

  // ---- R-L04b analytics keepsake ---------------------------------------------
  await block(check, async () => {
    console.log('\nR-L04b analytics → Save as PDF');
    const { browser, page } = await openViewer();
    await loadFixture(page, 'tests/out/fx-ios');
    await page.click('#analytics-btn');
    await page.waitForSelector('.an-card', { timeout: 60000 });
    await page.evaluate(() => { window.__printed = 0; window.print = () => { window.__printed++; }; });
    await page.click('#an-export-btn');
    await page.waitForTimeout(300);
    check('R-L04b export opens the print dialog', (await page.evaluate(() => window.__printed)) === 1);
    await page.emulateMedia({ media: 'print' });
    const p = await page.evaluate(() => {
      const an = document.getElementById('analytics');
      const visibleOutside = [...document.body.children].filter(el => el !== an && el.tagName !== 'SCRIPT' && el.tagName !== 'STYLE' && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0).map(el => el.id || el.className || el.tagName);
      const header = document.querySelector('#analytics .an-print-header');
      return {
        visibleOutside,
        analyticsShown: getComputedStyle(an).display !== 'none',
        bodyOverflow: getComputedStyle(document.getElementById('an-body')).overflowY,
        header: header && getComputedStyle(header).display !== 'none' ? header.textContent.trim() : '',
      };
    });
    check('R-L04b print shows only the analytics', p.analyticsShown && p.visibleOutside.length === 0, JSON.stringify(p.visibleOutside));
    check('R-L04b printed analytics are not clipped to the screen', p.bodyOverflow === 'visible', p.bodyOverflow);
    check('R-L04b print header names the chat', /Mei Ling|Alex Tan/.test(p.header), p.header);
    await browser.close();
  });

  // ---- R-L10 activity logs ---------------------------------------------------
  await block(check, async () => {
    console.log('\nR-L10 activity logs removed');
    const { browser, page } = await openViewer();
    await page.evaluate(k => localStorage.setItem(k, JSON.stringify([{ id: 1, start: 1, end: 2, chatLoaded: 'x', features: {} }])), LOG_KEY);
    await page.reload();
    await loadFixture(page, 'tests/out/fx-ios');
    await page.waitForTimeout(500);
    const r = await page.evaluate(k => ({
      stored: localStorage.getItem(k),
      ui: ['logs-btn', 'logs-modal', 'set-open-logs'].filter(id => document.getElementById(id)),
      fns: ['initSession', 'logActivity', 'saveSession'].filter(n => typeof window[n] === 'function'),
    }), LOG_KEY);
    check('R-L10 old activity log deleted and nothing new recorded', r.stored === null, String(r.stored).slice(0, 80));
    check('R-L10 no log UI or logging code remains', r.ui.length === 0 && r.fns.length === 0, JSON.stringify(r));
    await browser.close();
  });

  // ---- R-L11 + R-L12 crafted backups ----------------------------------------
  // Two imports, so each sink is exercised on its own: an invalid setting
  // must not be able to abort the import before the chat profiles land.
  await block(check, async () => {
    console.log('\nR-L11 / R-L12 importing crafted backups');
    const { browser, page, net } = await openViewer();
    page.on('dialog', d => d.accept());
    await loadFixture(page, 'tests/out/fx-ios');
    const base = await page.evaluate(async () => ({ chatId: state.chatId, contact: state.theirName, me: state.myName, meta: await dbGet(state.chatId) }));
    const evil = 'https://evil.example/';
    const importJson = async (obj) => {
      await page.setInputFiles('#data-import-file', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(obj)) });
      await page.waitForTimeout(800);
    };
    const GOOD = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const evilName = '<img src=x onerror="window.__pwned=\'name\'">';
    const chat = {
      ...(base.meta || {}),
      chatId: base.chatId,
      displayNames: { [base.contact]: evilName },
      avatars: { [base.contact]: 'x" onerror="window.__pwned=\'avatar\'" data-x="', [base.me]: GOOD },
      customBg: `x'); background: url('${evil}bg`,
      groupPhoto: `${evil}group.png`,
    };
    await fromMenu(page, 'settings-btn');
    await page.waitForSelector('#settings-modal.open');
    await importJson({ type: 'whatsapp-viewer-backup', version: 1, chats: [chat] });
    await page.evaluate(() => closeSettings());
    // Re-open the chat and visit every place a name / avatar / background shows.
    await page.evaluate(() => refreshRecentChats());
    await dropFolder(page, 'tests/out/fx-ios');
    await page.waitForTimeout(400);
    const shown = await page.evaluate(() => ({
      headerName: document.getElementById('contact-name').textContent,
      headerImgs: document.querySelectorAll('#avatar img').length,
    }));
    await page.evaluate(() => openProfileModal());
    await page.waitForTimeout(400);
    const r = await page.evaluate(async (me) => {
      const meta = await dbGet(state.chatId);
      return {
        pwned: window.__pwned || null,
        storedAvatars: Object.keys(meta.avatars || {}),
        goodAvatarKept: !!(meta.avatars && meta.avatars[me]),
        customBg: meta.customBg || null, groupPhoto: meta.groupPhoto || null,
        bgVar: getComputedStyle(document.documentElement).getPropertyValue('--wp-custom-image'),
      };
    }, base.me);
    check('R-L11 no injected script ran (avatar, name)', r.pwned === null, String(r.pwned));
    check('R-L11 unsafe avatar/background/group photo dropped, good avatar kept', r.storedAvatars.length === 1 && r.goodAvatarKept && !r.customBg && !r.groupPhoto && !/evil/.test(r.bgVar), JSON.stringify(r));
    // Names/avatars are memoised per sender; the reloaded chat must show the
    // imported name (as text) — not the one cached before the import.
    check('R-L11 imported name shown as plain text, not a stale cached name', shown.headerName === evilName && shown.headerImgs === 0, JSON.stringify(shown));
    await page.evaluate(() => closeProfileModal());
    // The race behind a 1-in-2 failure of the checks above: the photo-copies
    // scan read the record, a backup was saved, and the scan wrote back what
    // it had read. Started in the same moment here, so it is not luck.
    const race = await page.evaluate(async () => {
      const id = state.chatId, before = await dbGet(id);
      const backup = { ...before, displayNames: { raced: 'from the backup' } };
      await Promise.all([dbUpdate(id, r => { r.copyScan = { at: 1, n: 0 }; }), dbPut(backup)]);
      const afterImport = await dbGet(id);
      await Promise.all([dbUpdate(id, r => { r.a = 1; }), dbUpdate(id, r => { r.b = 1; })]);
      const both = await dbGet(id);
      await dbPut(before);
      return { backupKept: afterImport.displayNames.raced === 'from the backup', both: both.a === 1 && both.b === 1 };
    });
    check('R-L11 a backup saved while the copies scan writes is not undone; two updates at once are both kept', race.backupKept && race.both, JSON.stringify(race));

    // Settings-only backup: CSS / class injection attempts.
    await fromMenu(page, 'settings-btn');
    await page.waitForSelector('#settings-modal.open');
    await importJson({
      type: 'whatsapp-viewer-backup', version: 1, chats: [],
      settings: {
        theme: 'dark', accent: 'teal', fontFamily: `x'; } body { background: url(${evil}font) } a {`,
        bubbleWidth: `1% } body { background: url(${evil}bw) } .x {`, globalBg: `x') url('${evil}global`, density: 'normal" onload="x',
      },
    });
    const tiles = await page.evaluate(() => ({
      theme: [...document.querySelectorAll('#wp-grid .theme-tile.active')].map(t => t.dataset.theme),
      accent: [...document.querySelectorAll('#accent-grid .accent-tile.active')].map(t => t.dataset.accent),
    }));
    check('R-L12 import marks the imported theme + accent tiles', JSON.stringify(tiles) === '{"theme":["dark"],"accent":["teal"]}', JSON.stringify(tiles));
    await page.waitForTimeout(400);
    const st = await page.evaluate(() => {
      const css = getComputedStyle(document.documentElement);
      return {
        settings: { fontFamily: settings.fontFamily, bubbleWidth: settings.bubbleWidth, globalBg: settings.globalBg, density: settings.density },
        css: css.getPropertyValue('--wp-custom-image') + css.getPropertyValue('--app-font') + ((document.getElementById('dynamic-style') || {}).textContent || ''),
      };
    });
    check('R-L11 unsafe settings replaced by defaults', !/evil/.test(JSON.stringify(st.settings)) && !/evil/.test(st.css), JSON.stringify(st.settings));
    check('R-L11 no request to the attacker host', !net.some(u => u.startsWith(evil)), net.join(', '));
    await browser.close();
  });

  // ---- R-L48 importing a backup while that same chat is open ---------------
  // The open chat kept its old copy in memory: the import didn't show, and
  // the next save (a bookmark) wrote the old copy back over the import.
  await block(check, async () => {
    console.log('\nR-L48 import a backup while the chat is open');
    const { browser, page } = await openViewer();
    page.on('dialog', d => d.accept());
    await loadFixture(page, 'tests/out/fx-ios');
    await page.waitForTimeout(400);
    // The reader is somewhere in the middle of the chat.
    const where = await page.evaluate(async () => {
      const i = Math.floor(state.messages.length / 2);
      await navigateTo(i);
      return { i, fp: state.fps[i] };
    });
    await page.waitForTimeout(300);
    const base = await page.evaluate(async () => ({ chatId: state.chatId, contact: state.theirName, meta: await dbGet(state.chatId) }));
    const chat = { ...base.meta, displayNames: { [base.contact]: 'Imported Name' } };
    await fromMenu(page, 'settings-btn');
    await page.waitForSelector('#settings-modal.open');
    await page.setInputFiles('#data-import-file', { name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ type: 'whatsapp-viewer-backup', version: 1, chats: [chat] })) });
    await page.waitForTimeout(1500);
    await page.evaluate(() => { if ($('settings-modal').classList.contains('open')) closeSettings(); });
    await page.waitForTimeout(800);
    const shown = await page.evaluate(() => ({ header: $('contact-name').textContent, mem: getResolvedDisplayName(state.theirName) }));
    check('R-L48 the open chat shows the imported names right away', shown.header === 'Imported Name' && shown.mem === 'Imported Name', JSON.stringify(shown));
    const back = await page.evaluate(w => { const top = topVisibleIdx(); return { top, near: top >= 0 && Math.abs(top - w.i) <= 30 }; }, where);
    check('R-L48 …and the reader is still where they were reading', back.near, JSON.stringify({ was: where.i, now: back.top }));
    // A save in the open chat must not write the old copy back.
    await page.evaluate(async () => { const i = state.messages.findIndex(m => m.sender && !m.isSystem && m.text); await toggleBookmark(i); });
    await page.waitForTimeout(400);
    const stored = await page.evaluate(async c => ((await dbGet(c)) || {}).displayNames || {}, base.chatId);
    check('R-L48 a bookmark made afterwards keeps the imported names in storage', stored[base.contact] === 'Imported Name', JSON.stringify(stored));
    await browser.close();
  });
}
