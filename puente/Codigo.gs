/**
 * PUENTE entre la app "Comprobantes" y esta planilla.
 *
 * Qué hace: recibe cada comprobante que manda la app, guarda las fotos
 * en Drive (carpeta Comprobantes / campo / año / mes) y agrega una fila
 * en la hoja de su campo (La Itala o San Joaquín).
 *
 * 1) Cambiá la CLAVE de abajo por una palabra secreta tuya.
 * 2) Elegí la función "configurar" arriba y tocá ▶ Ejecutar (acepta los permisos).
 * 3) Implementar → Nueva implementación → Aplicación web
 *    Ejecutar como: Yo · Quién tiene acceso: Cualquier persona
 * 4) Copiá la URL que termina en /exec y pegala en la app (Ajustes),
 *    junto con la misma CLAVE.
 */

const VERSION_PUENTE = 6;
const CLAVE = 'CAMBIAR-ESTA-CLAVE';

// Lectura de fotos con IA (Gemini). Sacá una clave gratis en https://aistudio.google.com/apikey
// y pegala entre las comillas. Si la dejás vacía, la app funciona igual pero sin lectura automática.
const GEMINI_CLAVE = '';
// Modelos a probar en orden (si uno deja de existir, se usa el siguiente).
const GEMINI_MODELOS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];

// Cada campo tiene su propia hoja (y su propia carpeta de fotos). Los gastos no se mezclan.
const CAMPOS = ['La Itala', 'San Joaquín'];
const HOJA_VIEJA = 'Comprobantes'; // la de antes de separar por campo: se deja como está
const CARPETA = 'Comprobantes';
const COLUMNAS = ['Fecha', 'Tipo de comprobante', 'Nombre / lugar', 'Nº de ticket', 'Neto', 'IVA', 'Total', 'Rubro', 'Foto', 'Más fotos', 'Cargado el', 'ID'];
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const recibida = normalizarClave(d.clave), esperada = normalizarClave(CLAVE);
    if (!recibida || recibida !== esperada) {
      return responder({ ok: false, error: 'clave', largoRecibido: recibida.length, largoEsperado: esperada.length });
    }
    if (d.accion === 'ping') return responder({ ok: true, version: VERSION_PUENTE, campos: CAMPOS });
    if (d.accion === 'guardar') return responder(guardar(d));
    if (d.accion === 'borrar') return responder(borrar(d));
    if (d.accion === 'listar') return responder(listar(d));
    if (d.accion === 'leerFoto') return responder(leerFoto(d));
    return responder({ ok: false, error: 'Acción desconocida' });
  } catch (err) {
    return responder({ ok: false, error: String(err && err.message || err) });
  }
}

function doGet() {
  return responder({ ok: true, mensaje: 'El puente de Comprobantes está funcionando.' });
}

