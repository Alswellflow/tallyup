/*
  TallyUp - Google Sheet connector (Google Apps Script)

  Setup (once, on a laptop):
  1. Create a new Google Sheet, e.g. "TallyUp data".
  2. In the sheet: Extensions > Apps Script.
  3. Delete what is there, paste this whole file, click Save.
  4. Deploy > New deployment > type "Web app".
       Execute as: Me
       Who has access: Anyone
     Click Deploy, allow access, and copy the Web app URL (ends in /exec).
  5. Open the TallyUp app > Setup tab > paste the URL into
     "Google Sheet link" > Connect.

  The sheet gets three tabs:
    Recons   - one readable row per route per day (ready for Excel)
    AppData  - used by the app, do not edit
    Config   - staff, routes and crate types shared by all phones
*/

function doGet(e) { return out_(handle_((e && e.parameter) || {})); }

function doPost(e) {
  var p = {};
  try { p = JSON.parse(e.postData.contents); } catch (x) {}
  return out_(handle_(p));
}

function out_(o) {
  return ContentService.createTextOutput(JSON.stringify(o))
    .setMimeType(ContentService.MimeType.JSON);
}

function sheet_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

function handle_(p) {
  var lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    if (p.action === 'ping') return { ok: true };
    if (p.action === 'load') return { ok: true, setup: getSetup_(ss), recons: getRecons_(ss, String(p.day || '')) };
    if (p.action === 'saveSetup') { setSetup_(ss, p.setup); return { ok: true }; }
    if (p.action === 'saveRecon') { saveRecon_(ss, p); return { ok: true }; }
    return { ok: false, error: 'Unknown action' };
  } catch (err) {
    return { ok: false, error: String(err) };
  } finally {
    lock.releaseLock();
  }
}

function getSetup_(ss) {
  var v = sheet_(ss, 'Config').getRange('A1').getValue();
  return v ? JSON.parse(v) : null;
}

function setSetup_(ss, setup) {
  var c = sheet_(ss, 'Config');
  c.getRange('A1').setValue(JSON.stringify(setup));
  c.getRange('A2').setValue('Used by the TallyUp app. Do not edit.');
}

function getRecons_(ss, day) {
  var d = sheet_(ss, 'AppData'), n = d.getLastRow();
  if (!n || !day) return [];
  return d.getRange(1, 1, n, 2).getValues()
    .filter(function (r) { return String(r[0]).indexOf(day + '|') === 0; })
    .map(function (r) { return JSON.parse(r[1]); });
}

function findRow_(sh, cols, match) {
  var n = sh.getLastRow();
  if (!n) return 0;
  var vals = sh.getRange(1, 1, n, cols).getValues();
  for (var i = 0; i < n; i++) if (match(vals[i])) return i + 1;
  return 0;
}

function saveRecon_(ss, p) {
  var c = p.recon, key = c.day + '|' + c.r;

  // App copy
  var d = sheet_(ss, 'AppData');
  var row = findRow_(d, 1, function (v) { return String(v[0]) === key; }) || d.getLastRow() + 1;
  d.getRange(row, 1, 1, 3).setValues([[key, JSON.stringify(c), new Date()]]);

  // Readable copy
  var t = sheet_(ss, 'Recons');
  t.getRange(1, 1, 1, p.head.length).setValues([p.head]).setFontWeight('bold');
  t.setFrozenRows(1);
  var r2 = findRow_(t, 2, function (v) { return String(v[0]) === c.day && String(v[1]) === String(c.r); });
  if (!r2 || r2 === 1) r2 = Math.max(t.getLastRow() + 1, 2);
  t.getRange(r2, 1, 1, 2).setNumberFormat('@');
  t.getRange(r2, 1, 1, p.row.length).setValues([p.row]);
}
