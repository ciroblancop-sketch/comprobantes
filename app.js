'use strict';
/* Comprobantes – app para cargar tickets/facturas/recibos.
   Guarda todo en el teléfono (IndexedDB) y lo envía a Google Sheets
   (vía Apps Script) cuando hay señal. */

const VERSION = '2.1.0';
const TIPOS = ['Factura A', 'Factura B', 'Factura C', 'Ticket', 'Recibo'];
const RUBROS = ['Personal', 'Veterinario', 'Combustible', 'Animales domésticos', 'Mantenimiento ganadero',
  'Pileta', 'Casa principal', 'Internet', 'Teléfono', 'Mantenimiento general', 'Empleados', 'Empleados temporarios', 'Otros'];
// "Otros" se guarda con su detalle, por ejemplo "Otros: Semillas".
const esOtros = (r) => /^Otros(:|$)/.test(r || '');
const detalleOtros = (r) => String(r || '').replace(/^Otros:?\s*/, '');
// Cada campo tiene sus propios gastos: en la planilla, una hoja por campo.
const CAMPOS = ['La Itala', 'San Joaquín'];
const campoActual = () => cfg.get().campo || '';
const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

/* ---------- Íconos ---------- */
const svg = (d, s = 24, w = 2) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const IC = {
  atras: svg('<path d="M15 18l-6-6 6-6"/>'),
  camara: svg('<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z"/><circle cx="12" cy="13" r="3.5"/>'),
  sync: svg('<path d="M21 12a9 9 0 0 1-15.5 6.2L3 16"/><path d="M3 12a9 9 0 0 1 15.5-6.2L21 8"/><path d="M21 3v5h-5"/><path d="M3 21v-5h5"/>', 20),
  recorte: svg('<path d="M6 2v14a2 2 0 0 0 2 2h14"/><path d="M18 22V8a2 2 0 0 0-2-2H2"/>', 16),
  grafico: svg('<path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M15 3.5A9 9 0 0 1 20.5 9H15z"/>', 20),
  ajustes: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', 20),
  sinSenal: svg('<path d="M2 2l20 20"/><path d="M8.5 16.5a5 5 0 0 1 7 0"/><path d="M2 8.8a15 15 0 0 1 4.2-2.6"/><path d="M10.7 5.1A15 15 0 0 1 22 8.8"/><path d="M5 12.9a10 10 0 0 1 5.2-2.7"/><circle cx="12" cy="20" r="1"/>', 20),
  ok: svg('<path d="M20 6L9 17l-5-5"/>', 22, 2.5),
  okGrande: svg('<path d="M20 6L9 17l-5-5"/>', 42, 2.5),
  reloj: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', 16),
  sol: svg('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>', 14),
  qr: svg('<path d="M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2"/><path d="M7 8h3v3H7zM14 8h3v3h-3zM7 14h3v3H7zM14 14h3v3h-3z"/>', 20),
  lupa: svg('<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>', 18),
  izq: svg('<path d="M15 18l-6-6 6-6"/>', 18),
  der: svg('<path d="M9 18l6-6-6-6"/>', 18),
  alerta: svg('<circle cx="12" cy="12" r="9"/><path d="M12 8v5M12 16h.01"/>', 20)
};

