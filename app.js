/* =========================================================================
   app.js — Logika simulasi titrasi (dipisah dari index.html)
   Dimuat paling akhir; memakai objek Auth dari auth.js.
   ========================================================================= */
/* =========================================================================
   1. STATE APLIKASI & KONSTANTA KIMIA
   ========================================================================= */
const STORAGE_KEY_BASE = 'sman2selayar_titrasi_v1';
let STORAGE_KEY = STORAGE_KEY_BASE; // diganti per akun (…_<id>) setelah login

// Daftar Preset Sampel Uji Kadar (Unknown)
let unknownPresets = [
  { id: 'sampel_a', name: 'Sampel A — Larutan HCl Teknis', acidType: 'HCl', ma: 0.084, mb: 0.10, va: 25.0, desc: 'Asam klorida teknis hasil pengenceran di lab' },
  { id: 'sampel_b', name: 'Sampel B — Cuka Dapur Komersial (Encer)', acidType: 'CH3COOH', ma: 0.116, mb: 0.10, va: 25.0, desc: 'Larutan asam asetat encer untuk analisis kadar' },
  { id: 'sampel_c', name: 'Sampel C — Larutan Uji HCl Konsentrasi Tinggi', acidType: 'HCl', ma: 0.142, mb: 0.10, va: 20.0, desc: 'Sampel uji mandiri paket C' },
  { id: 'sampel_d', name: 'Sampel D — Larutan Asam Asetat Uji', acidType: 'CH3COOH', ma: 0.068, mb: 0.10, va: 25.0, desc: 'Sampel uji asam lemah paket D' }
];

// State utama simulasi
const state = {
  mode: 'explore', // 'explore' | 'unknown'
  acidType: 'HCl', // 'HCl' | 'CH3COOH'
  mb: 0.10,        // Konsentrasi titran NaOH (M)
  ma: 0.10,        // Konsentrasi analit aktual (M)
  va: 25.0,        // Volume analit awal (mL)
  vb: 0.0,         // Volume titran terpakai saat ini (mL)
  maxVb: 50.0,     // Kapasitas maksimal buret (mL)
  ph: 1.0,         // Nilai pH saat ini
  curvePoints: [], // Array { vb, ph } untuk menggambar kurva real-time
  observations: [],// Array pencatatan tabel pengamatan
  isAutoRunning: false,
  autoIntervalId: null,
  autoSpeedMs: 220,
  ppThreshold: 8.2, // Ambang batas pH awal munculnya warna pink PP
  devMode: false,
  activeUnknownId: 'sampel_a'
};

// Bank Soal Evaluasi HOTS
const quizQuestions = [
  {
    q: '1. Dalam suatu percobaan titrasi, 25,0 mL larutan HCl yang belum diketahui konsentrasinya tepat habis bereaksi dengan 20,0 mL larutan standar NaOH 0,10 M menggunakan indikator fenolftalein. Berapakah molaritas larutan HCl tersebut?',
    options: ['0,050 M', '0,080 M', '0,100 M', '0,125 M', '0,200 M'],
    answer: 1,
    explanation: 'Menggunakan rumus Ma × Va × a = Mb × Vb × b → Ma × 25,0 × 1 = 0,10 × 20,0 × 1 → Ma = 2,0 / 25,0 = 0,080 M.'
  },
  {
    q: '2. Mengapa pada titrasi asam lemah (CH₃COOH) dengan basa kuat (NaOH), pH larutan pada titik ekuivalen berada di atas 7 (sekitar pH 8,7)?',
    options: [
      'Karena NaOH merupakan basa lemah yang sulit terionisasi',
      'Karena garam CH₃COONa yang terbentuk mengalami hidrolisis sebagian menghasilkan ion OH⁻',
      'Karena indikator fenolftalein menaikkan pH larutan secara drastis',
      'Karena asam asetat menguap selama proses pengadukan',
      'Karena volume total larutan bertambah dua kali lipat'
    ],
    answer: 1,
    explanation: 'Reaksi CH₃COOH + NaOH menghasilkan garam CH₃COONa yang bersifat basa karena anion asetat (CH₃COO⁻) terhidrolisis dalam air: CH₃COO⁻ + H₂O ⇌ CH₃COOH + OH⁻.'
  },
  {
    q: '3. Indikator fenolftalein (trayek pH 8,2 – 10,0) sangat tepat digunakan untuk titrasi asam kuat dengan basa kuat maupun asam lemah dengan basa kuat karena...',
    options: [
      'Berubah warna dari biru menjadi kuning pada pH 7',
      'Trayek perubahan warnanya berada pada daerah lonjakan tajam kurva titrasi di sekitar titik ekuivalen',
      'Memiliki harga Ka yang sama dengan asam klorida',
      'Tidak larut dalam air sehingga mengendap di titik ekuivalen',
      'Selalu berubah warna tepat pada pH 5,0'
    ],
    answer: 1,
    explanation: 'Di sekitar titik ekuivalen terjadi lonjakan pH yang sangat curam (dari ~4 ke ~10), sehingga trayek pH 8,2–10,0 memberikan perubahan warna tajam tepat saat titik ekuivalen tercapai.'
  },
  {
    q: '4. Seorang siswa melakukan titrasi terlalu cepat melewati titik ekuivalen sehingga warna larutan di erlenmeyer menjadi merah magenta pekat (over-titration). Bagaimana dampak kesalahan ini terhadap hasil perhitungan kadar asam?',
    options: [
      'Kadar asam terhitung menjadi lebih kecil dari nilai sebenarnya',
      'Kadar asam terhitung menjadi lebih besar dari nilai sebenarnya',
      'Tidak memengaruhi hasil perhitungan karena Ma tetap',
      'Volume titran terpakai menjadi lebih kecil dari volume ekuivalen',
      'Nilai valensi asam berubah menjadi 2'
    ],
    answer: 1,
    explanation: 'Over-titration menyebabkan volume titran (Vb) yang terbaca lebih besar daripada volume ekuivalen sesungguhnya. Karena Ma berbanding lurus dengan Vb, hasil kadar yang dihitung menjadi lebih tinggi dari kadar asli.'
  },
  {
    q: '5. Sebanyak 10,0 mL larutan cuka dapur (CH₃COOH, Mr = 60 g/mol) dititrasi dengan NaOH 0,10 M dan mencapai titik akhir pada volume 15,0 mL. Berapa kadar (% b/v) asam asetat dalam sampel tersebut?',
    options: ['0,15 %', '0,45 %', '0,90 %', '1,50 %', '6,00 %'],
    answer: 2,
    explanation: 'Ma = (0,10 × 15,0) / 10,0 = 0,15 M. Kadar (% b/v) = (Ma × Mr) / 10 = (0,15 × 60) / 10 = 9,0 / 10 = 0,90% (0,90 gram per 100 mL larutan).'
  },
  {
    q: '6. Perhatikan kurva titrasi asam lemah oleh basa kuat. Pada titik setengah ekuivalen (Vb = ½ Vek), berlaku hubungan khusus yaitu...',
    options: [
      'pH = 7,00',
      'pH = 14,00',
      'pH = pKa asam lemah tersebut',
      '[OH⁻] = [H⁺]',
      'Seluruh asam lemah telah habis bereaksi'
    ],
    answer: 2,
    explanation: 'Pada titik setengah ekuivalen, terbentuk larutan penyangga (buffer) asam dengan [asam lemah] = [basa konjugasi], sehingga menurut persamaan Henderson-Hasselbalch: pH = pKa + log(1) = pKa.'
  }
];

