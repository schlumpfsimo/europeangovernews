/**
 * European Governews: emails to the authors, from inside the contact sheet.
 *
 * Belongs in the contact sheet: Extensions > Apps Script. Reload the sheet, then menu Governews > Write an email.
 * The contact list is only read, never changed. Two tabs are added: "Emails" (saved texts) and "Sent" (who got what).
 * Every person gets an own email, so nobody sees the other addresses. Nothing is sent without a confirmation.
 *
 * @OnlyCurrentDoc
 */

var ACCOUNT = 'everythingnothingistitute@gmail.com';      // emails leave from this account only
var SENDER = 'European Governews';
var SITE = 'https://www.europeangovernews.org/';
var HEADER_IMAGE = SITE + 'brand/mail-header.png';
var ZONE = 'Europe/Zurich';
var DEADLINES = [['1/27', '2027-01-15'], ['2/27', '2027-03-19'], ['3/27', '2027-06-25'], ['4/27', '2027-09-24'], ['5/27', '2027-12-17']];
var FIELDS = ['Name', 'Subject', 'Title', 'Strip', 'Text', 'Button', 'Link', 'Signature'];
var SENT = ['Time', 'Email', 'Issue', 'To', 'Subject', 'Status'];
var SIGN = 'Co-Editors European Governews\nEverything and Nothing Istitute';

var STARTERS = [
  ["Call for contributions", "European Governews {issue}: contributions until {short deadline}", "We are burning to know", "Deadline: {deadline}", "Dear {first name}\n\nThe editorial board is burning to know how life is treating you, scattered across the continent. Rumours have reached us. We would prefer to hear it from you.\n\nContributions for European Governews {issue} are welcome until {deadline}:\n- your updates, personal and professional (the line between the two is yours to draw)\n- a few pictures, with captions\n- a recipe, a film, a book or a complaint\n\n[button]\n\nNo paper has lower standards to get published.\n\nWith much love\nThe editorial team", "Write your contribution", "https://www.europeangovernews.org/submit/", SIGN],
  ["Reminder", "{days left} left for European Governews {issue}", "One contribution is missing", "Deadline: {deadline}", "Dear {first name}\n\nIt has not escaped the editorial board that one contribution to European Governews {issue} is still missing. Discretion forbids us to say whose.\n\nThere are {days left} left. A few lines and a picture are enough, and nobody will ask how long it took you.\n\n[button]\n\nShould life be too full this time, we understand (and will draw our own conclusions).\n\nMissing you a little\nThe editorial team", "Write your contribution", "https://www.europeangovernews.org/submit/", SIGN],
  ["New edition", "European Governews {issue}", "European Governews {issue}", "", "Citizens of the Union\n\nEuropean Governews {issue} has arrived. It is attached, and it is indiscreet.\n\nOur thanks go to everyone who contributed. Everyone else will have to live with what was written about them.\n\nEnjoy the read and keep your heads up!\n\nRatified,\nThe editorial team", "", "", SIGN]
];

// ------------------------------------------------------------------ the sheet

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Governews').addItem('Write an email', 'openWriter').addToUi();
}