/* ---------- Utilidades ---------- */
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pesos = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2 }).format(n || 0);
const pesosCorto = (n) => new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', maximumFractionDigits: 0 }).format(n || 0);
const pad = (n, l) => String(n).padStart(l, '0');
const hoyISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)}`; };
const mesISO = (iso) => iso.slice(0, 7);
const fechaCorta = (iso) => { const [y, m, d] = iso.split('-'); return `${d}/${m}/${y}`; };
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));

function parseMonto(txt) {
  let s = String(txt || '').replace(/[^\d.,-]/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if ((s.match(/\./g) || []).length > 1 || /\.\d{3}$/.test(s)) s = s.replace(/\./g, '');
  return Math.round(parseFloat(s) * 100) / 100;
}
const montoTexto = (n) => isNaN(n) ? '' : new Intl.NumberFormat('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);

function etiquetaDia(iso) {
  const hoy = hoyISO();
  const d = new Date(iso + 'T12:00:00');
  const ayer = new Date(); ayer.setDate(ayer.getDate() - 1);
  const ayerISO = `${ayer.getFullYear()}-${pad(ayer.getMonth() + 1, 2)}-${pad(ayer.getDate(), 2)}`;
  const base = `${DIAS[d.getDay()]} ${d.getDate()}`;
  if (iso === hoy) return `Hoy · ${base}`;
  if (iso === ayerISO) return `Ayer · ${base}`;
  return base.charAt(0).toUpperCase() + base.slice(1);
}

let toastT;
function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('ver');
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('ver'), 3200);
}

/* ---------- Base de datos local (IndexedDB) ---------- */
const DB = {
  db: null,
  abrir() {
    return new Promise((ok, mal) => {
      const r = indexedDB.open('comprobantes', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('items', { keyPath: 'id' });
      r.onsuccess = () => { this.db = r.result; ok(); };
      r.onerror = () => mal(r.error);
    });
  },
  tx(modo, fn) {
    return new Promise((ok, mal) => {
      const t = this.db.transaction('items', modo);
      const res = fn(t.objectStore('items'));
      t.oncomplete = () => ok(res && res.result);
      t.onerror = () => mal(t.error);
    });
  },
  todos() { return this.tx('readonly', (s) => s.getAll()); },
  uno(id) { return this.tx('readonly', (s) => s.get(id)); },
  guardar(it) { return this.tx('readwrite', (s) => s.put(it)); },
  borrar(id) { return this.tx('readwrite', (s) => s.delete(id)); }
};

/* ---------- Configuración ---------- */
const cfg = {
  get() { try { return JSON.parse(localStorage.getItem('cfg') || '{}'); } catch (e) { return {}; } },
  set(v) { localStorage.setItem('cfg', JSON.stringify(v)); }
};

/* ---------- Procesamiento de la foto ---------- */
async function cargarImagen(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch (e) { /* sigue abajo */ }
  }
  return new Promise((ok, mal) => {
    const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { ok(img); };
    img.onerror = mal; img.src = u;
  });
}

function aCanvas(img, max) {
  const w = img.width, h = img.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c;
}

// Aclara la foto: estira los niveles de cada color (el papel queda blanco,
// el texto oscuro) y levanta un poco los tonos medios.
function aclarar(origen) {
  const c = document.createElement('canvas');
  c.width = origen.width; c.height = origen.height;
  const ctx = c.getContext('2d');
  ctx.drawImage(origen, 0, 0);
  const im = ctx.getImageData(0, 0, c.width, c.height);
  const p = im.data, n = p.length / 4;
  const hist = [new Uint32Array(256), new Uint32Array(256), new Uint32Array(256)];
  const paso = Math.max(1, Math.floor(n / 200000));
  let muestras = 0;
  for (let i = 0; i < n; i += paso) { const j = i * 4; hist[0][p[j]]++; hist[1][p[j + 1]]++; hist[2][p[j + 2]]++; muestras++; }
  const luts = hist.map((h) => {
    let acc = 0, lo = 0, hi = 255;
    for (let v = 0; v < 256; v++) { acc += h[v]; if (acc >= muestras * 0.01) { lo = v; break; } }
    acc = 0;
    for (let v = 255; v >= 0; v--) { acc += h[v]; if (acc >= muestras * 0.04) { hi = v; break; } }
    lo = Math.min(lo, 90);
    if (hi - lo < 40) { lo = 0; hi = 255; }
    const lut = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) {
      const x = Math.min(1, Math.max(0, (v - lo) / (hi - lo)));
      lut[v] = Math.round(Math.pow(x, 0.85) * 255);
    }
    return lut;
  });
  for (let j = 0; j < p.length; j += 4) { p[j] = luts[0][p[j]]; p[j + 1] = luts[1][p[j + 1]]; p[j + 2] = luts[2][p[j + 2]]; }
  ctx.putImageData(im, 0, 0);
  return c;
}

const aBlob = (c, q = 0.8) => new Promise((ok) => c.toBlob(ok, 'image/jpeg', q));
const miniatura = (c, max = 160) => aCanvas(c, max).toDataURL('image/jpeg', 0.6);

/* ---------- Escaneo: encontrar el ticket en la foto y enderezarlo ---------- */
// Busca el papel en la foto. Devuelve { quad } con sus 4 esquinas
// [arriba-izq, arriba-der, abajo-der, abajo-izq] en coordenadas de `origen`,
// { completa: true } si el papel ocupa casi toda la foto, o null si no lo encuentra.
// Prueba varias formas de separar el papel del fondo (por brillo y por color)
// y se queda con la que da una forma más parecida a una hoja.
function detectarPapel(origen) {
  const chico = aCanvas(origen, 400);
  const w = chico.width, h = chico.height, n = w * h;
  const px = chico.getContext('2d').getImageData(0, 0, w, h).data;
  const gris = new Float32Array(n), sat = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const r = px[i * 4], g = px[i * 4 + 1], b = px[i * 4 + 2];
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    gris[i] = 0.299 * r + 0.587 * g + 0.114 * b;
    sat[i] = mx ? (mx - mn) / mx : 0;
  }
  const suave = (a) => { // caja 5x5 en dos pasadas (horizontal y vertical)
    let o = new Float32Array(n), t = new Float32Array(n);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -2; d <= 2; d++) { const xx = x + d; if (xx >= 0 && xx < w) { s += a[y * w + xx]; c++; } } t[y * w + x] = s / c; }
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let s = 0, c = 0; for (let d = -2; d <= 2; d++) { const yy = y + d; if (yy >= 0 && yy < h) { s += t[yy * w + x]; c++; } } o[y * w + x] = s / c; }
    return o;
  };
  const G = suave(gris), S = suave(sat);
  // Umbral de Otsu del brillo.
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i++) hist[Math.min(255, G[i] | 0)]++;
  let suma = 0; for (let v = 0; v < 256; v++) suma += v * hist[v];
  let sB = 0, wB = 0, mejorVar = 0, otsu = 128;
  for (let v = 0; v < 256; v++) {
    wB += hist[v]; if (!wB) continue;
    const wF = n - wB; if (!wF) break;
    sB += v * hist[v];
    const d = sB / wB - (suma - sB) / wF, e = wB * wF * d * d;
    if (e > mejorVar) { mejorVar = e; otsu = v; }
  }
  const mascaras = [
    (i) => G[i] > otsu, (i) => G[i] > otsu + 15, (i) => G[i] > otsu - 15,
    (i) => S[i] < 0.18 && G[i] > otsu - 25 // papel: claro y sin color (sirve sobre fondos de color)
  ];
  const etiqueta = new Int32Array(n), pila = new Int32Array(n);
  let mejor = null;
  // Evalúa una región (etiqueta === id): su forma tiene que parecerse a una hoja.
  const evaluar = (id, tag) => {
    const pts = []; let area = 0;
    for (let y = 0; y < h; y++) {
      let x0 = -1, x1 = -1;
      for (let x = 0; x < w; x++) if (etiqueta[y * w + x] === id) { if (x0 < 0) x0 = x; x1 = x; }
      if (x0 >= 0) { pts.push([x0, y], [x1 + 1, y]); area += x1 + 1 - x0; }
    }
    if (area < n * 0.08) return;
    const quad = mejorCuadrilatero(envolvente(pts));
    if (!quad) return;
    const aq = areaPoligono(quad);
    const relleno = area / aq; // 1 = la región es un cuadrilátero perfecto
    if (relleno < 0.85 || relleno > 1.12) return;
    // Esquinas pegadas al borde de la foto: o la hoja llena la foto, o la región se mezcló con el fondo.
    const pegadas = quad.filter(([x, y]) => x <= 2 || y <= 2 || x >= w - 3 || y >= h - 3).length;
    cands.push({ quad, aq, relleno, tag, pegadas });
  };
  const cands = [];

  // Por contorno: se marcan los bordes fuertes (cambio brusco de brillo) y se rellena
  // desde el centro de la foto hasta chocar con ellos. Sirve para hojas blancas con sombras.
  {
    const mag = new Float32Array(n);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const gx = G[i - w + 1] + 2 * G[i + 1] + G[i + w + 1] - G[i - w - 1] - 2 * G[i - 1] - G[i + w - 1];
      const gy = G[i + w - 1] + 2 * G[i + w] + G[i + w + 1] - G[i - w - 1] - 2 * G[i - w] - G[i - w + 1];
      mag[i] = Math.hypot(gx, gy);
    }
    const orden = Float32Array.from(mag).sort();
    for (const pct of [0.92, 0.88, 0.84, 0.8, 0.75]) {
      const t = Math.max(14, orden[Math.floor(n * pct)]);
      const borde = new Uint8Array(n);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        if (mag[y * w + x] <= t) continue;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < h && xx >= 0 && xx < w) borde[yy * w + xx] = 1; }
      }
      // El fondo es lo que se alcanza desde los bordes de la foto sin cruzar un contorno;
      // la hoja es lo que queda adentro (los recuadros impresos de la factura no molestan).
      const fondo = new Uint8Array(n);
      let tope = 0;
      const sembrar = (k) => { if (!borde[k] && !fondo[k]) { fondo[k] = 1; pila[tope++] = k; } };
      for (let x = 0; x < w; x++) { sembrar(x); sembrar((h - 1) * w + x); }
      for (let y = 0; y < h; y++) { sembrar(y * w); sembrar(y * w + w - 1); }
      while (tope) {
        const k = pila[--tope], x = k % w;
        if (x > 0) sembrar(k - 1);
        if (x < w - 1) sembrar(k + 1);
        if (k >= w) sembrar(k - w);
        if (k < n - w) sembrar(k + w);
      }
      // La parte de adentro que toca el centro de la foto.
      etiqueta.fill(-1);
      const c0 = Math.floor(h / 2) * w + Math.floor(w / 2);
      if (fondo[c0]) continue;
      tope = 0; etiqueta[c0] = 7; pila[tope++] = c0;
      while (tope) {
        const k = pila[--tope], x = k % w;
        if (x > 0 && !fondo[k - 1] && etiqueta[k - 1] === -1) { etiqueta[k - 1] = 7; pila[tope++] = k - 1; }
        if (x < w - 1 && !fondo[k + 1] && etiqueta[k + 1] === -1) { etiqueta[k + 1] = 7; pila[tope++] = k + 1; }
        if (k >= w && !fondo[k - w] && etiqueta[k - w] === -1) { etiqueta[k - w] = 7; pila[tope++] = k - w; }
        if (k < n - w && !fondo[k + w] && etiqueta[k + w] === -1) { etiqueta[k + w] = 7; pila[tope++] = k + w; }
      }
      evaluar(7, 'contorno');
    }
  }

  for (const esPapel of mascaras) {
    const m = new Uint8Array(n); let cuenta = 0;
    for (let i = 0; i < n; i++) if (esPapel(i)) { m[i] = 1; cuenta++; }
    if (cuenta < n * 0.06) continue;
    // Mancha más grande (con preferencia por la que toca el centro de la foto).
    etiqueta.fill(-1);
    let elegida = -1, puntaje = 0, act = 0;
    const centro = (Math.floor(h / 2)) * w + Math.floor(w / 2);
    for (let i = 0; i < n; i++) {
      if (!m[i] || etiqueta[i] !== -1) continue;
      let tope = 0, tam = 0, tocaCentro = false; pila[tope++] = i; etiqueta[i] = act;
      while (tope) {
        const k = pila[--tope]; tam++; if (k === centro) tocaCentro = true;
        const x = k % w;
        if (x > 0 && m[k - 1] && etiqueta[k - 1] === -1) { etiqueta[k - 1] = act; pila[tope++] = k - 1; }
        if (x < w - 1 && m[k + 1] && etiqueta[k + 1] === -1) { etiqueta[k + 1] = act; pila[tope++] = k + 1; }
        if (k >= w && m[k - w] && etiqueta[k - w] === -1) { etiqueta[k - w] = act; pila[tope++] = k - w; }
        if (k < n - w && m[k + w] && etiqueta[k + w] === -1) { etiqueta[k + w] = act; pila[tope++] = k + w; }
      }
      const p = tam * (tocaCentro ? 1.5 : 1);
      if (p > puntaje) { puntaje = p; elegida = act; }
      act++;
    }
    if (elegida < 0) continue;
    evaluar(elegida, 'brillo');
  }
  // Se prefieren las formas que no se pegan al borde de la foto; entre ellas gana la más grande
  // (una sombra o un pliegue achican la región, nunca la agrandan).
  const sueltas = cands.filter((c) => c.pegadas <= 1);
  const pool = sueltas.length ? sueltas : cands;
  for (const c of pool) if (!mejor || c.aq > mejor.aq * 1.02 || (c.aq > mejor.aq * 0.98 && c.relleno > mejor.relleno)) mejor = c;
  if (!mejor) return null;
  if (mejor.aq > n * 0.9 || (mejor.pegadas >= 3 && mejor.aq > n * 0.75)) return { completa: true }; // el papel ya llena la foto
  const k = origen.width / w;
  const cx = mejor.quad.reduce((a, p) => a + p[0], 0) / 4, cy = mejor.quad.reduce((a, p) => a + p[1], 0) / 4;
  // Cada esquina se mete unos píxeles hacia adentro para no llevarse el borde del fondo.
  const adentro = mejor.tag === 'contorno' ? 4.5 : 2;
  return { quad: mejor.quad.map(([x, y]) => {
    const dx = cx - x, dy = cy - y, d = Math.hypot(dx, dy) || 1;
    const nx = x + dx / d * adentro * 1.41, ny = y + dy / d * adentro * 1.41;
    return [Math.min(origen.width - 1, Math.max(0, nx * k)), Math.min(origen.height - 1, Math.max(0, ny * k))];
  }) };
}

function areaPoligono(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) { const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length]; a += x1 * y2 - x2 * y1; }
  return Math.abs(a) / 2;
}

// Envolvente convexa (cadena monótona), en sentido horario en pantalla.
function envolvente(pts) {
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cruz = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const abajo = [], arriba = [];
  for (const q of p) { while (abajo.length >= 2 && cruz(abajo.at(-2), abajo.at(-1), q) <= 0) abajo.pop(); abajo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p.at(i); while (arriba.length >= 2 && cruz(arriba.at(-2), arriba.at(-1), q) <= 0) arriba.pop(); arriba.push(q); }
  return abajo.slice(0, -1).concat(arriba.slice(0, -1));
}

// El cuadrilátero de mayor área con vértices en la envolvente: las esquinas de la hoja,
// aunque esté muy girada. Se prueban los puntos extremos en 16 direcciones.
function mejorCuadrilatero(hull) {
  if (hull.length < 4) return null;
  const cand = [];
  for (let d = 0; d < 16; d++) {
    const a = d * Math.PI / 8, ux = Math.cos(a), uy = Math.sin(a);
    let mejor = 0, val = -Infinity;
    hull.forEach((q, i) => { const v = q[0] * ux + q[1] * uy; if (v > val) { val = v; mejor = i; } });
    if (!cand.includes(mejor)) cand.push(mejor);
  }
  cand.sort((a, b) => a - b);
  if (cand.length < 4) return null;
  let best = null, bestA = 0;
  for (let a = 0; a < cand.length; a++) for (let b = a + 1; b < cand.length; b++)
    for (let c = b + 1; c < cand.length; c++) for (let d = c + 1; d < cand.length; d++) {
      const q = [hull.at(cand.at(a)), hull.at(cand.at(b)), hull.at(cand.at(c)), hull.at(cand.at(d))];
      const ar = areaPoligono(q);
      if (ar > bestA) { bestA = ar; best = q; }
    }
  if (!best) return null;
  // Ordenar como arriba-izq, arriba-der, abajo-der, abajo-izq.
  const cx = best.reduce((s, p) => s + p[0], 0) / 4, cy = best.reduce((s, p) => s + p[1], 0) / 4;
  best.sort((p, q) => Math.atan2(p[1] - cy, p[0] - cx) - Math.atan2(q[1] - cy, q[0] - cx));
  // Empieza por el más cercano a la esquina superior izquierda.
  let k0 = 0, m0 = Infinity;
  best.forEach((p, i) => { if (p[0] + p[1] < m0) { m0 = p[0] + p[1]; k0 = i; } });
  return best.slice(k0).concat(best.slice(0, k0));
}

// Endereza el cuadrilátero `quad` de `origen` a un rectángulo (corrección de perspectiva).
function enderezar(origen, quad, max = 1600) {
  const d = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  const [tl, tr, br, bl] = quad;
  let W = Math.max(d(tl, tr), d(bl, br)), H = Math.max(d(tl, bl), d(tr, br));
  const k = Math.min(1, max / Math.max(W, H)); W = Math.round(W * k); H = Math.round(H * k);
  // Homografía del rectángulo destino a la foto: resolvemos el sistema de 8 ecuaciones.
  const dst = [[0, 0], [W, 0], [W, H], [0, H]], A = [], B = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = quad[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v);
  }
  for (let c = 0; c < 8; c++) {
    let piv = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[piv][c])) piv = r;
    [A[c], A[piv]] = [A[piv], A[c]]; [B[c], B[piv]] = [B[piv], B[c]];
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = A[r][c] / A[c][c];
      for (let k2 = c; k2 < 8; k2++) A[r][k2] -= f * A[c][k2];
      B[r] -= f * B[c];
    }
  }
  const m = B.map((b, i) => b / A[i][i]);
  const sw = origen.width, sh = origen.height;
  const src = origen.getContext('2d').getImageData(0, 0, sw, sh).data;
  const out = document.createElement('canvas'); out.width = W; out.height = H;
  const octx = out.getContext('2d'), im = octx.createImageData(W, H), o = im.data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const z = m[6] * x + m[7] * y + 1;
      let u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z;
      if (u < 0) u = 0; if (v < 0) v = 0; if (u > sw - 1.001) u = sw - 1.001; if (v > sh - 1.001) v = sh - 1.001;
      const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0;
      const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, j = (y * W + x) * 4;
      for (let ch = 0; ch < 3; ch++) {
        const a = src[i00 + ch] + (src[i10 + ch] - src[i00 + ch]) * fx, b = src[i01 + ch] + (src[i11 + ch] - src[i01 + ch]) * fx;
        o[j + ch] = a + (b - a) * fy;
      }
      o[j + 3] = 255;
    }
  }
  octx.putImageData(im, 0, 0);
  return out;
}

async function procesarFoto(file) {
  const img = await cargarImagen(file);
  const base = aCanvas(img, 1600);
  const fuente = aCanvas(img, 2400); // en alta resolución, para buscar el QR y enderezar
  if (img.close) img.close();
  let recortada = null, completa = false, quad = null;
  try {
    const r = detectarPapel(fuente);
    if (r && r.quad) { quad = r.quad; recortada = enderezar(fuente, r.quad); }
    else if (r && r.completa) completa = true;
  } catch (e) { recortada = null; }
  const mejor = aclarar(recortada || base);
  return {
    // "Escaneada" también cuando el papel ya llenaba la foto (no hacía falta recortar).
    recortada: !!recortada || completa,
    original: await aBlob(base), aclarada: await aBlob(mejor),
    vistaOriginal: await aBlob(aCanvas(base, 800), 0.75), vistaAclarada: await aBlob(aCanvas(mejor, 800), 0.75),
    miniOriginal: miniatura(base), miniAclarada: miniatura(mejor),
    canvas: mejor, fuente, quad
  };
}

// Vuelve a escanear una foto con las esquinas que eligió la persona.
async function reescanear(f, quad) {
  const recortada = enderezar(f.fuente, quad);
  const mejor = aclarar(recortada);
  Object.assign(f, {
    quad, recortada: true, manual: true, canvas: mejor,
    aclarada: await aBlob(mejor), vistaAclarada: await aBlob(aCanvas(mejor, 800), 0.75), miniAclarada: miniatura(mejor)
  });
}

/* ---------- Ajustar bordes a mano: 4 esquinas que se arrastran con el dedo ---------- */
const Ajuste = {
  abrir() {
    const b = E.borrador, f = b && b.fotos[b.sel];
    if (!f || !f.fuente) return;
    const W = f.fuente.width, H = f.fuente.height;
    // Esquinas iniciales: las detectadas, o un recuadro un poco adentro de la foto.
    const m = 0.06;
    this.q = (f.quad || [[W * m, H * m], [W * (1 - m), H * m], [W * (1 - m), H * (1 - m)], [W * m, H * (1 - m)]]).map((p) => p.slice());
    this.f = f; this.W = W; this.H = H; this.activa = -1;
    const vista = aCanvas(f.fuente, 1400);
    this.vista = vista;
    const capa = document.createElement('div');
    capa.id = 'ajuste';
    capa.innerHTML = `<div class="aj-txt">Arrastrá cada esquina hasta la punta de la hoja</div>
      <div class="aj-escena"><img alt="Foto para ajustar los bordes"><svg class="aj-svg"></svg><canvas class="aj-lupa" width="120" height="120"></canvas></div>
      <div class="aj-botones">
        <button class="btn osc" data-acc="ajusteToda">Toda la foto</button>
        <button class="btn osc" data-acc="ajusteCancelar">Cancelar</button>
        <button class="btn verde2" data-acc="ajusteListo">Listo</button>
      </div>`;
    document.body.appendChild(capa);
    const img = capa.querySelector('img');
    img.onload = () => this.dibujar();
    img.src = vista.toDataURL('image/jpeg', 0.85);
    const svg = capa.querySelector('svg');
    const punto = (ev) => { const r = img.getBoundingClientRect(); return [(ev.clientX - r.left) / r.width * W, (ev.clientY - r.top) / r.height * H]; };
    svg.addEventListener('pointerdown', (ev) => {
      const r = img.getBoundingClientRect(), k = r.width / W;
      const [x, y] = punto(ev);
      let mejor = -1, dmin = 44 / k; // se agarra la esquina más cercana a menos de 44 px
      this.q.forEach(([qx, qy], i) => { const d = Math.hypot(qx - x, qy - y); if (d < dmin) { dmin = d; mejor = i; } });
      this.activa = mejor;
      if (mejor >= 0) { ev.preventDefault(); try { svg.setPointerCapture(ev.pointerId); } catch (e) { /* sin captura */ } this.mover(ev); }
    });
    svg.addEventListener('pointermove', (ev) => { if (this.activa >= 0) { ev.preventDefault(); this.mover(ev); } });
    const soltar = () => { this.activa = -1; this.dibujar(); };
    svg.addEventListener('pointerup', soltar); svg.addEventListener('pointercancel', soltar);
    this.punto = punto;
    this.onResize = () => this.dibujar();
    window.addEventListener('resize', this.onResize);
  },
  mover(ev) {
    let [x, y] = this.punto(ev);
    x = Math.max(0, Math.min(this.W, x)); y = Math.max(0, Math.min(this.H, y));
    this.q[this.activa] = [x, y];
    this.dibujar(ev);
  },
  dibujar(ev) {
    const capa = document.getElementById('ajuste'); if (!capa) return;
    const img = capa.querySelector('img'), svg = capa.querySelector('svg'), lupa = capa.querySelector('.aj-lupa');
    const r = img.getBoundingClientRect(), k = r.width / this.W;
    svg.setAttribute('width', r.width); svg.setAttribute('height', r.height);
    svg.style.left = img.offsetLeft + 'px'; svg.style.top = img.offsetTop + 'px';
    const pts = this.q.map(([x, y]) => [x * k, y * k]);
    const poly = pts.map((p) => p.join(',')).join(' ');
    svg.innerHTML = `<polygon points="${poly}" fill="rgba(127,209,139,0.18)" stroke="#7FD18B" stroke-width="2"/>` +
      pts.map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i === this.activa ? 16 : 13}" fill="rgba(20,22,19,0.35)" stroke="#fff" stroke-width="3"/>`).join('');
    // Lupa: muestra ampliada la zona de la esquina que se está moviendo.
    if (this.activa >= 0 && ev) {
      const [qx, qy] = this.q[this.activa];
      const vk = this.vista.width / this.W, z = 2.5, L = 120;
      const ctx = lupa.getContext('2d');
      ctx.fillStyle = '#000'; ctx.fillRect(0, 0, L, L);
      ctx.drawImage(this.vista, qx * vk - L / z / 2, qy * vk - L / z / 2, L / z, L / z, 0, 0, L, L);
      ctx.strokeStyle = '#7FD18B'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(L / 2, 0); ctx.lineTo(L / 2, L); ctx.moveTo(0, L / 2); ctx.lineTo(L, L / 2); ctx.stroke();
      const px = pts[this.activa];
      lupa.style.display = 'block';
      lupa.style.left = Math.max(4, Math.min(r.width - L - 4, px[0] - L / 2)) + img.offsetLeft + 'px';
      lupa.style.top = (px[1] - L - 40 < 0 ? px[1] + 40 : px[1] - L - 40) + img.offsetTop + 'px';
    } else lupa.style.display = 'none';
  },
  cerrar() {
    const c = document.getElementById('ajuste'); if (c) c.remove();
    window.removeEventListener('resize', this.onResize);
    this.f = null; this.vista = null;
  },
  async listo() {
    const f = this.f, q = this.q;
    if (areaPoligono(q) < this.W * this.H * 0.03) { toast('Las esquinas quedaron muy juntas. Abrilas hasta las puntas de la hoja.'); return; }
    const capa = document.getElementById('ajuste');
    if (capa) capa.querySelector('.aj-txt').textContent = 'Enderezando…';
    await new Promise((r) => setTimeout(r, 30));
    await reescanear(f, q);
    this.cerrar();
    E.borrador.usar = 'aclarada';
    render();
    toast('Bordes ajustados.');
  }
};

