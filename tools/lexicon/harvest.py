#!/usr/bin/env python3
"""Harvest WhatsApp's own wording for export lines, in every language.

Input : the WhatsApp UI string snapshots collected by the whats_json project
        (iOS Localizable.strings as JSON, WhatsApp v22.24.81; Android
        strings.xml, v2.8.4278) — a local checkout of
        https://github.com/starkdmi/whats_json, folder
        tool/patterns_generator/data. Only WhatsApp's strings are read; no
        code from that (GPL-3.0) project is copied.
Output: wa-lexicon.json — per message kind either FULL templates
        ("{}" = placeholder) or, for long notices, ANCHORS (a distinctive
        literal fragment + whether it starts the line).

Usage : python3 -I harvest.py <whats_json>/tool/patterns_generator/data wa-lexicon.json
Then  : node embed.mjs   (writes the compressed copy into whatsapp_viewer.html)
"""
import html, json, os, re, sys

D, OUT = sys.argv[1], sys.argv[2]
IOS, AND = os.path.join(D, 'iOS Localizables'), os.path.join(D, 'Android Strings')
ios = {fn[:-8]: json.load(open(os.path.join(IOS, fn), encoding='utf-8'))
       for fn in sorted(os.listdir(IOS)) if fn.endswith('.strings')}

def load_xml(path):
    src = open(path, encoding='utf-8').read()
    return {k: html.unescape(v) for k, v in re.findall(r'<string name="([^"]+)"[^>]*>(.*?)</string>', src, re.S)}

andr = {}
for d in sorted(os.listdir(AND)):
    p = os.path.join(AND, d, 'strings.xml')
    if os.path.exists(p):
        andr[d.replace('values-', '').replace('values', 'en')] = load_xml(p)

# lexicon kind -> (regex on the iOS English value, regex on the Android
# English value). A kind may carry meta after ':' (e.g. call:missed:video),
# so every language inherits the meta of its English key.
# Chosen so that only lines that appear INSIDE a chat (and therefore in an
# export) are taken — not dialogs, settings or notifications.
SPEC = {
    'pending':                  (r'^‎?Waiting for this message\. This may take a while\.$',
                                 r'^Waiting for this message\. This may take a while\.$'),
    'business-notice':          (r'^‎?(This chat is with (a|an|the official) .*business account|This business (uses|used) a secure service from Meta|%@ (is now using|uses) a secure service from Meta|This business account has (now )?registered as a standard account|%@ is now registered as a business account).*$',
                                 r'^(This chat is with a (verified )?business account|This business account has (now )?registered as a standard account|The business account you.re chatting with is now unverified)'),
    'call:missed:voice':        (r'^‎?Missed voice call( at %@)?$', r'^Missed voice call( at %s)?$'),
    'call:missed:video':        (r'^‎?Missed video call( at %@)?$', r'^Missed video call( at %s)?$'),
    'call:missed:group-voice':  (r'^‎?Missed group voice call( at %@)?$', None),
    'call:missed:group-video':  (r'^‎?Missed group video call( at %@)?$', None),
    'call:started:group':       (r'^‎?(%@|You) started a call$', None),
    'security-notice':          (r'^‎?(Your security code with %@ changed|%@.s security code changed)',
                                 r"^.%s.s security code changed\. Tap for more info"),
    'encryption-notice':        (r'^‎?Messages (and calls are end-to-end encrypted|to this (chat|group|broadcast list)( and calls)? are now secured|you send to this (chat|group))',
                                 r'^Messages to this (chat|group|broadcast list)( and calls)? are (now )?secured with end-to-end encryption\. Tap for more info\.$'),
    'deleted:theirs':           (r'^‎?This message was deleted\.?$', r'^(This message was deleted|This message was deleted for everyone|Message deleted)\.?$'),
    'deleted:mine':             (r'^‎?You deleted this message\.?$', r'^You deleted this message\.?$'),
    'disappearing':             (r'^‎?((%(\d\$)?@|You) turned (on|off) disappearing messages|(%@|You) updated the message timer|The message timer was updated|(%(\d\$)?@|You) changed the message timer)',
                                 r'^(%(\d\$)?s|You) (turned (on|off) disappearing messages|updated the message timer)'),
    'omitted:image':            (r'^‎?(product )?image omitted$', None),
    'omitted:video':            (r'^‎?video omitted$', None),
    'omitted:audio':            (r'^‎?audio omitted$', None),
    'omitted:sticker':          (r'^‎?sticker omitted$', None),
    'omitted:gif':              (r'^‎?GIF omitted$', None),
    'omitted:contact':          (r'^‎?Contact card omitted$', None),
    'omitted:document':         (r'^‎?document omitted$', None),
    'omitted:media':            (None, r'^<Media omitted>$'),
    'location:live':            (None, r'^live location shared$'),
}
FULL_PREFIXES = ('pending', 'call:', 'deleted:', 'omitted:', 'location:')