/* =========================================================================
   2. PERHITUNGAN KIMIA KESETIMBANGAN ASAM-BASA AKURAT
   ========================================================================= */
const KA_CH3COOH = 1.8e-5;
const KW = 1.0e-14;

/**
 * Menghitung pH larutan secara akurat berdasarkan stoikiometri dan kesetimbangan:
 * - Asam Kuat (HCl) + Basa Kuat (NaOH)
 * - Asam Lemah (CH3COOH) + Basa Kuat (NaOH) termasuk daerah buffer & hidrolisis garam
 */
function calculateExactPH(acidType, ma, va, mb, vb) {
  const molAcid = ma * va; // mmol H+ awal
  const molBase = mb * vb; // mmol OH- ditambahkan
  const totalVol = va + vb; // mL

  if (acidType === 'HCl') {
    // Asam Kuat + Basa Kuat
    if (Math.abs(molAcid - molBase) < 1e-11) {
      return 7.0;
    } else if (molAcid > molBase) {
      const concH = (molAcid - molBase) / totalVol;
      // Koreksi autoionisasi air untuk konsentrasi sangat encer
      const hTotal = 0.5 * (concH + Math.sqrt(concH * concH + 4 * KW));
      return -Math.log10(hTotal);
    } else {
      const concOH = (molBase - molAcid) / totalVol;
      const ohTotal = 0.5 * (concOH + Math.sqrt(concOH * concOH + 4 * KW));
      return 14.0 + Math.log10(ohTotal);
    }
  } else {
    // Asam Lemah (CH3COOH) + Basa Kuat (NaOH)
    if (vb === 0) {
      // Asam lemah murni: [H+] = sqrt(Ka * Ma)
      const h = Math.sqrt(KA_CH3COOH * ma);
      return -Math.log10(h);
    } else if (molBase < molAcid - 1e-9) {
      // Daerah Larutan Penyangga (Buffer Asam): HA + A-
      const molHA = molAcid - molBase;
      const molA = molBase;
      // Rumus Henderson-Hasselbalch + koreksi untuk konsentrasi sangat kecil
      const pKa = -Math.log10(KA_CH3COOH);
      let phBuffer = pKa + Math.log10(molA / molHA);
      // Batasi agar mendekati ekuivalen mulus transisinya
      return Math.min(phBuffer, 8.75);
    } else if (Math.abs(molAcid - molBase) <= 1e-9) {
      // Titik Ekuivalen: Hidrolisis garam basa CH3COO-
      const concSalt = molAcid / totalVol;
      const kh = KW / KA_CH3COOH;
      const oh = Math.sqrt(kh * concSalt);
      return 14.0 + Math.log10(oh);
    } else {
      // Kelebihan Basa Kuat (NaOH dominan)
      const concOH = (molBase - molAcid) / totalVol;
      const ohTotal = 0.5 * (concOH + Math.sqrt(concOH * concOH + 4 * KW));
      return 14.0 + Math.log10(ohTotal);
    }
  }
}

/**
 * Menghitung Volume Ekuivalen Teoritis (mL)
 */
function getEquivalenceVolume() {
  return (state.ma * state.va) / state.mb;
}

/**
 * Menghitung Kadar % (b/v) dari Molaritas: % (b/v) = (M * Mr) / 10
 */
function getMassVolumePercent(acidType, molarity) {
  const mr = acidType === 'HCl' ? 36.46 : 60.05;
  return (molarity * mr) / 10;
}

/* =========================================================================
   3. VISUALISASI BURET, ERLENMEYER, INDIKATOR PP & GRAFIK KURVA
   ========================================================================= */
function initBuretteScale() {
  const ticksGroup = document.getElementById('burette-ticks');
  if (!ticksGroup) return;
  let svgMarkup = '';
  // Skala 0 sampai 50 mL, y = 42 sampai y = 242 (4 px per 1 mL)
  for (let ml = 0; ml <= 50; ml += 1) {
    const y = 42 + ml * 4;
    const isMajor = ml % 5 === 0;
    const tickLen = isMajor ? 8 : 4;
    svgMarkup += `<line x1="139" y1="${y}" x2="${139 + tickLen}" y2="${y}" stroke="#334155" stroke-width="${isMajor ? 1.1 : 0.6}" />`;
    if (isMajor) {
      svgMarkup += `<text x="135" y="${y + 2.5}" text-anchor="end">${ml}</text>`;
    }
  }
  ticksGroup.innerHTML = svgMarkup;
}

/**
 * Menentukan warna RGB & deskripsi indikator Fenolftalein berdasarkan pH
 */
function getIndicatorAppearance(ph) {
  const thresh = state.ppThreshold; // Default 8.2
  if (ph < thresh) {
    return {
      fill: '#e0f2fe',
      opacity: 0.42,
      surface: '#bae6fd',
      label: 'Tidak Berwarna (Bening)',
      badgeColor: 'bg-slate-100 text-slate-700'
    };
  } else if (ph < thresh + 0.35) {
    // Merah muda sangat pucat (Titik akhir ideal!)
    return {
      fill: '#fbcfe8',
      opacity: 0.68,
      surface: '#f9a8d4',
      label: 'Merah Muda Sangat Pucat',
      badgeColor: 'bg-pink-100 text-pink-700'
    };
  } else if (ph < thresh + 1.2) {
    // Merah muda lembut - sedang
    return {
      fill: '#f472b6',
      opacity: 0.78,
      surface: '#ec4899',
      label: 'Merah Muda (Pink)',
      badgeColor: 'bg-pink-200 text-pink-800'
    };
  } else {
    // Merah magenta pekat (Basa berlebih)
    return {
      fill: '#db2777',
      opacity: 0.88,
      surface: '#be185d',
      label: 'Merah Magenta Pekat',
      badgeColor: 'bg-fuchsia-200 text-fuchsia-900'
    };
  }
}

/**
 * Memperbarui seluruh tampilan UI Simulasi, SVG, Kurva, dan Dev Panel
 */