/* ---------- QR de factura electrónica (ARCA/AFIP) ---------- */
// Tipos de comprobante de ARCA que corresponden a las opciones de la app.
const TIPO_CMP = { 1: 'Factura A', 81: 'Factura A', 6: 'Factura B', 82: 'Factura B', 11: 'Factura C', 111: 'Factura C', 83: 'Ticket', 4: 'Recibo', 9: 'Recibo', 15: 'Recibo' };
const hayDetectorNativo = () => 'BarcodeDetector' in window;

let jsQRCarga = null;
function cargarJsQR() {
  if (window.jsQR) return Promise.resolve(window.jsQR);
  if (!jsQRCarga) {
    jsQRCarga = new Promise((ok, mal) => {
      const sc = document.createElement('script');
      sc.src = 'vendor/jsQR.min.js';
      sc.onload = () => ok(window.jsQR); sc.onerror = () => { jsQRCarga = null; mal(new Error('jsQR')); };
      document.head.appendChild(sc);
    });
  }
  return jsQRCarga;
}

// Busca QR en una imagen (canvas/bitmap/video). Devuelve los textos encontrados.
async function buscarQR(fuente, { rapido = false } = {}) {
  const textos = [];
  if (hayDetectorNativo()) {
    try {
      const det = new BarcodeDetector({ formats: ['qr_code'] });
      (await det.detect(fuente)).forEach((c) => textos.push(c.rawValue));
      if (textos.length || rapido === 'nativo') return textos;
    } catch (e) { /* sigue con jsQR */ }
  }
  const jsQR = await cargarJsQR();
  const w = fuente.videoWidth || fuente.width, h = fuente.videoHeight || fuente.height;
  // Regiones a revisar: toda la imagen achicada y, si no aparece, recortes en detalle.
  const regiones = rapido
    ? [[0.15, 0.15, 0.7, 0.7, 900]]
    : [[0, 0, 1, 1, 1400], [0, 0, 0.6, 0.6, 1400], [0.4, 0, 0.6, 0.6, 1400], [0, 0.4, 0.6, 0.6, 1400], [0.4, 0.4, 0.6, 0.6, 1400], [0.2, 0.2, 0.6, 0.6, 1400]];
  const c = document.createElement('canvas'), ctx = c.getContext('2d', { willReadFrequently: true });
  for (const [rx, ry, rw, rh, max] of regiones) {
    const sw = w * rw, sh = h * rh, k = Math.min(1, max / Math.max(sw, sh));
    c.width = Math.round(sw * k); c.height = Math.round(sh * k);
    ctx.drawImage(fuente, w * rx, h * ry, sw, sh, 0, 0, c.width, c.height);
    const res = jsQR(ctx.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: 'dontInvert' });
    if (res && res.data) { textos.push(res.data); break; }
  }
  return textos;
}

// Nº de ticket: solo los últimos 4 dígitos (se completa con ceros a la izquierda).
const ultimos4 = (v) => { const d = String(v ?? '').replace(/\D/g, ''); return d ? d.slice(-4).padStart(4, '0') : ''; };

function interpretarQR(texto) {
  try {
    const m = /[?&]p=([^&#\s]+)/i.exec(texto);
    if (!m) return null;
    let b = decodeURIComponent(m[1]).replace(/\s/g, '').replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    const crudo = JSON.parse(decodeURIComponent(escape(atob(b))));
    const j = {}; Object.keys(crudo).forEach((k) => { j[k.toLowerCase()] = crudo[k]; });
    let fecha = String(j.fecha || '');
    if (/^\d{8}$/.test(fecha)) fecha = `${fecha.slice(0, 4)}-${fecha.slice(4, 6)}-${fecha.slice(6, 8)}`;
    return {
      tipo: TIPO_CMP[Number(j.tipocmp)] || null,
      fecha: /^\d{4}-\d{2}-\d{2}$/.test(fecha) ? fecha : null,
      nro: j.nrocmp ? ultimos4(j.nrocmp) : null,
      monto: Number(j.importe) || null,
      moneda: j.moneda
    };
  } catch (e) { return null; }
}

// Lector en vivo con la cámara: más confiable que buscar el QR en la foto entera.
const Escaner = {
  stream: null, activo: false,
  async abrir() {
    const capa = document.createElement('div');
    capa.id = 'escaner';
    capa.innerHTML = `<video playsinline muted autoplay></video>
      <div class="marco" aria-hidden="true"></div>
      <div class="esc-txt" role="status">Acercá el celular al código QR de la factura</div>
      <button class="btn osc esc-cerrar" data-acc="cerrarEscaner">Cancelar</button>`;
    document.body.appendChild(capa);
    const video = capa.querySelector('video');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false });
    } catch (e) {
      this.cerrar();
      toast('No se pudo abrir la cámara. Revisá que la app tenga permiso de cámara.');
      return;
    }
    video.srcObject = this.stream;
    await video.play().catch(() => {});
    this.activo = true;
    const inicio = Date.now();
    let aviso = false, visto = '';
    while (this.activo) {
      if (video.readyState >= 2) {
        const textos = await buscarQR(video, { rapido: hayDetectorNativo() ? 'nativo' : true }).catch(() => []);
        for (const t of textos) {
          const d = interpretarQR(t);
          if (d) { this.cerrar(); aplicarQR(d); return; }
          visto = t;
        }
        if (visto && !aviso) { aviso = true; capa.querySelector('.esc-txt').textContent = 'Ese QR no es de factura electrónica de ARCA. Probá con otro o cancelá.'; }
        if (!visto && !aviso && Date.now() - inicio > 12000) { aviso = true; capa.querySelector('.esc-txt').textContent = 'Acercate más y con buena luz, que el QR ocupe el recuadro.'; }
      }
      await new Promise((r) => setTimeout(r, 120));
    }
  },
  cerrar() {
    this.activo = false;
    if (this.stream) { this.stream.getTracks().forEach((t) => t.stop()); this.stream = null; }
    const c = document.getElementById('escaner'); if (c) c.remove();
  }
};

function aplicarQR(d) {
  const b = E.borrador; if (!b) return;
  const c = b.campos;
  if (d.tipo) c.tipo = d.tipo;
  if (d.fecha) c.fecha = d.fecha;
  if (d.nro) c.nro = d.nro;
  if (d.monto) c.monto = montoTexto(d.monto);
  b.qrLeido = true; b.ia = null; b.marcas = {};
  toast(d.moneda && d.moneda !== 'PES' ? 'QR leído. Ojo: el comprobante no está en pesos.' : 'QR leído. Revisá los datos y completá lugar y rubro.');
  render();
}

/* ---------- Lectura automática de la foto (QR y, si no hay, IA) ---------- */
// Devuelve true si el campo tenía la marca de "leído de la foto".
function marcarTocado(campo) {
  const b = E.borrador; if (!b) return false;
  (b.tocados = b.tocados || {})[campo] = true;
  if (b.marcas && b.marcas[campo]) { delete b.marcas[campo]; return true; }
  return false;
}

// Vuelve a dibujar sin perder el campo donde se está escribiendo.
function renderConservando() {
  const a = document.activeElement, id = a && a.id, sel = a && a.selectionStart, y = window.scrollY;
  render(); window.scrollTo(0, y);
  if (id) { const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(sel, sel); } catch (e) { /* fecha */ } } }
}

async function autocompletar(b) {
  if (!b || !b.foto || b.editId) return;
  // 1) QR de factura electrónica: datos exactos.
  try {
    for (const f of b.fotos) {
      if (!f) continue;
      const textos = await buscarQR(f.fuente || f.canvas);
      for (const t of textos) { const d = interpretarQR(t); if (d && E.borrador === b) { aplicarQR(d); return; } }
    }
  } catch (e) { /* sin QR */ }
  if (E.borrador !== b) return;
  // 2) IA en la nube (por el puente).
  const c = cfg.get();
  if (!c.url) return;
  if (!navigator.onLine) { b.ia = 'offline'; if (['foto', 'datos'].includes(E.vista)) renderConservando(); return; }
  b.ia = 'leyendo'; if (E.vista === 'datos') renderConservando();
  try {
    const fotos = [];
    for (const f of b.fotos) if (f) fotos.push(await aBase64(f.aclarada));
    const r = await enviarAlPuente(c.url, { accion: 'leerFoto', clave: c.clave, foto: fotos[0], fotos });
    if (E.borrador !== b) return;
    if (!r.ok) {
      if (r.error === 'sin-ia') { b.ia = null; return; } // la IA no está configurada en el puente
      b.ia = 'error';
      b.iaError = r.error === 'Acción desconocida' ? 'hay que actualizar el puente.'
        : r.error === 'clave' ? 'la clave no coincide.'
        : /UrlFetchApp|external_request|permis/i.test(r.error || '') ? 'al puente le falta el permiso para usar Gemini (en Apps Script, ejecutá "leerFoto" y aceptá los permisos).'
        : String(r.error || 'error desconocido').slice(0, 160);
    } else {
      const d = r.datos || {}, campos = b.campos, toc = b.tocados || {};
      b.marcas = b.marcas || {};
      const poner = (k, v) => { if (v != null && v !== '' && !toc[k] && !b.qrLeido) { campos[k] = v; b.marcas[k] = true; } };
      poner('lugar', d.lugar); poner('tipo', d.tipo); poner('fecha', d.fecha && d.fecha <= hoyISO() ? d.fecha : null);
      poner('nro', d.nro); poner('monto', d.monto ? montoTexto(d.monto) : null); poner('rubro', d.rubro);
      poner('neto', d.neto ? montoTexto(d.neto) : null); poner('iva', d.iva ? montoTexto(d.iva) : null);
      b.ia = 'listo';
    }
  } catch (e) {
    if (E.borrador !== b) return;
    b.ia = 'error'; b.iaError = 'revisá la conexión.';
  }
  if (['foto', 'datos'].includes(E.vista)) renderConservando();
}

