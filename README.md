# PlazaPlanner

Protótipo de um planejador para composição de músicas em grupo. Funciona no celular e no computador, sem build e sem servidor próprio: é só HTML, CSS e JavaScript.

## O que tem

- **Painel**: resumo das músicas, próximos shows, atividades abertas e atrasadas, e o que vem nas próximas 3 semanas.
- **Calendário**: datas de shows, entregas de músicas, prazos de gravação (voz, bateria, guitarra, baixo) e prazos de atividades.
- **Kanban**: colunas *A fazer*, *Em andamento* e *Concluído*. Arraste os cards no computador ou use as setas no celular. Filtro por música ou show.
- **Músicas (CRUD)**: estágios Letra, Melodia, Estrutura, Voz, Bateria, Guitarra, Baixo e Publicação. Cada música mostra a porcentagem concluída e a previsão de data para cada estágio pendente, calculada a partir da data de entrega.
- **Pasta de cada música**: no cartão da música, *Escolher pasta* abre um seletor do Drive (Meu Drive ou Compartilhados comigo, com opção de criar pasta) para indicar onde estão os arquivos dela. *Criar pasta* cria `ComposePlanner/Músicas/<título>`. *Arquivos* lista o conteúdo da pasta, com envio de arquivos.
- **Visualizador**: áudios (mp3, wav, m4a, ogg, flac…) tocam no app com forma de onda clicável; textos (txt, md, cifras .cho/.chopro, .lrc e Google Docs) abrem para leitura. Outros tipos mostram "Visualização não disponível", com atalhos para abrir no Drive ou baixar.
- **Shows (CRUD)**: nome, data, horário, local e atividades livres ligadas ao show.
- **Banda**: nome da banda e membros (nome e função), com as atividades abertas e as indisponibilidades de cada um.
- **Membro indisponível**: no calendário, o botão *+ Indisponível* marca um membro como indisponível em uma data ou em um período. Com a sincronização do Google Agenda ligada, vira um evento de dia inteiro na agenda.
- **Atividades (CRUD)**: podem ser de uma música, de um show ou não relacionadas, e podem ter um membro responsável (dá para filtrar o kanban por membro). Uma atividade ligada a um estágio de música marca o estágio como feito quando vai para *Concluído* (e o contrário também).
- **Login com Google**: é a primeira tela do app. Depois do login, o app acha (ou cria) a pasta `ComposePlanner` no Drive e o arquivo `plazaplanner-dados.json` dentro dela.
- **Dados no Drive**: músicas, shows e atividades ficam nesse JSON, que é a fonte dos dados. Cada alteração é salva sozinha, e a cada 30 segundos o app busca o que o resto da banda mudou. O navegador guarda só uma cópia (cache).
- **Edições simultâneas**: o app junta as versões item a item (vale a edição mais recente de cada música, show ou atividade, e exclusões são lembradas), então duas pessoas editando ao mesmo tempo não apagam o trabalho uma da outra.
- **Banda**: o botão *Compartilhar com a banda* (tela Drive) dá acesso de edição à pasta para um e-mail. Quem recebe a pasta compartilhada e entra no app passa a usar a mesma pasta e o mesmo arquivo. Se a pessoa tiver mais de uma pasta `ComposePlanner`, o app pergunta qual usar.
- **Google Agenda**: o calendário do app mostra os compromissos da agenda principal da conta logada. Na tela Calendário, a chave *Enviar shows, entregas, gravações e prazos para o meu Google Agenda* cria esses eventos na agenda de quem ligou e os mantém atualizados sempre que os dados mudam (dele ou da banda). Os eventos criados pelo app são marcados e podem ser removidos de uma vez pelo botão *Remover da agenda*. Eles não marcam você como ocupado.
- **Arquivos**: subpastas por música e por show, upload (com arrastar e soltar), download, busca em todo o Drive e cópia de arquivos para a pasta da banda. Também exporta e importa JSON.

### Como a previsão funciona

Os estágios pendentes são distribuídos, na ordem, entre hoje (ou a data de início, se for no futuro) e a data de entrega. Letra e Melodia ocupam o dobro do tempo dos demais. Os pesos ficam em `js/store.js` (`STAGES`).

## Rodar localmente

```bash
npx http-server -p 8080 .
# ou
python3 -m http.server 8080
```

Abra http://localhost:8080. Sem `GOOGLE_CLIENT_ID`, a tela de login oferece um *modo demonstração*, com dados de exemplo salvos só no navegador.

