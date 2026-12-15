/**
 * PUENTE entre la app "Comprobantes" y esta planilla.
 *
 * Qué hace: recibe cada comprobante que manda la app, guarda la foto
 * en Drive (carpeta Comprobantes / año / mes) y agrega una fila acá.
 *
 * 1) Cambiá la CLAVE de abajo por una palabra secreta tuya.
 * 2) Elegí la función "configurar" arriba y tocá ▶ Ejecutar (acepta los permisos).
 * 3) Implementar → Nueva implementación → Aplicación web
 *    Ejecutar como: Yo · Quién tiene acceso: Cualquier persona
 * 4) Copiá la URL que termina en /exec y pegala en la app (Ajustes),
 *    junto con la misma CLAVE.
 */

const VERSION_PUENTE = 5;
const CLAVE = 'CAMBIAR-ESTA-CLAVE';

// Lectura de fotos con IA (Gemini). Sacá una clave gratis en https://aistudio.google.com/apikey
// y pegala entre las comillas. Si la dejás vacía, la app funciona igual pero sin lectura automática.
const GEMINI_CLAVE = '';
// Modelos a probar en orden (si uno deja de existir, se usa el siguiente).
const GEMINI_MODELOS = ['gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'];
const HOJA = 'Comprobantes';
const CARPETA = 'Comprobantes';
const COLUMNAS = ['Fecha', 'Tipo de comprobante', 'Nombre / lugar', 'Nº de ticket', 'Monto', 'Rubro', 'Foto', 'Cargado el', 'ID', 'Más fotos'];
const COL_FOTO = 7, COL_ID = 9, COL_MAS = 10; // la columna ID va oculta
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    const recibida = normalizarClave(d.clave), esperada = normalizarClave(CLAVE);
    if (!recibida || recibida !== esperada) {
      return responder({ ok: false, error: 'clave', largoRecibido: recibida.length, largoEsperado: esperada.length });
    }
    if (d.accion === 'ping') return responder({ ok: true, version: VERSION_PUENTE });
    if (d.accion === 'guardar') return responder(guardar(d));
    if (d.accion === 'borrar') return responder(borrar(d));
    if (d.accion === 'listar') return responder(listar());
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
    const hoja = obtenerHoja();

    // Si ya llegó (por ejemplo, la señal se cortó y la app reintentó), no lo duplica.
    const ultima = hoja.getLastRow();
    if (ultima > 1) {
      const ids = hoja.getRange(2, COL_ID, ultima - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i][0] === d.id) {
          const link = hoja.getRange(i + 2, COL_FOTO).getFormula().match(/"(https:[^"]+)"/);
          return { ok: true, repetido: true, fotoUrl: link ? link[1] : '', fotosExtra: linksDe(hoja.getRange(i + 2, COL_MAS)) };
        }
      }
    }

    const [y, m, dd] = String(d.fecha).split('-').map(Number);
    const fecha = new Date(y, m - 1, dd);

    let fotoUrl = '';
    const extras = [];
    const base = Utilities.formatString('%s_%s_%s_%s', d.fecha, limpiar(d.rubro), limpiar(d.lugar).slice(0, 40), Math.round(Number(d.monto) || 0));
    if (d.foto) {
      const carpeta = carpetaDelMes(y, m);
      fotoUrl = carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(d.foto), 'image/jpeg', base + '.jpg')).getUrl();
      (d.fotosExtra || []).slice(0, 4).forEach(function (f, k) {
        extras.push(carpeta.createFile(Utilities.newBlob(Utilities.base64Decode(f), 'image/jpeg', base + '_' + (k + 2) + '.jpg')).getUrl());
      });
    }

    hoja.appendRow([
      fecha,
      texto(d.tipo),
      texto(d.lugar),
      texto(d.nro),
      Number(d.monto) || '',
      texto(d.rubro),
      fotoUrl ? '=HYPERLINK("' + fotoUrl + '","Ver foto")' : '',
      new Date(),
      d.id,
      ''
    ]);
    const fila = hoja.getLastRow();
    if (extras.length) hoja.getRange(fila, COL_MAS).setRichTextValue(textoConLinks(extras));
    hoja.getRange(fila, 1).setNumberFormat('dd/MM/yyyy');
    hoja.getRange(fila, 5).setNumberFormat('"$" #,##0.00');
    hoja.getRange(fila, 8).setNumberFormat('dd/MM/yyyy HH:mm');
    return { ok: true, fotoUrl: fotoUrl, fotosExtra: extras };
  } finally {
    lock.releaseLock();
  }
}