/* ---------- Estado de la app ---------- */
const E = {
  vista: 'inicio', items: [], borrador: null, ultimoId: null, detalleId: null,
  filtro: { mes: mesISO(hoyISO()), q: '', rubro: 'Todos' },
  enviando: false, errorEnvio: '', urls: []
};

async function recargar() {
  const todos = await DB.todos();
  // Los que se están borrando ya no se muestran; quedan solo para avisarle a la planilla.
  E.todos = todos.filter((i) => i.estado !== 'borrando').sort((a, b) => (b.fecha + b.creado).localeCompare(a.fecha + a.creado));
  // En pantalla, solo los del campo elegido en Ajustes.
  const campo = campoActual();
  E.items = E.todos.filter((i) => (i.campo || '') === campo);
  E.borrandos = todos.filter((i) => i.estado === 'borrando');
}
// Para enviar se usan los pendientes de todos los campos.
const pendientes = () => (E.todos || []).filter((i) => i.estado === 'pendiente');

function objUrl(blob) { const u = URL.createObjectURL(blob); E.urls.push(u); return u; }

function ir(vista, extra = {}) {
  if (vista === 'todos' && E.vista !== 'detalle') E.volverTodos = E.vista;
  Object.assign(E, extra); E.vista = vista;
  render(); window.scrollTo(0, 0);
  if (history.state?.vista !== vista) history.pushState({ vista }, '');
}
window.addEventListener('popstate', () => {
  if (document.getElementById('escaner')) { Escaner.cerrar(); history.pushState({ vista: E.vista }, ''); return; }
  if (document.getElementById('ajuste')) { Ajuste.cerrar(); history.pushState({ vista: E.vista }, ''); return; }
  const atras = { foto: 'inicio', datos: 'foto', guardado: 'inicio', todos: 'inicio', detalle: 'todos', ajustes: 'inicio', estadisticas: 'inicio' };
  if (E.vista === 'inicio') return;
  let dest = atras[E.vista] || 'inicio';
  if (E.vista === 'datos' && E.borrador?.editId) dest = 'detalle';
  if (E.vista === 'detalle' && E.volverA) dest = E.volverA;
  if (E.vista === 'todos' && E.volverTodos === 'estadisticas') dest = 'estadisticas';
  E.vista = dest; render();
});

/* ---------- Pantallas ---------- */
function vInicio() {
  const hoy = hoyISO(), mes = mesISO(hoy);
  const delMes = E.items.filter((i) => mesISO(i.fecha) === mes);
  const total = delMes.reduce((a, i) => a + i.monto, 0);
  const [y, m] = mes.split('-');
  return `<section class="pantalla">
    <header class="cab-inicio">
      <div><div class="sub">${campoActual() ? `<strong style="color:var(--verde)">${esc(campoActual())}</strong> · ` : ''}${MESES[+m - 1].replace(/^./, (c) => c.toUpperCase())} ${y}</div><h1>Comprobantes</h1></div>
      <div style="display:flex;gap:6px;flex-shrink:0">
        <button class="icono-btn" data-acc="sincronizar" aria-label="Sincronizar con la planilla"><span class="${E.enviando || E.trayendo ? 'girando' : ''}" style="display:flex">${IC.sync}</span></button>
        <button class="icono-btn" data-acc="ir" data-arg="estadisticas" aria-label="Estadísticas">${IC.grafico}</button>
        <button class="icono-btn" data-acc="ir" data-arg="ajustes" aria-label="Ajustes">${IC.ajustes}</button>
      </div>
    </header>
    ${avisoEstado()}
    <div class="tarjetas">
      <div class="tarjeta"><div class="et">Gastado este mes</div><div class="val">${pesosCorto(total)}</div></div>
      <div class="tarjeta"><div class="et">Comprobantes</div><div class="val">${delMes.length}</div></div>
    </div>
    <div class="seccion"><h2>Últimos cargados</h2>${E.items.length ? '<button data-acc="ir" data-arg="todos">Ver todos</button>' : ''}</div>
    <div class="lista">
      ${E.items.length ? E.items.slice(0, 6).map(fila).join('') : (cfg.get().url
        ? `<div class="vacio">Todavía no hay comprobantes en este teléfono.<br>Si ya cargaste antes, traelos de la planilla.<br><br><button class="btn sec" data-acc="traer" style="max-width:300px;margin:0 auto">${E.trayendo ? 'Trayendo…' : 'Traer comprobantes de la planilla'}</button></div>`
        : '<div class="vacio">Todavía no cargaste ningún comprobante.<br>Tocá el botón de abajo para empezar.</div>')}
    </div>
    <div class="pie"><button class="btn prim" data-acc="nuevaFoto">${IC.camara} Cargar comprobante</button></div>
  </section>`;
}

function avisoEstado() {
  if (!campoActual()) return `<div class="aviso ambar">${IC.alerta}<div><strong>Elegí el campo</strong> (La Itala o San Joaquín) para empezar a cargar.</div><button class="accion" data-acc="ir" data-arg="ajustes">Elegir</button></div>`;
  const n = pendientes().length;
  if (!n && (E.borrandos || []).length && E.errorEnvio) return `<div class="aviso ambar">${IC.alerta}<div>No se pudo borrar de la planilla. ${esc(E.errorEnvio)}</div><button class="accion" data-acc="sincronizar">Reintentar</button></div>`;
  if (!n) return '';
  const txt = n === 1 ? '1 comprobante' : `${n} comprobantes`;
  if (!navigator.onLine) return `<div class="aviso ambar">${IC.sinSenal}<div><strong>Sin señal.</strong> ${txt} esperando para enviarse.</div></div>`;
  if (!cfg.get().url) return `<div class="aviso ambar">${IC.alerta}<div>${txt} sin enviar. Falta configurar la conexión.</div><button class="accion" data-acc="ir" data-arg="ajustes">Configurar</button></div>`;
  if (E.enviando) return `<div class="aviso verde"><span class="girando" style="display:flex">${IC.sync}</span><div>Enviando ${txt} a la planilla…</div></div>`;
  if (E.errorEnvio) return `<div class="aviso ambar">${IC.alerta}<div>No se pudo enviar ${txt}. ${esc(E.errorEnvio)}</div><button class="accion" data-acc="sincronizar">Reintentar</button></div>`;
  return `<div class="aviso ambar">${IC.reloj}<div>${txt} esperando para enviarse.</div><button class="accion" data-acc="sincronizar">Enviar</button></div>`;
}

function fila(i) {
  return `<button class="item" data-acc="detalle" data-arg="${esc(i.id)}">
    <div class="mini" ${i.mini ? `style="background-image:url('${i.mini}')"` : ''}></div>
    <div class="medio">
      <div class="t1">${i.lugar ? esc(i.lugar) : '<span style="color:var(--gris)">Sin nombre</span>'}</div>
      <div class="t2">${esc([i.tipo, i.nro].filter(Boolean).join(' · ') || fechaCorta(i.fecha))}</div>
      ${i.rubro ? `<div class="rub">${esc(i.rubro)}</div>` : ''}
    </div>
    <div class="der"><div class="monto">${i.monto ? pesosCorto(i.monto) : '<span style="color:var(--gris);font-weight:500">Sin monto</span>'}</div>
      ${i.estado === 'pendiente' ? '<div class="estado pend">Pendiente</div>' : '<div class="estado ok">Enviado</div>'}</div>
  </button>`;
}

function vFoto() {
  const b = E.borrador;
  const f = b && b.fotos[b.sel];
  let visor = '<div class="cargando">Preparando la foto…</div>';
  if (f && b.procesando !== b.sel) {
    const url = objUrl(b.usar === 'aclarada' ? f.vistaAclarada : f.vistaOriginal);
    visor = `<img src="${url}" alt="Foto ${b.sel + 1} del comprobante">
      ${b.usar === 'aclarada' ? `<div class="chip" style="color:#fff">${IC.sol} ${f.manual ? 'Escaneada con tus bordes' : f.recortada ? 'Escaneada: recortada y aclarada' : 'No se encontró el borde: tocá Ajustar bordes'}</div>` : ''}`;
  }
  const n = b ? b.fotos.length : 0, hay = !!(b && b.foto);
  const tiras = hay ? `<div class="tira" role="group" aria-label="Fotos del comprobante">
      ${b.fotos.map((x, k) => `<div class="tira-item${k === b.sel ? ' sel' : ''}">
        <button class="tira-foto" data-acc="verFoto" data-arg="${k}" aria-label="Ver foto ${k + 1}" aria-pressed="${k === b.sel}"
          ${x ? `style="background-image:url('${b.usar === 'aclarada' ? x.miniAclarada : x.miniOriginal}')"` : ''}>${x ? '' : '…'}</button>
        ${n > 1 ? `<button class="tira-quitar" data-acc="quitarFoto" data-arg="${k}" aria-label="Quitar foto ${k + 1}">×</button>` : ''}
      </div>`).join('')}
      ${n < MAX_FOTOS ? `<button class="tira-mas" data-acc="agregarFoto" aria-label="Agregar otra foto">${IC.camara}<span>Agregar</span></button>` : ''}
    </div>` : '';
  return `<section class="pantalla oscura">
    <header class="cab">
      <button class="icono-btn plano" data-acc="volver" aria-label="Volver">${IC.atras}</button>
      <div style="flex:1"><div class="sub">Paso 1 de 2</div><div style="font-size:18px;font-weight:700">${n > 1 ? `Revisá las fotos (${b.sel + 1} de ${n})` : 'Revisá la foto'}</div></div>
    </header>
    <div class="visor">${visor}
      ${f && f.fuente && b.procesando !== b.sel ? `<button class="aj-abrir" data-acc="ajustarBordes">${IC.recorte} Ajustar bordes</button>` : ''}</div>
    ${tiras}
    ${hay ? `<div class="segmento" role="group" aria-label="Versión de las fotos">
      <button data-acc="usar" data-arg="original" aria-pressed="${b.usar === 'original'}">Original</button>
      <button data-acc="usar" data-arg="aclarada" aria-pressed="${b.usar === 'aclarada'}">${f && f.recortada ? 'Escaneada' : 'Aclarada'}</button>
    </div>` : ''}
    ${hay ? `<div style="padding:12px 20px 0">
      <button class="btn contorno" data-acc="leerQR">${IC.qr} ${b.qrLeido ? 'QR leído ✓' : 'Leer QR de factura electrónica'}</button>
      ${n === 1 ? '<div class="nota-qr">¿El ticket es largo o tiene varias hojas? Tocá <b>Agregar</b> para sumar otra foto.</div>' : ''}</div>` : ''}
    <div class="pie"><div class="dos">
      <button class="btn osc" data-acc="sacarDeNuevo">${n > 1 ? 'Repetir esta' : 'Sacar de nuevo'}</button>
      <button class="btn verde2" data-acc="usarFoto" ${hay && b.procesando == null ? '' : 'disabled'}>${n > 1 ? 'Usar las fotos' : 'Usar esta foto'}</button>
    </div></div>
  </section>`;
}

// Etiqueta que se muestra al lado de un campo completado desde la foto.
const tagIA = (b, campo) => (b.marcas || {})[campo] ? ' <span class="tag-ia">De la foto</span>' : '';
const claseIA = (b, campo) => (b.marcas || {})[campo] ? ' ia' : '';