function openWriter() {
  // without the tab we start afresh, with all the texts that came with the script
  if (!SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Emails')) PropertiesService.getDocumentProperties().deleteProperty('starters');
  tab_('Emails', FIELDS, []); tab_('Sent', SENT, []); starters_();
  SpreadsheetApp.getUi().showModalDialog(HtmlService.createHtmlOutput(PAGE).setWidth(1180).setHeight(720), 'European Governews: write an email');
}

/** A tab of our own. Everything in it is text, otherwise "1/27" would turn into a date. */
function tab_(name, head, rows) {
  var ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName(name);
  if (sh) return sh;
  sh = ss.insertSheet(name, ss.getSheets().length);
  sh.getRange(1, 1, sh.getMaxRows(), head.length).setNumberFormat('@');
  sh.getRange(1, 1, rows.length + 1, head.length).setValues([head].concat(rows));
  sh.setFrozenRows(1);
  return sh;
}

/** Adds the texts that came with the script, each only once: a text you deleted does not come back. */
function starters_() {
  var store = PropertiesService.getDocumentProperties(), known = JSON.parse(store.getProperty('starters') || '[]');
  var have = known.concat(rows_('Emails').map(function (l) { return l.Name; })), fresh = STARTERS.filter(function (l) { return have.indexOf(l[0]) < 0; });
  if (!fresh.length) return;
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Emails');
  sh.getRange(sh.getLastRow() + 1, 1, fresh.length, FIELDS.length).setNumberFormat('@').setValues(fresh);
  store.setProperty('starters', JSON.stringify(known.concat(STARTERS.map(function (l) { return l[0]; }))));
}

function rows_(name) {
  var all = SpreadsheetApp.getActiveSpreadsheet().getSheetByName(name).getDataRange().getDisplayValues(), head = all.shift();
  return all.map(function (r) { var o = {}; head.forEach(function (h, i) { o[h] = r[i]; }); return o; });
}

var issueKey_ = function (s) { var m = String(s).trim().match(/^0?(\d{1,2})\/(?:20)?(\d{2})$/); return m ? m[1] + '/' + m[2] : ''; };

/** Reads the contact list (the first tab that is not ours): an address, the name left of it, an x per issue.
 *  One issue column is enough: its heading is the upcoming issue (01/27), an x means "has contributed".
 *  For the next issue, change the heading and clear the x.
 *  "reader" in the last column: gets the magazine, but is not asked to contribute. Empty: an author. */
function people_() {
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheets().filter(function (s) { return ['Emails', 'Sent'].indexOf(s.getName()) < 0; })[0];
  var all = sh.getDataRange().getDisplayValues(), head = all[0].map(issueKey_), seen = {}, people = [];
  all.forEach(function (r) {
    for (var c = 0; c < r.length; c++) {
      var m = r[c].match(/[^\s@<>;,]+@[^\s@<>;,]+\.[^\s@<>;,]+/);
      if (!m) continue;
      var to = m[0], k = to.toLowerCase();
      if (!seen[k]) people.push({ to: to, name: c && !/^reader$/i.test(r[c - 1].trim()) ? r[c - 1].trim() : '', reader: r.some(function (z) { return /^reader$/i.test(z.trim()); }), sent: head.filter(function (h, i) { return h && /^x$/i.test(r[i].trim()); }) });
      seen[k] = true;
      break;
    }
  });
  return { people: people, columns: head.filter(Boolean) };
}

// ------------------------------------------------------------------ called by the window

function next_() {
  var today = Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd');
  return DEADLINES.filter(function (d) { return d[1] >= today; })[0] || DEADLINES[DEADLINES.length - 1];
}

function start() {
  var p = people_();
  return { letters: rows_('Emails').filter(function (l) { return l.Name; }), people: p.people, columns: p.columns,
    issues: DEADLINES.map(function (d) { return d[0]; }), issue: next_()[0], sign: SIGN, right: account_() === ACCOUNT, account: account_(), quota: MailApp.getRemainingDailyQuota() };
}

function preview(l, issue, person) { var m = compose_(l, issue, person || {}); return { subject: m.subject, html: m.html, unknown: m.unknown }; }

function saveLetter(l) {
  if (!String(l.Name || '').trim()) throw new Error('Give the email a name first.');
  var sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Emails'), i = rows_('Emails').map(function (r) { return r.Name; }).indexOf(l.Name);
  var row = i < 0 ? sh.getLastRow() + 1 : i + 2;
  sh.getRange(row, 1, 1, FIELDS.length).setNumberFormat('@').setValues([FIELDS.map(function (f) { return String(l[f] || ''); })]);
  return rows_('Emails').filter(function (r) { return r.Name; });
}

/** form.data: { letter, issue, to:[addresses], test }, form.file: an optional attachment. */
function send(form) {
  var d = JSON.parse(form.data), l = d.letter, file = form.file && form.file.getBytes && form.file.getBytes().length ? form.file : null;
  if (account_() !== ACCOUNT) throw new Error('Nothing was sent. You are signed in as ' + account_() + '. Emails leave only from ' + ACCOUNT + '.');
  if (!String(l.Subject || '').trim() || !String(l.Text || '').trim()) throw new Error('Nothing was sent. Subject and text are needed.');
  var lock = LockService.getDocumentLock();
  if (!lock.tryLock(1000)) throw new Error('Another email is being sent right now. Wait a moment.');
  try {
    // only addresses from the contact list, so that a typo cannot reach a stranger
    var all = people_().people, list = d.test ? [{ to: ACCOUNT, name: (all[0] || {}).name, test: true }] : all.filter(function (p) { return d.to.indexOf(p.to) >= 0; });
    var had = {}, log = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sent'), out = { sent: 0, skipped: 0, failed: [] };
    rows_('Sent').forEach(function (r) { if (r.Status === 'sent') had[r.To.toLowerCase() + '|' + r.Email + '|' + r.Issue] = true; });
    var bad = compose_(l, d.issue, list[0] || {}).unknown;
    if (bad.length) throw new Error('Nothing was sent. Not understood: ' + bad.join(', '));
    if (!d.test && MailApp.getRemainingDailyQuota() < list.length) throw new Error('Nothing was sent. Google allows only ' + MailApp.getRemainingDailyQuota() + ' more emails today.');
    list.forEach(function (p) {
      if (!d.test && had[p.to.toLowerCase() + '|' + l.Name + '|' + d.issue]) { out.skipped++; return; }
      var m = compose_(l, d.issue, p), post = { to: p.to, subject: (d.test ? 'TEST: ' : '') + m.subject, body: m.text, htmlBody: m.html, name: SENDER }, status = d.test ? 'test' : 'sent';
      if (file) post.attachments = [file];
      try { MailApp.sendEmail(post); out.sent++; } catch (x) { status = 'failed: ' + x.message; out.failed.push(p.to + ' (' + x.message + ')'); }
      log.getRange(log.getLastRow() + 1, 1, 1, SENT.length).setNumberFormat('@').setValues([[Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd HH:mm'), l.Name, d.issue, p.to, m.subject, status]]);
      SpreadsheetApp.flush();
    });
    return out;
  } finally { lock.releaseLock(); }
}

function account_() { return Session.getEffectiveUser().getEmail().toLowerCase(); }

// ------------------------------------------------------------------ the email

function esc_(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

function compose_(l, issue, person) {
  // without an issue there is no {issue}, and the dates are those of the next deadline
  var iso = (DEADLINES.filter(function (d) { return d[0] === issue; })[0] || next_())[1], at = new Date(iso + 'T12:00:00Z');
  var today = new Date(Utilities.formatDate(new Date(), ZONE, 'yyyy-MM-dd') + 'T12:00:00Z'), n = Math.max(0, Math.round((at - today) / 864e5));
  var days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  var short = at.getUTCDate() + ' ' + months[at.getUTCMonth()], unknown = [];
  var values = { 'first name': String(person.name || '').trim().split(/\s+/)[0] || 'author', 'short deadline': short,
    deadline: days[at.getUTCDay()] + ', ' + short + ' ' + at.getUTCFullYear(), 'days left': n + (n === 1 ? ' day' : ' days') };
  if (issue) values.issue = issue;
  var fill = function (s) { return String(s || '').replace(/\r/g, '').replace(/\{([^{}\n]+)\}/g, function (x, k) { k = k.trim().toLowerCase(); if (k in values) return values[k]; if (unknown.indexOf(x) < 0) unknown.push(x); return x; }).trim(); };
  var f = {}; FIELDS.forEach(function (k) { f[k] = fill(l[k]); });
  f.Subject = f.Subject.replace(/\s+/g, ' ');

  var serif = "Georgia,'Times New Roman',serif", sans = "'Helvetica Neue',Helvetica,Arial,sans-serif", big = "'Arial Black','Helvetica Neue',Helvetica,Arial,sans-serif", blue = '#003399', yellow = '#ffcc00';
  var inline = function (s) {
    return esc_(s).replace(/\*([^*\n]+)\*/g, '<strong>$1</strong>')
      .replace(/https?:\/\/[^\s<]*[^\s<.,;:!?)]/g, function (u) { return '<a href="' + u + '" style="color:' + blue + '">' + u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') + '</a>'; });
  };
  // a link is an address, or "reply: some words", which opens an email to us with these words as subject
  var target = function (t) {
    var m = String(t || '').trim().match(/^reply:\s*(.+)$/i);
    return m ? 'mailto:' + ACCOUNT + '?subject=' + encodeURIComponent(m[1]) + '&body=' + encodeURIComponent(m[1] + '.') : /^(https?:\/\/|mailto:)\S+$/.test(String(t || '').trim()) ? t.trim() : '';
  };
  var main = f.Button && target(f.Link), buttons = 0;
  var button = function (words, url) {                  // the first is filled, further ones have a frame
    var full = !buttons++, back = full ? blue : '#ffffff';
    return '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:6px 0 24px"><tr><td bgcolor="' + back + '" style="background:' + back + ';border:3px solid ' + blue + '"><a href="' + esc_(url) +
      '" style="display:inline-block;padding:12px 23px;font-family:' + sans + ';font-size:17px;font-weight:bold;color:' + (full ? '#ffffff' : blue) + ';text-decoration:none">' + esc_(words) + '</a></td></tr></table>';
  };
  var body = f.Text, inText = /^\[button:([^|\]]+)\|([^\]]+)\]$/i;
  if (main && !/^\[button\]$/mi.test(body)) body += '\n\n[button]';
  var find = function (z) { var m = z.match(inText); return /^\[button\]$/i.test(z) ? { words: f.Button, url: main } : m ? { words: m[1].trim(), url: target(m[2]) } : null; };
  var html = '', text = [], items = [];
  var closeText = function () { if (text.length) html += '<p style="margin:0 0 18px">' + text.map(inline).join('<br>') + '</p>'; text = []; };
  var closeList = function () {
    if (items.length) html += '<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px">' + items.map(function (i) {
      return '<tr><td valign="top" style="padding:0 12px 8px 0;font-family:' + sans + ';font-size:16px;line-height:27px;color:' + blue + '">&#9733;</td><td valign="top" style="padding:0 0 8px;font-family:' + serif + ';font-size:18px;line-height:27px;color:#111111">' + inline(i) + '</td></tr>';
    }).join('') + '</table>';
    items = [];
  };
  body.split('\n').forEach(function (z) {
    z = z.trim();
    var item = z.match(/^[-*•]\s+(.+)$/);
    if (item) { if (text.length) { html += '<p style="margin:0 0 8px">' + text.map(inline).join('<br>') + '</p>'; text = []; } items.push(item[1]); }
    else if (!z) closeText();                            // an empty line between two points does not end the list
    else {
      closeList(); var b = find(z);
      if (!b) { text.push(z); return; }
      closeText();
      if (b.url) html += button(b.words, b.url); else if (b.words && unknown.indexOf(z) < 0) unknown.push(z);
    }
  });
  closeText(); closeList();
  var sign = f.Signature ? '<div style="padding-top:18px;border-top:1px solid #d9dde6;font-family:' + sans + ';font-size:14px;line-height:21px;color:#444444">' + f.Signature.split('\n').map(inline).join('<br>') + '</div>' : '';
  var page = '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc_(f.Subject) + '</title></head><body style="margin:0;padding:0;background:#eef0f5">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef0f5"><tr><td align="center" style="padding:24px 10px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;background:#ffffff">' +
    '<tr><td bgcolor="' + yellow + '" style="background:' + yellow + ';padding:24px 32px 18px;font-family:' + big + ';font-weight:900;font-size:22px;color:' + blue + '"><img src="' + HEADER_IMAGE + '" width="190" alt="European Governews" style="display:block;width:190px;height:auto;border:0"></td></tr>' +
    (f.Title ? '<tr><td bgcolor="' + yellow + '" style="background:' + yellow + ';padding:0 32px 26px;font-family:' + big + ';font-weight:900;font-size:34px;line-height:38px;letter-spacing:-1px;color:' + blue + '">' + esc_(f.Title) + '</td></tr>' : '') +
    (f.Strip ? '<tr><td bgcolor="' + blue + '" style="background:' + blue + ';padding:15px 32px;font-family:' + sans + ';font-size:19px;line-height:26px;font-weight:bold;color:#ffffff">' + esc_(f.Strip) + '</td></tr>' : '') +
    '<tr><td style="padding:30px 32px 30px;font-family:' + serif + ';font-size:18px;line-height:27px;color:#111111">' + html + sign + '</td></tr>' +
    '</table></td></tr></table></body></html>';
  var plain = [f.Title, f.Strip, body.split('\n').map(function (z) { var b = find(z.trim()); return !b ? z : !b.url ? '' : /^mailto:/.test(b.url) ? b.words + ': reply to this email' : b.words + ':\n' + b.url; }).join('\n').replace(/\*([^*\n]+)\*/g, '$1'), f.Signature].filter(Boolean).join('\n\n').replace(/\n{3,}/g, '\n\n');
  return { subject: f.Subject, html: page, text: plain, unknown: unknown };
}

// ------------------------------------------------------------------ the window

var PAGE = `<!DOCTYPE html><html><head><base target="_blank"><style>
*{box-sizing:border-box} body{margin:0;font:14px/1.4 Arial,sans-serif;color:#111} main{display:grid;grid-template-columns:430px 1fr;gap:18px;height:700px}
#left{overflow:auto;padding-right:10px} label{display:block;font-weight:bold;margin:0 0 10px} input,select,textarea{display:block;width:100%;margin-top:3px;padding:7px;font:14px/1.4 Arial,sans-serif;border:1px solid #8b93a5;border-radius:0}
textarea{resize:vertical} .two{display:grid;grid-template-columns:1fr 1fr;gap:10px} button{padding:9px 14px;font:bold 14px Arial,sans-serif;border:1px solid #039;background:#fff;color:#039;cursor:pointer} button.go{background:#039;color:#fff} button:disabled{opacity:.45;cursor:default}
.hint{margin:0 0 12px;color:#555;font-size:12.5px;font-weight:normal} #right{display:flex;flex-direction:column;min-width:0} #subject{padding:6px 0 8px;font-weight:bold} iframe{flex:1;width:100%;border:1px solid #ccc}
#who{max-height:180px;overflow:auto;border:1px solid #8b93a5;padding:6px 8px;margin:6px 0 12px} #who label{font-weight:normal;margin:0;padding:2px 0} #who input{display:inline;width:auto;margin:0 6px 0 0} #who small{color:#666} .row{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}
#msg{min-height:20px;margin:4px 0 8px;font-weight:bold} #msg.bad{color:#b00020} h2{font-size:15px;margin:16px 0 4px;color:#039}
#wait{padding:14px 16px;margin:0 0 14px;background:#fc0;color:#039;font-weight:bold} #wait.bad{background:#b00020;color:#fff} #wait:empty{display:none}
</style></head><body><div id="wait">Loading your emails and the contact list…</div><main><div id="left">
<div class="two"><label>Email <select id="pick"></select></label><label>Issue <select id="issue"></select></label></div>
<label>Name of this email <input id="Name"></label>
<label>Subject <input id="Subject"></label>
<label>Title <input id="Title"></label>
<label>Blue strip <input id="Strip"></label>
<label>Text <textarea id="Text" rows="13"></textarea></label>
<p class="hint">Empty line = new paragraph. "- " at the start = list. *bold*. [button] on its own line = the button stands there. Another button: [button: Words | https://...]<br>A link can also be "reply: I am in". It opens an email to us with that subject.<br>Filled in for you: {first name} {issue} {deadline} {short deadline} {days left}. Without an issue, the dates are those of the next deadline.</p>
<div class="two"><label>Button <input id="Button"></label><label>Link <input id="Link"></label></div>
<label>Signature <textarea id="Signature" rows="4"></textarea></label>
<div class="row"><button id="save">Save text</button><button id="fresh">New email</button></div>
<h2>Who gets it</h2><div class="row"><button id="all">All authors</button><button id="both">Authors and readers</button><button id="missing">Not contributed yet</button><button id="none">Nobody</button></div><div id="who"></div><p class="hint">Readers are ticked by themselves only for the email "New edition". Everybody can be one: write "reader" in the last column of their row in the contact list. Empty = author.</p>
<form id="form"><input type="hidden" name="data" id="data"><label>Attachment (up to 18 MB) <input type="file" name="file" id="file"></label></form>
<div id="msg" role="status"></div><div class="row"><button id="test">Send test to us</button><button id="go" class="go">Send</button></div>
</div><div id="right"><div id="subject"></div><iframe id="view" sandbox title="Preview"></iframe></div></main><script>
var $=function(i){return document.getElementById(i)},F=['Name','Subject','Title','Strip','Text','Button','Link','Signature'],S,timer,turn=0,busy=false;
function say(t,bad){$('msg').textContent=t;$('msg').className=bad?'bad':''}
function call(name,args,ok){var r=google.script.run.withSuccessHandler(ok).withFailureHandler(function(e){lock(false);say(e.message,true)});r[name].apply(r,args)}
function letter(){var l={};F.forEach(function(f){l[f]=$(f).value});return l}
function lock(b){busy=b;['save','test','go'].forEach(function(i){$(i).disabled=b});if(!b)count()}
function chosen(){return [].filter.call($('who').querySelectorAll('input'),function(i){return i.checked}).map(function(i){return S.people[i.value]})}
function count(){var n=chosen().length;$('go').textContent='Send to '+n+(n===1?' person':' people');$('go').disabled=busy||!n||!S||!S.right;$('test').disabled=busy||!S||!S.right}
function show(){clearTimeout(timer);timer=setTimeout(function(){var t=++turn;call('preview',[letter(),$('issue').value,chosen()[0]||S.people[0]],function(m){if(t!==turn)return;$('subject').textContent='Subject: '+m.subject;$('view').srcdoc=m.html;if(m.unknown.length)say('Not understood: '+m.unknown.join(', '),true);else if(/^Not understood/.test($('msg').textContent))say('')})},500)}
function fillPick(n){$('pick').replaceChildren.apply($('pick'),S.letters.map(function(l,i){return new Option(l.Name,i)}));$('pick').value=n}
function load(){var l=S.letters[$('pick').value]||{};F.forEach(function(f){$(f).value=l[f]||''});var uses=F.some(function(f){return /[{]\\s*issue\\s*[}]/i.test(l[f]||'')});if(!uses)$('issue').value='';else if(!$('issue').value)$('issue').value=S.issue;readers(l.Name);count();show()}
function readers(name){var on=/^new edition/i.test(name||'');boxes(function(p,i){if(p.reader)i.checked=on})}
function boxes(f){[].forEach.call($('who').querySelectorAll('input'),function(i){f(S.people[i.value],i)})}
function tick(f){[].forEach.call($('who').querySelectorAll('input'),function(i){i.checked=f(S.people[i.value])});count();show()}
function check(l){if($('file').files[0]&&$('file').files[0].size>18e6)return 'The attachment is too large for an email. Export a smaller PDF.';if(!l.Subject.trim()||!l.Text.trim())return 'Subject and text are needed.';if(l.Button.trim()&&!/^(https?:[/][/]|mailto:|reply:)/i.test(l.Link.trim()))return 'The button needs a link that starts with https:// or reply:';if(!l.Name.trim())return 'Give the email a name first.';return ''}
function post(test){var l=letter(),bad=check(l),to=chosen();if(bad)return say(bad,true);if(!test&&!confirm('Send "'+l.Name+'"'+($('issue').value?' for issue '+$('issue').value:'')+' to '+to.length+(to.length===1?' person':' people')+'?\\n\\n'+to.map(function(p){return p.name||p.to}).join(', ')+($('file').files[0]?'\\n\\nAttachment: '+$('file').files[0].name:'\\n\\nNo attachment.')))return;
$('data').value=JSON.stringify({letter:l,issue:$('issue').value,to:to.map(function(p){return p.to}),test:test});lock(true);say('Sending. Keep this window open.');
call('send',[$('form')],function(r){lock(false);say((test?'Test sent to '+S.account+'.':r.sent+' sent.')+(r.skipped?' '+r.skipped+' skipped, they already got this email. To send it again, give it a new name.':'')+(r.failed.length?' Failed: '+r.failed.join(', '):''),r.failed.length>0)})}
$('form').onsubmit=function(){return false};
function stuck(why){if(S)return;$('wait').className='bad';$('wait').textContent='Google does not let this window work. '+why+' The usual reason: several Google accounts are open in this browser. Open a private window, sign in only with the European Governews account and try again.'}
var slow=setTimeout(function(){stuck('There was no answer.')},20000);
google.script.run.withFailureHandler(function(e){clearTimeout(slow);stuck(e&&e.message?'It says: '+e.message+'.':'')}).withSuccessHandler(function(s){clearTimeout(slow);S=s;$('wait').textContent='';fillPick(0);$('issue').add(new Option('No issue',''));s.issues.forEach(function(i){$('issue').add(new Option(i,i))});$('issue').value=s.issue;
s.people.forEach(function(p,i){var l=document.createElement('label'),c=document.createElement('input'),m=document.createElement('small');c.type='checkbox';c.value=i;c.checked=!p.reader;c.onchange=function(){count();show()};m.textContent=(p.reader?' reader':'')+(p.name?' '+p.to:' no name in the list, will be called "author"');l.append(c,p.name||p.to,m);$('who').append(l)});
load();count();if(!s.right)say('You can write here, but not send: you are signed in as '+s.account+'. Sign in with the European Governews account.',true)}).start();
$('pick').onchange=load;$('issue').onchange=show;F.forEach(function(f){$(f).oninput=show});
$('all').onclick=function(){tick(function(p){return !p.reader})};$('both').onclick=function(){tick(function(){return true})};$('none').onclick=function(){tick(function(){return false})};
$('missing').onclick=function(){var i=$('issue').value;if(!i)return say('Choose an issue first.',true);if(S.columns.indexOf(i)<0)return say((S.columns.length?'The column in the contact list is for issue '+S.columns.join(', ')+', not '+i+'. Write '+i+' as its heading and clear the old x.':'The contact list has no column for the issue. Write '+i+' above the column with the x.'),true);say('');tick(function(p){return !p.reader&&p.sent.indexOf(i)<0})};
$('fresh').onclick=function(){$('pick').selectedIndex=-1;readers('');count();F.forEach(function(f){$(f).value=''});$('Text').value='Dear {first name}\\n\\n';$('Signature').value=S.sign;$('issue').value='';say('');show();$('Name').focus()};
$('save').onclick=function(){lock(true);var l=letter();call('saveLetter',[l],function(r){S.letters=r;fillPick(r.map(function(x){return x.Name}).indexOf(l.Name));lock(false);say('Saved.')})};
$('test').onclick=function(){post(true)};$('go').onclick=function(){post(false)};
</script></body></html>`;