function guardar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const hoja = hojaDe(d.campo);
    const col = columnas(hoja);

    // Si ya llegó (por ejemplo, la señal se cortó y la app reintentó), no lo duplica.
    const fila0 = buscarFila(hoja, col, d.id);
    if (fila0) return { ok: true, repetido: true, fotoUrl: fotoDe(hoja, col, fila0), fotosExtra: col.mas ? linksDe(hoja.getRange(fila0, col.mas)) : [] };

    const [y, m, dd] = String(d.fecha).split('-').map(Number);
    let fotoUrl = '';
    const extras = [];
    const base = Utilities.formatString('%s_%s_%s_%s', d.fecha, limpiar(d.rubro), limpiar(d.lugar).slice(0, 40), Math.round(Number(d.monto) || 0));
    if (d.foto) {
      const carpeta = carpetaDelMes(d.campo, y, m);
      fotoUrl = carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(d.foto), 'image/jpeg', base + '.jpg')).getUrl();
      (d.fotosExtra || []).slice(0, 4).forEach(function (f, k) {
        extras.push(carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(f), 'image/jpeg', base + '_' + (k + 2) + '.jpg')).getUrl());
      });
    }

    // La fila se arma por el nombre de cada columna, así sirve aunque la hoja tenga otro orden.
    const fila = new Array(col.ancho).fill('');
    const poner = function (c, v) { if (c) fila[c - 1] = v; };
    poner(col.fecha, new Date(y, m - 1, dd));
    poner(col.tipo, texto(d.tipo));
    poner(col.lugar, texto(d.lugar));
    poner(col.nro, texto(d.nro));
    poner(col.neto, Number(d.neto) || '');
    poner(col.iva, Number(d.iva) || '');
    poner(col.total, Number(d.monto) || '');
    poner(col.rubro, texto(d.rubro));
    poner(col.foto, fotoUrl ? '=HYPERLINK("' + fotoUrl + '","Ver foto")' : '');
    poner(col.cargado, new Date());
    poner(col.id, d.id);
    hoja.appendRow(fila);
    const n = hoja.getLastRow();
    if (extras.length && col.mas) hoja.getRange(n, col.mas).setRichTextValue(textoConLinks(extras));
    if (col.fecha) hoja.getRange(n, col.fecha).setNumberFormat('dd/MM/yyyy');
    [col.neto, col.iva, col.total].forEach(function (c) { if (c) hoja.getRange(n, c).setNumberFormat('"$" #,##0.00'); });
    if (col.cargado) hoja.getRange(n, col.cargado).setNumberFormat('dd/MM/yyyy HH:mm');
    return { ok: true, fotoUrl: fotoUrl, fotosExtra: extras };
  } finally {
    lock.releaseLock();
  }
}

// Borra la fila del comprobante y manda sus fotos a la papelera de Drive
// (desde la papelera se pueden recuperar durante 30 días).
function borrar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    // Primero en la hoja de su campo; si no está, en las demás.
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const nombres = [nombreHoja(d.campo)].concat(CAMPOS, [HOJA_VIEJA]);
    for (let k = 0; k < nombres.length; k++) {
      const hoja = ss.getSheetByName(nombres[k]);
      if (!hoja) continue;
      const col = columnas(hoja);
      const fila = buscarFila(hoja, col, d.id);
      if (!fila) continue;
      const urls = [];
      const f = fotoDe(hoja, col, fila); if (f) urls.push(f);
      if (col.mas) linksDe(hoja.getRange(fila, col.mas)).forEach(function (u) { urls.push(u); });
      urls.forEach(function (u) {
        const id = (u.match(/\/d\/([A-Za-z0-9_-]+)/) || [])[1];
        if (id) { try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* la foto ya no estaba */ } }
      });
      hoja.deleteRow(fila);
      return { ok: true, borrado: true };
    }
    return { ok: true, borrado: false }; // ya no estaba: nada que hacer
  } finally {
    lock.releaseLock();
  }
}