function avisoIA(b) {
  const n = Object.keys(b.marcas || {}).length;
  if (b.ia === 'leyendo') return `<div class="aviso verde" style="margin:0"><span class="girando" style="display:flex">${IC.sync}</span><div>Leyendo los datos de la foto…</div></div>`;
  if (b.ia === 'listo' && n) return `<div class="aviso ambar" style="margin:0">${IC.alerta}<div>Completamos <strong>${n} dato${n === 1 ? '' : 's'}</strong> con la foto. Revisá los marcados en amarillo antes de guardar.</div></div>`;
  if (b.ia === 'listo') return `<div class="aviso ambar" style="margin:0">${IC.alerta}<div>No se pudieron leer datos de la foto. Completalos a mano.</div></div>`;
  if (b.ia === 'error') return `<div class="aviso ambar" style="margin:0">${IC.alerta}<div>No se pudo leer la foto: ${esc(b.iaError || '')}</div>${navigator.onLine ? '<button class="accion" data-acc="releer">Reintentar</button>' : ''}</div>`;
  if (b.ia === 'offline') return `<div class="aviso ambar" style="margin:0">${IC.sinSenal}<div>Sin señal: los datos no se leyeron solos. Completalos a mano.</div></div>`;
  return '';
}

function vDatos() {
  const b = E.borrador, c = b.campos, err = b.errores || {};
  const lugares = [...new Set(E.items.map((i) => i.lugar))].slice(0, 50);
  const mini = b.editId ? b.mini : (b.usar === 'aclarada' ? b.foto.miniAclarada : b.foto.miniOriginal);
  return `<section class="pantalla form-datos">
    <header class="cab">
      <button class="icono-btn plano" data-acc="volver" aria-label="Volver">${IC.atras}</button>
      <div style="flex:1"><div class="sub">${b.editId ? 'Corregir datos' : 'Paso 2 de 2'}</div><div style="font-size:18px;font-weight:700">Datos del comprobante</div></div>
      <div class="miniatura-cab" style="background-image:url('${mini}')" role="img" aria-label="Miniatura de la foto"></div>
    </header>
    <form class="form" id="formDatos" novalidate>
      ${b.editId ? '' : avisoIA(b)}
      <fieldset class="grupo"><legend>Tipo de comprobante${tagIA(b, 'tipo')}</legend>
        <div class="chips">${TIPOS.map((t) => `<button type="button" class="chip-btn" data-acc="elegir" data-campo="tipo" data-arg="${t}" aria-pressed="${c.tipo === t}" ${c.tipo === t && (b.marcas || {}).tipo ? 'data-ia="1"' : ''}>${t}</button>`).join('')}</div>
        ${err.tipo ? `<div class="error">${err.tipo}</div>` : ''}
      </fieldset>
      <div class="campo">
        <label for="f-lugar">Nombre / lugar${tagIA(b, 'lugar')}</label>
        <input class="entrada${claseIA(b, 'lugar')}" id="f-lugar" data-campo="lugar" list="lugares" autocomplete="off" autocapitalize="words" value="${esc(c.lugar)}">
        <datalist id="lugares">${lugares.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
        ${err.lugar ? `<div class="error">${err.lugar}</div>` : ''}
      </div>
      <div class="fila2">
        <div class="campo"><label for="f-fecha">Fecha${tagIA(b, 'fecha')}</label>
          <input class="entrada${claseIA(b, 'fecha')}" id="f-fecha" type="date" data-campo="fecha" max="${hoyISO()}" value="${esc(c.fecha)}">
          ${err.fecha ? `<div class="error">${err.fecha}</div>` : ''}</div>
        <div class="campo"><label for="f-nro">Nº (últimos 4)${tagIA(b, 'nro')}</label>
          <input class="entrada${claseIA(b, 'nro')}" id="f-nro" data-campo="nro" autocomplete="off" inputmode="numeric" placeholder="1234" value="${esc(c.nro)}">
          ${err.nro ? `<div class="error">${err.nro}</div>` : ''}</div>
      </div>
      <div class="campo">
        ${c.tipo === 'Factura A' ? `<div class="fila2" style="margin-bottom:14px">
          <div class="campo"><label for="f-neto">Neto (sin IVA)${tagIA(b, 'neto')}</label>
            <input class="entrada${claseIA(b, 'neto')}" id="f-neto" data-campo="neto" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(c.neto || '')}">
            ${err.neto ? `<div class="error">${err.neto}</div>` : ''}</div>
          <div class="campo"><label for="f-iva">IVA${tagIA(b, 'iva')}</label>
            <input class="entrada${claseIA(b, 'iva')}" id="f-iva" data-campo="iva" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(c.iva || '')}">
            ${err.iva ? `<div class="error">${err.iva}</div>` : ''}</div>
        </div>` : ''}
        <label for="f-monto">${c.tipo === 'Factura A' ? 'Total' : 'Monto total'}${tagIA(b, 'monto')}</label>
        <div class="monto-caja${claseIA(b, 'monto')}"><span>$</span><input id="f-monto" data-campo="monto" inputmode="decimal" autocomplete="off" placeholder="0,00" value="${esc(c.monto)}"></div>
        ${err.monto ? `<div class="error">${err.monto}</div>` : ''}
        ${c.tipo === 'Factura A' ? avisoSuma(c) : ''}
      </div>
      <fieldset class="grupo"><legend>Rubro${tagIA(b, 'rubro')}</legend>
        <div class="rubros">${RUBROS.map((r) => `<button type="button" class="rubro-btn" data-acc="elegir" data-campo="rubro" data-arg="${r}" aria-pressed="${c.rubro === r}" ${c.rubro === r && (b.marcas || {}).rubro ? 'data-ia="1"' : ''}>${r}</button>`).join('')}</div>
        ${err.rubro ? `<div class="error">${err.rubro}</div>` : ''}
        ${c.rubro === 'Otros' ? `<div class="campo" style="margin-top:12px">
          <label for="f-otro">¿Qué tipo de gasto es?</label>
          <input class="entrada" id="f-otro" data-campo="rubroOtro" list="otros" autocomplete="off" autocapitalize="sentences" placeholder="Ej.: Semillas" value="${esc(c.rubroOtro || '')}">
          <datalist id="otros">${[...new Set(E.items.filter((i) => esOtros(i.rubro)).map((i) => detalleOtros(i.rubro)).filter(Boolean))].map((o) => `<option value="${esc(o)}">`).join('')}</datalist>
          ${err.rubroOtro ? `<div class="error">${err.rubroOtro}</div>` : ''}
        </div>` : ''}
      </fieldset>
    </form>
    <div class="pie"><button class="btn prim" data-acc="guardar">${IC.ok} ${b.editId ? 'Guardar cambios' : 'Guardar comprobante'}</button></div>
  </section>`;
}

function vGuardado() {
  const i = E.items.find((x) => x.id === E.ultimoId);
  if (!i) return vInicio();
  const n = pendientes().length;
  let msg, pas;
  if (i.estado === 'enviado') { msg = 'Ya está en la planilla de Google Sheets, con la foto en Drive.'; pas = `<div class="pastilla verde">${IC.ok.replace('width="22" height="22"', 'width="16" height="16"')} Enviado a la planilla</div>`; }
  else if (!navigator.onLine) { msg = 'Quedó guardado en el teléfono. Como no hay señal, se va a enviar solo cuando vuelva la conexión.'; pas = `<div class="pastilla ambar">${IC.reloj} Pendiente de envío · ${n} en cola</div>`; }
  else if (!cfg.get().url) { msg = 'Quedó guardado en el teléfono. Para que llegue a la planilla falta configurar la conexión en Ajustes.'; pas = `<div class="pastilla ambar">${IC.reloj} Pendiente de envío · ${n} en cola</div>`; }
  else { msg = 'Quedó guardado en el teléfono y se está enviando a la planilla.'; pas = `<div class="pastilla ambar">${IC.reloj} ${E.enviando ? 'Enviando…' : `Pendiente de envío · ${n} en cola`}</div>`; }
  return `<section class="pantalla">
    <div class="centro">
      <div class="circulo-ok">${IC.okGrande}</div>
      <h1>Comprobante guardado</h1>
      <p>${msg}</p>
      ${resumen(i)}
      ${pas}
    </div>
    <div class="pie" style="display:flex;flex-direction:column;gap:10px">
      <button class="btn prim" data-acc="nuevaFoto">Cargar otro</button>
      <button class="btn sec" data-acc="ir" data-arg="inicio">Volver al inicio</button>
    </div>
  </section>`;
}

function resumen(i) {
  return `<div class="resumen">
    <div class="r"><span>Tipo</span><span>${esc(i.tipo || '—')}</span></div>
    <div class="r"><span>Lugar</span><span>${esc(i.lugar || '—')}</span></div>
    <div class="r"><span>Fecha</span><span>${fechaCorta(i.fecha)}</span></div>
    <div class="r"><span>Nº</span><span>${esc(i.nro || '—')}</span></div>
    <div class="r"><span>Rubro</span><span>${esc(i.rubro || '—')}</span></div>
    ${i.neto || i.iva ? `<div class="r" style="border-top:1px solid var(--borde-suave);padding-top:10px"><span>Neto</span><span>${i.neto ? pesos(i.neto) : '—'}</span></div>
    <div class="r"><span>IVA</span><span>${i.iva ? pesos(i.iva) : '—'}</span></div>` : ''}
    <div class="r total"><span>${i.neto || i.iva ? 'Total' : 'Monto'}</span><span>${i.monto ? pesos(i.monto) : 'Sin monto'}</span></div>
  </div>`;
}

function vTodos() {
  const f = E.filtro;
  const [y, m] = f.mes.split('-');
  const q = f.q.trim().toLowerCase();
  const vis = E.items.filter((i) => mesISO(i.fecha) === f.mes && (f.rubro === 'Todos' || i.rubro === f.rubro || (f.rubro === 'Otros' && esOtros(i.rubro))) &&
    (!q || i.lugar.toLowerCase().includes(q) || i.nro.toLowerCase().includes(q)));
  const grupos = [];
  vis.forEach((i) => { let g = grupos.find((x) => x.fecha === i.fecha); if (!g) { g = { fecha: i.fecha, items: [], suma: 0 }; grupos.push(g); } g.items.push(i); g.suma += i.monto; });
  const total = vis.reduce((a, i) => a + i.monto, 0);
  const nPend = vis.filter((i) => i.estado === 'pendiente').length;
  const nombreMes = `${MESES[+m - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())} ${y}`;
  return `<section class="pantalla">
    <header class="cab">
      <button class="icono-btn plano" data-acc="volver" aria-label="Volver">${IC.atras}</button>
      <h1>Todos los comprobantes</h1>
    </header>
    <div class="barra">
      <label class="buscador">${IC.lupa}<span style="position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)">Buscar</span>
        <input type="search" id="buscar" placeholder="Buscar lugar o Nº" value="${esc(f.q)}"></label>
      <div class="mes-sel">
        <button data-acc="mes" data-arg="-1" aria-label="Mes anterior">${IC.izq}</button>
        <span>${nombreMes}</span>
        <button data-acc="mes" data-arg="1" aria-label="Mes siguiente">${IC.der}</button>
      </div>
    </div>
    <div class="filtros">${['Todos', ...RUBROS].map((r) => `<button class="chip-btn" data-acc="filtroRubro" data-arg="${r}" aria-pressed="${f.rubro === r}">${r}</button>`).join('')}</div>
    <div class="total-banda">
      <div><div class="et">Total ${f.rubro === 'Todos' ? `de ${MESES[+m - 1]}` : esc(f.rubro.toLowerCase())}</div><div class="val">${pesosCorto(total)}</div></div>
      <div class="der"><div>${vis.length} comprobante${vis.length === 1 ? '' : 's'}</div>${nPend ? `<div class="pend">${nPend} pendiente${nPend === 1 ? '' : 's'} de envío</div>` : ''}</div>
    </div>
    ${grupos.length ? grupos.map((g) => `<div class="dia"><span>${etiquetaDia(g.fecha)}</span><span>${pesosCorto(g.suma)}</span></div>
      <div class="lista" style="padding-bottom:0">${g.items.map(fila).join('')}</div>`).join('')
      : '<div class="vacio">No hay comprobantes para mostrar con estos filtros.</div>'}
    <div style="height:32px"></div>
  </section>`;
}

