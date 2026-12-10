# Comprobantes

App para cargar tickets, facturas y recibos del campo. Saca la foto, la aclara,
guarda los datos en el teléfono (funciona sin señal) y los envía a una planilla
de Google Sheets cuando hay conexión.

- **La app** son los archivos de esta carpeta (`index.html`, `app.js`, `styles.css`, `sw.js`…). Se publica con GitHub Pages.
- **El puente** con Google Sheets está en `puente/Codigo.gs`. Se pega en la planilla (Extensiones → Apps Script). La clave secreta y la clave de Gemini (lectura de fotos con IA) se cargan ahí y **no** se suben a este repositorio.

- La lectura de QR usa [jsQR](https://github.com/cozmo/jsQR) (licencia Apache 2.0, ver `vendor/jsQR-LICENSE.txt`).
