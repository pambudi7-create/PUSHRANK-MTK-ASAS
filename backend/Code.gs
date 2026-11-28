/**
 * PUSH RANK MTK - BACKEND REST API (Google Apps Script)
 * Frontend : GitHub Pages (fetch POST, Content-Type text/plain -> bebas CORS preflight)
 * Database : Spreadsheet tempat script ini dibuat (Extensions > Apps Script)
 *
 * LANGKAH PERTAMA: jalankan fungsi setupAplikasi() sekali dari editor Apps Script.
 */

const KELAS_LIST = ['7A', '7B', '7C', '7D', '7E', '7F', '7G'];
const MAX_ABSEN = 32;
const DEFAULT_TEACHER_PIN = 'SAINTARA';

const SH = {
  UJIAN: 'Daftar_Ujian',
  SOAL: 'Soal',
  SESI: 'Sesi',
  HASIL: 'Hasil',
  LOG: 'Log_Login'
};

const HEADERS = {
  Daftar_Ujian: ['ID_Ujian', 'Judul', 'Target_Kelas', 'Status', 'Max_Tampil_Leaderboard'],
  Soal: ['ID_Ujian', 'No', 'Soal', 'Gambar_Soal', 'Opsi_A', 'Gambar_A', 'Opsi_B', 'Gambar_B',
         'Opsi_C', 'Gambar_C', 'Opsi_D', 'Gambar_D', 'Kunci'],
  Sesi: ['Key', 'ID_Ujian', 'Kelas', 'Absen', 'Nama', 'Perangkat', 'Urutan_Opsi', 'Jawaban',
         'Benar', 'Terjawab', 'Status', 'Mulai', 'Update_Terakhir', 'Waktu_Capai', 'Selesai'],
  Hasil: ['Waktu', 'ID_Ujian', 'Judul', 'Kelas', 'Absen', 'Nama', 'Total_Soal', 'Benar', 'Salah',
          'Kosong', 'Nilai', 'Rincian_Jawaban'],
  Log_Login: ['Waktu', 'ID_Ujian', 'Kelas', 'Absen', 'Nama_Diketik', 'Nama_Terdaftar', 'Hasil',
              'Perangkat', 'Browser']
};

// Indeks kolom sheet Sesi (0-based)
const S = { KEY: 0, QUIZ: 1, KELAS: 2, ABSEN: 3, NAMA: 4, DEVICE: 5, MAP: 6, ANS: 7, BENAR: 8,
            TERJAWAB: 9, STATUS: 10, MULAI: 11, UPDATE: 12, CAPAI: 13, SELESAI: 14 };

// ==========================================
// SETUP (jalankan sekali)
// ==========================================
function setupAplikasi() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(HEADERS).forEach(name => {
    let sh = ss.getSheetByName(name);
    if (!sh) sh = ss.insertSheet(name);
    if (sh.getLastRow() === 0) {
      sh.getRange(1, 1, 1, HEADERS[name].length).setValues([HEADERS[name]])
        .setFontWeight('bold').setBackground('#312e81').setFontColor('#ffffff');
      sh.setFrozenRows(1);
    }
  });
  // Kolom teks agar "7A", absen, dan JSON tidak diubah format oleh Sheets
  ss.getSheetByName(SH.SESI).getRange('A:H').setNumberFormat('@');

  const shUjian = ss.getSheetByName(SH.UJIAN);
  if (shUjian.getLastRow() === 1) {
    shUjian.appendRow(['ASAS1', 'Latihan ASAS Matematika', 'ALL', 'AKTIF', 20]);
    ss.getSheetByName(SH.SOAL).appendRow(['ASAS1', 1, 'Hasil dari $2 + 3 \\times 4$ adalah ...', '',
      '20', '', '14', '', '24', '', '10', '', 'B']);
  }
  const def = ss.getSheetByName('Sheet1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);

  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('TEACHER_PIN')) props.setProperty('TEACHER_PIN', DEFAULT_TEACHER_PIN);
  Logger.log('Setup selesai. PIN guru: ' + props.getProperty('TEACHER_PIN') +
             ' (ubah di Project Settings > Script Properties > TEACHER_PIN)');
}

