/* =====================================================
   PUSH RANK MTK - FRONTEND (GitHub Pages) + GAS REST API
   ===================================================== */
var CFG = window.PRM_CONFIG || {};
var API_URL = CFG.API_URL;
var WA_NUMBER = CFG.WA_NUMBER || '6285747484653';
var LABELS = ['A', 'B', 'C', 'D'];

var appData = { kelas: [], quizzes: [], maxAbsen: 32 };
var sess = null;              // sesi siswa aktif
var listQuestions = [];
var answers = [];             // jawaban terkunci (indeks tampilan)
var tempSelectedAnswers = [];
var currentIndex = 0;
var isQuizSubmitted = false;
var resultData = null;
var board = [];               // leaderboard penuh (rank global)
var currentPayload = {};      // dipakai helper lama (nama & kelas)
var lastKnownTierLevel = -1;
var audioCtx = null;
var lbPrefs = loadJSON('PRM_LB_PREFS', { limit: 5, classes: [], minimized: false });

var deviceId = localStorage.getItem('PRM_DEVICE');
if (!deviceId) {
  deviceId = 'd' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  localStorage.setItem('PRM_DEVICE', deviceId);
}

document.addEventListener('DOMContentLoaded', function () {
  initThemeMode();
  document.getElementById('link-wa-login').href = waLink('Halo Pak Puguh, saya ingin bertanya tentang kuis PUSH RANK MTK.');
  muatDataAwal();
});

/* ---------- UTIL ---------- */
function loadJSON(k, fb) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? fb : v; } catch (e) { return fb; } }
function saveJSON(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function fmtOpt(t) { return esc(t).replace(/\n/g, '<br>'); }
function isBlank(v) { return v === null || v === undefined; }
function waLink(text) { return 'https://wa.me/' + WA_NUMBER + '?text=' + encodeURIComponent(text); }
function show(id) { document.getElementById(id).classList.remove('hidden'); }
function hide(id) { document.getElementById(id).classList.add('hidden'); }
function typeset() { if (window.MathJax && MathJax.typesetPromise) MathJax.typesetPromise().catch(function () {}); }

function toast(msg, ms) {
  var t = document.getElementById('toast');
  t.innerText = msg; t.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(function () { t.classList.add('hidden'); }, ms || 2600);
}

function api(action, data, retries) {
  if (retries === undefined) retries = 2;
  var body = Object.assign({ action: action }, data || {});
  var ctrl = window.AbortController ? new AbortController() : null;
  var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, 30000) : null;
  return fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(body),
    redirect: 'follow',
    signal: ctrl ? ctrl.signal : undefined
  }).then(function (r) {
    if (timer) clearTimeout(timer);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }).catch(function (err) {
    if (timer) clearTimeout(timer);
    if (retries > 0) {
      return new Promise(function (res) { setTimeout(res, 1500); }).then(function () { return api(action, data, retries - 1); });
    }
    throw new Error('Koneksi ke server gagal. Periksa internet lalu coba lagi.');
  });
}

/* ---------- MODAL SERBAGUNA ---------- */
function openModal(html, cls) {
  var box = document.getElementById('modal-box');
  box.className = 'modal-box ' + (cls || '');
  box.innerHTML = html;
  show('modal');
  typeset();
}
function closeModal() { hide('modal'); }
function confirmModal(title, htmlMsg, okText, onOk, cancelText) {
  openModal('<h3>' + title + '</h3><div style="font-size:14px; line-height:1.6;">' + htmlMsg + '</div>' +
    '<div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">' + (cancelText || 'Batal') + '</button>' +
    '<button class="btn btn-primary" id="modal-ok">' + okText + '</button></div>');
  document.getElementById('modal-ok').onclick = function () { closeModal(); onOk(); };
}
function infoModal(title, htmlMsg, extraHtml) {
  openModal('<h3>' + title + '</h3><div style="font-size:14px; line-height:1.6; text-align:center;">' + htmlMsg + '</div>' +
    (extraHtml || '') + '<div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Tutup</button></div>');
}

/* ---------- TEMA ---------- */
function initThemeMode() { applyThemeMode(localStorage.getItem('PUSHRANK_THEME') || 'dark'); }
function toggleThemeMode() {
  var next = document.documentElement.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
  localStorage.setItem('PUSHRANK_THEME', next);
  applyThemeMode(next);
}
function applyThemeMode(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  var btn = document.getElementById('btn-theme-toggle');
  if (btn) btn.innerText = theme === 'dark' ? '☀️' : '🌙';
}

/* =====================================================
   LOGIN
   ===================================================== */
function muatDataAwal() {
  if (!API_URL || API_URL.indexOf('GANTI_DENGAN') >= 0) {
    document.getElementById('loading-text').classList.remove('loading-dots');
    document.getElementById('loading-text').innerHTML = '⚠️ URL API belum diisi di <b>config.js</b>.';
    return;
  }
  api('init').then(function (res) {
    if (!res.ok) throw new Error(res.message);
    appData = res;
    var selK = document.getElementById('select-kelas');
    selK.innerHTML = '<option value="">-- Pilih Kelas --</option>' +
      res.kelas.map(function (k) { return '<option value="' + k + '">Kelas ' + k + '</option>'; }).join('');
    var selA = document.getElementById('select-absen');
    var h = '<option value="">-- Pilih Nomor Absen --</option>';
    for (var i = 1; i <= res.maxAbsen; i++) h += '<option value="' + i + '">' + i + '</option>';
    selA.innerHTML = h;

    var last = loadJSON('PRM_LAST', null);
    if (last && last.quizId) {
      document.getElementById('loading-text').innerText = 'Melanjutkan sesi kamu';
      return kirimLogin(last, true);
    }
    tampilkanLogin();
  }).catch(function (err) {
    var el = document.getElementById('loading-text');
    el.classList.remove('loading-dots');
    el.innerHTML = '⚠️ ' + esc(err.message) + '<br><br><button class="btn btn-primary" onclick="location.reload()">Coba Lagi</button>';
  });
}

function tampilkanLogin() {
  hide('screen-loading');
  show('screen-login');
}

function onKelasChanged() {
  var kelas = document.getElementById('select-kelas').value;
  var sel = document.getElementById('select-ujian');
  if (!kelas) {
    sel.innerHTML = '<option value="">-- Pilih Kelas Terlebih Dahulu --</option>';
    sel.disabled = true;
    return;
  }
  var list = appData.quizzes.filter(function (q) {
    return !q.target.length || q.target.indexOf('ALL') >= 0 || q.target.indexOf(kelas) >= 0;
  });
  if (!list.length) {
    sel.innerHTML = '<option value="">-- Belum ada kuis aktif --</option>';
    sel.disabled = true;
    return;
  }
  sel.innerHTML = (list.length > 1 ? '<option value="">-- Pilih Kuis --</option>' : '') +
    list.map(function (q) { return '<option value="' + esc(q.id) + '">' + esc(q.title) + '</option>'; }).join('');
  sel.disabled = false;
}