// Borra la fila del comprobante y manda su foto a la papelera de Drive
// (desde la papelera se puede recuperar durante 30 días).
function borrar(d) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const hoja = obtenerHoja();
    const ultima = hoja.getLastRow();
    if (ultima < 2) return { ok: true, borrado: false };
    const ids = hoja.getRange(2, COL_ID, ultima - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (ids[i][0] !== d.id) continue;
      const fila = i + 2;
      const urls = [];
      const m = hoja.getRange(fila, COL_FOTO).getFormula().match(/"(https:[^"]+)"/);
      if (m) urls.push(m[1]);
      linksDe(hoja.getRange(fila, COL_MAS)).forEach(function (u) { urls.push(u); });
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

// Devuelve todos los comprobantes de la planilla, para que la app
// recupere el historial (celular nuevo, app reinstalada, cambios hechos en Sheets).
function listar() {
  const hoja = obtenerHoja();
  const ultima = hoja.getLastRow();
  if (ultima < 2) return { ok: true, items: [] };
  const rango = hoja.getRange(2, 1, ultima - 1, COLUMNAS.length);
  const valores = rango.getValues();
  const formulas = rango.getFormulas();
  const ricos = hoja.getRange(2, COL_MAS, ultima - 1, 1).getRichTextValues();
  const zona = Session.getScriptTimeZone();
  const items = [];
  valores.forEach((v, i) => {
    const id = String(v[8] || '').trim();
    if (!id || !(v[0] instanceof Date)) return;
    const link = String(formulas[i][6] || '').match(/"(https:[^"]+)"/);
    items.push({
      id: id,
      fecha: Utilities.formatDate(v[0], zona, 'yyyy-MM-dd'),
      tipo: String(v[1]).replace(/^'/, ''),
      lugar: String(v[2]).replace(/^'/, ''),
      nro: String(v[3]).replace(/^'/, ''),
      monto: Number(v[4]) || 0,
      rubro: String(v[5]),
      fotoUrl: link ? link[1] : '',
      fotosExtra: linksDeRico(ricos[i][0]),
      cargado: v[7] instanceof Date ? v[7].toISOString() : ''
    });
  });
  return { ok: true, items: items };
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
          monto: typeof x.monto === 'number' && x.monto > 0 ? Math.round(x.monto * 100) / 100 : null,
          rubro: RUBROS_IA.indexOf(x.rubro) >= 0 ? x.rubro : null
        }
      };
    } catch (e) { ultimoError = 'Respuesta de Gemini no válida'; }
  }
  return { ok: false, error: ultimoError || 'No se pudo leer la foto' };
}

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

/** Ejecutar una vez a mano: arma la hoja y pide los permisos. */
function configurar() {
  obtenerHoja();
  carpetaRaiz();
  Logger.log('Listo. Ahora: Implementar → Nueva implementación → Aplicación web.');
}

function obtenerHoja() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  let hoja = ss.getSheetByName(HOJA);
  if (!hoja) {
    hoja = ss.insertSheet(HOJA, 0);
    hoja.getRange(1, 1, 1, COLUMNAS.length).setValues([COLUMNAS])
      .setFontWeight('bold').setBackground('#2F5D3A').setFontColor('#FFFFFF');
    hoja.setFrozenRows(1);
    hoja.setColumnWidths(1, COLUMNAS.length, 130);
    hoja.setColumnWidth(3, 220);
    hoja.setColumnWidth(6, 180);
    hoja.hideColumns(COL_ID);
    const sobrante = ss.getSheetByName('Hoja 1') || ss.getSheetByName('Sheet1');
    if (sobrante && ss.getSheets().length > 1 && sobrante.getLastRow() === 0) ss.deleteSheet(sobrante);
  }
  // Planillas creadas antes de la versión 5: agrega el título de la columna nueva.
  const titulo = hoja.getRange(1, COL_MAS);
  if (!titulo.getValue()) {
    titulo.setValue(COLUMNAS[COL_MAS - 1]).setFontWeight('bold').setBackground('#2F5D3A').setFontColor('#FFFFFF');
    hoja.setColumnWidth(COL_MAS, 160);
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

function carpetaDelMes(y, m) {
  const anio = subcarpeta(carpetaRaiz(), String(y));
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