function vDetalle() {
  const i = E.items.find((x) => x.id === E.detalleId);
  if (!i) return vTodos();
  const img = i.vista ? objUrl(i.vista) : i.mini;
  return `<section class="pantalla">
    <header class="cab">
      <button class="icono-btn plano" data-acc="volver" aria-label="Volver">${IC.atras}</button>
      <h1>${esc(i.lugar || 'Comprobante')}</h1>
    </header>
    ${img ? `<div class="foto-detalle"><img src="${img}" alt="Foto del comprobante"></div>`
      : `<div class="foto-detalle" style="padding:40px 20px;color:#D7D9D2;font-size:14px;text-align:center">La foto está guardada en Drive.</div>`}
    <div style="padding:16px 20px;display:flex;flex-direction:column;gap:12px;align-items:flex-start">
      ${i.estado === 'pendiente'
        ? `<div class="pastilla ambar">${IC.reloj} Pendiente de envío</div>`
        : `<div class="pastilla verde">${IC.ok.replace('width="22" height="22"', 'width="16" height="16"')} Enviado el ${fechaCorta(i.enviado.slice(0, 10))}</div>`}
      ${resumen(i)}
      ${(i.vistasExtra || []).length ? `<div class="tira claro">${i.vistasExtra.map((v, k) => `<a class="tira-foto" href="${objUrl(v)}" target="_blank" rel="noopener" aria-label="Ver foto ${k + 2}" style="background-image:url('${objUrl(v)}')"></a>`).join('')}</div>` : ''}
      ${i.fotoUrl ? `<a href="${esc(i.fotoUrl)}" target="_blank" rel="noopener" style="font-weight:600;padding:8px 0">Ver la foto en Drive</a>` : ''}
      ${(i.fotosExtraUrls || []).map((u, k) => `<a href="${esc(u)}" target="_blank" rel="noopener" style="font-weight:600;padding:4px 0">Ver la foto ${k + 2} en Drive</a>`).join('')}
      ${i.estado === 'enviado' ? '<div class="ayuda">Ya está en la planilla. Si hay que corregir algo, editalo en Google Sheets o eliminalo y cargalo de nuevo.</div>' : ''}
    </div>
    <div class="pie" style="display:flex;flex-direction:column;gap:10px">
      ${i.estado === 'pendiente' ? `<button class="btn sec" data-acc="editar" data-arg="${esc(i.id)}">Corregir datos</button>` : ''}
      <button class="btn peligro" data-acc="eliminar" data-arg="${esc(i.id)}">${i.estado === 'enviado' ? 'Eliminar de la app y de la planilla' : 'Eliminar'}</button>
    </div>
  </section>`;
}

function vAjustes() {
  const c = cfg.get();
  return `<section class="pantalla">
    <header class="cab">
      <button class="icono-btn plano" data-acc="ir" data-arg="inicio" aria-label="Volver al inicio">${IC.atras}</button>
      <h1>Ajustes</h1>
    </header>
    <div class="form">
      <fieldset class="grupo"><legend>Campo</legend>
        <div class="dos">${CAMPOS.map((cp) => `<button type="button" class="chip-btn campo-btn" data-acc="elegirCampo" data-arg="${cp}" aria-pressed="${c.campo === cp}">${cp}</button>`).join('')}</div>
        <div class="ayuda" style="margin-top:6px">Los comprobantes se guardan en la hoja de este campo. Cada campo ve solo sus gastos.</div>
      </fieldset>
      <p class="ayuda" style="font-size:14px;line-height:1.5;margin:0">Para que los comprobantes lleguen a la planilla, pegá acá la dirección del puente de Apps Script y la clave que pusiste en el código.</p>
      <div class="campo"><label for="a-url">Dirección del puente (URL)</label>
        <input class="entrada" id="a-url" type="url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(c.url || '')}" autocomplete="off"></div>
      <div class="campo"><label for="a-clave">Clave secreta</label>
        <input class="entrada" id="a-clave" type="text" name="clave-puente" value="${esc(c.clave || '')}" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false">
        <div class="ayuda">Se muestra a la vista para que puedas revisar que esté igual a la del código.</div></div>
      <button class="btn sec" data-acc="probar">Probar conexión</button>
      <button class="btn sec" data-acc="traer">Traer comprobantes de la planilla</button>
      <div id="diag" hidden style="background:#fff;border:1px solid var(--borde);border-radius:12px;padding:12px 14px;font-size:13px;line-height:1.45"></div>
      <p class="ayuda">Comprobantes de ${esc(c.campo || 'este campo')} en el teléfono: ${E.items.length} (${pendientes().length} sin enviar en total) · versión ${VERSION}</p>
    </div>
    <div class="pie"><button class="btn prim" data-acc="guardarAjustes">Guardar</button></div>
  </section>`;
}

/* ---------- Estadísticas ---------- */
const COLORES = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2'];
const COLOR_OTROS = '#9a9c94';

// Agrupa por una clave, ordena de mayor a menor y junta lo que pasa de 7 en "Otros".
function agrupar(items, clave, nombre) {
  const m = new Map();
  items.forEach((i) => {
    const k = clave(i);
    const g = m.get(k) || { nombre: nombre(i), total: 0, cant: 0, filtro: k };
    g.total += i.monto; g.cant++; m.set(k, g);
  });
  let lista = [...m.values()].sort((a, b) => b.total - a.total);
  if (lista.length > 8) {
    const resto = lista.slice(7);
    lista = lista.slice(0, 7).concat([{ nombre: `Otros (${resto.length})`, total: resto.reduce((a, g) => a + g.total, 0), cant: resto.reduce((a, g) => a + g.cant, 0), otros: true }]);
  }
  return lista.map((g, n) => ({ ...g, color: g.otros ? COLOR_OTROS : COLORES[n] }));
}

function torta(grupos, total) {
  const R = 80, r = 52, C = 100;
  if (!total) return '';
  if (grupos.length === 1) {
    return `<circle cx="${C}" cy="${C}" r="${(R + r) / 2}" fill="none" stroke="${grupos[0].color}" stroke-width="${R - r}"/>`;
  }
  let a0 = -Math.PI / 2;
  const pt = (rad, a) => `${(C + rad * Math.cos(a)).toFixed(2)} ${(C + rad * Math.sin(a)).toFixed(2)}`;
  return grupos.map((g) => {
    const a1 = a0 + (g.total / total) * Math.PI * 2;
    const largo = a1 - a0 > Math.PI ? 1 : 0;
    const d = `M${pt(R, a0)} A${R} ${R} 0 ${largo} 1 ${pt(R, a1)} L${pt(r, a1)} A${r} ${r} 0 ${largo} 0 ${pt(r, a0)}Z`;
    a0 = a1;
    return `<path d="${d}" fill="${g.color}" stroke="#FFFFFF" stroke-width="2" stroke-linejoin="round"><title>${esc(g.nombre)}: ${pesosCorto(g.total)} (${Math.round(g.total / total * 100)}%)</title></path>`;
  }).join('');
}

function bloqueTorta(titulo, grupos, total, accion) {
  return `<section class="tarjeta-graf">
    <h2>${titulo}</h2>
    <div class="graf">
      <svg viewBox="0 0 200 200" role="img" aria-label="${esc(titulo)}: gráfico circular">
        ${torta(grupos, total)}
        <text x="100" y="96" text-anchor="middle" class="graf-et">Total</text>
        <text x="100" y="116" text-anchor="middle" class="graf-val">${pesosCorto(total).replace(/\s/g, ' ')}</text>
      </svg>
    </div>
    <ul class="leyenda">
      ${grupos.map((g) => `<li><button ${g.otros ? 'disabled' : `data-acc="${accion}" data-arg="${esc(g.filtro)}"`}>
        <span class="punto" style="background:${g.color}"></span>
        <span class="ley-nom">${esc(g.nombre)}<small>${g.cant} comprobante${g.cant === 1 ? '' : 's'}</small></span>
        <span class="ley-val">${pesosCorto(g.total)}<small>${(g.total / total * 100).toFixed(g.total / total < 0.1 ? 1 : 0).replace('.', ',')}%</small></span>
      </button></li>`).join('')}
    </ul>
  </section>`;
}

const claveLugar = (i) => i.lugar.trim().toLowerCase().replace(/\s+/g, ' ');

function vEstadisticas() {
  const st = E.est || (E.est = { modo: 'mes', mes: mesISO(hoyISO()) });
  const [y, m] = st.mes.split('-');
  const vis = E.items.filter((i) => st.modo === 'mes' ? mesISO(i.fecha) === st.mes : i.fecha.slice(0, 4) === y);
  const total = vis.reduce((a, i) => a + i.monto, 0);
  const periodo = st.modo === 'mes' ? `${MESES[+m - 1].slice(0, 3).replace(/^./, (c) => c.toUpperCase())} ${y}` : y;
  // Para el nombre de cada lugar se usa la forma en que más veces se escribió.
  const formas = {};
  vis.forEach((i) => { const k = claveLugar(i); (formas[k] = formas[k] || {})[i.lugar.trim()] = ((formas[k] || {})[i.lugar.trim()] || 0) + 1; });
  const nombreLugar = (i) => Object.entries(formas[claveLugar(i)]).sort((a, b) => b[1] - a[1])[0][0] || 'Sin nombre';
  return `<section class="pantalla">
    <header class="cab">
      <button class="icono-btn plano" data-acc="ir" data-arg="inicio" aria-label="Volver al inicio">${IC.atras}</button>
      <h1>Estadísticas</h1>
    </header>
    <div class="barra">
      <div class="segmento claro" role="group" aria-label="Período">
        <button data-acc="estModo" data-arg="mes" aria-pressed="${st.modo === 'mes'}">Mes</button>
        <button data-acc="estModo" data-arg="anio" aria-pressed="${st.modo === 'anio'}">Año</button>
      </div>
      <div class="mes-sel">
        <button data-acc="estMover" data-arg="-1" aria-label="Período anterior">${IC.izq}</button>
        <span>${periodo}</span>
        <button data-acc="estMover" data-arg="1" aria-label="Período siguiente">${IC.der}</button>
      </div>
    </div>
    ${vis.length && !total ? '<div class="vacio">Los comprobantes de este período no tienen monto cargado.</div>' : ''}
    ${vis.length && total ? `
      ${bloqueTorta('Por rubro', agrupar(vis, (i) => i.rubro, (i) => i.rubro || 'Sin rubro'), total, 'verRubro')}
      ${bloqueTorta('Por empresa / lugar', agrupar(vis, claveLugar, nombreLugar), total, 'verLugar')}
      <p class="ayuda" style="padding:0 22px 28px">Tocá un rubro o un lugar para ver sus comprobantes.</p>`
      : (vis.length ? '' : `<div class="vacio">No hay comprobantes ${st.modo === 'mes' ? 'en este mes' : 'en este año'}.</div>`)}
  </section>`;
}

function render() {
  E.urls.forEach((u) => URL.revokeObjectURL(u)); E.urls = [];
  const v = { inicio: vInicio, foto: vFoto, datos: vDatos, guardado: vGuardado, todos: vTodos, detalle: vDetalle, ajustes: vAjustes, estadisticas: vEstadisticas }[E.vista] || vInicio;
  $('#app').innerHTML = v();
}