function rapikanNama(n) {
  return String(n || '').replace(/\s+/g, ' ').trim().toLowerCase()
    .replace(/(^|[\s'-])([a-z])/g, function (m, p, c) { return p + c.toUpperCase(); });
}

function mulaiLogin() {
  var kelas = document.getElementById('select-kelas').value;
  var absen = document.getElementById('select-absen').value;
  var nama = rapikanNama(document.getElementById('input-nama').value);
  var quizId = document.getElementById('select-ujian').value;
  var errEl = document.getElementById('login-error');
  errEl.classList.add('hidden');

  if (!kelas) return showLoginError('Pilih kelas terlebih dahulu.');
  if (!absen) return showLoginError('Pilih nomor absen terlebih dahulu.');
  if (nama.replace(/[^A-Za-z]/g, '').length < 7) {
    show('nama-error');
    document.getElementById('input-nama').focus();
    return;
  }
  if (!quizId) return showLoginError('Pilih kuis terlebih dahulu.');

  document.getElementById('input-nama').value = nama;
  confirmModal('⚠️ Pastikan Ini Kamu',
    '<div class="warn-box" style="margin:6px 0 12px;">Pastikan kamu login dengan <b>namamu sendiri</b>. Jika sudah pernah masuk, kamu <b>tidak bisa masuk lagi</b>.</div>' +
    '<div style="text-align:center;"><div style="font-size:18px; font-weight:900; word-break:break-word;">' + esc(nama) + '</div>' +
    '<div style="color:var(--muted); font-weight:700;">Kelas ' + esc(kelas) + '</div></div>',
    'Ya, ini benar saya',
    function () { kirimLogin({ quizId: quizId, kelas: kelas, absen: Number(absen), nama: nama }, false); },
    'Periksa lagi');
}

function showLoginError(msg) {
  var el = document.getElementById('login-error');
  el.innerText = msg;
  el.classList.remove('hidden');
}

function setBtnMasuk(loading) {
  var b = document.getElementById('btn-masuk');
  b.disabled = loading;
  b.innerText = loading ? 'Memeriksa data...' : 'MASUK DRILL SOAL';
}

function kirimLogin(data, isAuto) {
  setBtnMasuk(true);
  return api('login', {
    quizId: data.quizId, kelas: data.kelas, absen: data.absen, nama: data.nama,
    deviceId: deviceId, ua: navigator.userAgent
  }).then(function (res) {
    setBtnMasuk(false);
    if (!res.ok) {
      if (isAuto) { localStorage.removeItem('PRM_LAST'); tampilkanLogin(); }
      if (res.code === 'LOCKED') return tampilkanDitolak(data);
      if (res.code === 'NAME') { show('nama-error'); return; }
      return showLoginError(res.message || 'Login gagal.');
    }
    saveJSON('PRM_LAST', { quizId: data.quizId, kelas: data.kelas, absen: data.absen, nama: res.session.nama });
    mulaiSesi(res.session);
  }).catch(function (err) {
    setBtnMasuk(false);
    if (isAuto) {
      var el = document.getElementById('loading-text');
      el.classList.remove('loading-dots');
      el.innerHTML = '⚠️ ' + esc(err.message) + '<br><br><button class="btn btn-primary" onclick="location.reload()">Coba Lagi</button>';
      return;
    }
    showLoginError(err.message);
  });
}

function tampilkanDitolak(data) {
  var quiz = appData.quizzes.find(function (q) { return q.id === data.quizId; });
  var text = 'Halo Pak Puguh, saya ' + data.nama + ' dari kelas ' + data.kelas +
    '. Saya tidak bisa masuk ke kuis "' + (quiz ? quiz.title : data.quizId) + '". Mohon dibantu agar bisa login lagi.';
  openModal('<div class="fb-icon">🔒</div><h3>Tidak Bisa Masuk</h3>' +
    '<div style="text-align:center; font-size:14px; line-height:1.6;">Kamu sudah pernah masuk ke kuis ini.<br>Hubungi Pak Puguh jika ingin masuk lagi.</div>' +
    '<div class="modal-actions" style="flex-direction:column;">' +
    '<a class="btn-wa" href="' + waLink(text) + '" target="_blank" rel="noopener">💬 Chat WhatsApp Pak Puguh</a>' +
    '<button class="btn btn-secondary" onclick="closeModal()">Tutup</button></div>');
}

/* =====================================================
   SESI UJIAN
   ===================================================== */
function sessKey() { return sess ? (sess.quizId + '|' + sess.kelas + '|' + sess.absen) : ''; }

function mulaiSesi(s) {
  sess = s;
  listQuestions = s.questions;
  currentPayload = { name: s.nama, className: s.kelas, absen: s.absen, quizTitle: s.quizTitle };

  // gabungkan jawaban server + jawaban lokal yang belum sempat terkirim
  var local = loadJSON('PRM_ANS_' + sessKey(), null);
  answers = listQuestions.map(function (_, i) {
    if (!isBlank(s.answers[i])) return s.answers[i];
    if (local && local.answers && !isBlank(local.answers[i])) return local.answers[i];
    return null;
  });
  tempSelectedAnswers = (local && local.temp) ? local.temp.slice() : [];
  answers.forEach(function (a, i) { if (!isBlank(a)) tempSelectedAnswers[i] = a; });
  isQuizSubmitted = s.status === 'SELESAI';
  lastKnownTierLevel = -1;

  hide('screen-loading'); hide('screen-login');
  show('btn-top-exit');
  initGridNav();
  buildLbFilters();
  applyLbMinimized();
  perbaruiKartuBadgeSiswa(false);
  updateProgress();

  var firstOpen = answers.findIndex(function (a) { return isBlank(a); });
  currentIndex = (local && typeof local.idx === 'number') ? local.idx : (firstOpen >= 0 ? firstOpen : 0);
  if (currentIndex >= listQuestions.length) currentIndex = 0;

  if (isQuizSubmitted) {
    var benar = hitungBenar();
    tampilkanHasil({
      benar: benar, total: listQuestions.length, salah: listQuestions.length - benar,
      nilai: Math.round(benar / listQuestions.length * 100), submitDate: ''
    });
    refreshLeaderboard();
    return;
  }

  show('screen-exam'); show('bottom-bar');
  hide('submitted-notice-banner');
  renderSoal(currentIndex);
  // kirim jawaban lokal yang tertunda (jika ada), sekaligus mengambil leaderboard
  if (answers.some(function (a, i) { return !isBlank(a) && isBlank(s.answers[i]); })) syncAnswers();
  else refreshLeaderboard();
}

function simpanLokal() {
  if (!sess) return;
  saveJSON('PRM_ANS_' + sessKey(), { answers: answers, temp: tempSelectedAnswers, idx: currentIndex });
}

function hitungBenar() {
  var n = 0;
  answers.forEach(function (a, i) { if (!isBlank(a) && listQuestions[i] && a === listQuestions[i].correct) n++; });
  return n;
}

function hitungTierLokalSaatIni() {
  if (!listQuestions.length) return getTierInfoClient(0);
  return getTierInfoClient(Math.round(hitungBenar() / listQuestions.length * 100));
}

function updateProgress() {
  var locked = answers.filter(function (a) { return !isBlank(a); }).length;
  var pct = listQuestions.length ? Math.round(locked / listQuestions.length * 100) : 0;
  document.getElementById('disp-percent').innerText = pct + '% (' + locked + '/' + listQuestions.length + ' Terkunci)';
  document.getElementById('progress-bar-fill').style.width = pct + '%';
}

function renderSoal(index) {
  currentIndex = index;
  var q = listQuestions[index];
  var locked = isQuizSubmitted || !isBlank(answers[index]);

  document.getElementById('disp-no').innerText = 'SOAL ' + (index + 1);
  document.getElementById('disp-progress').innerText = 'Soal ' + (index + 1) + ' dari ' + listQuestions.length;

  var badge = document.getElementById('disp-lock-badge');
  if (!isBlank(answers[index])) {
    badge.innerHTML = answers[index] === q.correct ? '<span style="color:var(--success);">✔ BENAR</span>' : '<span style="color:var(--danger);">✖ KURANG TEPAT</span>';
  } else if (isQuizSubmitted) {
    badge.innerHTML = '<span style="color:var(--danger);">TIDAK DIJAWAB</span>';
  } else if (!isBlank(tempSelectedAnswers[index])) {
    badge.innerHTML = '<span style="color:var(--gold-text);">⏳ BELUM DIKUNCI</span>';
  } else {
    badge.innerHTML = '<span style="color:var(--muted);">BELUM DIJAWAB</span>';
  }

  var htmlSoal = '<div>' + (q.text || '') + '</div>';
  if (q.img) htmlSoal += '<div style="text-align:center; margin:14px 0;"><img src="' + esc(q.img) + '" style="max-width:100%; max-height:300px; border-radius:12px; border:1px solid var(--border);" alt="Gambar Soal"></div>';
  document.getElementById('disp-soal').innerHTML = htmlSoal;

  var active = locked ? answers[index] : tempSelectedAnswers[index];
  var html = '';
  q.options.forEach(function (opt, o) {
    var cls = '', tag = '';
    if (locked) {
      cls = 'locked';
      if (o === q.correct && (!isBlank(answers[index]) || isQuizSubmitted)) {
        cls += ' ans-correct';
        tag = '<span class="opt-tag" style="color:var(--success);">✔ Jawaban benar</span>';
      }
      if (o === answers[index] && o !== q.correct) {
        cls += ' ans-wrong';
        tag = '<span class="opt-tag" style="color:var(--danger);">✖ Jawabanmu</span>';
      }
    } else if (active === o) {
      cls = 'selected-temp';
    }
    var img = opt.img ? '<div style="margin-top:6px;"><img src="' + esc(opt.img) + '" style="max-width:100%; max-height:180px; border-radius:8px; border:1px solid var(--border);"></div>' : '';
    html += '<div class="option-card ' + cls + '" ' + (locked ? '' : 'onclick="pilihOpsiSementara(' + o + ')"') + '>' +
      '<div class="option-indicator">' + LABELS[o] + '</div>' +
      '<div style="flex:1;"><div>' + fmtOpt(opt.text) + tag + '</div>' + img + '</div></div>';
  });
  document.getElementById('disp-options').innerHTML = html;

  var area = document.getElementById('lock-action-area');
  if (isQuizSubmitted) {
    area.innerHTML = '';
  } else if (locked) {
    area.innerHTML = '<div class="locked-status-pill">✅ Jawaban (' + LABELS[answers[index]] + ') sudah dikunci</div>';
  } else if (!isBlank(tempSelectedAnswers[index])) {
    area.innerHTML = '<button type="button" class="btn-lock-answer" onclick="kunciJawabanSoalIni()">🔒 KUNCI JAWABAN (' + LABELS[tempSelectedAnswers[index]] + ')</button>';
  } else {
    area.innerHTML = '<button type="button" class="btn-lock-answer" disabled>🔒 Pilih Opsi Dahulu Untuk Mengunci Jawaban</button>';
  }

  document.getElementById('btn-prev').disabled = index === 0;
  var next = document.getElementById('btn-next');
  if (index === listQuestions.length - 1) {
    next.innerText = isQuizSubmitted ? 'Ke Kartu Hasil' : 'Cek & Kirim Final';
    next.className = 'btn btn-success';
  } else {
    next.innerText = 'Next';
    next.className = 'btn btn-primary';
  }
  simpanLokal();
  updateNavGridStatus();
  typeset();
}

function pilihOpsiSementara(o) {
  if (isQuizSubmitted || !isBlank(answers[currentIndex])) return;
  tempSelectedAnswers[currentIndex] = o;
  renderSoal(currentIndex);
}

function kunciJawabanSoalIni() {
  if (isQuizSubmitted || !isBlank(answers[currentIndex])) return;
  var chosen = tempSelectedAnswers[currentIndex];
  if (isBlank(chosen)) return toast('Pilih salah satu opsi dulu ya!');

  answers[currentIndex] = chosen;
  simpanLokal();
  renderSoal(currentIndex);
  updateProgress();
  syncAnswers();
  tampilkanPembahasan(currentIndex);
}

/* ---------- POP UP BENAR / SALAH ---------- */
function tampilkanPembahasan(i) {
  var q = listQuestions[i];
  var chosen = answers[i];
  var isLast = i === listQuestions.length - 1;
  var btn = '<div class="modal-actions"><button class="btn btn-primary" onclick="lanjutSetelahPembahasan()">' +
    (isLast ? 'Lanjut ke Pemeriksaan Akhir ➜' : 'Lanjut ➜') + '</button></div>';

  if (chosen === q.correct) {
    playCorrectSound();
    openModal('<div class="fb-icon">🎉</div><h3>Jawaban Kamu Benar!</h3>' +
      '<div style="text-align:center; color:var(--muted); font-size:14px;">Mantap! Pertahankan, terus push rank!</div>' + btn, 'fb-correct');
    return;
  }

  playWrongSound();
  var optHtml = function (o) {
    var op = q.options[o];
    return '<b>' + LABELS[o] + '.</b> ' + fmtOpt(op.text) + (op.img ? '<br><img src="' + esc(op.img) + '">' : '');
  };
  openModal('<div class="fb-icon">😅</div><h3>Jawaban Kamu Kurang Tepat</h3>' +
    '<div class="fb-block"><div class="fb-label">Soal No. ' + (i + 1) + '</div><div>' + (q.text || '') + '</div>' +
    (q.img ? '<img src="' + esc(q.img) + '">' : '') + '</div>' +
    '<div class="fb-block wrong"><div class="fb-label" style="color:var(--danger);">✖ Jawaban yang kamu pilih</div>' + optHtml(chosen) + '</div>' +
    '<div class="fb-block right"><div class="fb-label" style="color:var(--success);">✔ Jawaban yang seharusnya benar</div>' + optHtml(q.correct) + '</div>' +
    '<div style="font-size:12.5px; color:var(--muted); margin-top:10px; text-align:center;">Coba cari tahu kenapa jawaban itu yang benar ya! 💪</div>' + btn, 'fb-wrong');
}

function lanjutSetelahPembahasan() {
  closeModal();
  perbaruiKartuBadgeSiswa(true);
  if (currentIndex < listQuestions.length - 1) {
    renderSoal(currentIndex + 1);
    window.scrollTo({ top: document.getElementById('question-main-card').offsetTop - 70, behavior: 'smooth' });
  } else {
    bukaHalamanReview();
  }
}

function playTone(freqs, type, dur, gap, vol) {
  try {
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return;
    if (!audioCtx) audioCtx = new C();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    var now = audioCtx.currentTime;
    freqs.forEach(function (f, k) {
      var o = audioCtx.createOscillator(), g = audioCtx.createGain();
      var t = now + k * gap;
      o.type = type; o.frequency.setValueAtTime(f, t);
      g.gain.setValueAtTime(vol, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      o.connect(g); g.connect(audioCtx.destination);
      o.start(t); o.stop(t + dur + 0.02);
    });
  } catch (e) {}
}
function playCorrectSound() { playLockClickSound(); playTone([659.25, 783.99, 1046.5], 'triangle', 0.22, 0.09, 0.3); }
function playWrongSound() { playTone([220, 164.81], 'sawtooth', 0.28, 0.16, 0.18); }

/* ---------- SINKRON JAWABAN KE SERVER ---------- */
var syncBusy = false, syncAgain = false, syncTimer = null;
function setSyncStatus(t) { var el = document.getElementById('sync-status'); if (el) el.innerText = t; }

function syncAnswers() {
  if (!sess || isQuizSubmitted) return;
  if (syncBusy) { syncAgain = true; return; }
  syncBusy = true; syncAgain = false;
  clearTimeout(syncTimer);
  setSyncStatus('⏳ Menyimpan jawaban...');
  api('lock', { quizId: sess.quizId, kelas: sess.kelas, absen: sess.absen, deviceId: deviceId, answers: answers }, 1)
    .then(function (res) {
      syncBusy = false;
      if (!res.ok) return handleSesiError(res);
      setSyncStatus('☁️ Semua jawaban tersimpan');
      if (res.board) setBoard(res.board, res.maxDisplay);
      if (syncAgain) syncAnswers();
    })
    .catch(function () {
      syncBusy = false;
      setSyncStatus('⚠️ Gagal menyimpan, mencoba lagi otomatis...');
      syncTimer = setTimeout(syncAnswers, 5000);
    });
}

function handleSesiError(res) {
  if (res.code === 'RESET' || res.code === 'LOCKED') {
    bersihkanSesiLokal();
    infoModal('Sesi Berakhir', esc(res.message));
    kembaliKeLoginAwal();
    return;
  }
  toast(res.message || 'Terjadi kesalahan.');
}

/* ---------- NAVIGASI ---------- */
function initGridNav() {
  var c = document.getElementById('grid-container');
  c.innerHTML = '';
  for (var i = 0; i < listQuestions.length; i++) {
    var b = document.createElement('div');
    b.id = 'num-btn-' + i; b.className = 'num-btn'; b.innerText = i + 1;
    b.setAttribute('onclick', 'jumpToSoal(' + i + ')');
    c.appendChild(b);
  }
}
function numBtnClass(i) {
  if (!isBlank(answers[i])) return answers[i] === listQuestions[i].correct ? 'done' : 'done-wrong';
  if (!isBlank(tempSelectedAnswers[i])) return 'draft-picked';
  return '';
}
function updateNavGridStatus() {
  for (var i = 0; i < listQuestions.length; i++) {
    var b = document.getElementById('num-btn-' + i);
    if (!b) continue;
    b.className = 'num-btn ' + (i === currentIndex ? 'active' : numBtnClass(i));
  }
}
function nextSoal() {
  if (currentIndex < listQuestions.length - 1) renderSoal(currentIndex + 1);
  else if (isQuizSubmitted) kembaliKeKartuHasil();
  else bukaHalamanReview();
}
function prevSoal() { if (currentIndex > 0) renderSoal(currentIndex - 1); }
function jumpToSoal(i) { renderSoal(i); hide('grid-container'); }
function toggleGrid() { document.getElementById('grid-container').classList.toggle('hidden'); }

function bukaHalamanReview() {
  hide('screen-exam'); hide('bottom-bar'); show('screen-review');
  var c = document.getElementById('review-grid-container');
  c.innerHTML = '';
  var kosong = 0;
  for (var i = 0; i < listQuestions.length; i++) {
    var b = document.createElement('div');
    b.className = 'num-btn ' + numBtnClass(i);
    b.innerText = i + 1;
    b.setAttribute('onclick', 'kembaliKeSoalNomor(' + i + ')');
    if (isBlank(answers[i])) kosong++;
    c.appendChild(b);
  }
  var w = document.getElementById('unlocked-warning-box');
  if (kosong > 0) {
    w.classList.remove('hidden');
    w.innerText = '⚠️ Masih ada ' + kosong + ' soal yang belum dikunci. Klik nomor yang belum berwarna untuk mengerjakannya.';
  } else w.classList.add('hidden');
  var btn = document.getElementById('btn-submit-final');
  btn.disabled = false; btn.innerText = 'Kirim Jawaban Final';
  document.getElementById('btn-review-back').disabled = false;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function kembaliKeUjian() { hide('screen-review'); show('screen-exam'); show('bottom-bar'); }
function kembaliKeSoalNomor(i) { kembaliKeUjian(); renderSoal(i); }

function konfirmasiKirimFinal() {
  var kosong = answers.filter(isBlank).length;
  var msg = kosong > 0
    ? '<div class="warn-box">Masih ada <b>' + kosong + ' soal</b> yang belum dikunci dan akan dihitung <b>salah</b>.</div>Tetap kirim jawaban final sekarang?'
    : 'Semua soal sudah dikunci. Kirim jawaban final sekarang? Setelah dikirim, jawaban tidak bisa diubah.';
  confirmModal('Kirim Jawaban Final?', msg, 'Ya, Kirim', eksekusiPengirimanJawaban, 'Kembali');
}

function eksekusiPengirimanJawaban() {
  var btn = document.getElementById('btn-submit-final');
  btn.disabled = true; btn.innerText = 'Mengirim Jawaban...';
  document.getElementById('btn-review-back').disabled = true;
  api('submit', { quizId: sess.quizId, kelas: sess.kelas, absen: sess.absen, deviceId: deviceId, answers: answers })
    .then(function (res) {
      if (!res.ok) {
        btn.disabled = false; btn.innerText = 'Kirim Jawaban Final';
        document.getElementById('btn-review-back').disabled = false;
        return handleSesiError(res);
      }
      isQuizSubmitted = true;
      sess.status = 'SELESAI';
      localStorage.removeItem('PRM_ANS_' + sessKey());
      setBoard(res.board, res.maxDisplay);
      hide('screen-review');
      tampilkanHasil(res);
      playFierceRankUpSound();
    })
    .catch(function (err) {
      btn.disabled = false; btn.innerText = 'Kirim Jawaban Final';
      document.getElementById('btn-review-back').disabled = false;
      infoModal('Gagal Mengirim', esc(err.message) + '<br>Jawabanmu tetap aman di HP ini. Coba kirim lagi.');
    });
}

/* =====================================================
   KARTU HASIL
   ===================================================== */
function tampilkanHasil(res) {
  resultData = res;
  hide('screen-exam'); hide('bottom-bar'); hide('screen-review');
  show('screen-result');
  renderFinalResultScreen(res);
  var t = getTierInfoClient(res.nilai);
  var logo = t.logo ? '<img src="' + t.logo + '" style="width:16px; height:16px; object-fit:contain; vertical-align:middle; margin-right:4px;">' : '';
  document.getElementById('submitted-stats-summary').innerHTML =
    'Tier: <span class="tier-badge" style="background-color:' + t.color + ';">' + logo + t.name + '</span> | <b>' +
    res.benar + ' Benar</b> • <b>' + res.salah + ' Salah</b>';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function renderFinalResultScreen(res) {
  var nilai = Number(res.nilai) || 0;
  var benar = Number(res.benar) || 0;
  var salah = Number(res.salah) || 0;
  var acc = Math.round(benar / Math.max(1, benar + salah) * 100);
  var tier = getTierInfoClient(nilai);

  document.getElementById('victory-quiz-title').innerText = '⚔️ ' + (sess.quizTitle || 'PUSH RANK MTK');
  document.getElementById('victory-date-tag').innerText = res.submitDate || 'Battle Result';
  document.getElementById('victory-student-name').innerText = sess.nama;
  document.getElementById('victory-student-sub').innerText = 'Kelas ' + sess.kelas;
  document.getElementById('victory-achievement-title').innerText = getAchievementTitleClient(nilai);

  document.getElementById('final-my-nilai').innerText = nilai + ' Pts';
  document.getElementById('final-score-sub').innerText = nilai >= 100 ? '🔥 Skor Sempurna' : ('Akurasi ' + acc + '%');

  var snap = document.getElementById('victory-snapshot-card');
  snap.style.borderColor = tier.color;
  snap.style.boxShadow = '0 14px 35px -5px ' + tier.color + '55';
  document.getElementById('victory-pulse-backlight').style.background = 'radial-gradient(circle, ' + tier.color + '88 0%, transparent 72%)';
  var ped = document.getElementById('victory-pedestal-box');
  ped.style.borderColor = tier.color;
  ped.style.boxShadow = '0 0 22px ' + tier.color + '77';
  document.getElementById('victory-badge-holder').innerHTML = tier.logo
    ? '<img src="' + tier.logo + '" class="victory-badge-img" alt="' + tier.name + '">' : '<div style="font-size:44px;">🛡️</div>';
  var rib = document.getElementById('victory-tier-name');
  rib.innerText = tier.name; rib.style.color = tier.color; rib.style.borderColor = tier.color;
  document.getElementById('victory-stars-row').innerHTML = buildStarsHtml(tier.stars, tier.maxStars, 'star-icon victory-star-item');

  document.getElementById('final-hit-text').innerText = '✔ ' + benar + ' BENAR';
  document.getElementById('final-miss-text').innerText = salah + ' SALAH ✖';
  document.getElementById('final-accuracy-badge').innerText = acc + '% WIN RATE';
  document.getElementById('combat-bar-hit').style.width = acc + '%';
  document.getElementById('combat-bar-miss').style.width = (100 - acc) + '%';
  renderRankDiKartu();
}

function renderRankDiKartu() {
  if (!sess) return;
  var me = myEntry();
  document.getElementById('final-my-rank').innerText = me ? '#' + me.r : '#-';
  var kelasList = board.filter(function (x) { return x.k === sess.kelas; });
  var myClassRank = kelasList.findIndex(function (x) { return x.a === sess.absen; }) + 1;
  document.getElementById('final-rank-sub').innerText = board.length
    ? ('dari ' + board.length + ' siswa' + (myClassRank ? ' • #' + myClassRank + ' di ' + sess.kelas : '')) : 'Semua Kelas';

  document.getElementById('in-card-podium-title').innerText = '🏆 TOP 3 KELAS ' + sess.kelas;
  var medals = ['🥇', '🥈', '🥉'], h = '';
  for (var p = 0; p < 3; p++) {
    var it = kelasList[p];
    if (it) {
      h += '<div class="mini-podium-row ' + (p === 0 ? 'mp-1' : '') + '"><div class="mini-podium-name">' + medals[p] + ' ' +
        esc(formatShortNameForPodium(it.n)) + '</div><div class="mini-podium-badge-wrap"><span style="font-size:11px; font-weight:800; color:var(--muted);">#' + it.r + '</span></div></div>';
    } else {
      h += '<div class="mini-podium-row" style="opacity:0.55;"><div class="mini-podium-name" style="font-weight:600; font-style:italic; color:var(--muted);">' +
        medals[p] + ' Menunggu peserta berikutnya...</div></div>';
    }
  }
  document.getElementById('in-card-top3-list').innerHTML = h;
}

function bukaModeTinjauSoal() {
  hide('screen-result'); show('screen-exam'); show('bottom-bar'); show('submitted-notice-banner');
  renderSoal(0);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function kembaliKeKartuHasil() {
  hide('screen-exam'); hide('screen-review'); hide('bottom-bar'); show('screen-result');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* =====================================================
   LEADERBOARD (hanya nama, kelas, rank)
   ===================================================== */
function setBoard(list, maxDisplay) {
  board = list || [];
  if (maxDisplay !== undefined && sess) sess.maxDisplay = maxDisplay;
  renderAllBoards();
}

function refreshLeaderboard() {
  if (!sess) return;
  api('leaderboard', { quizId: sess.quizId }, 1).then(function (res) {
    if (res.ok) setBoard(res.board, res.maxDisplay);
  }).catch(function () {});
}

function myEntry() {
  if (!sess) return null;
  return board.find(function (x) { return x.k === sess.kelas && x.a === sess.absen; }) || null;
}

function limitOptions() {
  var max = (sess && sess.maxDisplay) || 0;
  var opts = [5, 10, 20].filter(function (n) { return !max || n <= max; });
  if (max && opts.indexOf(max) < 0) opts.push(max);
  return { list: opts, allowAll: !max };
}

function buildLbFilters() {
  var lo = limitOptions();
  if (lbPrefs.limit !== 0 && lo.list.indexOf(lbPrefs.limit) < 0 && !lo.allowAll) lbPrefs.limit = lo.list[0];
  if (lbPrefs.limit === 0 && !lo.allowAll) lbPrefs.limit = lo.list[lo.list.length - 1];
  ['exam', 'result'].forEach(function (where) {
    var h = '<div class="lb-filters"><select class="select-field-sm" onchange="setLbLimit(this.value)">';
    lo.list.forEach(function (n) { h += '<option value="' + n + '"' + (lbPrefs.limit === n ? ' selected' : '') + '>Top ' + n + '</option>'; });
    if (lo.allowAll) h += '<option value="0"' + (lbPrefs.limit === 0 ? ' selected' : '') + '>Semua</option>';
    h += '</select><button class="btn-icon-sm" onclick="refreshLeaderboard(); toast(\'Leaderboard diperbarui\')" title="Muat ulang">🔄</button></div>';
    h += '<div class="lb-filters"><span class="chip' + (lbPrefs.classes.length === 0 ? ' on' : '') + '" onclick="toggleLbClass(\'ALL\')">Semua Kelas</span>';
    appData.kelas.forEach(function (k) {
      h += '<span class="chip' + (lbPrefs.classes.indexOf(k) >= 0 ? ' on' : '') + '" onclick="toggleLbClass(\'' + k + '\')">' + k + '</span>';
    });
    h += '</div>';
    document.getElementById('lb-filters-' + where).innerHTML = h;
  });
}

function setLbLimit(v) { lbPrefs.limit = Number(v); saveJSON('PRM_LB_PREFS', lbPrefs); buildLbFilters(); renderAllBoards(); }
function toggleLbClass(k) {
  if (k === 'ALL') lbPrefs.classes = [];
  else {
    var i = lbPrefs.classes.indexOf(k);
    if (i >= 0) lbPrefs.classes.splice(i, 1); else lbPrefs.classes.push(k);
    if (lbPrefs.classes.length === appData.kelas.length) lbPrefs.classes = [];
  }
  saveJSON('PRM_LB_PREFS', lbPrefs);
  buildLbFilters();
  renderAllBoards();
}

function filteredBoard() {
  var src = lbPrefs.classes.length ? board.filter(function (x) { return lbPrefs.classes.indexOf(x.k) >= 0; }) : board;
  return src.map(function (x, i) { return { r: i + 1, n: x.n, k: x.k, a: x.a }; });
}

function rowHtml(x, isMe) {
  var medal = x.r === 1 ? '🥇' : x.r === 2 ? '🥈' : x.r === 3 ? '🥉' : '#' + x.r;
  var cls = x.r <= 3 ? ' top' + x.r : '';
  return '<div class="lb-row2' + cls + (isMe ? ' me' : '') + '"><div class="lb-rank">' + medal + '</div>' +
    '<div class="lb-who"><div class="lb-name">' + esc(x.n) + (isMe ? ' <span style="color:var(--score-text); font-size:11px;">(Kamu)</span>' : '') + '</div>' +
    '<div class="lb-kelas">Kelas ' + esc(x.k) + '</div></div></div>';
}

function renderAllBoards() {
  var list = filteredBoard();
  var lim = lbPrefs.limit || list.length;
  var shown = list.slice(0, lim);
  var meIdx = sess ? list.findIndex(function (x) { return x.k === sess.kelas && x.a === sess.absen; }) : -1;
  var html = '';
  if (!shown.length) {
    html = '<div style="text-align:center; color:var(--muted); font-size:12px; padding:8px;">Belum ada peserta di kelas yang dipilih.</div>';
  } else {
    shown.forEach(function (x, i) { html += rowHtml(x, i === meIdx); });
    if (meIdx >= lim) html += '<div class="lb-gap">• • •</div>' + rowHtml(list[meIdx], true);
  }
  var scope = lbPrefs.classes.length ? 'Kelas ' + lbPrefs.classes.slice().sort().join(', ') : 'Semua Kelas';
  html = '<div style="font-size:11px; color:var(--muted); font-weight:700; margin-bottom:6px;">' +
    (lbPrefs.limit ? 'Top ' + lbPrefs.limit : 'Semua') + ' • ' + esc(scope) + '</div>' + html;
  document.getElementById('lb-list-exam').innerHTML = html;
  document.getElementById('lb-list-result').innerHTML = html;

  var me = myEntry();
  ['lb-my-rank-exam', 'lb-my-rank-result'].forEach(function (id) {
    var el = document.getElementById(id);
    if (me) { el.innerText = 'Rank kamu #' + me.r; el.classList.remove('hidden'); } else el.classList.add('hidden');
  });
  var mini = document.getElementById('lb-mini-info');
  if (board.length) {
    mini.innerHTML = '<span style="color:var(--gold-text); font-weight:900;">👑 #1:</span> <b style="overflow:hidden; text-overflow:ellipsis;">' +
      esc(board[0].n) + '</b> <small style="color:var(--muted); flex-shrink:0;">(' + esc(board[0].k) + ')</small>';
  } else {
    mini.innerHTML = '<span style="color:var(--gold-text); font-weight:800;">🏆 Leaderboard</span> <span style="color:var(--muted);">Belum ada data</span>';
  }
  if (!document.getElementById('screen-result').classList.contains('hidden')) renderRankDiKartu();
}

function applyLbMinimized() {
  var exp = document.getElementById('lb-expanded-area');
  var btn = document.getElementById('btn-toggle-lb');
  var mini = document.getElementById('lb-mini-info');
  if (lbPrefs.minimized) { exp.classList.add('hidden'); btn.innerText = '▼ Lihat'; mini.classList.remove('hidden'); }
  else { exp.classList.remove('hidden'); btn.innerText = '▲ Kecilkan'; mini.classList.add('hidden'); }
}
function toggleLeaderboardView() {
  lbPrefs.minimized = !lbPrefs.minimized;
  saveJSON('PRM_LB_PREFS', lbPrefs);
  applyLbMinimized();
}

/* =====================================================
   KELUAR
   ===================================================== */
function bersihkanSesiLokal() {
  if (sess) localStorage.removeItem('PRM_ANS_' + sessKey());
  localStorage.removeItem('PRM_LAST');
}

function konfirmasiKeluarAplikasi() {
  if (isQuizSubmitted) return selesaiDanKeluar();
  confirmModal('Keluar?', 'Jawaban yang sudah dikunci tetap aman. Kamu bisa melanjutkan lagi <b>hanya dari HP ini</b>.',
    'Ya, Keluar', function () { localStorage.removeItem('PRM_LAST'); kembaliKeLoginAwal(); });
}

function selesaiDanKeluar() { bersihkanSesiLokal(); kembaliKeLoginAwal(); }

function kembaliKeLoginAwal() {
  clearTimeout(syncTimer);
  sess = null; isQuizSubmitted = false; resultData = null; board = [];
  ['screen-result', 'screen-exam', 'screen-review', 'bottom-bar', 'btn-top-exit', 'screen-loading'].forEach(hide);
  show('screen-login');
  document.getElementById('input-nama').value = '';
  document.getElementById('select-absen').value = '';
  setBtnMasuk(false);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/* =====================================================
   MODE GURU
   ===================================================== */
var teacherToken = sessionStorage.getItem('PRM_TEACHER') || '';
var tData = null;

function bukaModalGuru() {
  if (teacherToken) return masukDashboardGuru();
  openModal('<h3>🔒 Mode Guru</h3><input type="password" id="t-pin" class="input-field" placeholder="Masukkan PIN Guru">' +
    '<div id="t-pin-err" class="err-text hidden"></div>' +
    '<div class="modal-actions"><button class="btn btn-secondary" onclick="closeModal()">Batal</button>' +
    '<button class="btn btn-primary" id="t-pin-btn" onclick="loginGuru()">Masuk</button></div>');
  var inp = document.getElementById('t-pin');
  inp.focus();
  inp.onkeydown = function (e) { if (e.key === 'Enter') loginGuru(); };
}

function loginGuru() {
  var pin = document.getElementById('t-pin').value;
  var btn = document.getElementById('t-pin-btn');
  btn.disabled = true; btn.innerText = 'Memeriksa...';
  api('teacherLogin', { pin: pin }).then(function (res) {
    btn.disabled = false; btn.innerText = 'Masuk';
    if (!res.ok) {
      var e = document.getElementById('t-pin-err');
      e.innerText = res.message; e.classList.remove('hidden');
      return;
    }
    teacherToken = res.token;
    sessionStorage.setItem('PRM_TEACHER', teacherToken);
    closeModal();
    masukDashboardGuru();
  }).catch(function (err) { btn.disabled = false; btn.innerText = 'Masuk'; toast(err.message); });
}

var guruPrevScreens = [];
function masukDashboardGuru() {
  guruPrevScreens = ['screen-login', 'screen-exam', 'screen-review', 'screen-result', 'bottom-bar', 'screen-loading']
    .filter(function (id) { return !document.getElementById(id).classList.contains('hidden'); });
  guruPrevScreens.forEach(hide);
  show('screen-teacher');
  var selK = document.getElementById('t-kelas');
  selK.innerHTML = '<option value="">Semua Kelas</option>' + (appData.kelas || []).map(function (k) { return '<option value="' + k + '">Kelas ' + k + '</option>'; }).join('');
  muatDataGuru();
}

function tutupModeGuru() {
  hide('screen-teacher');
  if (!guruPrevScreens.length) guruPrevScreens = ['screen-login'];
  guruPrevScreens.forEach(show);
}

function muatDataGuru() {
  var btn = document.getElementById('btn-t-refresh');
  btn.disabled = true; btn.innerText = 'Memuat...';
  var quizId = document.getElementById('t-quiz').value;
  return api('teacherData', { token: teacherToken, quizId: quizId }).then(function (res) {
    btn.disabled = false; btn.innerText = '🔄 Muat Ulang';
    if (!res.ok) {
      if (/Sesi guru/.test(res.message)) { teacherToken = ''; sessionStorage.removeItem('PRM_TEACHER'); tutupModeGuru(); bukaModalGuru(); }
      return toast(res.message);
    }
    tData = res;
    var sel = document.getElementById('t-quiz');
    sel.innerHTML = res.quizzes.map(function (q) {
      return '<option value="' + esc(q.id) + '"' + (q.id === res.quizId ? ' selected' : '') + '>' + esc(q.title) + (q.active ? '' : ' (nonaktif)') + '</option>';
    }).join('');
    renderGuruSiswa();
    renderGuruLog();
    if (!document.getElementById('screen-projector').classList.contains('hidden')) renderProyektor(true);
  }).catch(function (err) { btn.disabled = false; btn.innerText = '🔄 Muat Ulang'; toast(err.message); });
}

function gantiTabGuru(tab) {
  document.querySelectorAll('.t-tab').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-tab') === tab); });
  document.getElementById('t-pane-siswa').classList.toggle('hidden', tab !== 'siswa');
  document.getElementById('t-pane-log').classList.toggle('hidden', tab !== 'log');
}

function renderGuruSiswa() {
  if (!tData) return;
  var q = document.getElementById('t-search').value.trim().toLowerCase();
  var k = document.getElementById('t-kelas').value;
  var st = document.getElementById('t-status').value;
  var sort = document.getElementById('t-sort').value;
  var list = tData.students.filter(function (s) {
    if (q && s.nama.toLowerCase().indexOf(q) < 0) return false;
    if (k && s.kelas !== k) return false;
    if (st === 'DITOLAK') return s.ditolak > 0;
    if (st && s.status !== st) return false;
    return true;
  });
  list.sort(function (a, b) {
    if (sort === 'rank') return (Number(a.rank) || 9999) - (Number(b.rank) || 9999);
    if (sort === 'nama') return a.nama.localeCompare(b.nama);
    return a.kelas.localeCompare(b.kelas) || a.absen - b.absen;
  });
  var selesai = tData.students.filter(function (s) { return s.status === 'SELESAI'; }).length;
  document.getElementById('t-summary').innerText = 'Menampilkan ' + list.length + ' dari ' + tData.students.length +
    ' siswa • ' + selesai + ' selesai • ' + (tData.students.length - selesai) + ' mengerjakan • ' + tData.totalSoal + ' soal';

  if (!list.length) {
    document.getElementById('t-list').innerHTML = '<div style="text-align:center; color:var(--muted); padding:20px;">Tidak ada data.</div>';
    return;
  }
  document.getElementById('t-list').innerHTML = list.map(function (s) {
    var arg = "'" + s.kelas + "'," + s.absen;
    return '<div class="t-row"><div class="t-row-top"><div style="min-width:0;"><div class="t-name">' + esc(s.nama) + '</div>' +
      '<div class="t-meta">Kelas ' + esc(s.kelas) + ' • Absen ' + s.absen + ' • Mulai ' + esc(s.mulai) + ' • Update ' + esc(s.update) + '</div></div>' +
      '<div style="font-weight:900; color:var(--gold-text); font-size:16px;">#' + s.rank + '</div></div>' +
      '<div><span class="pill ' + (s.status === 'SELESAI' ? 'pill-ok">✔ Selesai' : 'pill-run">⏳ Mengerjakan') + '</span>' +
      '<span class="pill pill-gold">' + s.terjawab + '/' + tData.totalSoal + ' dijawab • ' + s.benar + ' benar • nilai ' + s.nilai + '</span>' +
      (s.ditolak ? '<span class="pill pill-warn">⚠️ ' + s.ditolak + 'x login ditolak</span>' : '') +
      (s.unlocked ? '<span class="pill pill-run">🔓 Kunci dibuka</span>' : '') + '</div>' +
      '<div class="t-actions"><button class="btn btn-secondary" onclick="aksiGuru(\'unlock\',' + arg + ')">🔓 Izinkan Login Lagi</button>' +
      '<button class="btn btn-danger" onclick="aksiGuru(\'delete\',' + arg + ')">🗑️ Hapus Jawaban</button></div></div>';
  }).join('');
}

function aksiGuru(op, kelas, absen) {
  var s = tData.students.find(function (x) { return x.kelas === kelas && x.absen === absen; });
  var nama = s ? s.nama : '';
  var msg = op === 'unlock'
    ? 'Izinkan <b>' + esc(nama) + '</b> (' + kelas + ') login lagi dari HP mana pun?<br><br>Jawaban dan urutan opsi <b>tetap</b>, siswa melanjutkan dari yang terakhir.'
    : 'Hapus semua jawaban <b>' + esc(nama) + '</b> (' + kelas + ')?<br><br>Siswa bisa login lagi dan <b>mulai dari awal</b>. Tindakan ini tidak bisa dibatalkan.';
  confirmModal(op === 'unlock' ? '🔓 Izinkan Login Lagi' : '🗑️ Hapus Jawaban', msg, op === 'unlock' ? 'Ya, Izinkan' : 'Ya, Hapus', function () {
    api('teacherAction', { token: teacherToken, quizId: tData.quizId, kelas: kelas, absen: absen, op: op }).then(function (res) {
      toast(res.message || (res.ok ? 'Berhasil' : 'Gagal'), 3500);
      if (res.ok) muatDataGuru();
    }).catch(function (err) { toast(err.message); });
  });
}

function renderGuruLog() {
  if (!tData) return;
  var q = document.getElementById('t-log-search').value.trim().toLowerCase();
  var f = document.getElementById('t-log-filter').value;
  var list = tData.logs.filter(function (l) {
    if (f && l.hasil !== f) return false;
    if (q && (l.typed + ' ' + l.registered).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  if (!list.length) {
    document.getElementById('t-log-list').innerHTML = '<div style="text-align:center; color:var(--muted); padding:20px;">' +
      (f ? 'Belum ada upaya login yang ditolak. 👍' : 'Belum ada aktivitas.') + '</div>';
    return;
  }
  document.getElementById('t-log-list').innerHTML = list.map(function (l) {
    var beda = l.typed !== '-' && l.registered && l.typed.toLowerCase() !== l.registered.toLowerCase();
    var pillCls = l.hasil === 'DITOLAK' ? 'pill-warn' : (l.hasil.indexOf('GURU') === 0 ? 'pill-gold' : 'pill-ok');
    return '<div class="t-row"><div class="t-row-top"><div style="min-width:0;">' +
      '<div class="t-name' + (beda ? ' diff-name' : '') + '">' + esc(l.typed) + '</div>' +
      '<div class="t-meta">Kelas ' + esc(l.kelas) + ' • Absen ' + l.absen + ' • ' + esc(l.waktu) +
      (beda ? '<br>Pemilik absen: <b>' + esc(l.registered) + '</b>' : '') + '</div></div>' +
      '<span class="pill ' + pillCls + '">' + esc(l.hasil) + '</span></div></div>';
  }).join('');
}


/* Reset memori lokal browser ini (khusus guru, untuk HP/laptop uji coba) */
function resetPerangkatIni() {
  confirmModal('🧹 Reset Perangkat Ini',
    'Semua login siswa yang tersimpan di <b>browser ini</b> akan dihapus, dan browser ini dianggap <b>perangkat baru</b>.<br><br>' +
    'Data di server <b>tidak</b> terhapus. Kalau absen yang tadi dipakai uji coba masih ada, hapus juga lewat tombol <b>Hapus Jawaban</b>.',
    'Ya, Reset', function () {
      Object.keys(localStorage).forEach(function (k) { if (k.indexOf('PRM_') === 0) localStorage.removeItem(k); });
      sessionStorage.removeItem('PRM_TEACHER');
      location.reload();
    });
}

/* ---------- PROYEKTOR ---------- */
function gantiPaketProyektor(quizId) {
  document.getElementById('t-quiz').value = quizId;
  lastProjKey = '';
  document.getElementById('proj-board-container').innerHTML = '<div style="text-align:center; color:var(--muted); padding:30px;">Memuat papan peringkat...</div>';
  muatDataGuru();
}
var projectorInterval = null, lastProjKey = '';

function masukModeProyektor() {
  hide('main-app-container');
  show('screen-projector');
  var sel = document.getElementById('proj-sel-kelas');
  sel.innerHTML = '<option value="">Semua Kelas</option>' + (appData.kelas || []).map(function (k) { return '<option value="' + k + '">Kelas ' + k + '</option>'; }).join('');
  lastProjKey = '';
  renderProyektor(false);
  clearInterval(projectorInterval);
  projectorInterval = setInterval(function () { updateDataProyektor(true); }, 10000);
}

function tutupModeProyektor() {
  clearInterval(projectorInterval); projectorInterval = null;
  hide('screen-projector');
  show('main-app-container');
  gantiTabGuru('siswa');
}

function updateDataProyektor(isAuto) {
  var btn = document.getElementById('btn-proj-update');
  if (!isAuto) { btn.disabled = true; btn.innerText = 'Updating...'; }
  muatDataGuru().then(function () { btn.disabled = false; btn.innerText = 'Update Data'; });
}

function renderProyektor(keepContext) {
  if (!tData) return;
  var kelas = document.getElementById('proj-sel-kelas').value;
  var limit = parseInt(document.getElementById('proj-sel-limit').value, 10);
  var hideScore = document.getElementById('proj-hide-score').checked;
  var src = kelas ? tData.board.filter(function (x) { return x.k === kelas; }) : tData.board;
  var list = src.map(function (x, i) { return Object.assign({}, x, { rank: i + 1 }); });
  if (limit > 0) list = list.slice(0, limit);
  var selQ = document.getElementById('proj-sel-ujian');
  selQ.innerHTML = tData.quizzes.map(function (q) {
    return '<option value="' + esc(q.id) + '"' + (q.id === tData.quizId ? ' selected' : '') + '>' + esc(q.title) + (q.active ? '' : ' (nonaktif)') + '</option>';
  }).join('');
  var quizTitle = (tData.quizzes.find(function (q) { return q.id === tData.quizId; }) || {}).title || '';
  document.getElementById('proj-stat-summary').innerText = quizTitle + ' • Total Peserta: ' + src.length + ' Siswa • Auto Sync 10 detik';

  var container = document.getElementById('proj-board-container');
  if (!list.length) {
    container.innerHTML = '<div style="text-align:center; color:var(--muted); padding:30px;">Belum ada data pengerjaan.</div>';
    lastProjKey = '';
    return;
  }
  var ctxKey = tData.quizId + '|' + kelas;
  var same = keepContext && lastProjKey === ctxKey;
  var oldPos = {}, oldRank = {}, had = false;
  if (same) {
    container.querySelectorAll('.proj-row[data-key]').forEach(function (el) {
      oldPos[el.getAttribute('data-key')] = el.getBoundingClientRect().top;
      oldRank[el.getAttribute('data-key')] = parseInt(el.getAttribute('data-rank'), 10);
      had = true;
    });
  }
  lastProjKey = ctxKey;

  container.innerHTML = list.map(function (it) {
    var key = it.k + '_' + it.a;
    var top = it.rank <= 3 ? 'p-top' + it.rank : '';
    var move = '', delta = '';
    if (had) {
      if (oldRank[key] !== undefined) {
        var d = oldRank[key] - it.rank;
        if (d > 0) { move = 'proj-row-promoted'; delta = '<span class="rank-delta-badge rank-delta-up">▲ +' + d + '</span>'; }
        else if (d < 0) { move = 'proj-row-demoted'; delta = '<span class="rank-delta-badge rank-delta-down">▼ ' + d + '</span>'; }
      } else { move = 'proj-row-new-entry'; delta = '<span class="rank-delta-badge rank-delta-new">★ BARU</span>'; }
    }
    var tier = getTierInfoClient(tData.totalSoal ? Math.round(it.b / tData.totalSoal * 100) : 0);
    var tierLogo = tier.logo ? '<img src="' + tier.logo + '" style="width:20px; height:20px; object-fit:contain; border-radius:4px; vertical-align:middle; margin-right:5px; display:inline-block;">' : '';
    var tierBadge = ' <span class="tier-badge" style="background-color:' + tier.color + '; font-size:11px; font-weight:800; padding:3px 8px; border-radius:6px; color:white; display:inline-flex; align-items:center; line-height:1; vertical-align:middle;">' + tierLogo + tier.name + '</span>';
    var right = hideScore ? '' :
      '<div style="text-align:right;"><div style="font-size:20px; font-weight:900; color:var(--success);">' + it.b +
      ' <span style="font-size:13px; font-weight:700;">Benar</span></div><div style="font-size:11px; font-weight:700; color:var(--score-text);">' +
      it.j + '/' + tData.totalSoal + ' dijawab</div></div>';
    return '<div class="proj-row ' + top + ' ' + move + '" data-key="' + key + '" data-rank="' + it.rank + '">' +
      '<div style="display:flex; align-items:center; min-width:0;"><div style="font-weight:900; font-size:18px; width:42px; color:var(--gold-text); flex-shrink:0;">' + it.rank + '.</div>' +
      '<div style="min-width:0;"><div style="font-weight:800; font-size:16px; word-break:break-word;">' + esc(it.n) + tierBadge + delta + '</div>' +
      '<div style="font-size:11px; color:var(--muted);">Kelas ' + esc(it.k) + ' • ' + (it.s ? 'Selesai' : 'Sedang Mengerjakan') + '</div></div></div>' +
      right + '</div>';
  }).join('');

  if (had) {
    var anim = [];
    container.querySelectorAll('.proj-row[data-key]').forEach(function (el) {
      var k = el.getAttribute('data-key');
      if (oldPos[k] !== undefined) {
        var dy = oldPos[k] - el.getBoundingClientRect().top;
        if (Math.abs(dy) > 2) { el.style.transition = 'none'; el.style.transform = 'translate3d(0,' + dy + 'px,0)'; anim.push(el); }
      }
    });
    if (anim.length) {
      void container.offsetHeight;
      requestAnimationFrame(function () {
        anim.forEach(function (el) { el.style.transition = 'transform 0.75s cubic-bezier(0.22, 1, 0.36, 1)'; el.style.transform = 'translate3d(0,0,0)'; });
      });
    }
  }
}
/* ===== HELPER DARI VERSI LAMA (nama podium, suara, tier) ===== */
function formatShortNameForPodium(fullName) {
  var raw = String(fullName || '').trim();
  if (raw.length <= 17) return raw;
  var parts = raw.split(/\s+/);
  if (parts.length <= 2) return raw;
  var firstTwo = parts[0] + " " + parts[1];
  var initials = "";
  for (var i = 2; i < parts.length; i++) {
    if (parts[i]) initials += " " + parts[i].charAt(0).toUpperCase() + ".";
  }
  return firstTwo + initials;
}

// ==========================================
// SOUND ENGINE SANGAR & SINEMATIK (WEB AUDIO API)
// ==========================================
function playLockClickSound() {
  try {
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    var now = audioCtx.currentTime;
    var osc = audioCtx.createOscillator();
    var gain = audioCtx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.exponentialRampToValueAtTime(640, now + 0.09);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 0.13);
  } catch (e) {}
}

function playFierceRankUpSound() {
  try {
    var AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!audioCtx) audioCtx = new AudioContextClass();
    if (audioCtx.state === 'suspended') audioCtx.resume();

    var now = audioCtx.currentTime;

    var subOsc = audioCtx.createOscillator();
    var subGain = audioCtx.createGain();
    subOsc.type = 'triangle';
    subOsc.frequency.setValueAtTime(115, now);
    subOsc.frequency.exponentialRampToValueAtTime(28, now + 0.95);

    subGain.gain.setValueAtTime(0.95, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 1.1);

    subOsc.connect(subGain);
    subGain.connect(audioCtx.destination);
    subOsc.start(now);
    subOsc.stop(now + 1.15);

    var bufferSize = audioCtx.sampleRate * 0.35;
    var noiseBuffer = audioCtx.createBuffer(1, bufferSize, audioCtx.sampleRate);
    var output = noiseBuffer.getChannelData(0);
    for (var i = 0; i < bufferSize; i++) {
      output[i] = (Math.random() * 2 - 1) * Math.exp(-i / (audioCtx.sampleRate * 0.08));
    }
    var whiteNoise = audioCtx.createBufferSource();
    whiteNoise.buffer = noiseBuffer;

    var bandFilter = audioCtx.createBiquadFilter();
    bandFilter.type = 'bandpass';
    bandFilter.frequency.setValueAtTime(1400, now);
    bandFilter.Q.setValueAtTime(3.0, now);

    var noiseGain = audioCtx.createGain();
    noiseGain.gain.setValueAtTime(0.7, now);
    noiseGain.gain.exponentialRampToValueAtTime(0.01, now + 0.35);

    whiteNoise.connect(bandFilter);
    bandFilter.connect(noiseGain);
    noiseGain.connect(audioCtx.destination);
    whiteNoise.start(now);

    var chordFreqs = [73.42, 110.0, 146.83, 220.0];
    chordFreqs.forEach(function(freq) {
      var osc = audioCtx.createOscillator();
      var filter = audioCtx.createBiquadFilter();
      var gain = audioCtx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now + 0.05);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(2200, now + 0.05);
      filter.frequency.exponentialRampToValueAtTime(240, now + 1.3);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.22, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.45);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now + 0.05);
      osc.stop(now + 1.5);
    });
  } catch (e) {}
}

// ==========================================
// KALKULATOR TIER, GELAR & BINTANG FISIK
// ==========================================
function calcStarsClient(nilai, minVal, maxVal, maxStars) {
  var span = Math.max(1, (maxVal - minVal + 1));
  var ratio = Math.max(0, (nilai - minVal)) / span;
  return Math.min(maxStars, Math.max(1, Math.floor(ratio * maxStars) + 1));
}

function getAchievementTitleClient(nilai) {
  var n = Number(nilai) || 0;
  if (n >= 100) return "👑 GRAND MATH SOVEREIGN";
  if (n >= 95)  return "🔥 SUPREME IMMORTAL MIND";
  if (n >= 90)  return "⚔️ SAVAGE MATH ASSASSIN";
  if (n >= 85)  return "⚡ MYTHICAL TACTICIAN";
  if (n >= 80)  return "🎯 ELITE SNIPER";
  if (n >= 70)  return "🛡️ VANGUARD WARRIOR";
  return "⚔️ RISING CHALLENGER";
}

function getTierInfoClient(nilai) {
  var n = Number(nilai) || 0;
  if (n >= 100) return { level: 10, name: "MYTHICAL IMMORTAL", nextTier: "MAX TIER", color: "#dc2626", logo: "https://lh3.googleusercontent.com/d/1N6h6vgR391D92Lnk_g_Clvqkqvx9RbaU", stars: 5, maxStars: 5 };
  if (n >= 95)  return { level: 9,  name: "MYTHICAL GLORY",    nextTier: "MYTHICAL IMMORTAL", color: "#f43f5e", logo: "https://lh3.googleusercontent.com/d/1zINTwfgGTps3y4MvplPgeI_g-s0X52ks", stars: calcStarsClient(n, 95, 99, 5), maxStars: 5 };
  if (n >= 90)  return { level: 8,  name: "MYTHICAL HONOR",    nextTier: "MYTHICAL GLORY",    color: "#a855f7", logo: "https://lh3.googleusercontent.com/d/19ZIiNEv7KWdOBJSpV-j7i0hQIN82Oojq", stars: calcStarsClient(n, 90, 94, 5), maxStars: 5 };
  if (n >= 85)  return { level: 7,  name: "MYTHIC",            nextTier: "MYTHICAL HONOR",    color: "#7c3aed", logo: "https://lh3.googleusercontent.com/d/1n3ylPQpP3DAOOFny9uLmbiCDwWxKKvlY", stars: calcStarsClient(n, 85, 89, 5), maxStars: 5 };
  if (n >= 78)  return { level: 6,  name: "LEGEND",            nextTier: "MYTHIC",            color: "#ec4899", logo: "https://lh3.googleusercontent.com/d/18rskT4WPbC8pTA2uaXfu3CufZa_AMKsM", stars: calcStarsClient(n, 78, 84, 5), maxStars: 5 };
  if (n >= 70)  return { level: 5,  name: "EPIC",              nextTier: "LEGEND",            color: "#3b82f6", logo: "https://lh3.googleusercontent.com/d/10KcqaCowSj1Lnaa24gQhkFYhewnt4hGB", stars: calcStarsClient(n, 70, 77, 5), maxStars: 5 };
  if (n >= 60)  return { level: 4,  name: "GRAND MASTER",      nextTier: "EPIC",              color: "#10b981", logo: "https://lh3.googleusercontent.com/d/1fsNIomVAFIqjmVwZRBYyXkPu-l3He31I", stars: calcStarsClient(n, 60, 69, 4), maxStars: 4 };
  if (n >= 45)  return { level: 3,  name: "MASTER",            nextTier: "GRAND MASTER",      color: "#eab308", logo: "https://lh3.googleusercontent.com/d/1y32N_AuzNAQ2e2aUByXGCZhjwTpXoB-d", stars: calcStarsClient(n, 45, 59, 4), maxStars: 4 };
  if (n >= 25)  return { level: 2,  name: "ELITE",             nextTier: "MASTER",            color: "#06b6d4", logo: "https://lh3.googleusercontent.com/d/10qBJGQ_yAvadd63YnulBBzs4mDDCKP6V", stars: calcStarsClient(n, 25, 44, 3), maxStars: 3 };
  if (n > 0)    return { level: 1,  name: "WARRIOR",           nextTier: "ELITE",             color: "#78716c", logo: "https://lh3.googleusercontent.com/d/1hRr7H0HiFUgXa3YM8NaWBv9vVzE6yqvi", stars: calcStarsClient(n, 1, 24, 3),  maxStars: 3 };
  return { level: 0, name: "UNRANKED", nextTier: "WARRIOR", color: "#64748b", logo: "", stars: 0, maxStars: 3 };
}

function buildStarsHtml(activeStars, maxStars, extraClass) {
  var html = "";
  var total = maxStars || 3;
  var active = activeStars || 0;
  var cls = extraClass || "star-icon";
  for (var s = 1; s <= total; s++) {
    if (s <= active) {
      html += '<span class="' + cls + ' active">★</span>';
    } else {
      html += '<span class="' + cls + ' empty">★</span>';
    }
  }
  return html;
}

function perbaruiKartuBadgeSiswa(allowSplash) {
  var myTier = hitungTierLokalSaatIni();
  var card = document.getElementById('player-rank-card');
  var badgeBox = document.getElementById('player-badge-container');
  var tierTitle = document.getElementById('player-tier-name');
  var starsBox = document.getElementById('player-stars-container');
  var nextPill = document.getElementById('player-next-tier');
  var subLabel = document.getElementById('player-identity-label');

  if (currentPayload && currentPayload.name) {
    subLabel.innerText = currentPayload.name + " • " + currentPayload.className;
  }

  if (card) {
    card.style.borderColor = myTier.color;
    card.style.boxShadow = "0 8px 25px -5px " + myTier.color + "55";
  }

  if (badgeBox) {
    if (myTier.logo) {
      badgeBox.innerHTML = '<img src="' + myTier.logo + '" class="player-badge-img" style="filter: drop-shadow(0 0 12px ' + myTier.color + ');" alt="' + myTier.name + '">';
    } else {
      badgeBox.innerHTML = '<div class="unranked-shield">🛡️</div>';
    }
  }

  if (tierTitle) {
    tierTitle.innerText = myTier.name;
    tierTitle.style.color = myTier.color;
  }

  if (starsBox) {
    starsBox.innerHTML = buildStarsHtml(myTier.stars, myTier.maxStars, "star-icon");
  }

  if (nextPill) {
    nextPill.innerText = (myTier.level === 10) ? "🔥 MAX TIER" : "Next: " + myTier.nextTier;
  }

  if (lastKnownTierLevel === -1) {
    lastKnownTierLevel = myTier.level;
  } else if (allowSplash && myTier.level > lastKnownTierLevel) {
    lastKnownTierLevel = myTier.level;
    tampilkanModalRankUp(myTier);
  } else {
    lastKnownTierLevel = myTier.level;
  }
}

function tampilkanModalRankUp(tier) {
  var modal = document.getElementById('rankup-splash-modal');
  var img = document.getElementById('rankup-modal-img');
  var nameEl = document.getElementById('rankup-modal-tiername');
  var starsEl = document.getElementById('rankup-modal-stars');
  var ringEl = document.getElementById('rankup-shockwave-ring');

  if (!modal) return;

  img.src = tier.logo || "https://lh3.googleusercontent.com/d/1Eamuj3clpT7mkR0jnp-gLqwW0-mIfY9s";
  img.style.filter = "drop-shadow(0 0 25px " + tier.color + ")";

  nameEl.innerText = tier.name;
  nameEl.style.color = tier.color;
  nameEl.style.borderColor = tier.color;
  nameEl.style.boxShadow = "0 0 20px " + tier.color + "66";

  if (ringEl) ringEl.style.borderColor = tier.color;
  if (starsEl) starsEl.innerHTML = buildStarsHtml(tier.stars, tier.maxStars, "star-icon rankup-star");

  modal.classList.remove('hidden');
  playFierceRankUpSound();
}

function tutupModalRankUp() {
  var modal = document.getElementById('rankup-splash-modal');
  if (modal) modal.classList.add('hidden');
}
