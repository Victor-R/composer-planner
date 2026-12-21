// Usado pelo GitHub Actions: grava o GOOGLE_CLIENT_ID (vindo de um secret do
// repositório) no js/config.js do site publicado. O arquivo do repositório
// continua sem o Client ID.
const fs = require('fs');

const file = process.argv[2];
const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();

if (!clientId) {
  console.log('::warning::Secret GOOGLE_CLIENT_ID não configurado. O site sai sem login com Google.');
  process.exit(0);
}
if (!/^[\w.-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
  console.log('::error::GOOGLE_CLIENT_ID não parece um Client ID OAuth (termina em .apps.googleusercontent.com).');
  process.exit(1);
}

const src = fs.readFileSync(file, 'utf8');
const out = src.replace(/GOOGLE_CLIENT_ID:\s*''/, `GOOGLE_CLIENT_ID: ${JSON.stringify(clientId)}`);
if (out === src) {
  console.log("::error::Não encontrei GOOGLE_CLIENT_ID: '' em " + file);
  process.exit(1);
}
fs.writeFileSync(file, out);
console.log('Client ID injetado em ' + file);