// Devuelve los comprobantes de la hoja de un campo, para que la app
// recupere el historial (celular nuevo, app reinstalada, cambios hechos en Sheets).
function listar(d) {
  const hoja = hojaDe(d && d.campo);
  const col = columnas(hoja);
  const ultima = hoja.getLastRow();
  if (ultima < 2) return { ok: true, items: [] };
  const rango = hoja.getRange(2, 1, ultima - 1, col.ancho);
  const valores = rango.getValues();
  const formulas = rango.getFormulas();
  const ricos = col.mas ? hoja.getRange(2, col.mas, ultima - 1, 1).getRichTextValues() : [];
  const zona = Session.getScriptTimeZone();
  const v = function (fila, c) { return c ? fila[c - 1] : ''; };
  const txt = function (x) { return String(x == null ? '' : x).replace(/^'/, ''); };
  const items = [];
  valores.forEach(function (fila, i) {
    const id = String(v(fila, col.id) || '').trim();
    const fecha = v(fila, col.fecha);
    if (!id || !(fecha instanceof Date)) return;
    const link = col.foto ? String(formulas[i][col.foto - 1] || '').match(/"(https:[^"]+)"/) : null;
    const cargado = v(fila, col.cargado);
    items.push({
      id: id,
      campo: CAMPOS.indexOf(hoja.getName()) >= 0 ? hoja.getName() : '',
      fecha: Utilities.formatDate(fecha, zona, 'yyyy-MM-dd'),
      tipo: txt(v(fila, col.tipo)),
      lugar: txt(v(fila, col.lugar)),
      nro: txt(v(fila, col.nro)),
      neto: Number(v(fila, col.neto)) || 0,
      iva: Number(v(fila, col.iva)) || 0,
      monto: Number(v(fila, col.total)) || 0,
      rubro: txt(v(fila, col.rubro)),
      fotoUrl: link ? link[1] : '',
      fotosExtra: col.mas ? linksDeRico(ricos[i][0]) : [],
      cargado: cargado instanceof Date ? cargado.toISOString() : ''
    });
  });
  return { ok: true, items: items };
}

// Ubica cada columna por su título (sirve para la hoja vieja, que tiene "Monto" y otro orden).
function columnas(hoja) {
  const ancho = Math.max(hoja.getLastColumn(), 1);
  const titulos = hoja.getRange(1, 1, 1, ancho).getValues()[0].map(function (t) { return String(t).trim(); });
  const c = function (nombre) { const i = titulos.indexOf(nombre); return i >= 0 ? i + 1 : 0; };
  return {
    ancho: ancho, fecha: c('Fecha'), tipo: c('Tipo de comprobante'), lugar: c('Nombre / lugar'), nro: c('Nº de ticket'),
    neto: c('Neto'), iva: c('IVA'), total: c('Total') || c('Monto'), rubro: c('Rubro'), foto: c('Foto'),
    mas: c('Más fotos'), cargado: c('Cargado el'), id: c('ID')
  };
}

function buscarFila(hoja, col, id) {
  const ultima = hoja.getLastRow();
  if (ultima < 2 || !col.id) return 0;
  const ids = hoja.getRange(2, col.id, ultima - 1, 1).getValues();
  for (let i = ids.length - 1; i >= 0; i--) if (ids[i][0] === id) return i + 2;
  return 0;
}

function fotoDe(hoja, col, fila) {
  if (!col.foto) return '';
  const m = hoja.getRange(fila, col.foto).getFormula().match(/"(https:[^"]+)"/);
  return m ? m[1] : '';
}

// Lee una foto de ticket/factura/recibo con Gemini y devuelve los datos que se vean.
const RUBROS_IA = ['Personal', 'Veterinario', 'Combustible', 'Animales domésticos', 'Mantenimiento ganadero', 'Pileta',
  'Casa principal', 'Internet', 'Teléfono', 'Mantenimiento general', 'Empleados', 'Empleados temporarios'];

