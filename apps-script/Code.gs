/**
 * Panawala, CPA website form backend.
 * - Contact form          -> "Contact" tab + notification email
 * - Book a consultation   -> "Consultation requests" tab + notification email.
 *                            No time is picked on the site; the firm contacts the client to set one.
 *
 * Deploy as a web app bound to the Google Sheet. Setup steps: apps-script/README.md
 *
 * @OnlyCurrentDoc
 */

var CONFIG = {
  // Who receives the "new form submission" emails. Comma separate several addresses.
  NOTIFY_EMAILS: 'Mhuzaifa@panawalacpa.com',

  BUSINESS_NAME: 'Panawala, CPA',
  CONTACT_SHEET: 'Contact',
  BOOKING_SHEET: 'Consultation requests',
  SPAM_SHEET: 'Spam'
};

var SPAM_HEADERS = ['Submitted at', 'Form', 'Name', 'Email', 'Trap field value', 'Message'];

var CONTACT_HEADERS = ['Submitted at', 'Name', 'Email', 'Phone', 'Message', 'Page'];
var BOOKING_HEADERS = ['Submitted at', 'Name', 'Email', 'Phone', 'Help for', 'Services', 'Industry',
  'Business type', 'State', 'Employees', 'Notes', 'Status'];

/* ------------------------------------------------------------------ */
/* Web app entry points                                                */
/* ------------------------------------------------------------------ */

function doGet() {
  return json_({ ok: true, service: 'panawala-forms' });
}

function doPost(e) {
  try {
    var raw = e && e.postData && e.postData.contents;
    if (!raw || raw.length > 20000) return json_({ ok: false, code: 'bad_request' });
    var data = JSON.parse(raw);

    // Honeypot: bots fill the hidden field. Keep it in a "Spam" tab (no email) so nothing is lost silently.
    if (data.website) {
      appendRow_(CONFIG.SPAM_SHEET, SPAM_HEADERS, [new Date(), clean_(data.type, 20), clean_(data.name, 120),
        clean_(data.email, 200), clean_(data.website, 200), clean_(data.message || data.notes, 2000, true)]);
      return json_({ ok: true });
    }

    if (data.type === 'contact') return json_(handleContact_(data));
    if (data.type === 'booking') return json_(handleBooking_(data));
    return json_({ ok: false, code: 'bad_request' });
  } catch (err) {
    console.error(err);
    return json_({ ok: false, code: 'server_error' });
  }
}

/* ------------------------------------------------------------------ */
/* Contact                                                             */
/* ------------------------------------------------------------------ */