## Publicar no GitHub Pages

O deploy é feito pelo GitHub Actions (`.github/workflows/pages.yml`) a cada push na `main`. Durante o build, o Client ID do Google é lido do secret `GOOGLE_CLIENT_ID` e gravado no `js/config.js` publicado. O arquivo do repositório continua sem o Client ID.

1. Em **Settings → Secrets and variables → Actions → New repository secret**, crie o secret `GOOGLE_CLIENT_ID` com o Client ID (termina em `.apps.googleusercontent.com`).
2. Em **Settings → Pages → Build and deployment**, escolha a fonte **GitHub Actions**.
3. Em **Actions**, rode de novo o workflow "Publicar no GitHub Pages" (ou faça um push). O app fica em `https://victor-r.github.io/composer-planner/`.

Use só o **Client ID**. O *Client secret* não deve ir para o app nem para os secrets: o login roda no navegador e não precisa dele. O Client ID em si fica visível no site publicado (é assim em qualquer app web com login Google); o que protege o login é a lista de origens autorizadas e de usuários de teste.

O GitHub Pages só funciona em repositório privado com plano pago (Pro/Team). No plano grátis, o repositório precisa ser público.

No Client ID do Google, a origem autorizada é só o domínio, sem o caminho: `https://victor-r.github.io`.

### Domínio próprio (para depois)

Quando comprar o domínio `plazaplanner.io`:

1. Em **Settings → Pages → Custom domain**, use `plazaplanner.io` e, depois que o certificado sair, marque **Enforce HTTPS**.
2. No provedor do domínio, crie os registros DNS:

| Tipo | Nome | Valor |
|------|------|-------|
| A | @ | 185.199.108.153 |
| A | @ | 185.199.109.153 |
| A | @ | 185.199.110.153 |
| A | @ | 185.199.111.153 |
| AAAA | @ | 2606:50c0:8000::153 |
| AAAA | @ | 2606:50c0:8001::153 |
| AAAA | @ | 2606:50c0:8002::153 |
| AAAA | @ | 2606:50c0:8003::153 |
| CNAME | www | victor-r.github.io |

3. No Client ID do Google, adicione a origem `https://plazaplanner.io` (e `https://www.plazaplanner.io`, se for usar o www).

O app fica em `https://plazaplanner.io`. Recomendo também verificar o domínio em **GitHub → Settings (da conta) → Pages**, para ninguém mais conseguir usá-lo no GitHub.

## Configurar o login com Google e o Drive

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/), crie um projeto e ative a **Google Drive API** e a **Google Calendar API**.
2. Em **Google Auth Platform → Branding/Público-alvo**, configure a tela de consentimento como **Externo**, deixe em **Teste** e adicione os e-mails da banda como **usuários de teste**.
3. Em **Google Auth Platform → Clientes**, crie um cliente **Aplicativo da Web** e adicione em **Origens JavaScript autorizadas** as URLs onde o app vai rodar, por exemplo `http://localhost:8080` e a URL publicada.
4. Para o site publicado, cadastre o Client ID no secret `GOOGLE_CLIENT_ID` (veja acima). Para testar localmente, cole em `GOOGLE_CLIENT_ID` no `js/config.js`, sem fazer commit.

O escopo padrão é `drive` (ver e baixar arquivos que já existem no Drive). Ele é um escopo restrito: em modo de teste funciona para até 100 usuários de teste, mas para abrir ao público o Google exige verificação. Se só precisar dos arquivos criados pelo próprio app, troque para `drive.file` em `js/config.js`.

## Estrutura

```
index.html
css/style.css
js/config.js   # Client ID do Google e nomes da pasta/arquivo no Drive
js/store.js    # dados, persistência e regras (progresso, previsão, ligação atividade ↔ estágio)
js/drive.js    # login Google (Google Identity Services) e API do Drive v3
js/gcal.js     # leitura e envio de eventos do Google Agenda
js/sync.js     # sincronização do JSON da banda no Drive (salvar, buscar, juntar)
js/app.js      # telas, rotas e formulários
scripts/inject-config.js       # injeta o Client ID no build
.github/workflows/pages.yml    # deploy no GitHub Pages
```

## Próximos passos sugeridos

- Sincronização automática dos dados via Drive (hoje é por botão) ou um backend (Firebase/Supabase) para edição simultânea.
- Associar arquivos do Drive diretamente a uma música ou atividade.
- Publicar (GitHub Pages, Netlify ou Vercel) e cadastrar a URL como origem autorizada no Google.