function leerFoto(d) {
  if (!GEMINI_CLAVE) return { ok: false, error: 'sin-ia' };
  const fotos = (d.fotos && d.fotos.length ? d.fotos : [d.foto]).filter(function (f) { return !!f; }).slice(0, 5);
  if (!fotos.length) return { ok: false, error: 'Falta la foto' };
  const instrucciones = [
    'Sos un asistente que lee comprobantes de gastos de un campo en Argentina (tickets, tiques fiscales, facturas A/B/C y recibos).',
    'Si hay varias imágenes, son partes del MISMO comprobante (por ejemplo un ticket largo en dos fotos): combinalas.',
    'Leé la imagen y devolvé SOLO lo que se lea con seguridad. Si un dato no se ve claro, devolvé null. Nunca inventes ni adivines números.',
    '- lugar: nombre comercial o razón social de QUIEN EMITE el comprobante (el comercio o proveedor), no el del cliente. Si hay nombre de fantasía (ej. "YPF", "Agroveterinaria La Pampa"), preferilo a la razón social.',
    '- tipo: "Factura A", "Factura B" o "Factura C" si dice FACTURA con esa letra (o "Tique Factura A/B"); "Ticket" para tiques, tickets de controlador fiscal o comprobantes no válidos como factura; "Recibo" si dice RECIBO.',
    '- fecha: fecha de emisión en formato AAAA-MM-DD. En Argentina las fechas se escriben día/mes/año.',
    '- numero: los ÚLTIMOS 4 DÍGITOS del número de comprobante (por ejemplo de "0004-00018233" son "8233"). No uses el CUIT, el punto de venta, el CAE ni números de teléfono.',
    '- monto: el TOTAL final a pagar, como número con punto decimal (ej. "$ 98.400,50" es 98400.5). No uses subtotales, IVA ni el precio por litro.',
    '- neto: solo en Factura A, el importe NETO GRAVADO (subtotal sin IVA). Si hay varios netos gravados, sumalos. null si no figura.',
    '- iva: solo en Factura A, el IVA total (suma de todas las alícuotas: 21%, 10,5%, 27%). null si no figura.',
    '- rubro: la categoría de gasto que mejor corresponda según lo que se compró, solo si es bastante claro. Combustible para nafta/gasoil; Veterinario para remedios, vacunas o servicios veterinarios de hacienda; Animales domésticos para perros/gatos/mascotas; Mantenimiento ganadero para alambres, bebederos, corrales, insumos de hacienda; Empleados/Empleados temporarios para sueldos o jornales.'
  ].join('\n');
  const cuerpo = {
    contents: [{ role: 'user', parts: [{ text: instrucciones }].concat(fotos.map(function (f) { return { inline_data: { mime_type: 'image/jpeg', data: f } }; })) }],
    generationConfig: {
      temperature: 0,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          lugar: { type: 'STRING', nullable: true },
          tipo: { type: 'STRING', nullable: true, enum: ['Factura A', 'Factura B', 'Factura C', 'Ticket', 'Recibo'] },
          fecha: { type: 'STRING', nullable: true },
          numero: { type: 'STRING', nullable: true },
          monto: { type: 'NUMBER', nullable: true },
          neto: { type: 'NUMBER', nullable: true },
          iva: { type: 'NUMBER', nullable: true },
          rubro: { type: 'STRING', nullable: true, enum: RUBROS_IA }
        }
      }
    }
  };
  let ultimoError = '';
  for (const modelo of GEMINI_MODELOS) {
    const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + modelo + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-goog-api-key': GEMINI_CLAVE },
      payload: JSON.stringify(cuerpo)
    });
    const codigo = r.getResponseCode();
    if (codigo === 404) { ultimoError = 'Modelo ' + modelo + ' no disponible'; continue; }
    if (codigo === 400 && /API key/i.test(r.getContentText())) return { ok: false, error: 'La clave de Gemini no es válida' };
    if (codigo === 429) return { ok: false, error: 'Se alcanzó el límite gratis de Gemini por ahora. Probá en un rato.' };
    if (codigo !== 200) { ultimoError = 'Gemini respondió ' + codigo; continue; }
    try {
      const j = JSON.parse(r.getContentText());
      const texto = j.candidates[0].content.parts.map(function (p) { return p.text || ''; }).join('');
      const x = JSON.parse(texto);
      const dig = String(x.numero == null ? '' : x.numero).replace(/\D/g, '');
      return {
        ok: true, modelo: modelo,
        datos: {
          lugar: x.lugar ? String(x.lugar).trim().slice(0, 80) : null,
          tipo: x.tipo || null,
          fecha: normalizarFecha(x.fecha),
          nro: dig ? dig.slice(-4).padStart(4, '0') : null,
          monto: importe(x.monto),
          neto: importe(x.neto),
          iva: importe(x.iva),
          rubro: RUBROS_IA.indexOf(x.rubro) >= 0 ? x.rubro : null
        }
      };
    } catch (e) { ultimoError = 'Respuesta de Gemini no válida'; }
  }
  return { ok: false, error: ultimoError || 'No se pudo leer la foto' };
}

function importe(x) { return typeof x === 'number' && x > 0 ? Math.round(x * 100) / 100 : null; }

// Acepta AAAA-MM-DD o DD/MM/AAAA (también con año de 2 dígitos).
function normalizarFecha(f) {
  f = String(f || '').trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(f)) return f;
  const m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2}|\d{4})$/.exec(f);
  if (!m) return null;
  const anio = m[3].length === 2 ? '20' + m[3] : m[3];
  const mes = ('0' + m[2]).slice(-2), dia = ('0' + m[1]).slice(-2);
  if (+mes < 1 || +mes > 12 || +dia < 1 || +dia > 31) return null;
  return anio + '-' + mes + '-' + dia;
}