/* ---------- Acciones ---------- */
const A = {
  ir: (el) => ir(el.dataset.arg),
  volver: () => history.back(),

  nuevaFoto() {
    if (!campoActual()) { toast('Primero elegí el campo en Ajustes.'); ir('ajustes'); return; }
    E.modoCamara = 'nueva'; const inp = $('#camara'); inp.value = ''; inp.click();
  },
  agregarFoto() { E.modoCamara = 'agregar'; const inp = $('#camara'); inp.value = ''; inp.click(); },
  sacarDeNuevo() { E.modoCamara = E.borrador && E.borrador.fotos.length > 1 ? 'reemplazar' : 'nueva'; const inp = $('#camara'); inp.value = ''; inp.click(); },
  verFoto(el) { E.borrador.sel = Number(el.dataset.arg); render(); },
  quitarFoto(el) {
    const b = E.borrador, k = Number(el.dataset.arg);
    if (b.fotos.length < 2 || !confirm(`¿Quitar la foto ${k + 1}?`)) return;
    const quitada = b.fotos.splice(k, 1)[0];
    // Si se quitó la principal, la nueva principal necesita su copia grande para el QR.
    if (k === 0 && b.fotos[0] && !b.fotos[0].fuente) b.fotos[0].fuente = b.fotos[0].canvas;
    if (quitada) { quitada.fuente = null; quitada.canvas = null; }
    b.sel = Math.min(b.sel, b.fotos.length - 1); render();
  },

  usar(el) { E.borrador.usar = el.dataset.arg; render(); },

  async leerQR() {
    const b = E.borrador;
    toast('Buscando el QR en la foto…');
    try {
      for (const f of b.fotos) {
        if (!f) continue;
        const textos = await buscarQR(f.fuente || f.canvas);
        for (const t of textos) { const d = interpretarQR(t); if (d) { aplicarQR(d); return; } }
      }
    } catch (e) { /* sigue con la cámara */ }
    // No apareció en la foto: se abre la cámara para enfocar solo el QR.
    Escaner.abrir();
  },

  cerrarEscaner() { Escaner.cerrar(); },
  ajustarBordes() { Ajuste.abrir(); },
  ajusteCancelar() { Ajuste.cerrar(); },
  ajusteToda() { Ajuste.q = [[0, 0], [Ajuste.W, 0], [Ajuste.W, Ajuste.H], [0, Ajuste.H]]; Ajuste.dibujar(); },
  ajusteListo() { Ajuste.listo(); },
  releer() { const b = E.borrador; if (b) { b.ia = null; autocompletar(b); } },

  usarFoto() { ir('datos'); },

  elegir(el) {
    E.borrador.campos[el.dataset.campo] = el.dataset.arg;
    marcarTocado(el.dataset.campo);
    if (E.borrador.errores) delete E.borrador.errores[el.dataset.campo];
    const y = window.scrollY; render(); window.scrollTo(0, y);
    if (el.dataset.campo === 'rubro' && el.dataset.arg === 'Otros') { const o = $('#f-otro'); if (o && !o.value) o.focus(); }
  },

  async guardar() {
    const b = E.borrador, c = b.campos, err = {};
    // Ningún dato es obligatorio: solo se revisa que lo que se cargó tenga sentido.
    // Sin fecha se usa la de hoy; sin monto queda en 0 ("Sin monto").
    const montoTxt = String(c.monto || '').trim();
    const monto = montoTxt ? parseMonto(montoTxt) : 0;
    if (!c.fecha) c.fecha = hoyISO();
    else if (c.fecha > hoyISO()) err.fecha = 'La fecha no puede ser futura.';
    if (c.nro.trim() && !/^\d{1,4}$/.test(c.nro.trim())) err.nro = 'Solo números (los últimos 4).';
    if (montoTxt && (isNaN(monto) || monto < 0)) err.monto = 'El monto no es válido.';
    let neto = 0, iva = 0;
    if (c.tipo === 'Factura A') {
      if (String(c.neto || '').trim()) { neto = parseMonto(c.neto); if (isNaN(neto) || neto < 0) err.neto = 'No es válido.'; }
      if (String(c.iva || '').trim()) { iva = parseMonto(c.iva); if (isNaN(iva) || iva < 0) err.iva = 'No es válido.'; }
    }
    const otro = (c.rubroOtro || '').trim().replace(/^./, (x) => x.toUpperCase());
    const rubro = c.rubro === 'Otros' ? (otro ? `Otros: ${otro}` : 'Otros') : (c.rubro || '');
    b.errores = err;
    if (Object.keys(err).length) { render(); const p = $('.error'); if (p) p.scrollIntoView({ block: 'center', behavior: 'smooth' }); return; }

    const nro = ultimos4(c.nro), lugar = c.lugar.trim();
    const dup = nro && lugar && E.items.find((i) => i.id !== b.editId && i.nro === nro && i.tipo === c.tipo && i.lugar.toLowerCase() === lugar.toLowerCase());
    if (dup && !confirm(`Ya cargaste un ${dup.tipo} Nº ${dup.nro} de ${dup.lugar} (${pesos(dup.monto)}). ¿Guardarlo igual?`)) return;

    if (b.editId) {
      const it = await DB.uno(b.editId);
      Object.assign(it, { tipo: c.tipo, lugar, fecha: c.fecha, nro, monto, neto, iva, rubro });
      await DB.guardar(it); await recargar();
      E.borrador = null; toast('Cambios guardados.');
      history.back(); return;
    }
    const ac = b.usar === 'aclarada';
    const it = {
      id: uid(), tipo: c.tipo, lugar, fecha: c.fecha, nro, monto, neto, iva, rubro,
      foto: ac ? b.foto.aclarada : b.foto.original,
      vista: ac ? b.foto.vistaAclarada : b.foto.vistaOriginal,
      mini: ac ? b.foto.miniAclarada : b.foto.miniOriginal,
      fotosExtra: b.fotos.slice(1).filter(Boolean).map((f) => (ac ? f.aclarada : f.original)),
      vistasExtra: b.fotos.slice(1).filter(Boolean).map((f) => (ac ? f.vistaAclarada : f.vistaOriginal)),
      campo: campoActual(),
      estado: 'pendiente', creado: new Date().toISOString()
    };
    await DB.guardar(it); await recargar();
    E.borrador = null;
    history.replaceState({ vista: 'guardado' }, '');
    E.ultimoId = it.id; E.vista = 'guardado'; render(); window.scrollTo(0, 0);
    sincronizar();
  },

  detalle(el) { E.volverA = E.vista; ir('detalle', { detalleId: el.dataset.arg }); },

  async editar(el) {
    const i = await DB.uno(el.dataset.arg);
    E.borrador = { editId: i.id, mini: i.mini, campos: { tipo: i.tipo, lugar: i.lugar, fecha: i.fecha, nro: ultimos4(i.nro), monto: montoTexto(i.monto), neto: i.neto ? montoTexto(i.neto) : '', iva: i.iva ? montoTexto(i.iva) : '', rubro: esOtros(i.rubro) ? 'Otros' : i.rubro, rubroOtro: esOtros(i.rubro) ? detalleOtros(i.rubro) : '' } };
    ir('datos');
  },

  async eliminar(el) {
    const it = await DB.uno(el.dataset.arg);
    if (!it) return;
    if (it.estado === 'enviado') {
      if (!confirm(`¿Eliminar ${it.tipo || 'el comprobante'}${it.lugar ? ' de ' + it.lugar : ''}${it.monto ? ' por ' + pesos(it.monto) : ''}?\n\nSe borra de la app y de la planilla. La foto va a la papelera de Drive (se puede recuperar durante 30 días).`)) return;
      it.estado = 'borrando'; it.foto = null; it.vista = null; it.fotosExtra = null; it.vistasExtra = null;
      await DB.guardar(it); await recargar();
      toast(navigator.onLine && cfg.get().url ? 'Eliminado. Borrando de la planilla…' : 'Eliminado. Se va a borrar de la planilla cuando haya señal.');
      history.back(); sincronizar();
      return;
    }
    if (!confirm('¿Eliminar este comprobante? Todavía no se había enviado, así que solo está en el teléfono. No se puede deshacer.')) return;
    await DB.borrar(it.id); await recargar();
    toast('Comprobante eliminado.'); history.back();
  },

  mes(el) {
    const [y, m] = E.filtro.mes.split('-').map(Number);
    const d = new Date(y, m - 1 + Number(el.dataset.arg), 1);
    E.filtro.mes = `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}`; render();
  },
  estModo(el) { E.est.modo = el.dataset.arg; render(); },
  estMover(el) {
    const [y, m] = E.est.mes.split('-').map(Number);
    const d = E.est.modo === 'mes' ? new Date(y, m - 1 + Number(el.dataset.arg), 1) : new Date(y + Number(el.dataset.arg), m - 1, 1);
    E.est.mes = `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}`; render();
  },
  verRubro(el) {
    if (E.est.modo !== 'mes') { toast('Mostrando el mes. Cambiá de mes con las flechas.'); }
    E.filtro = { mes: E.est.mes, q: '', rubro: el.dataset.arg }; ir('todos');
  },
  verLugar(el) {
    if (E.est.modo !== 'mes') { toast('Mostrando el mes. Cambiá de mes con las flechas.'); }
    E.filtro = { mes: E.est.mes, q: el.dataset.arg, rubro: 'Todos' }; ir('todos');
  },
  filtroRubro(el) {
    E.filtro.rubro = el.dataset.arg;
    const x = $('.filtros').scrollLeft; render(); $('.filtros').scrollLeft = x;
  },

  sincronizar: () => sincronizar(true),
  traer: () => traerPlanilla(true),

  async elegirCampo(el) {
    const actual = campoActual(), nuevo = el.dataset.arg;
    if (actual && actual !== nuevo && !confirm(`¿Cambiar de ${actual} a ${nuevo}? Desde ahora los comprobantes se cargan en ${nuevo} y vas a ver solo los gastos de ese campo.`)) return;
    cfg.set({ ...cfg.get(), campo: nuevo });
    await recargar(); render();
    toast(`Campo: ${nuevo}.`);
    if (E.items.length === 0) traerPlanilla(false);
  },
  guardarAjustes() {
    cfg.set({ ...cfg.get(), url: limpiarUrl($('#a-url').value), clave: $('#a-clave').value.trim() }); E.versionPuente = null;
    toast('Ajustes guardados.'); E.errorEnvio = ''; ir('inicio'); sincronizar();
  },

  async probar() {
    const url = limpiarUrl($('#a-url').value), clave = $('#a-clave').value.trim();
    $('#a-url').value = url;
    const diag = (html) => { const d = $('#diag'); d.innerHTML = html; d.hidden = false; };
    if (!/^https:\/\/script\.google\.com\//.test(url)) { diag('❌ La dirección tiene que empezar con <b>https://script.google.com/</b>'); return; }
    if (!/\/exec$/.test(url)) { diag('❌ La dirección tiene que terminar en <b>/exec</b>. Copiala de nuevo desde Implementar → Gestionar implementaciones.'); return; }
    if (!navigator.onLine) { diag('Sin señal. Probá cuando haya conexión.'); return; }
    diag('Probando…');
    let post, get;
    try {
      const r = await enviarAlPuente(url, { accion: 'ping', clave });
      if (r.ok) { diag('✅ <b>Conexión correcta con la planilla.</b> Tocá Guardar.'); return; }
      post = r.error === 'clave' ? `La clave no coincide con la del código del puente.${r.largoEsperado != null ? ` La app mandó ${r.largoRecibido} caracteres y el puente espera ${r.largoEsperado}.` : ' (Puente viejo: pegá el código nuevo y publicá una nueva versión.)'}` : 'El puente respondió: ' + r.error;
      diag('❌ ' + esc(post)); return;
    } catch (e) { post = e.message; }
    try {
      const g = await fetch(url, { redirect: 'follow' });
      get = 'HTTP ' + g.status + ' · ' + resumenHtml(await g.text()).slice(0, 120);
    } catch (e) { get = 'falló (' + e.message + ')'; }
    diag(`❌ <b>No se pudo conectar.</b> Sacale una captura a este recuadro y mandala.<br><br>
      <b>Envío:</b> ${esc(post)}<br><b>Prueba simple:</b> ${esc(get)}<br><b>Dirección:</b> <span style="word-break:break-all">${esc(url)}</span><br><b>App:</b> ${VERSION} · ${esc(navigator.userAgent.replace(/^.*?\(|\).*$/g, ''))}`);
  }
};

document.addEventListener('click', (ev) => {
  const el = ev.target.closest('[data-acc]');
  if (!el) return;
  ev.preventDefault();
  const fn = A[el.dataset.acc];
  if (fn) fn(el);
});
document.addEventListener('input', (ev) => {
  const t = ev.target;
  if (t.dataset.campo === 'nro') {
    const limpio = t.value.replace(/\D/g, '').slice(-4);
    if (limpio !== t.value) t.value = limpio;
  }
  if (t.dataset.campo && E.borrador) {
    if (marcarTocado(t.dataset.campo)) {
      t.classList.remove('ia'); t.closest('.monto-caja')?.classList.remove('ia');
      t.closest('.campo')?.querySelector('.tag-ia')?.remove();
    }
    E.borrador.campos[t.dataset.campo] = t.value;
    if (E.borrador.errores?.[t.dataset.campo]) { delete E.borrador.errores[t.dataset.campo]; const e = t.closest('.campo')?.querySelector('.error'); if (e) e.remove(); }
  }
  if (t.id === 'buscar') {
    E.filtro.q = t.value;
    const pos = t.selectionStart; render(); const n = $('#buscar'); n.focus(); n.setSelectionRange(pos, pos);
  }
});
document.addEventListener('focusout', (ev) => {
  const t = ev.target, b = E.borrador;
  const k = t.dataset?.campo;
  if (!b || !['monto', 'neto', 'iva'].includes(k)) return;
  const n = parseMonto(t.value);
  if (!isNaN(n)) { t.value = montoTexto(n); b.campos[k] = t.value; }
  // Se actualizan los campos sin redibujar, para no perder el toque en otro botón.
  if (b.campos.tipo === 'Factura A' && completarFacturaA(b)) {
    [['f-neto', 'neto'], ['f-iva', 'iva'], ['f-monto', 'monto']].forEach(([id, campo]) => { const el = document.getElementById(id); if (el) el.value = b.campos[campo] || ''; });
  }
  const av = $('#aviso-suma'); if (av) av.outerHTML = avisoSuma(b.campos);
});

// Factura A: con dos de los tres importes, la app calcula el que falta (total = neto + IVA).
function completarFacturaA(b) {
  const c = b.campos, v = (x) => { const n = parseMonto(x); return isNaN(n) ? null : n; };
  const neto = v(c.neto), iva = v(c.iva), total = v(c.monto);
  const r2 = (x) => Math.round(x * 100) / 100;
  if (neto != null && total != null && iva == null && total >= neto) { c.iva = montoTexto(r2(total - neto)); return true; }
  if (neto != null && iva != null && total == null) { c.monto = montoTexto(r2(neto + iva)); return true; }
  if (iva != null && total != null && neto == null && total >= iva) { c.neto = montoTexto(r2(total - iva)); return true; }
  return false;
}
function avisoSuma(c) {
  const neto = parseMonto(c.neto), iva = parseMonto(c.iva), total = parseMonto(c.monto);
  if ([neto, iva, total].some((x) => isNaN(x)) || Math.abs(neto + iva - total) <= 1) return '<div id="aviso-suma"></div>';
  return `<div id="aviso-suma" class="error" style="color:var(--ambar)">Ojo: neto + IVA da ${pesos(neto + iva)} y el total es ${pesos(total)}. Revisalos.</div>`;
}

// Un comprobante puede tener hasta MAX_FOTOS fotos (tickets largos, facturas de varias hojas).
// b.fotos es la lista; b.foto es siempre la primera (la principal).
const MAX_FOTOS = 5;
function nuevoBorrador(campos, prev) {
  const b = { usar: 'aclarada', fotos: [], sel: 0, campos, tocados: prev ? prev.tocados : {}, marcas: prev ? prev.marcas : {} };
  Object.defineProperty(b, 'foto', { get() { return this.fotos[0] || null; } });
  return b;
}

$('#camara').addEventListener('change', async (ev) => {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const modo = E.modoCamara || 'nueva'; E.modoCamara = 'nueva';
  let b = E.borrador;
  let idx;
  if ((modo === 'agregar' || modo === 'reemplazar') && b && b.fotos && !b.editId) {
    idx = modo === 'agregar' ? b.fotos.length : b.sel;
    if (modo === 'agregar' && idx >= MAX_FOTOS) { toast(`Hasta ${MAX_FOTOS} fotos por comprobante.`); return; }
  } else {
    const prev = b && !b.editId ? b : null;
    const campos = prev ? prev.campos : { tipo: '', lugar: '', fecha: hoyISO(), nro: '', monto: '', rubro: '' };
    b = E.borrador = nuevoBorrador(campos, prev);
    idx = 0;
  }
  b.procesando = idx;
  if (E.vista !== 'foto') ir('foto'); else render();
  try {
    const f = await procesarFoto(file);
    b.fotos[idx] = f; b.sel = idx;
    // Para no llenar la memoria del teléfono, la copia en alta resolución queda solo en la principal.
    if (idx > 0 && f.fuente && Math.max(f.fuente.width, f.fuente.height) > 1600) {
      // Las fotos extra guardan su copia grande a 1600 para no llenar la memoria del teléfono.
      const kk = 1600 / Math.max(f.fuente.width, f.fuente.height);
      f.fuente = aCanvas(f.fuente, 1600);
      if (f.quad) f.quad = f.quad.map(([x, y]) => [x * kk, y * kk]);
    }
  } catch (e) {
    toast('No se pudo abrir la foto. Probá sacarla de nuevo.');
  }
  b.procesando = null;
  if (E.borrador === b && E.vista === 'foto') render();
  if (E.borrador === b && !b.qrLeido) autocompletar(b);
});

/* ---------- Envío a Google Sheets ---------- */
// Saca caracteres invisibles o espacios que se pegan al copiar desde WhatsApp,
// y el "/u/1" que agrega Google cuando hay varias cuentas abiertas.
function limpiarUrl(s) {
  return String(s || '').replace(/[^A-Za-z0-9\-._~:/?#[\]@!$&'()*+,;=%]/g, '')
    .replace(/\/u\/\d+\//, '/').replace(/[.,;)]+$/, '');
}

async function enviarAlPuente(url, datos) {
  let r;
  try {
    r = await fetch(url, { method: 'POST', body: JSON.stringify(datos), redirect: 'follow' });
  } catch (e) {
    throw new Error('El navegador no pudo conectarse (' + (e && e.message || e) + ')');
  }
  const txt = await r.text();
  if (!r.ok) throw new Error('Google respondió HTTP ' + r.status + ': ' + resumenHtml(txt));
  try { return JSON.parse(txt); } catch (e) { throw new Error('Respuesta inesperada: ' + resumenHtml(txt)); }
}

function resumenHtml(txt) {
  const t = /<title>([^<]*)<\/title>/i.exec(txt);
  const cuerpo = txt.replace(/<style[\s\S]*?<\/style>|<script[\s\S]*?<\/script>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return ((t ? t[1].trim() + ' · ' : '') + cuerpo).slice(0, 220);
}

const aBase64 = (blob) => new Promise((ok, mal) => {
  const fr = new FileReader();
  fr.onload = () => ok(String(fr.result).split(',')[1]);
  fr.onerror = mal; fr.readAsDataURL(blob);
});

// Versión del puente (se pregunta una vez por sesión).
async function versionPuente(c) {
  if (E.versionPuente != null) return E.versionPuente;
  try { const r = await enviarAlPuente(c.url, { accion: 'ping', clave: c.clave }); E.versionPuente = r.version || 1; } catch (e) { return 0; }
  return E.versionPuente;
}

function errorDelPuente(r) {
  if (r.error === 'clave') return 'La clave no coincide (revisá Ajustes).';
  if (r.error === 'Acción desconocida') return 'Hay que actualizar el código del puente en la planilla.';
  return r.error || 'Error del puente.';
}

async function sincronizar(manual = false) {
  if (E.enviando) return;
  const c = cfg.get();
  const pend = pendientes();
  const borr = E.borrandos || [];
  if (!pend.length && !borr.length) { if (manual) await traerPlanilla(true); return; }
  if (!c.url) { if (manual) toast('Falta configurar la conexión en Ajustes.'); return; }
  if (!navigator.onLine) { if (manual) toast('Sin señal. Se va a enviar cuando vuelva la conexión.'); return; }
  E.enviando = true; E.errorEnvio = ''; refrescar();
  let enviados = 0, borrados = 0;
  for (const b of borr) {
    try {
      const r = await enviarAlPuente(c.url, { accion: 'borrar', clave: c.clave, id: b.id, campo: b.campo || '' });
      if (!r.ok) { E.errorEnvio = errorDelPuente(r); break; }
      await DB.borrar(b.id); borrados++;
    } catch (e) {
      E.errorEnvio = navigator.onLine ? 'Revisá la conexión o la dirección del puente.' : '';
      break;
    }
  }
  for (const p of (E.errorEnvio ? [] : pend).sort((a, b) => a.creado.localeCompare(b.creado))) {
    try {
      const it = await DB.uno(p.id);
      if (!it || it.estado !== 'pendiente') continue;
      const extras = it.fotosExtra || [];
      if (extras.length && (await versionPuente(c)) < 5) {
        E.errorEnvio = 'Para enviar comprobantes con varias fotos hay que actualizar el puente.'; break;
      }
      if ((it.campo || it.neto || it.iva) && (await versionPuente(c)) < 6) {
        E.errorEnvio = 'Hay que actualizar el puente para separar los gastos por campo.'; break;
      }
      const fotosExtra = [];
      for (const f of extras) fotosExtra.push(await aBase64(f));
      const r = await enviarAlPuente(c.url, {
        accion: 'guardar', clave: c.clave, id: it.id, tipo: it.tipo, lugar: it.lugar, fecha: it.fecha,
        nro: it.nro, monto: it.monto, neto: it.neto || 0, iva: it.iva || 0, rubro: it.rubro, campo: it.campo || '',
        creado: it.creado, foto: await aBase64(it.foto), fotosExtra
      });
      if (!r.ok) { E.errorEnvio = errorDelPuente(r); break; }
      // Si lo borraron mientras se enviaba, se borra también de la planilla.
      if (!(await DB.uno(it.id))) { await enviarAlPuente(c.url, { accion: 'borrar', clave: c.clave, id: it.id, campo: it.campo || '' }); continue; }
      it.estado = 'enviado'; it.enviado = new Date().toISOString(); it.fotoUrl = r.fotoUrl || ''; it.foto = null;
      it.fotosExtraUrls = r.fotosExtra || []; it.fotosExtra = null;
      await DB.guardar(it); enviados++;
    } catch (e) {
      E.errorEnvio = navigator.onLine ? 'Revisá la conexión o la dirección del puente.' : '';
      break;
    }
  }
  E.enviando = false;
  await recargar(); refrescar();
  if (borrados && !enviados) toast(borrados === 1 ? 'Comprobante borrado de la planilla.' : `${borrados} comprobantes borrados de la planilla.`);
  if (enviados && (manual || E.vista === 'inicio')) toast(enviados === 1 ? '1 comprobante enviado a la planilla.' : `${enviados} comprobantes enviados a la planilla.`);
  if (manual && !E.errorEnvio) await traerPlanilla(!enviados && !borrados);
}

// Trae los comprobantes de la planilla y deja la app igual a lo que hay ahí:
// agrega los que faltan, actualiza los que se corrigieron en Sheets y quita
// los que se borraron de Sheets. Los pendientes del teléfono no se tocan.
async function traerPlanilla(avisar = true) {
  const c = cfg.get();
  if (!c.url) { if (avisar) toast('Falta configurar la conexión en Ajustes.'); return; }
  if (!navigator.onLine) { if (avisar) toast('Sin señal. Probá cuando haya conexión.'); return; }
  if (E.enviando || E.trayendo) return;
  E.trayendo = true; refrescar();
  try {
    if (!c.campo) { if (avisar) toast('Primero elegí el campo en Ajustes.'); return; }
    if ((await versionPuente(c)) < 6) { if (avisar) toast('Hay que actualizar el puente para trabajar con los dos campos.'); return; }
    const r = await enviarAlPuente(c.url, { accion: 'listar', clave: c.clave, campo: c.campo });
    if (!r.ok) { toast(errorDelPuente(r)); return; }
    const remotos = new Map(r.items.map((x) => [x.id, x]));
    const locales = await DB.todos();
    const idsLocales = new Set(locales.map((x) => x.id));
    let nuevos = 0, cambiados = 0, quitados = 0;
    for (const it of locales) {
      // Solo se compara con los de este campo (y los viejos, de antes de separar por campo).
      if (it.estado !== 'enviado' || (it.campo && it.campo !== c.campo)) continue;
      const rem = remotos.get(it.id);
      if (!rem) { await DB.borrar(it.id); quitados++; continue; }
      const campos = ['fecha', 'tipo', 'lugar', 'nro', 'monto', 'neto', 'iva', 'rubro', 'campo'];
      if (campos.some((k) => it[k] !== rem[k]) || (rem.fotoUrl && it.fotoUrl !== rem.fotoUrl)) {
        campos.forEach((k) => { it[k] = rem[k]; });
        if (rem.fotoUrl) it.fotoUrl = rem.fotoUrl;
        if (rem.fotosExtra) it.fotosExtraUrls = rem.fotosExtra;
        await DB.guardar(it); cambiados++;
      }
    }
    for (const rem of r.items) {
      if (idsLocales.has(rem.id)) continue;
      const cuando = rem.cargado || new Date().toISOString();
      await DB.guardar({ ...rem, campo: rem.campo || c.campo, mini: '', foto: null, vista: null, estado: 'enviado', creado: cuando, enviado: cuando });
      nuevos++;
    }
    await recargar();
    if (avisar || nuevos || cambiados || quitados) {
      const partes = [];
      if (nuevos) partes.push(`${nuevos} traído${nuevos === 1 ? '' : 's'}`);
      if (cambiados) partes.push(`${cambiados} actualizado${cambiados === 1 ? '' : 's'}`);
      if (quitados) partes.push(`${quitados} quitado${quitados === 1 ? '' : 's'} (ya no estaba${quitados === 1 ? '' : 'n'} en la planilla)`);
      toast(partes.length ? 'Planilla: ' + partes.join(', ') + '.' : 'Todo al día con la planilla.');
    }
  } catch (e) {
    if (avisar) toast('No se pudo leer la planilla. Revisá la conexión.');
  } finally {
    E.trayendo = false; refrescar();
  }
}

// Re-dibuja solo las pantallas que muestran el estado de envío.
function refrescar() {
  if (['inicio', 'guardado', 'todos', 'detalle'].includes(E.vista)) {
    const y = window.scrollY;
    const f = document.activeElement?.id;
    if (f === 'buscar') return;
    render(); window.scrollTo(0, y);
  }
}

window.addEventListener('online', () => { refrescar(); sincronizar(); });
window.addEventListener('offline', refrescar);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizar(); });
setInterval(() => sincronizar(), 60000);

/* ---------- Arranque ---------- */
(async function iniciar() {
  try {
    await DB.abrir(); await recargar();
    if (navigator.storage?.persist) navigator.storage.persist();
  } catch (e) {
    $('#app').innerHTML = '<div class="vacio">No se pudo abrir el almacenamiento del teléfono. Cerrá y volvé a abrir la app.</div>';
    return;
  }
  history.replaceState({ vista: 'inicio' }, '');
  render();
  await sincronizar();
  if (!E.items.length && !pendientes().length) traerPlanilla(false);
  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then((r) => r.update()).catch(() => {});
  }
})();