function updateSimulationUI() {
  // Hitung pH aktual
  state.ph = calculateExactPH(state.acidType, state.ma, state.va, state.mb, state.vb);
  const appearance = getIndicatorAppearance(state.ph);
  const vEq = getEquivalenceVolume();
  const diffEq = state.vb - vEq;

  // 1. Update Buret Liquid Height
  const clampedVb = Math.min(Math.max(state.vb, 0), state.maxVb);
  const liquidTopY = 42 + clampedVb * 4;
  const liquidHeight = Math.max(250 - liquidTopY, 2);
  const buretteLiq = document.getElementById('burette-liquid');
  const buretteMen = document.getElementById('burette-meniscus');
  if (buretteLiq && buretteMen) {
    buretteLiq.setAttribute('y', liquidTopY);
    buretteLiq.setAttribute('height', liquidHeight);
    buretteMen.setAttribute('d', `M139 ${liquidTopY} Q150 ${liquidTopY + 3.5} 161 ${liquidTopY}`);
  }

  // 2. Update Warna & Tinggi Cairan di Erlenmeyer
  const flaskLiq = document.getElementById('flask-liquid');
  const flaskSurf = document.getElementById('flask-surface');
  // Kenaikan permukaan cairan halus seiring bertambahnya Vb
  const flaskTopY = Math.max(345, 380 - (state.va / 25) * 6 - clampedVb * 0.45);
  if (flaskLiq && flaskSurf) {
    flaskLiq.setAttribute('y', flaskTopY);
    flaskLiq.setAttribute('fill', appearance.fill);
    flaskLiq.setAttribute('fill-opacity', appearance.opacity);
    flaskSurf.setAttribute('cy', flaskTopY);
    flaskSurf.setAttribute('fill', appearance.surface);
  }

  // Label di badan erlenmeyer
  const flaskLabel = document.getElementById('flask-label-text');
  if (flaskLabel) {
    flaskLabel.textContent = state.mode === 'unknown' ? 'Larutan X + PP' : `${state.acidType} + PP`;
  }

  // 3. Update Display Digital pH & Volume
  document.getElementById('display-vol').textContent = state.vb.toFixed(2);
  document.getElementById('display-ph').textContent = state.ph.toFixed(2);
  document.getElementById('display-color-name').textContent = appearance.label.split(' ')[0] + (appearance.label.includes('Pucat') ? ' Pucat' : '');
  const svgPh = document.getElementById('svg-ph-readout');
  if (svgPh) {
    svgPh.textContent = state.ph.toFixed(2);
    svgPh.setAttribute('fill', state.ph < 6.8 ? '#38bdf8' : state.ph <= 8.8 ? '#34d399' : '#f472b6');
  }

  // 4. Update Status Reaksi Badge
  const statusBadge = document.getElementById('status-badge');
  if (Math.abs(diffEq) <= 0.10) {
    statusBadge.textContent = '🎯 Titik Ekuivalen / Titik Akhir';
    statusBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-300';
  } else if (diffEq < 0 && diffEq >= -1.5) {
    statusBadge.textContent = '⚠️ Mendekati Titik Ekuivalen';
    statusBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-800 border border-amber-300';
  } else if (diffEq < -1.5) {
    statusBadge.textContent = 'Suasana Asam';
    statusBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-700 border border-rose-200';
  } else {
    statusBadge.textContent = 'Suasana Basa (Berlebih)';
    statusBadge.className = 'px-2.5 py-1 rounded-full text-xs font-bold bg-fuchsia-100 text-fuchsia-800 border border-fuchsia-300';
  }

  // 5. Update Summary Parameter di LKPD
  const lkpdSummary = document.getElementById('lkpd-param-summary');
  if (lkpdSummary) {
    const analitInfo = state.mode === 'unknown' ? 'Sampel Uji X' : `${state.acidType} (${state.ma.toFixed(3)} M)`;
    lkpdSummary.textContent = `Titran: NaOH ${state.mb.toFixed(3)} M | Analit: ${analitInfo} (${state.va.toFixed(1)} mL)`;
  }

  // 6. Gambar Ulang Kurva Titrasi
  drawTitrationCurve();

  // 7. Update Panel Dev Mode
  updateDevPanelInfo();
}

/**
 * Memicu animasi tetesan dari buret & goyangan erlenmeyer
 */
function triggerDropAnimation() {
  const layer = document.getElementById('droplet-layer');
  const handle = document.getElementById('stopcock-handle');
  if (handle) {
    handle.setAttribute('transform', 'rotate(25 150 272)');
    setTimeout(() => handle.removeAttribute('transform'), 220);
  }
  if (layer) {
    const drop = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    drop.setAttribute('d', 'M150 296 C150 296 146.5 302 146.5 304.5 A3.5 3.5 0 1 0 153.5 304.5 C153.5 302 150 296 150 296 Z');
    drop.setAttribute('fill', '#38bdf8');
    drop.setAttribute('class', 'animate-drop');
    layer.appendChild(drop);
    setTimeout(() => drop.remove(), 430);
  }
  swirlFlask();
}

function swirlFlask() {
  const flask = document.getElementById('erlenmeyer-group');
  if (!flask) return;
  flask.classList.remove('animate-swirl');
  void flask.offsetWidth; // trigger reflow
  flask.classList.add('animate-swirl');
}

/**
 * Menambahkan volume titran (mL)
 */
function stepTitration(deltaMl) {
  if (state.vb >= state.maxVb) {
    stopAutoTitration();
    showToast('Buret sudah kosong (mencapai batas maksimal 50,00 mL).', 'warning');
    return;
  }

  const prevVb = state.vb;
  const newVb = Math.min(state.maxVb, Math.round((state.vb + deltaMl) * 100) / 100);

  // Jika penambahan besar (0.5 atau 1.0 mL), interpolasi titik kurva agar kurva tetap halus
  if (deltaMl > 0.1) {
    const steps = Math.round(deltaMl / 0.1);
    for (let i = 1; i <= steps; i++) {
      const interpVb = Math.round((prevVb + i * 0.1) * 100) / 100;
      if (interpVb <= newVb) {
        const interpPh = calculateExactPH(state.acidType, state.ma, state.va, state.mb, interpVb);
        state.curvePoints.push({ vb: interpVb, ph: interpPh });
      }
    }
  } else {
    const p = calculateExactPH(state.acidType, state.ma, state.va, state.mb, newVb);
    state.curvePoints.push({ vb: newVb, ph: p });
  }

  state.vb = newVb;
  triggerDropAnimation();
  updateSimulationUI();
  logDev(`+Titran ${deltaMl.toFixed(2)} mL → Vb=${state.vb.toFixed(2)} mL, pH=${state.ph.toFixed(2)}`);
}

/**
 * Kontrol Titrasi Otomatis Perlahan (Play / Pause)
 */
