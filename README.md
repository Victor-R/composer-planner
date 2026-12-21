# PlazaPlanner

Protótipo de um planejador para composição de músicas em grupo. Funciona no celular e no computador, sem build e sem servidor próprio: é só HTML, CSS e JavaScript.

## O que tem

- **Painel**: resumo das músicas, próximos shows, atividades abertas e atrasadas, e o que vem nas próximas 3 semanas.
- **Calendário**: datas de shows, entregas de músicas, prazos de gravação (voz, bateria, guitarra, baixo) e prazos de atividades.
- **Kanban**: colunas *A fazer*, *Em andamento* e *Concluído*. Arraste os cards no computador ou use as setas no celular. Filtro por música ou show.
- **Músicas (CRUD)**: estágios Letra, Melodia, Estrutura, Gravação de voz, Bateria, Guitarra, Baixo e Publicação. Cada música mostra a porcentagem concluída e a previsão de data para cada estágio pendente, calculada a partir da data de entrega.
- **Shows (CRUD)**: nome, data, horário, local e atividades livres ligadas ao show.
- **Atividades (CRUD)**: podem ser de uma música, de um show ou não relacionadas. Uma atividade ligada a um estágio de música marca o estágio como feito quando vai para *Concluído* (e o contrário também).
- **Google Drive**: login com Google, pasta `PlazaPlanner` criada no seu Drive, subpastas por música e por show, upload (com arrastar e soltar), download, busca em todo o Drive e cópia de arquivos para a pasta do app.
- **Dados**: salvos no navegador (localStorage). Com login, dá para salvar e carregar um `plazaplanner-dados.json` na pasta do Drive, para a banda usar a mesma base. Também exporta e importa JSON.

### Como a previsão funciona

Os estágios pendentes são distribuídos, na ordem, entre hoje (ou a data de início, se for no futuro) e a data de entrega. Letra e Melodia ocupam o dobro do tempo dos demais. Os pesos ficam em `js/store.js` (`STAGES`).

## Rodar localmente

```bash
npx http-server -p 8080 .
# ou
python3 -m http.server 8080
```

Abra http://localhost:8080. O app já vem com dados de exemplo (dá para apagar em Drive → Dados do planejador).

## Publicar no GitHub Pages

1. No repositório, abra **Settings → Pages**.
2. Em **Build and deployment**, escolha **Deploy from a branch**, branch `main`, pasta `/ (root)` e salve.
3. Em **Custom domain**, use `plazaplanner.io` (o arquivo `CNAME` do repositório já tem esse domínio) e, depois que o certificado sair, marque **Enforce HTTPS**.
4. No provedor do domínio, crie os registros DNS:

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

O app fica em `https://plazaplanner.io`. Recomendo também verificar o domínio em **GitHub → Settings (da conta) → Pages**, para ninguém mais conseguir usá-lo no GitHub.

O GitHub Pages só funciona em repositório privado com plano pago (Pro/Team). No plano grátis, o repositório precisa ser público. O arquivo `.nojekyll` evita que o GitHub processe o site com Jekyll.

No Client ID do Google, a origem autorizada é `https://plazaplanner.io` (e `https://www.plazaplanner.io`, se for usar o www).

## Configurar o login com Google e o Drive

1. Acesse o [Google Cloud Console](https://console.cloud.google.com/), crie um projeto e ative a **Google Drive API**.
2. Em **Google Auth Platform → Branding/Público-alvo**, configure a tela de consentimento como **Externo**, deixe em **Teste** e adicione os e-mails da banda como **usuários de teste**.
3. Em **Google Auth Platform → Clientes**, crie um cliente **Aplicativo da Web** e adicione em **Origens JavaScript autorizadas** as URLs onde o app vai rodar, por exemplo `http://localhost:8080` e a URL publicada.
4. Copie o Client ID para `GOOGLE_CLIENT_ID` em `js/config.js`.

O escopo padrão é `drive` (ver e baixar arquivos que já existem no Drive). Ele é um escopo restrito: em modo de teste funciona para até 100 usuários de teste, mas para abrir ao público o Google exige verificação. Se só precisar dos arquivos criados pelo próprio app, troque para `drive.file` em `js/config.js`.

## Estrutura

```
index.html
css/style.css
js/config.js   # Client ID do Google e nomes da pasta/arquivo no Drive
js/store.js    # dados, persistência e regras (progresso, previsão, ligação atividade ↔ estágio)
js/drive.js    # login Google (Google Identity Services) e API do Drive v3
js/app.js      # telas, rotas e formulários
```

## Próximos passos sugeridos

- Sincronização automática dos dados via Drive (hoje é por botão) ou um backend (Firebase/Supabase) para edição simultânea.
- Associar arquivos do Drive diretamente a uma música ou atividade.
- Publicar (GitHub Pages, Netlify ou Vercel) e cadastrar a URL como origem autorizada no Google.