def template(v):
    v = v.replace('‎', '').replace('‏', '').strip()
    v = re.sub(r'%(\d\$)?(@|s|d|u|ld|lu)', '{}', v)
    v = re.sub(r'<a href=[^>]*>|</a>', '', v).replace('\\"', '"').replace("\\'", "'")
    return v.strip('"').strip()

def anchor(t):
    for i, frag in enumerate(t.split('{}')):
        f = frag.strip(' “”"「」«»:：,.')
        if len(f) >= 6 or (len(f) >= 4 and re.search(r'[　-鿿가-힯]', f)):
            return f[:28], (i == 0 and not t.startswith('{}'))
    return None, False

found = {k: set() for k in SPEC}
locales = {k: set() for k in SPEC}
for kind, (ri, ra) in SPEC.items():
    if ri:
        keys = [k for k, v in ios['EN'].items() if re.search(ri, v)]
        for lang, tbl in ios.items():
            for k in keys:
                if k in tbl:
                    found[kind].add(template(tbl[k])); locales[kind].add('ios:' + lang)
    if ra:
        keys = ['email_live_location_message'] if kind == 'location:live' else \
               [k for k, v in andr['en'].items() if re.search(ra, v)]
        for lang, tbl in andr.items():
            for k in keys:
                if k in tbl:
                    found[kind].add(template(tbl[k])); locales[kind].add('android:' + lang)

# Wording seen in real exports that the harvested UI strings lack (only the
# line's wording is recorded, never anything else from the export).
SEEN_IN_EXPORTS = {
    'omitted:image': ['图像已忽略'],   # iOS, Simplified Chinese — 2026-10-14
}
for kind, temps in SEEN_IN_EXPORTS.items():
    found[kind].update(temps)

# Android writes an attachment as "<file name> (file attached)" in the
# phone's language (key email_file_attached; Persian and Tamil put the words
# elsewhere). The viewer uses these to recognise attachments whose names
# contain spaces or brackets.
attach = sorted({template(tbl['email_file_attached']) for tbl in andr.values() if 'email_file_attached' in tbl})

lex = {
    'attach': attach,
    'source': 'WhatsApp UI strings (iOS v22.24.81 Localizable.strings, Android v2.8.4278 strings.xml) '
              'as collected by github.com/starkdmi/whats_json; harvested by tools/lexicon/harvest.py',
    'locales': {k: len(v) for k, v in locales.items()},
    'full': {}, 'anchor': {},
}
for kind, temps in found.items():
    if kind.startswith(FULL_PREFIXES):
        lex['full'][kind] = sorted(t for t in temps if t)
    else:
        a = {}
        for t in temps:
            s, start = anchor(t)
            if s:
                a[s] = a.get(s, False) or start
        lex['anchor'][kind] = sorted([s, int(st)] for s, st in a.items())
json.dump(lex, open(OUT, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'), sort_keys=True)
print(json.dumps(lex['locales']), len(attach), 'attachment labels', os.path.getsize(OUT), 'bytes')