function toggleAutoTitration() {
  if (state.isAutoRunning) {
    stopAutoTitration();
  } else {
    if (state.vb >= state.maxVb) {
      showToast('Buret kosong. Silakan isi ulang buret terlebih dahulu.', 'warning');
      return;
    }
    state.isAutoRunning = true;
    document.getElementById('auto-icon').textContent = '⏸';
    document.getElementById('auto-label').textContent = 'Jeda Otomatis';
    document.getElementById('btn-auto-titrate').classList.replace('bg-amber-500', 'bg-rose-500');
    document.getElementById('btn-auto-titrate').classList.replace('text-slate-950', 'text-white');

    state.autoIntervalId = setInterval(() => {
      // Otomatis melambat saat mendekati titik ekuivalen agar siswa bisa mengamati perubahan warna!
      const vEq = getEquivalenceVolume();
      const dist = vEq - state.vb;
      const step = (dist > 0 && dist <= 1.2) ? 0.05 : 0.10;
      stepTitration(step);
    }, state.autoSpeedMs);
    logDev(`Titrasi otomatis dimulai (interval ${state.autoSpeedMs} ms).`);
  }
}

function stopAutoTitration() {
  state.isAutoRunning = false;
  if (state.autoIntervalId) {
    clearInterval(state.autoIntervalId);
    state.autoIntervalId = null;
  }
  const btn = document.getElementById('btn-auto-titrate');
  if (btn) {
    document.getElementById('auto-icon').textContent = '▶';
    document.getElementById('auto-label').textContent = 'Titrasi Otomatis';
    btn.classList.remove('bg-rose-500', 'text-white');
    btn.classList.add('bg-amber-500', 'text-slate-950');
  }
}

/* =========================================================================
   4. MENGGAMBAR GRAFIK KURVA TITRASI DI HTML5 CANVAS
   ========================================================================= */