/** Ejecutar una vez a mano: arma las hojas de los campos y pide los permisos. */
function configurar() {
  CAMPOS.forEach(function (c) { hojaDe(c); });
  carpetaRaiz();
  Logger.log('Listo. Hojas: ' + CAMPOS.join(', ') + '. Ahora: Implementar → Nueva implementación → Aplicación web.');
}

function nombreHoja(campo) { return CAMPOS.indexOf(campo) >= 0 ? campo : HOJA_VIEJA; }

function hojaDe(campo) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const nombre = nombreHoja(campo);
  let hoja = ss.getSheetByName(nombre);
  if (!hoja) {
    hoja = ss.insertSheet(nombre, CAMPOS.indexOf(nombre) >= 0 ? CAMPOS.indexOf(nombre) : ss.getSheets().length);
    hoja.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS])
      .setFontWeight('bold').setBackground('#2F5D3A').setFontColor('#FFFFFF');
    hoja.setFrozenRows(1);
    hoja.setColumnWidths(1, COLUMNAS.length, 120);
    hoja.setColumnWidth(3, 220);
    hoja.setColumnWidth(8, 180);
    hoja.hideColumns(COLUMNAS.indexOf('ID') + 1);
    const sobrante = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
    if (sobrante && ss.getSheets().length > 1 && sobrante.getLastRow() === 0) ss.deleteSheet(sobrante);
  }
  return hoja;
}

function carpetaRaiz() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('CARPETA_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* la borraron: se crea otra */ } }
  const ss = DriveApp.getFileById(SpreadsheetApp.getActiveSpreadsheet().getId());
  const padres = ss.getParents();
  const base = padres.hasNext() ? padres.next() : DriveApp.getRootFolder();
  const c = subcarpeta(base, CARPETA);
  props.setProperty('CARPETA_ID', c.getId());
  return c;
}

// Comprobantes / <campo> / <año> / <mes>
function carpetaDelMes(campo, y, m) {
  let raiz = carpetaRaiz();
  if (CAMPOS.indexOf(campo) >= 0) raiz = subcarpeta(raiz, campo);
  const anio = subcarpeta(raiz, String(y));
  return subcarpeta(anio, ('0' + m).slice(-2) + '-' + MESES[m - 1]);
}

function subcarpeta(padre, nombre) {
  const it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

// "Foto 2 · Foto 3" con un link en cada palabra.
function textoConLinks(urls) {
  const partes = urls.map(function (u, k) { return 'Foto ' + (k + 2); });
  const texto = partes.join(' · ');
  const b = SpreadsheetApp.newRichTextValue().setText(texto);
  let pos = 0;
  partes.forEach(function (p, k) { b.setLinkUrl(pos, pos + p.length, urls[k]); pos += p.length + 3; });
  return b.build();
}
function linksDeRico(rico) {
  if (!rico) return [];
  return rico.getRuns().map(function (r) { return r.getLinkUrl(); }).filter(function (u) { return !!u; });
}
function linksDe(celda) { return linksDeRico(celda.getRichTextValue()); }

// Evita que un texto que empiece con = + - @ se tome como fórmula.
function texto(v) {
  const s = String(v == null ? '' : v).trim();
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

// Ignora mayúsculas, espacios y caracteres invisibles al comparar la clave.
function normalizarClave(s) {
  return String(s == null ? '' : s).normalize('NFC').replace(/[\s\u200B-\u200F\uFEFF]/g, '').toLowerCase();
}

function limpiar(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function responder(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Ejecutar a mano para dar el permiso de Gemini y probar la clave. */
function probarIA() {
  const r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + GEMINI_MODELOS[0] + ':generateContent', {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { 'x-goog-api-key': GEMINI_CLAVE },
    payload: JSON.stringify({ contents: [{ parts: [{ text: 'Respondé solo con la palabra: funciona' }] }] })
  });
  Logger.log('Gemini respondió ' + r.getResponseCode() + ': ' + r.getContentText().slice(0, 300));
}
