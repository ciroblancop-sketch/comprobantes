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

const VERSION_PUENTE = 3;
const CLAVE = 'CAMBIAR-ESTA-CLAVE';
const HOJA = 'Comprobantes';
const CARPETA = 'Comprobantes';
const COLUMNAS = ['Fecha', 'Tipo de comprobante', 'Nombre / lugar', 'Nº de ticket', 'Monto', 'Rubro', 'Foto', 'Cargado el', 'ID'];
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
      const ids = hoja.getRange(2, COLUMNAS.length, ultima - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (ids[i][0] === d.id) {
          const link = hoja.getRange(i + 2, 7).getFormula().match(/"(https:[^"]+)"/);
          return { ok: true, repetido: true, fotoUrl: link ? link[1] : '' };
        }
      }
    }

    const [y, m, dd] = String(d.fecha).split('-').map(Number);
    const fecha = new Date(y, m - 1, dd);

    let fotoUrl = '';
    if (d.foto) {
      const carpeta = carpetaDelMes(y, m);
      const nombre = Utilities.formatString('%s_%s_%s_%s.jpg', d.fecha, limpiar(d.rubro), limpiar(d.lugar).slice(0, 40), Math.round(d.monto));
      const blob = Utilities.newBlob(Utilities.base64Decode(d.foto), 'image/jpeg', nombre);
      fotoUrl = carpeta.createFile(blob).getUrl();
    }

    hoja.appendRow([
      fecha,
      texto(d.tipo),
      texto(d.lugar),
      texto(d.nro),
      Number(d.monto),
      texto(d.rubro),
      fotoUrl ? '=HYPERLINK("' + fotoUrl + '","Ver foto")' : '',
      new Date(),
      d.id
    ]);
    const fila = hoja.getLastRow();
    hoja.getRange(fila, 1).setNumberFormat('dd/MM/yyyy');
    hoja.getRange(fila, 5).setNumberFormat('"$" #,##0.00');
    hoja.getRange(fila, 8).setNumberFormat('dd/MM/yyyy HH:mm');
    return { ok: true, fotoUrl: fotoUrl };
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
    const ids = hoja.getRange(2, COLUMNAS.length, ultima - 1, 1).getValues();
    for (let i = ids.length - 1; i >= 0; i--) {
      if (ids[i][0] !== d.id) continue;
      const fila = i + 2;
      const m = hoja.getRange(fila, 7).getFormula().match(/\/d\/([A-Za-z0-9_-]+)/);
      if (m) { try { DriveApp.getFileById(m[1]).setTrashed(true); } catch (e) { /* la foto ya no estaba */ } }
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
      cargado: v[7] instanceof Date ? v[7].toISOString() : ''
    });
  });
  return { ok: true, items: items };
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
    hoja.hideColumns(COLUMNAS.length);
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

function carpetaDelMes(y, m) {
  const anio = subcarpeta(carpetaRaiz(), String(y));
  return subcarpeta(anio, ('0' + m).slice(-2) + '-' + MESES[m - 1]);
}

function subcarpeta(padre, nombre) {
  const it = padre.getFoldersByName(nombre);
  return it.hasNext() ? it.next() : padre.createFolder(nombre);
}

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