// ==========================================
// ROUTER REST
// ==========================================
function doGet(e) {
  return json_({ ok: true, app: 'PUSH RANK MTK API', time: new Date().toISOString() });
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, message: 'Format permintaan tidak valid.' });
  }
  const routes = {
    init: apiInit_,
    login: apiLogin_,
    lock: apiLock_,
    submit: apiSubmit_,
    leaderboard: apiLeaderboard_,
    teacherLogin: apiTeacherLogin_,
    teacherData: apiTeacherData_,
    teacherAction: apiTeacherAction_
  };
  const fn = routes[body.action];
  if (!fn) return json_({ ok: false, message: 'Aksi tidak dikenal.' });
  try {
    return json_(fn(body));
  } catch (err) {
    return json_({ ok: false, message: String(err && err.message ? err.message : err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// ==========================================
// UTILITAS
// ==========================================
function ss_() { return SpreadsheetApp.getActiveSpreadsheet(); }
function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error("Sheet '" + name + "' belum ada. Jalankan setupAplikasi() dulu.");
  return sh;
}
function clean_(t) { return String(t == null ? '' : t).toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function str_(v) { return String(v == null ? '' : v).trim(); }
function sessionKey_(quizId, kelas, absen) { return clean_(quizId) + '|' + clean_(kelas) + '|' + Number(absen); }

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function titleCase_(name) {
  return str_(name).replace(/\s+/g, ' ').toLowerCase().replace(/(^|[\s'-])([a-z])/g, (m, p, c) => p + c.toUpperCase());
}

/** Ubah link Google Drive biasa menjadi link gambar langsung */
function driveImg_(url) {
  const u = str_(url);
  if (!u || u.toLowerCase() === 'nan') return '';
  const m = u.match(/(?:\/d\/|id=)([a-zA-Z0-9_-]{20,})/);
  if (m && /drive\.google\.com|docs\.google\.com/.test(u)) return 'https://lh3.googleusercontent.com/d/' + m[1];
  return u;
}

function isTeacherRecord_(kelas, nama) {
  const k = String(kelas || '').toUpperCase().trim();
  const n = String(nama || '').toUpperCase().trim();
  if (/GURU|TEACHER|ADMIN|PEMBINA/.test(k)) return true;
  return /GURU|TEACHER/.test(n) || n.startsWith('PAK ') || n.startsWith('BU ') || n.startsWith('IBU ');
}

function shuffle_(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function parseJson_(v, fallback) {
  try { return v ? JSON.parse(v) : fallback; } catch (e) { return fallback; }
}

function toMs_(v) {
  if (v instanceof Date) return v.getTime();
  const t = v ? new Date(v).getTime() : 0;
  return isNaN(t) ? 0 : t;
}

// ==========================================
// DATA UJIAN & SOAL
// ==========================================
function getQuizList_() {
  const values = sheet_(SH.UJIAN).getDataRange().getValues();
  const list = [];
  for (let i = 1; i < values.length; i++) {
    const id = str_(values[i][0]);
    if (!id) continue;
    const max = Number(values[i][4]);
    list.push({
      id: id,
      title: str_(values[i][1]) || id,
      target: str_(values[i][2]).split(',').map(clean_).filter(k => k),
      active: str_(values[i][3]).toUpperCase() === 'AKTIF',
      maxDisplay: (!isNaN(max) && max > 0) ? max : 0
    });
  }
  return list;
}

function getQuiz_(quizId) {
  const q = getQuizList_().find(x => clean_(x.id) === clean_(quizId));
  if (!q) throw new Error('Kuis tidak ditemukan.');
  return q;
}

/** Soal mentah (urutan opsi asli). Disimpan di cache 10 menit. */
function getRawQuestions_(quizId) {
  const cache = CacheService.getScriptCache();
  const ck = 'SOAL_' + clean_(quizId);
  const hit = cache.get(ck);
  if (hit) return JSON.parse(hit);

  // getDisplayValues: teks persis seperti tampil di sheet (12% tetap "12%", 0,7 tetap "0,7")
  const values = sheet_(SH.SOAL).getDataRange().getDisplayValues();
  const target = clean_(quizId);
  const list = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (clean_(r[0]) !== target) continue;
    const keyIdx = ['A', 'B', 'C', 'D'].indexOf(str_(r[12]).toUpperCase().charAt(0));
    list.push({
      no: Number(r[1]) || (list.length + 1),
      text: str_(r[2]),
      img: driveImg_(r[3]),
      opts: [
        { text: str_(r[4]), img: driveImg_(r[5]) },
        { text: str_(r[6]), img: driveImg_(r[7]) },
        { text: str_(r[8]), img: driveImg_(r[9]) },
        { text: str_(r[10]), img: driveImg_(r[11]) }
      ],
      key: keyIdx >= 0 ? keyIdx : 0 // kolom Kunci kosong = A
    });
  }
  list.sort((a, b) => a.no - b.no);
  try { cache.put(ck, JSON.stringify(list), 600); } catch (e) { /* terlalu besar untuk cache */ }
  return list;
}

/** Soal dengan opsi sesuai urutan acak milik siswa. correct = indeks tampilan jawaban benar. */
function buildQuestionsForStudent_(raw, map) {
  return raw.map((q, i) => {
    const order = map[i] || [0, 1, 2, 3];
    return {
      no: i + 1,
      text: q.text,
      img: q.img,
      options: order.map(o => q.opts[o]),
      correct: order.indexOf(q.key)
    };
  });
}

function countBenar_(raw, map, answers) {
  let benar = 0, terjawab = 0;
  raw.forEach((q, i) => {
    const a = answers[i];
    if (a === null || a === undefined || a === '') return;
    terjawab++;
    const order = map[i] || [0, 1, 2, 3];
    if (order[Number(a)] === q.key) benar++;
  });
  return { benar: benar, terjawab: terjawab };
}

// ==========================================
// API SISWA
// ==========================================
function apiInit_() {
  const quizzes = getQuizList_().filter(q => q.active).map(q => ({ id: q.id, title: q.title, target: q.target }));
  return { ok: true, kelas: KELAS_LIST, maxAbsen: MAX_ABSEN, quizzes: quizzes };
}

function findSessionRow_(values, key) {
  for (let i = 1; i < values.length; i++) {
    if (String(values[i][S.KEY]) === key) return i;
  }
  return -1;
}

function sessionPayload_(row, raw, quiz) {
  const map = parseJson_(row[S.MAP], {});
  const answers = parseJson_(row[S.ANS], []);
  return {
    quizId: quiz.id,
    quizTitle: quiz.title,
    kelas: str_(row[S.KELAS]),
    absen: Number(row[S.ABSEN]),
    nama: str_(row[S.NAMA]),
    status: str_(row[S.STATUS]),
    answers: raw.map((_, i) => (answers[i] === undefined ? null : answers[i])),
    questions: buildQuestionsForStudent_(raw, map),
    maxDisplay: quiz.maxDisplay
  };
}

function writeLog_(quizId, kelas, absen, typed, registered, hasil, deviceId, ua) {
  try {
    sheet_(SH.LOG).appendRow([new Date(), quizId, kelas, absen, typed, registered, hasil,
                              str_(deviceId).slice(0, 12), str_(ua).slice(0, 180)]);
  } catch (e) {}
}

function apiLogin_(b) {
  const quiz = getQuiz_(b.quizId);
  if (!quiz.active) throw new Error('Kuis ini sedang tidak aktif.');
  const kelas = clean_(b.kelas);
  if (KELAS_LIST.indexOf(kelas) < 0) throw new Error('Kelas tidak valid.');
  if (quiz.target.length && quiz.target.indexOf('ALL') < 0 && quiz.target.indexOf(kelas) < 0) {
    throw new Error('Kuis ini bukan untuk kelas ' + kelas + '.');
  }
  const absen = Number(b.absen);
  if (!(absen >= 1 && absen <= MAX_ABSEN)) throw new Error('Nomor absen tidak valid.');
  const nama = titleCase_(b.nama);
  if (nama.replace(/[^A-Za-z]/g, '').length < 7) {
    return { ok: false, code: 'NAME', message: 'Tuliskan nama lengkapmu ya, bukan nama panggilan.' };
  }
  const deviceId = str_(b.deviceId);
  if (deviceId.length < 8) throw new Error('Perangkat tidak dikenali. Muat ulang halaman.');

  const raw = getRawQuestions_(quiz.id);
  if (!raw.length) throw new Error('Soal untuk kuis ini belum tersedia.');
  const key = sessionKey_(quiz.id, kelas, absen);

  return withLock_(() => {
    const sh = sheet_(SH.SESI);
    const values = sh.getDataRange().getValues();
    const idx = findSessionRow_(values, key);

    if (idx < 0) {
      // Login pertama: buat sesi + acak opsi sekali untuk selamanya
      const map = {};
      raw.forEach((_, i) => { map[i] = shuffle_([0, 1, 2, 3]); });
      const now = new Date();
      const row = [key, quiz.id, kelas, String(absen), nama, deviceId, JSON.stringify(map),
                   JSON.stringify(raw.map(() => null)), 0, 0, 'MENGERJAKAN', now, now, now, ''];
      sh.appendRow(row);
      writeLog_(quiz.id, kelas, absen, nama, nama, 'DITERIMA', deviceId, b.ua);
      return { ok: true, resumed: false, session: sessionPayload_(row, raw, quiz) };
    }

    const row = values[idx];
    const storedDevice = str_(row[S.DEVICE]);
    if (storedDevice === '' || storedDevice === deviceId) {
      // HP yang sama, atau guru sudah membuka kunci -> lanjutkan sesi lama
      if (storedDevice === '') sh.getRange(idx + 1, S.DEVICE + 1).setValue(deviceId);
      writeLog_(quiz.id, kelas, absen, nama, str_(row[S.NAMA]),
                storedDevice === '' ? 'LANJUT (DIBUKA GURU)' : 'LANJUT', deviceId, b.ua);
      return { ok: true, resumed: true, session: sessionPayload_(row, raw, quiz) };
    }

    writeLog_(quiz.id, kelas, absen, nama, str_(row[S.NAMA]), 'DITOLAK', deviceId, b.ua);
    return {
      ok: false,
      code: 'LOCKED',
      message: 'Kamu sudah pernah masuk ke kuis ini. Hubungi Pak Puguh jika ingin masuk lagi.'
    };
  });
}

/** Ambil baris sesi & pastikan perangkatnya cocok */
function getOwnSession_(values, b) {
  const key = sessionKey_(b.quizId, b.kelas, b.absen);
  const idx = findSessionRow_(values, key);
  if (idx < 0) return { error: { ok: false, code: 'RESET', message: 'Sesi kamu sudah dihapus oleh guru. Silakan login lagi.' } };
  if (str_(values[idx][S.DEVICE]) !== str_(b.deviceId)) {
    return { error: { ok: false, code: 'LOCKED', message: 'Sesi ini sedang dipakai di perangkat lain.' } };
  }
  return { idx: idx, row: values[idx] };
}

/** Gabungkan jawaban: jawaban yang sudah terkunci di server tidak bisa diubah */
function mergeAnswers_(stored, incoming, n) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const s = stored[i];
    const v = incoming ? incoming[i] : null;
    if (s !== null && s !== undefined) out.push(s);
    else if (v !== null && v !== undefined && v !== '' && Number(v) >= 0 && Number(v) <= 3) out.push(Number(v));
    else out.push(null);
  }
  return out;
}

function apiLock_(b) {
  const quiz = getQuiz_(b.quizId);
  const raw = getRawQuestions_(quiz.id);
  const res = withLock_(() => {
    const sh = sheet_(SH.SESI);
    const values = sh.getDataRange().getValues();
    const own = getOwnSession_(values, b);
    if (own.error) return own.error;
    const row = own.row;
    if (str_(row[S.STATUS]) === 'SELESAI') return { ok: true, done: true };

    const map = parseJson_(row[S.MAP], {});
    const answers = mergeAnswers_(parseJson_(row[S.ANS], []), b.answers, raw.length);
    const c = countBenar_(raw, map, answers);
    const now = new Date();
    const oldBenar = Number(row[S.BENAR]) || 0;
    const capai = c.benar > oldBenar ? now : (row[S.CAPAI] || now);
    sh.getRange(own.idx + 1, S.ANS + 1, 1, 7)
      .setValues([[JSON.stringify(answers), c.benar, c.terjawab, 'MENGERJAKAN', row[S.MULAI], now, capai]]);
    values[own.idx][S.ANS] = JSON.stringify(answers);
    values[own.idx][S.BENAR] = c.benar;
    values[own.idx][S.CAPAI] = capai;
    return { ok: true, values: values };
  });
  if (!res.values) return res;
  const board = buildBoard_(quiz.id, res.values);
  putBoardCache_(quiz.id, board);
  return { ok: true, board: board.list, maxDisplay: quiz.maxDisplay };
}

function apiSubmit_(b) {
  const quiz = getQuiz_(b.quizId);
  const raw = getRawQuestions_(quiz.id);
  const res = withLock_(() => {
    const sh = sheet_(SH.SESI);
    const values = sh.getDataRange().getValues();
    const own = getOwnSession_(values, b);
    if (own.error) return own.error;
    const row = own.row;
    const map = parseJson_(row[S.MAP], {});
    const answers = mergeAnswers_(parseJson_(row[S.ANS], []), b.answers, raw.length);
    const c = countBenar_(raw, map, answers);
    const now = new Date();

    if (str_(row[S.STATUS]) !== 'SELESAI') {
      const oldBenar = Number(row[S.BENAR]) || 0;
      const capai = c.benar > oldBenar ? now : (row[S.CAPAI] || now);
      sh.getRange(own.idx + 1, S.ANS + 1, 1, 8)
        .setValues([[JSON.stringify(answers), c.benar, c.terjawab, 'SELESAI', row[S.MULAI], now, capai, now]]);
      values[own.idx][S.BENAR] = c.benar;
      values[own.idx][S.STATUS] = 'SELESAI';
      values[own.idx][S.CAPAI] = capai;

      const labels = ['A', 'B', 'C', 'D'];
      const rincian = raw.map((q, i) => {
        const a = answers[i];
        if (a === null) return (i + 1) + ':KOSONG';
        const orig = (map[i] || [0, 1, 2, 3])[a];
        return (i + 1) + ':' + labels[orig] + (orig === q.key ? '(benar)' : '(salah)');
      }).join(', ');
      const total = raw.length;
      sheet_(SH.HASIL).appendRow([now, quiz.id, quiz.title, str_(row[S.KELAS]), Number(row[S.ABSEN]),
        str_(row[S.NAMA]), total, c.benar, c.terjawab - c.benar, total - c.terjawab,
        total ? Math.round(c.benar / total * 100) : 0, rincian]);
    }
    return { ok: true, values: values, benar: c.benar, total: raw.length, terjawab: c.terjawab, submittedAt: now };
  });
  if (!res.values) return res;
  const board = buildBoard_(quiz.id, res.values);
  putBoardCache_(quiz.id, board);
  return {
    ok: true,
    benar: res.benar,
    total: res.total,
    salah: res.total - res.benar,
    nilai: res.total ? Math.round(res.benar / res.total * 100) : 0,
    submitDate: Utilities.formatDate(res.submittedAt, Session.getScriptTimeZone(), 'dd MMM yyyy'),
    board: board.list,
    maxDisplay: quiz.maxDisplay
  };
}

// ==========================================
// LEADERBOARD (rank saja, tanpa skor)
// Urutan: jumlah benar terbanyak, lalu yang LEBIH DULU mencapai jumlah benar itu.
// ==========================================
function buildBoard_(quizId, values, withDetail) {
  const target = clean_(quizId);
  const rows = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (clean_(r[S.QUIZ]) !== target) continue;
    if (isTeacherRecord_(r[S.KELAS], r[S.NAMA])) continue;
    rows.push({
      n: str_(r[S.NAMA]),
      k: str_(r[S.KELAS]),
      a: Number(r[S.ABSEN]),
      b: Number(r[S.BENAR]) || 0,
      t: toMs_(r[S.CAPAI]) || toMs_(r[S.MULAI]),
      s: str_(r[S.STATUS]) === 'SELESAI' ? 1 : 0,
      j: Number(r[S.TERJAWAB]) || 0
    });
  }
  rows.sort((x, y) => (y.b - x.b) || (x.t - y.t));
  const list = rows.map((x, i) => {
    const o = { r: i + 1, n: x.n, k: x.k, a: x.a, s: x.s };
    if (withDetail) { o.b = x.b; o.j = x.j; }
    return o;
  });
  return { list: list };
}

function putBoardCache_(quizId, board) {
  try { CacheService.getScriptCache().put('BOARD_' + clean_(quizId), JSON.stringify(board), 8); } catch (e) {}
}

function apiLeaderboard_(b) {
  const quiz = getQuiz_(b.quizId);
  const ck = 'BOARD_' + clean_(quiz.id);
  const hit = CacheService.getScriptCache().get(ck);
  let board = hit ? JSON.parse(hit) : null;
  if (!board) {
    board = buildBoard_(quiz.id, sheet_(SH.SESI).getDataRange().getValues());
    putBoardCache_(quiz.id, board);
  }
  return { ok: true, board: board.list, maxDisplay: quiz.maxDisplay };
}

// ==========================================
// API GURU (PIN disimpan di Script Properties)
// ==========================================
function apiTeacherLogin_(b) {
  const pin = PropertiesService.getScriptProperties().getProperty('TEACHER_PIN') || DEFAULT_TEACHER_PIN;
  if (str_(b.pin) !== pin) {
    Utilities.sleep(800);
    return { ok: false, message: 'PIN guru salah.' };
  }
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put('T_' + token, '1', 21600);
  return { ok: true, token: token };
}

function requireTeacher_(b) {
  if (!b.token || !CacheService.getScriptCache().get('T_' + b.token)) {
    throw new Error('Sesi guru berakhir. Silakan masuk Mode Guru lagi.');
  }
}

function fmt_(v) {
  if (!(v instanceof Date)) return str_(v);
  return Utilities.formatDate(v, Session.getScriptTimeZone(), 'dd/MM HH:mm');
}

function apiTeacherData_(b) {
  requireTeacher_(b);
  const quizzes = getQuizList_().map(q => ({ id: q.id, title: q.title, active: q.active }));
  const quizId = b.quizId || (quizzes[0] && quizzes[0].id);
  if (!quizId) return { ok: true, quizzes: [], students: [], logs: [] };
  const raw = getRawQuestions_(quizId);
  const values = sheet_(SH.SESI).getDataRange().getValues();
  const board = buildBoard_(quizId, values, true).list;
  const rankOf = {};
  board.forEach(x => { rankOf[x.k + '|' + x.a] = x.r; });

  // Hitung upaya login DITOLAK per absen
  const logVals = sheet_(SH.LOG).getDataRange().getValues();
  const target = clean_(quizId);
  const rejected = {};
  const logs = [];
  for (let i = logVals.length - 1; i >= 1; i--) {
    const r = logVals[i];
    if (clean_(r[1]) !== target) continue;
    const k = str_(r[2]) + '|' + Number(r[3]);
    if (str_(r[6]) === 'DITOLAK') rejected[k] = (rejected[k] || 0) + 1;
    if (logs.length < 500) {
      logs.push({ waktu: fmt_(r[0]), kelas: str_(r[2]), absen: Number(r[3]), typed: str_(r[4]),
                  registered: str_(r[5]), hasil: str_(r[6]), device: str_(r[7]) });
    }
  }

  const students = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    if (clean_(r[S.QUIZ]) !== target) continue;
    const k = str_(r[S.KELAS]) + '|' + Number(r[S.ABSEN]);
    const benar = Number(r[S.BENAR]) || 0;
    students.push({
      kelas: str_(r[S.KELAS]),
      absen: Number(r[S.ABSEN]),
      nama: str_(r[S.NAMA]),
      status: str_(r[S.STATUS]),
      terjawab: Number(r[S.TERJAWAB]) || 0,
      benar: benar,
      nilai: raw.length ? Math.round(benar / raw.length * 100) : 0,
      rank: rankOf[k] || '-',
      mulai: fmt_(r[S.MULAI]),
      update: fmt_(r[S.UPDATE]),
      unlocked: str_(r[S.DEVICE]) === '',
      ditolak: rejected[k] || 0
    });
  }
  students.sort((x, y) => (x.kelas < y.kelas ? -1 : x.kelas > y.kelas ? 1 : x.absen - y.absen));
  return { ok: true, quizId: quizId, quizzes: quizzes, totalSoal: raw.length, students: students,
           board: board, logs: logs, kelas: KELAS_LIST };
}

function apiTeacherAction_(b) {
  requireTeacher_(b);
  const key = sessionKey_(b.quizId, b.kelas, b.absen);
  const result = withLock_(() => {
    const sh = sheet_(SH.SESI);
    const values = sh.getDataRange().getValues();
    const idx = findSessionRow_(values, key);
    if (idx < 0) return { ok: false, message: 'Data siswa tidak ditemukan.' };
    const nama = str_(values[idx][S.NAMA]);

    if (b.op === 'unlock') {
      sh.getRange(idx + 1, S.DEVICE + 1).setValue('');
      writeLog_(b.quizId, b.kelas, b.absen, '-', nama, 'GURU: BUKA KUNCI', '', '');
      return { ok: true, message: 'Kunci ' + nama + ' dibuka. Siswa bisa login lagi (jawaban tetap).' };
    }
    if (b.op === 'delete') {
      sh.deleteRow(idx + 1);
      const shH = sheet_(SH.HASIL);
      const hv = shH.getDataRange().getValues();
      for (let i = hv.length - 1; i >= 1; i--) {
        if (clean_(hv[i][1]) === clean_(b.quizId) && clean_(hv[i][3]) === clean_(b.kelas) &&
            Number(hv[i][4]) === Number(b.absen)) shH.deleteRow(i + 1);
      }
      writeLog_(b.quizId, b.kelas, b.absen, '-', nama, 'GURU: HAPUS JAWABAN', '', '');
      return { ok: true, message: 'Jawaban ' + nama + ' dihapus. Siswa bisa mulai dari awal.' };
    }
    return { ok: false, message: 'Aksi guru tidak dikenal.' };
  });
  CacheService.getScriptCache().remove('BOARD_' + clean_(b.quizId));
  return result;
}
