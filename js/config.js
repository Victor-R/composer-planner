// Configuração do Google. Veja o README.md para criar o Client ID.
// Sem um Client ID o app funciona normalmente, só sem login e sem Drive.
window.APP_CONFIG = {
  GOOGLE_CLIENT_ID: '', // ex.: '1234567890-abc123.apps.googleusercontent.com'
  // Escopo "drive" permite listar e baixar arquivos que já existem no seu Drive.
  // Para algo mais restrito, use 'https://www.googleapis.com/auth/drive.file'
  // (o app só enxerga o que ele mesmo criou).
  DRIVE_SCOPE: 'https://www.googleapis.com/auth/drive',
  // Google Agenda: ler os eventos da conta e criar os eventos da banda nela.
  CALENDAR_SCOPE: 'https://www.googleapis.com/auth/calendar.events',
  ROOT_FOLDER_NAME: 'ComposePlanner',
  DATA_FILE_NAME: 'plazaplanner-dados.json'
};