function handleContact_(d) {
  var f = {
    name: clean_(d.name, 120),
    email: clean_(d.email, 200),
    phone: clean_(d.phone, 40),
    message: clean_(d.message, 5000, true),
    page: clean_(d.page, 200)
  };
  if (!f.name || !isEmail_(f.email) || !f.message) return { ok: false, code: 'invalid' };
  // Skip only an identical message sent again within 60 seconds (double click, refresh).
  if (isRateLimited_(('contact:' + f.email.toLowerCase() + ':' + f.message).slice(0, 240), 60)) return { ok: true };

  appendRow_(CONFIG.CONTACT_SHEET, CONTACT_HEADERS,
    [new Date(), f.name, f.email, f.phone, f.message, f.page]);

  notify_('New website message from ' + f.name, f.email, [
    ['Name', f.name], ['Email', f.email], ['Phone', f.phone || 'Not given'], ['Message', f.message]
  ]);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Book a consultation (request only, time is set later by the firm)   */
/* ------------------------------------------------------------------ */

function handleBooking_(d) {
  var f = {
    who: clean_(d.who, 80),
    services: (Array.isArray(d.services) ? d.services : []).slice(0, 10).map(function (s) { return clean_(s, 80); }),
    industry: clean_(d.industry, 120),
    entity: clean_(d.entity, 80),
    state: clean_(d.state, 60),
    employees: clean_(d.employees, 10),
    notes: clean_(d.notes, 3000, true),
    name: clean_(d.name, 120),
    email: clean_(d.email, 200),
    phone: clean_(d.phone, 40)
  };
  if (!f.who || !f.services.length || !f.industry || !f.name || !isEmail_(f.email) || !f.phone) {
    return { ok: false, code: 'invalid' };
  }
  // Skip the same request sent again within 60 seconds (double click, refresh).
  if (isRateLimited_(('booking:' + f.email.toLowerCase() + ':' + f.services.join('|')).slice(0, 240), 60)) return { ok: true };

  appendRow_(CONFIG.BOOKING_SHEET, BOOKING_HEADERS, [
    new Date(), f.name, f.email, f.phone, f.who, f.services.join(', '), f.industry,
    f.entity, f.state, f.employees, f.notes, 'New, contact to set a time'
  ]);

  notify_('New consultation request: ' + f.name, f.email, [
    ['Name', f.name], ['Email', f.email], ['Phone', f.phone],
    ['Help for', f.who], ['Services', f.services.join(', ')], ['Industry', f.industry],
    ['Business type', f.entity || 'Not given'], ['State', f.state || 'Not given'],
    ['Employees', f.employees || 'Not given'], ['Notes', f.notes || 'None'],
    ['Next step', 'Contact the client to set a consultation time.']
  ]);
  return { ok: true };
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

function appendRow_(sheetName, headers, values) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sh = ss.getSheetByName(sheetName) || ss.insertSheet(sheetName);
  if (sh.getLastRow() === 0) {
    sh.appendRow(headers);
    sh.getRange(1, 1, 1, headers.length).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  sh.appendRow(values.map(sheetSafe_));
}

// Stops values like "=IMPORTXML(...)" from running as formulas in the Sheet.
function sheetSafe_(v) {
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(v)) return "'" + v;
  return v;
}

function notify_(subject, replyTo, rows) {
  var html = '<table cellpadding="6" style="border-collapse:collapse;font-family:Arial,sans-serif;font-size:14px">' +
    rows.map(function (r) {
      return '<tr><td style="font-weight:bold;vertical-align:top;border-bottom:1px solid #eee">' + esc_(r[0]) +
        '</td><td style="border-bottom:1px solid #eee;white-space:pre-wrap">' + esc_(r[1]) + '</td></tr>';
    }).join('') + '</table>';
  var text = rows.map(function (r) { return r[0] + ': ' + r[1]; }).join('\n');
  MailApp.sendEmail({
    to: CONFIG.NOTIFY_EMAILS,
    subject: subject,
    body: text,
    htmlBody: html,
    replyTo: replyTo,
    name: CONFIG.BUSINESS_NAME + ' website'
  });
}

function isRateLimited_(key, seconds) {
  var cache = CacheService.getScriptCache();
  if (cache.get(key)) return true;
  cache.put(key, '1', seconds);
  return false;
}

function clean_(v, max, multiline) {
  if (v === null || v === undefined) return '';
  var s = String(v);
  s = multiline ? s.replace(/[^\S\n]+/g, ' ') : s.replace(/\s+/g, ' ');
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').trim();
  return s.slice(0, max);
}

function isEmail_(v) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v || '');
}

function esc_(v) {
  return String(v === undefined || v === null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/* ------------------------------------------------------------------ */
/* Run these once from the editor                                      */
/* ------------------------------------------------------------------ */

// Creates both tabs with headers and triggers the permission prompt.
function setup() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  [[CONFIG.CONTACT_SHEET, CONTACT_HEADERS], [CONFIG.BOOKING_SHEET, BOOKING_HEADERS]].forEach(function (p) {
    var sh = ss.getSheetByName(p[0]) || ss.insertSheet(p[0]);
    if (sh.getLastRow() === 0) {
      sh.appendRow(p[1]);
      sh.getRange(1, 1, 1, p[1].length).setFontWeight('bold');
      sh.setFrozenRows(1);
    }
  });
  console.log('Setup done. Emails left today: ' + MailApp.getRemainingDailyQuota());
}

// Logs which spreadsheet this script writes to, its tabs and row counts.
function whereAmI() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  console.log('Spreadsheet: ' + ss.getName());
  console.log('URL: ' + ss.getUrl());
  ss.getSheets().forEach(function (sh) {
    console.log('Tab "' + sh.getName() + '": ' + sh.getLastRow() + ' rows');
  });
}

// Sends one test notification to NOTIFY_EMAILS.
function testNotification() {
  notify_('Test: website form notifications work', CONFIG.NOTIFY_EMAILS.split(',')[0], [['Status', 'OK']]);
}