function drawTitrationCurve() {
  const canvas = document.getElementById('titration-chart');
  if (!canvas) return;
  const rect = canvas.parentElement.getBoundingClientRect();
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.max(rect.width - 16, 260) * dpr;
  canvas.height = Math.max(rect.height - 16, 200) * dpr;

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const width = canvas.width / dpr;
  const height = canvas.height / dpr;

  const padLeft = 42;
  const padRight = 18;
  const padTop = 16;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  // Bersihkan kanvas
  ctx.clearRect(0, 0, width, height);

  // Skala sumbu X (0 - 50 mL) dan sumbu Y (pH 0 - 14)
  const maxX = 50;
  const maxY = 14;
  const toX = (v) => padLeft + (v / maxX) * plotW;
  const toY = (ph) => padTop + plotH - (ph / maxY) * plotH;

  // Arsir zona trayek indikator Fenolftalein (pH 8.2 - 10.0)
  const yPPTop = toY(10.0);
  const yPPBot = toY(state.ppThreshold);
  ctx.fillStyle = 'rgba(244, 114, 182, 0.16)';
  ctx.fillRect(padLeft, yPPTop, plotW, yPPBot - yPPTop);

  // Garis batas pH 7 (Netral)
  ctx.strokeStyle = '#cbd5e1';
  ctx.setLineDash([4, 4]);
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(padLeft, toY(7));
  ctx.lineTo(padLeft + plotW, toY(7));
  ctx.stroke();
  ctx.setLineDash([]);

  // Grid & Label Sumbu Y (pH 0, 2, 4, ..., 14)
  ctx.font = '10px JetBrains Mono, monospace';
  ctx.fillStyle = '#64748b';
  ctx.textAlign = 'right';
  for (let p = 0; p <= 14; p += 2) {
    const y = toY(p);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.fillText(p.toString(), padLeft - 6, y + 3);
  }

  // Grid & Label Sumbu X (0, 10, 20, 30, 40, 50 mL)
  ctx.textAlign = 'center';
  for (let v = 0; v <= 50; v += 10) {
    const x = toX(v);
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
    ctx.stroke();
    ctx.fillText(v.toString(), x, padTop + plotH + 15);
  }

  // Judul Sumbu
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 10px Inter, sans-serif';
  ctx.fillText('Volume Titran NaOH (mL)', padLeft + plotW / 2, height - 4);
  ctx.save();
  ctx.translate(12, padTop + plotH / 2);
  ctx.rotate(-Math.PI / 2);
  ctx.fillText('pH Larutan', 0, 0);
  ctx.restore();

  // Garis kurva pH berdasarkan titik yang telah ditempuh
  if (state.curvePoints.length > 0) {
    const sorted = [...state.curvePoints].sort((a, b) => a.vb - b.vb);
    ctx.strokeStyle = '#0d9488';
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    sorted.forEach((pt, idx) => {
      const x = toX(pt.vb);
      const y = toY(pt.ph);
      if (idx === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();

    // Titik posisi saat ini
    const last = sorted[sorted.length - 1];
    ctx.fillStyle = '#0f766e';
    ctx.beginPath();
    ctx.arc(toX(last.vb), toY(last.ph), 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }
}

/* =========================================================================
   5. MODE PRAKTIKUM (EKSPLORASI & UJI KADAR UNKNOWN)
   ========================================================================= */
function setLabMode(newMode) {
  stopAutoTitration();
  state.mode = newMode;

  const btnExplore = document.getElementById('mode-btn-explore');
  const btnUnknown = document.getElementById('mode-btn-unknown');
  const cfgExplore = document.getElementById('config-explore');
  const cfgUnknown = document.getElementById('config-unknown');
  const ansCard = document.getElementById('unknown-answer-card');

  if (newMode === 'explore') {
    btnExplore.className = 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition bg-white text-teal-700 shadow-sm';
    btnUnknown.className = 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition text-slate-600 hover:text-slate-900';
    cfgExplore.classList.remove('hidden');
    cfgUnknown.classList.add('hidden');
    ansCard.classList.add('hidden');
    applyExploreParams();
  } else {
    btnUnknown.className = 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition bg-white text-amber-700 shadow-sm';
    btnExplore.className = 'px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition text-slate-600 hover:text-slate-900';
    cfgExplore.classList.add('hidden');
    cfgUnknown.classList.remove('hidden');
    ansCard.classList.remove('hidden');
    renderUnknownPresetsDropdown();
    applyUnknownPreset();
  }
  logDev(`Mode praktikum diubah ke: ${newMode.toUpperCase()}`);
}

function applyExploreParams() {
  state.acidType = document.getElementById('select-acid-type').value;
  state.mb = Math.max(0.01, parseFloat(document.getElementById('input-mb').value) || 0.10);
  state.ma = Math.max(0.01, parseFloat(document.getElementById('input-ma').value) || 0.10);
  state.va = parseFloat(document.getElementById('select-va').value) || 25.0;
  resetSimulation(false);
}

function renderUnknownPresetsDropdown() {
  const sel = document.getElementById('select-unknown-preset');
  if (!sel) return;
  sel.innerHTML = unknownPresets.map(p =>
    `<option value="${p.id}" ${p.id === state.activeUnknownId ? 'selected' : ''}>${p.name}</option>`
  ).join('');
}

function applyUnknownPreset() {
  const sel = document.getElementById('select-unknown-preset');
  const found = unknownPresets.find(p => p.id === sel.value) || unknownPresets[0];
  state.activeUnknownId = found.id;
  state.acidType = found.acidType;
  state.ma = found.ma;
  state.mb = found.mb;
  state.va = found.va;

  document.getElementById('unknown-info-mb').textContent = `NaOH ${found.mb.toFixed(3)} M`;
  document.getElementById('unknown-info-va').textContent = `${found.va.toFixed(1)} mL (${found.acidType})`;
  document.getElementById('unknown-feedback').classList.add('hidden');
  resetSimulation(false);
}

function randomizeUnknownSample() {
  const acids = ['HCl', 'CH3COOH'];
  const chosenAcid = acids[Math.floor(Math.random() * acids.length)];
  // Generate konsentrasi realistis agar Vek antara 12 - 36 mL pada Va = 25 mL
  const randomMa = Math.round((0.055 + Math.random() * 0.085) * 1000) / 1000;
  const customId = 'sampel_rand';
  const existingIdx = unknownPresets.findIndex(p => p.id === customId);
  const newObj = {
    id: customId,
    name: `Sampel Acak — Larutan Uji (${chosenAcid})`,
    acidType: chosenAcid,
    ma: randomMa,
    mb: 0.10,
    va: 25.0,
    desc: 'Sampel acak yang digenerate otomatis'
  };
  if (existingIdx >= 0) unknownPresets[existingIdx] = newObj;
  else unknownPresets.push(newObj);

  state.activeUnknownId = customId;
  renderUnknownPresetsDropdown();
  applyUnknownPreset();
  showToast('Sampel uji acak baru telah disiapkan di labu erlenmeyer!', 'info');
}

function fillCurrentVbToAnswer() {
  document.getElementById('ans-vb').value = state.vb.toFixed(2);
}

/**
 * Mengecek Jawaban Siswa pada Mode Uji Kadar dengan toleransi error ±4%
 */
function checkUnknownAnswer() {
  const userVb = parseFloat(document.getElementById('ans-vb').value);
  const userMa = parseFloat(document.getElementById('ans-ma').value);
  const userPct = parseFloat(document.getElementById('ans-pct').value);

  if (isNaN(userMa) || userMa <= 0) {
    showToast('Masukkan nilai Molaritas Analit (Ma) hasil perhitunganmu terlebih dahulu.', 'warning');
    return;
  }

  const trueMa = state.ma;
  const trueVeq = getEquivalenceVolume();
  const truePct = getMassVolumePercent(state.acidType, trueMa);
  const mr = state.acidType === 'HCl' ? 36.46 : 60.05;

  const relErrorMa = Math.abs((userMa - trueMa) / trueMa) * 100;
  const isCorrect = relErrorMa <= 4.0; // Toleransi galat praktikum ±4%

  const fb = document.getElementById('unknown-feedback');
  fb.classList.remove('hidden');

  const statusHeader = isCorrect
    ? `<div class="flex items-center gap-2 text-emerald-700 font-bold text-sm"><span>✅ SELAMAT! Perhitungan Kadar Kamu Tepat</span> (Galat: ${relErrorMa.toFixed(2)}%)</div>`
    : `<div class="flex items-center gap-2 text-rose-700 font-bold text-sm"><span>❌ Belum Tepat — Periksa Kembali Titik Akhir & Rumus</span> (Galat: ${relErrorMa.toFixed(2)}%)</div>`;

  fb.innerHTML = `
    ${statusHeader}
    <div class="p-3 rounded-lg bg-slate-50 border border-slate-200 font-mono text-xs space-y-1 text-slate-800">
      <div class="font-bold text-slate-900 underline mb-1">Pembahasan Langkah Stoikiometri:</div>
      <div>1. Diketahui: M<sub>b</sub> (NaOH) = ${state.mb.toFixed(3)} M | V<sub>a</sub> (${state.acidType}) = ${state.va.toFixed(1)} mL | Valensi a = 1, b = 1</div>
      <div>2. Volume Ekuivalen Teoritis (V<sub>ek</sub>) = <strong>${trueVeq.toFixed(2)} mL</strong> ${!isNaN(userVb) ? `(Input kamu: ${userVb.toFixed(2)} mL)` : ''}</div>
      <div>3. Rumus: M<sub>a</sub> × V<sub>a</sub> × a = M<sub>b</sub> × V<sub>b</sub> × b</div>
      <div>   M<sub>a</sub> = (${state.mb.toFixed(3)} × ${trueVeq.toFixed(2)}) / ${state.va.toFixed(1)} = <strong class="text-teal-700">${trueMa.toFixed(4)} M</strong> (Jawabanmu: ${userMa.toFixed(4)} M)</div>
      <div>4. Kadar (% b/v) = (M<sub>a</sub> × Mr) / 10 = (${trueMa.toFixed(4)} × ${mr}) / 10 = <strong class="text-teal-700">${truePct.toFixed(3)} %</strong> ${!isNaN(userPct) ? `(Jawabanmu: ${userPct.toFixed(3)} %)` : ''}</div>
    </div>
  `;

  logDev(`Validasi Uji Kadar: Input Ma=${userMa}, Asli Ma=${trueMa.toFixed(4)}, Galat=${relErrorMa.toFixed(2)}%, Status=${isCorrect ? 'LULUS' : 'ULANG'}`);
}

function resetSimulation(notify = false) {
  stopAutoTitration();
  state.vb = 0.0;
  const initPh = calculateExactPH(state.acidType, state.ma, state.va, state.mb, 0.0);
  state.ph = initPh;
  state.curvePoints = [{ vb: 0.0, ph: initPh }];
  updateSimulationUI();
  if (notify) {
    showToast('Buret telah diisi ulang ke 0,00 mL dan erlenmeyer siap digunakan.', 'info');
  }
}

/* =========================================================================
   6. PENCATATAN TABEL PENGAMATAN, KALKULATOR OTOMATIS & EKSPOR LKPD
   ========================================================================= */
function recordObservation() {
  const appearance = getIndicatorAppearance(state.ph);
  const statusText = document.getElementById('status-badge').textContent.replace(/^[^\w]+/, '').trim();

  state.observations.push({
    id: Date.now(),
    vb: Number(state.vb.toFixed(2)),
    ph: Number(state.ph.toFixed(2)),
    color: appearance.label,
    note: statusText
  });

  renderObservationTables();
  saveToLocalStorage();
  showToast(`Data tercatat: Vb = ${state.vb.toFixed(2)} mL, pH = ${state.ph.toFixed(2)}`, 'success');
  logDev(`Data pengamatan dicatat: Vb=${state.vb.toFixed(2)} mL, pH=${state.ph.toFixed(2)}`);
}

function deleteObservationRow(id) {
  state.observations = state.observations.filter(item => item.id !== id);
  renderObservationTables();
  saveToLocalStorage();
}

function clearObservationTable() {
  state.observations = [];
  document.getElementById('auto-calc-result').classList.add('hidden');
  renderObservationTables();
  saveToLocalStorage();
  showToast('Tabel pengamatan telah dikosongkan.', 'info');
}

function renderObservationTables() {
  const simBody = document.getElementById('obs-table-body');
  const lkpdBody = document.getElementById('lkpd-table-body');

  if (state.observations.length === 0) {
    simBody.innerHTML = `<tr><td colspan="6" class="py-6 text-center text-slate-400 text-xs">Belum ada data dicatat. Tekan tombol <strong>"Catat Data"</strong> saat praktikum berlangsung.</td></tr>`;
    lkpdBody.innerHTML = `<tr><td colspan="5" class="py-4 text-center text-slate-400">Belum ada data pengamatan tercatat.</td></tr>`;
    return;
  }

  simBody.innerHTML = state.observations.map((row, index) => `
    <tr class="hover:bg-slate-50">
      <td class="py-2 px-3 font-mono font-semibold text-slate-600">${index + 1}</td>
      <td class="py-2 px-3 font-mono font-bold text-slate-900">${row.vb.toFixed(2)}</td>
      <td class="py-2 px-3 font-mono font-bold text-teal-700">${row.ph.toFixed(2)}</td>
      <td class="py-2 px-3 text-slate-700">${row.color}</td>
      <td class="py-2 px-3 text-xs text-slate-600">${row.note}</td>
      <td class="py-2 px-3 text-center">
        <button onclick="deleteObservationRow(${row.id})" class="text-rose-500 hover:text-rose-700 font-bold text-xs px-2 py-0.5 rounded hover:bg-rose-50" title="Hapus baris">✕</button>
      </td>
    </tr>
  `).join('');

  lkpdBody.innerHTML = state.observations.map((row, index) => `
    <tr>
      <td class="py-2 px-3 font-mono border-r border-slate-200">${index + 1}</td>
      <td class="py-2 px-3 font-mono font-bold border-r border-slate-200">${row.vb.toFixed(2)} mL</td>
      <td class="py-2 px-3 font-mono font-bold border-r border-slate-200">${row.ph.toFixed(2)}</td>
      <td class="py-2 px-3 border-r border-slate-200">${row.color}</td>
      <td class="py-2 px-3">${row.note}</td>
    </tr>
  `).join('');
}

/**
 * Menghitung molaritas & kadar otomatis dari baris data yang paling mendekati titik ekuivalen (pH ~ 8.2 - 9.2)
 */
function autoCalculateFromTable() {
  const box = document.getElementById('auto-calc-result');
  if (state.observations.length === 0) {
    showToast('Catat minimal 1 data titik akhir titrasi terlebih dahulu.', 'warning');
    return;
  }

  // Cari titik dengan lonjakan pH terbesar atau paling dekat ke pH 8.4 (titik akhir PP)
  let bestRow = state.observations[0];
  let minDist = Math.abs(bestRow.ph - 8.4);
  state.observations.forEach(r => {
    const d = Math.abs(r.ph - 8.4);
    if (d < minDist) {
      minDist = d;
      bestRow = r;
    }
  });

  const calcMa = (state.mb * bestRow.vb) / state.va;
  const calcPct = getMassVolumePercent(state.acidType, calcMa);

  box.classList.remove('hidden');
  box.innerHTML = `
    <div class="font-bold text-indigo-900 mb-1">🧮 Hasil Estimasi Stoikiometri dari Tabel Pengamatan:</div>
    <p>Berdasarkan titik pengamatan terdekat dengan titik akhir PP (<strong>V<sub>b</sub> = ${bestRow.vb.toFixed(2)} mL</strong> pada pH ${bestRow.ph.toFixed(2)}):</p>
    <div class="mt-1.5 font-mono bg-white p-2 rounded-lg border border-indigo-200">
      M<sub>a</sub> = (M<sub>b</sub> × V<sub>b</sub>) / V<sub>a</sub> = (${state.mb.toFixed(3)} × ${bestRow.vb.toFixed(2)}) / ${state.va.toFixed(1)} = <strong>${calcMa.toFixed(4)} M</strong> (≈ Kadar ${calcPct.toFixed(3)}% b/v)
    </div>
  `;
}

/* =========================================================================
   7. EKSPOR CSV, JSON & CETAK LKPD (PRINT-FRIENDLY)
   ========================================================================= */
function exportCSV() {
  if (state.observations.length === 0) {
    showToast('Tidak ada data pengamatan untuk diekspor ke CSV.', 'warning');
    return;
  }
  const headers = ['No', 'Volume_Titran_mL', 'pH', 'Warna_Larutan', 'Keterangan'];
  const rows = state.observations.map((r, i) => [
    i + 1,
    r.vb.toFixed(2),
    r.ph.toFixed(2),
    `"${r.color}"`,
    `"${r.note}"`
  ]);
  const csvContent = [headers.join(','), ...rows.map(e => e.join(','))].join('\n');
  downloadFile(csvContent, 'data_titrasi_asam_basa.csv', 'text/csv;charset=utf-8;');
  showToast('File CSV berhasil diunduh.', 'success');
}

function exportJSON() {
  const payload = {
    sekolah: 'SMAN 2 Kepulauan Selayar',
    guru: 'Ismawati, ST, Gr, M.Pd',
    mataPelajaran: 'Kimia Fase F',
    tanggalEkspor: new Date().toISOString(),
    identitasSiswa: {
      nama: document.getElementById('student-name').value,
      kelas: document.getElementById('student-class').value,
      kelompok: document.getElementById('student-group').value,
      tanggal: document.getElementById('student-date').value
    },
    parameterSimulasi: {
      mode: state.mode,
      jenisAnalit: state.acidType,
      konsentrasiTitranNaOH_M: state.mb,
      volumeAnalit_mL: state.va
    },
    dataPengamatan: state.observations
  };
  downloadFile(JSON.stringify(payload, null, 2), 'laporan_titrasi_virtual.json', 'application/json');
  showToast('File JSON berhasil diunduh.', 'success');
}

function downloadFile(content, fileName, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function exportPrintLKPD() {
  switchTab('analisis');
  setTimeout(() => {
    window.print();
  }, 200);
}

/* =========================================================================
   8. KUIS EVALUASI INTERAKTIF
   ========================================================================= */
function renderQuiz() {
  const container = document.getElementById('quiz-container');
  if (!container) return;
  container.innerHTML = quizQuestions.map((item, qIdx) => `
    <div class="p-4 sm:p-5 rounded-2xl bg-slate-50 border border-slate-200" id="quiz-card-${qIdx}">
      <p class="font-bold text-slate-900 text-sm sm:text-base leading-snug">${item.q}</p>
      <div class="mt-3 space-y-2">
        ${item.options.map((opt, oIdx) => `
          <label class="flex items-center gap-3 p-2.5 rounded-xl bg-white border border-slate-200 hover:border-teal-400 cursor-pointer transition text-xs sm:text-sm">
            <input type="radio" name="quiz-q-${qIdx}" value="${oIdx}" class="accent-teal-600 w-4 h-4" />
            <span>${opt}</span>
          </label>
        `).join('')}
      </div>
      <div id="quiz-exp-${qIdx}" class="hidden mt-3 p-3 rounded-xl text-xs sm:text-sm"></div>
    </div>
  `).join('');
}

function submitQuiz() {
  let correctCount = 0;
  quizQuestions.forEach((item, qIdx) => {
    const selected = document.querySelector(`input[name="quiz-q-${qIdx}"]:checked`);
    const expBox = document.getElementById(`quiz-exp-${qIdx}`);
    expBox.classList.remove('hidden');

    if (selected && parseInt(selected.value, 10) === item.answer) {
      correctCount++;
      expBox.className = 'mt-3 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs sm:text-sm';
      expBox.innerHTML = `<strong>✅ Benar!</strong> ${item.explanation}`;
    } else {
      expBox.className = 'mt-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs sm:text-sm';
      expBox.innerHTML = `<strong>❌ Kurang Tepat.</strong> Jawaban benar: <em>${item.options[item.answer]}</em>.<br/>Pembahasan: ${item.explanation}`;
    }
  });

  const score = Math.round((correctCount / quizQuestions.length) * 100);
  const scoreBox = document.getElementById('quiz-score-box');
  scoreBox.classList.remove('hidden');
  document.getElementById('quiz-score-text').textContent = `${score} / 100`;
  showToast(`Kuis selesai! Skor akhir kamu: ${score} / 100`, score >= 75 ? 'success' : 'info');
}

function resetQuiz() {
  document.getElementById('quiz-score-box').classList.add('hidden');
  renderQuiz();
}

/* =========================================================================
   9. FITUR DEVELOPER MODE (KUNCI JAWABAN, QUICK JUMP, PRESET & DEBUG LOG)
   ========================================================================= */
function toggleDevMode() {
  if (!Auth.isGuru()) {
    showToast('Dev Mode hanya untuk guru.', 'warning');
    return;
  }
  state.devMode = !state.devMode;
  const panel = document.getElementById('dev-panel');
  const btn = document.getElementById('btn-dev-toggle');
  if (state.devMode) {
    panel.classList.remove('hidden');
    btn.classList.add('ring-2', 'ring-amber-400');
    updateDevPanelInfo();
    logDev('Developer Mode dibuka.');
  } else {
    panel.classList.add('hidden');
    btn.classList.remove('ring-2', 'ring-amber-400');
  }
}

function updateDevPanelInfo() {
  const vEq = getEquivalenceVolume();
  const phEq = calculateExactPH(state.acidType, state.ma, state.va, state.mb, vEq);
  const truePct = getMassVolumePercent(state.acidType, state.ma);

  document.getElementById('dev-mode-status').textContent = state.mode === 'unknown' ? 'Uji Kadar (Unknown)' : 'Eksplorasi';
  document.getElementById('dev-acid-type').textContent = state.acidType === 'HCl' ? 'HCl (Asam Kuat)' : 'CH3COOH (Asam Lemah)';
  document.getElementById('dev-true-ma').textContent = `${state.ma.toFixed(4)} M`;
  document.getElementById('dev-true-pct').textContent = `${truePct.toFixed(3)} %`;
  document.getElementById('dev-true-veq').textContent = `${vEq.toFixed(2)} mL`;
  document.getElementById('dev-true-pheq').textContent = phEq.toFixed(2);
  document.getElementById('dev-exact-ph').textContent = state.ph.toFixed(3);
}

function updateAutoSpeed(val) {
  state.autoSpeedMs = parseInt(val, 10);
  document.getElementById('dev-speed-val').textContent = `${state.autoSpeedMs} ms`;
  if (state.isAutoRunning) {
    stopAutoTitration();
    toggleAutoTitration();
  }
}

function updatePPThreshold(val) {
  state.ppThreshold = parseFloat(val);
  document.getElementById('dev-pp-threshold-val').textContent = state.ppThreshold.toFixed(2);
  updateSimulationUI();
  logDev(`Ambang PP diubah menjadi pH ${state.ppThreshold.toFixed(2)}`);
}

/**
 * Lompat instan ke volume tertentu untuk mempercepat testing kurva & indikator
 */
function devJumpTo(target) {
  stopAutoTitration();
  const vEq = getEquivalenceVolume();
  let targetVb = 0;
  if (target === 'start') targetVb = 0;
  else if (target === 'near') targetVb = Math.max(0, vEq - 0.50);
  else if (target === 'eq') targetVb = vEq;
  else if (target === 'over') targetVb = Math.min(state.maxVb, vEq + 2.00);

  targetVb = Math.round(targetVb * 100) / 100;

  // Bangun titik kurva dari 0 sampai targetVb agar kurva tetap utuh
  state.curvePoints = [];
  const step = 0.25;
  for (let v = 0; v < targetVb; v += step) {
    const vr = Math.round(v * 100) / 100;
    state.curvePoints.push({
      vb: vr,
      ph: calculateExactPH(state.acidType, state.ma, state.va, state.mb, vr)
    });
  }
  state.vb = targetVb;
  const finalPh = calculateExactPH(state.acidType, state.ma, state.va, state.mb, targetVb);
  state.curvePoints.push({ vb: targetVb, ph: finalPh });

  updateSimulationUI();
  logDev(`[QUICK-JUMP] Melompat ke ${target} → Vb=${targetVb.toFixed(2)} mL, pH=${finalPh.toFixed(2)}`);
}

function devAddUnknownPreset() {
  const name = document.getElementById('dev-new-name').value.trim();
  const acid = document.getElementById('dev-new-acid').value;
  const maVal = parseFloat(document.getElementById('dev-new-ma').value);

  if (!name || isNaN(maVal) || maVal <= 0) {
    showToast('Isi nama sampel dan molaritas valid (> 0).', 'warning');
    return;
  }

  const newId = 'custom_' + Date.now();
  unknownPresets.push({
    id: newId,
    name: `${name} (${acid})`,
    acidType: acid,
    ma: maVal,
    mb: 0.10,
    va: 25.0,
    desc: 'Preset kustom dari Developer Mode'
  });

  document.getElementById('dev-new-name').value = '';
  document.getElementById('dev-new-ma').value = '';

  if (state.mode !== 'unknown') {
    setLabMode('unknown');
  }
  state.activeUnknownId = newId;
  renderUnknownPresetsDropdown();
  applyUnknownPreset();
  showToast(`Preset soal "${name}" ditambahkan & diaktifkan!`, 'success');
  logDev(`Preset Unknown baru ditambahkan: ${name}, ${acid}, Ma=${maVal} M`);
}

function logDev(message) {
  const consoleEl = document.getElementById('dev-console-log');
  if (!consoleEl) return;
  const time = new Date().toLocaleTimeString('id-ID', { hour12: false });
  const line = document.createElement('div');
  line.innerHTML = `<span class="text-slate-500">[${time}]</span> ${message}`;
  consoleEl.prepend(line);
  // Batasi maksimal 30 baris log
  while (consoleEl.children.length > 30) {
    consoleEl.removeChild(consoleEl.lastChild);
  }
}

function clearDevLogs() {
  const consoleEl = document.getElementById('dev-console-log');
  if (consoleEl) consoleEl.innerHTML = '<div class="text-slate-500">[LOG BERSIH]</div>';
}

/* =========================================================================
   10. NAVIGASI TAB, PENYIMPANAN LOCALSTORAGE & TOAST NOTIFICATION
   ========================================================================= */
function switchTab(tabName) {
  document.querySelectorAll('.tab-content').forEach(el => el.classList.add('hidden'));
  const activeSection = document.getElementById(`tab-${tabName}`);
  if (activeSection) activeSection.classList.remove('hidden');

  document.querySelectorAll('.tab-btn').forEach(btn => {
    if (btn.dataset.tab === tabName) {
      btn.className = 'tab-btn px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition bg-white text-slate-900 shadow-sm';
    } else {
      btn.className = 'tab-btn px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium whitespace-nowrap transition text-slate-300 hover:text-white hover:bg-white/10';
    }
  });

  if (tabName === 'simulasi') {
    setTimeout(drawTitrationCurve, 40);
  }
}

function showToast(msg, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const colors = {
    success: 'bg-emerald-900 border-emerald-500 text-emerald-50',
    warning: 'bg-amber-900 border-amber-500 text-amber-50',
    info: 'bg-slate-900 border-teal-500 text-slate-50'
  };
  const toast = document.createElement('div');
  toast.className = `pointer-events-auto px-4 py-3 rounded-xl border-l-4 shadow-xl text-xs sm:text-sm font-medium transition-all duration-300 ${colors[type] || colors.info}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function saveStudentInfo() {
  saveToLocalStorage();
}

function saveToLocalStorage() {
  try {
    const data = {
      observations: state.observations,
      student: {
        name: document.getElementById('student-name')?.value || '',
        class: document.getElementById('student-class')?.value || '',
        group: document.getElementById('student-group')?.value || '',
        date: document.getElementById('student-date')?.value || '',
        q1: document.getElementById('lkpd-q1')?.value || '',
        q2: document.getElementById('lkpd-q2')?.value || '',
        q3: document.getElementById('lkpd-q3')?.value || ''
      }
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch (e) {
    // Abaikan jika storage penuh/diblokir
  }
}

function loadFromLocalStorage() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const data = JSON.parse(raw);
    if (Array.isArray(data.observations)) {
      state.observations = data.observations;
    }
    if (data.student) {
      document.getElementById('student-name').value = data.student.name || '';
      document.getElementById('student-class').value = data.student.class || '';
      document.getElementById('student-group').value = data.student.group || '';
      document.getElementById('student-date').value = data.student.date || '';
      document.getElementById('lkpd-q1').value = data.student.q1 || '';
      document.getElementById('lkpd-q2').value = data.student.q2 || '';
      document.getElementById('lkpd-q3').value = data.student.q3 || '';
    }
  } catch (e) {
    // Abaikan error parsing
  }
}

function resetAllAppState() {
  localStorage.removeItem(STORAGE_KEY);
  state.observations = [];
  state.ppThreshold = 8.2;
  state.autoSpeedMs = 220;
  document.getElementById('dev-pp-slider').value = 8.2;
  document.getElementById('dev-pp-threshold-val').textContent = '8.20';
  document.getElementById('dev-speed-slider').value = 220;
  document.getElementById('dev-speed-val').textContent = '220 ms';
  ['student-name', 'student-class', 'student-group', 'lkpd-q1', 'lkpd-q2', 'lkpd-q3'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  applyIdentity(Auth.getProfile()); // nama & kelas tetap dari akun
  renderObservationTables();
  resetSimulation(false);
  showToast('Seluruh state aplikasi dan penyimpanan lokal telah direset.', 'info');
  logDev('Reset penuh state & localStorage selesai.');
}

/* =========================================================================
   11. INISIALISASI SAAT HALAMAN DIMUAT
   ========================================================================= */
let appInitialized = false;

// Isi identitas LKPD dari akun. Siswa tidak bisa mengubah nama & kelas di sini.
function applyIdentity(profile) {
  if (!profile) return;
  const lock = profile.role !== 'guru';
  const nameEl = document.getElementById('student-name');
  const classEl = document.getElementById('student-class');
  if (nameEl) nameEl.value = profile.nama || '';
  if (classEl) classEl.value = profile.kelas || '';
  [nameEl, classEl].forEach(el => {
    if (!el) return;
    el.readOnly = lock;
    el.classList.toggle('bg-slate-100', lock);
    el.classList.toggle('cursor-not-allowed', lock);
  });
  const note = document.getElementById('identity-lock-note');
  if (note) note.classList.toggle('hidden', !lock);
}

// Dipanggil oleh Auth (auth.js) satu kali setelah login atau pemulihan sesi.
function initApp(profile) {
  if (appInitialized) return;
  appInitialized = true;

  // Data lokal dipisah per akun, jadi komputer yang dipakai bergantian tidak tercampur.
  STORAGE_KEY = `${STORAGE_KEY_BASE}_${profile.id}`;

  initBuretteScale();
  loadFromLocalStorage();
  applyIdentity(profile); // nama & kelas dari akun menimpa isian lokal
  // Set tanggal hari ini jika kosong
  const dateInput = document.getElementById('student-date');
  if (dateInput && !dateInput.value) {
    dateInput.value = new Date().toISOString().split('T')[0];
  }
  renderObservationTables();
  renderQuiz();
  resetSimulation(false);
  // Buka langsung tab Simulasi agar pengguna dapat segera berinteraksi
  switchTab('simulasi');
}

window.addEventListener('DOMContentLoaded', () => {
  Auth.init(initApp);
});

window.addEventListener('resize', () => {
  if (appInitialized) drawTitrationCurve();
});
