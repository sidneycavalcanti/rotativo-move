# Painel Rotativo

Tela de NOC para TVs e monitores. A tela é dividida em até 4 áreas, e cada área reveza sozinha entre links cadastrados (Zabbix, Grafana, GLPI...). Cada link tem o seu próprio tempo de exibição.

- **Sem dependências:** o servidor usa só o módulo `http` do Node, e o front-end é um único `public/index.html`.
- **Privado por navegador:** links, configuração (`localStorage`) e imagens/vídeos (IndexedDB) ficam só no navegador de quem cadastrou. O servidor só entrega a página e não guarda nada: outra pessoa, ou outro navegador, abre o painel vazio. Uma instância pública pode ser usada por várias pessoas sem que uma veja os dados da outra.
- **Sincronizar TVs (opcional):** várias TVs numa mesma sala recebem cada alteração na hora, com as imagens e vídeos. Há um link de admin, que edita, e um de exibição, que só mostra. Tudo é cifrado no navegador antes de sair: nem quem administra o servidor lê sem o link (zero-knowledge). Veja [Sincronizar TVs](#sincronizar-tvs-salas).
- **Levar para a TV:** use **Importar / Exportar** (arquivo YAML ou JSON). Imagens e vídeos não vão no arquivo: envie de novo no navegador da TV.
- **Retomada automática:** se a última tela foi a de exibição, ao reabrir naquele navegador os links já estão rodando.
- **Limpar os dados do navegador** (ou janela anônima) apaga a configuração: guarde um backup pelo **Importar / Exportar**.

## Subir em outro local

Precisa só de Docker com o plugin `compose`.

```sh
git clone https://github.com/sidneycavalcanti/rotativo-move.git
cd rotativo-move
cp .env.example .env        # opcional: troque PORTA se a 8080 estiver ocupada
docker compose up -d --build
```

Abra `http://IP_DO_SERVIDOR:8080`, ou a porta definida no `.env`.

**Usando a imagem pronta (sem compilar no servidor):** a cada push na `main`, o GitHub Actions roda o teste e publica `ghcr.io/sidneycavalcanti/rotativo-move:latest` para amd64 e arm64, o que inclui o Raspberry Pi.

```sh
docker compose pull && docker compose up -d
```

Se o `pull` pedir login (`unauthorized`), o pacote ainda está privado. Para torná-lo público, vá em GitHub → seu perfil → Packages → `rotativo-move` → Package settings → Change visibility → Public. Outra opção é fazer `docker login ghcr.io` com um token que tenha `read:packages`.

**Sem docker compose:**

```sh
docker build -t painel-rotativo .
docker run -d --name painel-rotativo --restart unless-stopped -p 8080:3000 painel-rotativo
```

## Operação

| Tarefa | Comando |
|---|---|
| Atualizar | `git pull && docker compose up -d --build` |
| Ver logs | `docker compose logs -f` |
| Saúde | `curl http://localhost:8080/health` responde `{"ok":true}` (o container também tem `HEALTHCHECK`) |
| Backup | botão **Importar / Exportar** → Baixar arquivo, em cada navegador |
| Restaurar | **Importar / Exportar** → Abrir arquivo → Aplicar |
| Testar o servidor | `node test.js` (Node 18 ou mais) |

**Atrás de proxy (nginx, Traefik, NPM):** funciona também num subcaminho, como `location /painel/ { proxy_pass http://painel:3000/; }`, porque a página usa caminhos relativos.

**udocker / podman rootless:** não precisa de volume nem de permissão de gravação. Exemplo com udocker:

```sh
udocker pull ghcr.io/sidneycavalcanti/rotativo-move:latest
udocker create --name=rotativo ghcr.io/sidneycavalcanti/rotativo-move:latest
nohup udocker run -e PORT=8080 rotativo > rotativo.log 2>&1 &
```

O udocker não mapeia portas: o servidor escuta direto na porta do `PORT`.

## Uso

Manual para quem usa (passo a passo, login nos dashboards, problemas comuns): `/manual.html`, também no botão **Manual** do topo.

1. **Configuração:**
   - escolha o layout: 1 área, 2 lado a lado, 1 grande + 2 empilhadas, ou 2×2;
   - em cada área, adicione links com nome (opcional), URL e tempo na tela (mínimo 5 s; aceita `30s`, `5m`, `1h30m` ou `1:30`), e reordene com ↑ ↓;
   - os links já salvos aparecem mascarados (●●●●), como senha, porque podem ter token. O 👁 ao lado mostra aquele link até a página recarregar. Um item novo fica visível enquanto você digita;
   - **Salvar** grava neste navegador;
   - **Iniciar exibição** grava e abre o modo kiosk.
2. **Exibição:** mova o mouse para ver, em cada área, o nome, a URL (escondida; 👁 mostra) e o progresso até a troca, além dos botões de tela cheia (tecla **F**) e de configuração (tecla **Esc**). Com o mouse parado, tudo some e o cursor também.

## Enquadramento (dashboards inteiros em 2, 3 ou 4 áreas)

Numa área pequena, um dashboard responsivo se reorganiza, aperta e corta. Para evitar isso, o painel desenha cada página numa **tela virtual do tamanho de uma TV inteira** e reduz para caber na área. É como ter 4 TVs em tela cheia lado a lado.

| Opção (tela de configuração → Enquadramento) | Efeito |
|---|---|
| **Tela da TV** (padrão) | a tela virtual tem o tamanho da própria TV ou janela. Numa grade 2×2, cada dashboard aparece exatamente como em tela cheia, em 50% |
| **HD / Full HD / QHD / 4K** | força 1280×720, 1920×1080, 2560×1440 ou 3840×2160. Com 4K o dashboard mostra mais conteúdo, com letra menor. Use Full HD para os dashboards ficarem iguais em TVs diferentes |
| **Conter** | mantém a proporção, sem cortar. Pode sobrar uma faixa preta (ex.: área alta do layout de 3) |
| **Esticar** | preenche a área toda, com uma pequena distorção quando a proporção é diferente |

## Zoom e digitação (login) dentro das áreas

- **Zoom fixo por item:** o campo **Zoom** de cada item (25% a 400%) aumenta ou diminui só aquela página, imagem ou vídeo, e fica salvo, então a TV já abre assim. Na página, 125% equivale ao Ctrl + do navegador, só que apenas naquela área.
- **Zoom na hora:** clique dentro da área e use **Ctrl +**, **Ctrl −** ou **Ctrl 0**. É o zoom do próprio navegador e não fica salvo.
- **Digitar, por exemplo para fazer login:** clique dentro da área e digite normalmente.
  - Enquanto o foco estiver nela, a área **pausa a rotação**, mostra a faixa "Em uso: rotação pausada" e ganha borda âmbar, para a página não trocar no meio do login. As outras áreas continuam girando.
  - Clique no selo amarelo "⏸ Em uso" (ou fora da área) para retomar a rotação. Depois de 5 min parada, ela retoma sozinha.

## Imagens e vídeos

Clique em **Mídia** no topo, ou no botão ao lado do link de um item, e arraste os arquivos, ou use **Escolher arquivos**. Os arquivos não saem da máquina: ficam guardados no navegador.

- **Formatos:** PNG, JPG, GIF, WEBP, SVG e AVIF; vídeos MP4, WEBM, OGV e MOV (o MOV depende do codec).
- **Armazenamento:** IndexedDB do navegador. O limite é o espaço livre do disco que o navegador libera (normalmente vários GB); o painel pede ao navegador para não apagar esses arquivos sozinho.
- **Ao escolher um vídeo**, o "Tempo na tela" vira a duração dele. Vídeos tocam sem som, em loop e do começo a cada vez.
- **Links diretos:** um link para uma imagem ou vídeo (`https://…/banner.png`) também funciona.
- **Apagar:** o ícone de lixeira, com dois cliques, apaga do navegador. Mídia em uso por algum item aparece marcada como "em uso".

## Importar e exportar (YAML ou JSON)

Em **Importar / Exportar**, escolha **YAML** ou **JSON**:
- **Baixar arquivo** gera um backup `painel-rotativo-AAAA-MM-DD.yml`.
- **Abrir arquivo…** carrega um `.yml` ou `.json`.
- **Aplicar e salvar** grava a configuração.

O YAML pode ser editado à mão, inclusive com comentários `#`:

```yaml
layout: 4
tela:
  resolucao: 1920x1080   # auto, 1280x720, 1920x1080, 2560x1440, 3840x2160
  ajuste: conter         # conter | esticar
quadrants:
  - links:
      - title: Grafana NOC
        url: http://grafana.local:3000/d/abc?kiosk
        duration: 60
      - title: Aviso da recepção
        url: midia/1795465579643-aviso.png   # arquivo enviado pela tela Mídia
        duration: 20
  - links: []
```

A configuração não carrega os arquivos de mídia. No outro navegador, envie as imagens e vídeos de novo e escolha-os nos itens.

## YouTube

O link pode ser colado como aparece no navegador. O painel converte sozinho para o player de embed, porque a página `watch` do YouTube bloqueia iframe.

| Link colado | Vira |
|---|---|
| `youtube.com/watch?v=ID`, `youtu.be/ID`, `/shorts/ID`, `/live/ID` | vídeo em loop |
| `youtube.com/playlist?list=PL…` ou `watch?v=ID&list=PL…` | playlist |
| `youtube.com/channel/UC…/live` | a transmissão ao vivo do canal |
| `&t=90s` | começa no segundo 90 |

- **Sem som:** o vídeo toca automático e mudo, porque os navegadores bloqueiam autoplay com som. Numa TV dedicada, rode o Chrome com `--autoplay-policy=no-user-gesture-required` para liberar o som; depois é só ajustar no player.
- **Mix e Rádio (`list=RD…`):** o embed não aceita essas listas. O painel toca só o vídeo, em loop.
- **"Este vídeo não está disponível":** o dono do canal desativou a reprodução fora do YouTube, o que é comum em clipes de gravadora. Não tem como contornar; use outro vídeo.
- **Tempo:** coloque no campo **Tempo na tela** a duração do vídeo (ex.: `3:45`) para trocar no fim, ou um tempo menor para mostrar só um trecho.

## Sites com login

O painel não guarda senhas. O navegador também não deixa uma página preencher o login de outro site dentro de um iframe, por segurança. O caminho é dar à TV um acesso próprio, só de leitura, em cada sistema:

| Sistema | Como fazer a TV entrar sozinha |
|---|---|
| Grafana | **Acesso anônimo** só leitura (`GF_AUTH_ANONYMOUS_ENABLED=true`, `GF_AUTH_ANONYMOUS_ORG_ROLE=Viewer`) + `GF_SECURITY_ALLOW_EMBEDDING=true`, ou **dashboard público** (Share → Public dashboard), que já gera um link sem login. Use `?kiosk` no fim do link |
| Zabbix | Usuário **guest** habilitado num grupo só leitura (Usuários → Grupos → "Guests": ativar, dar permissão de leitura aos hosts). Depois libere o iframe (Administração → Geral → Outros → X-Frame-Options) |
| GLPI e outros | Faça login **uma vez** na própria TV, dentro do painel. O cookie fica salvo naquele navegador. Se o site está em outro domínio, o Chrome pode bloquear o cookie no iframe: libere "cookies de terceiros" para esse site nas configurações da TV |

Sistemas na mesma rede e com HTTPS próprio costumam manter o login feito uma vez na TV. Sistemas com cookie `SameSite=Lax`, como o padrão do Grafana, não mantêm login dentro de iframe; para eles use o acesso anônimo ou o link público.

## API

| Rota | O que faz |
|---|---|
| `GET /api/info` | `{"cafe": "...", "pix": "..."}`: botão "Me pague um café" (vem do `.env`) |
| `GET /health` | `{"ok": true}` |
| `GET /tv` | a mesma página; o link da TV é `/tv#<sala>` |
| `GET /api/sala/<id>` | SSE: entrega o blob cifrado atual da sala e cada alteração |
| `PUT /api/sala/<id>` | grava o blob cifrado (até 1 MB; exige `X-Admin`) e repassa para quem está ouvindo |
| `GET /api/midia/<id>` | lista das mídias da sala (ids opacos e tamanhos) e limites |
| `PUT` / `GET` / `DELETE /api/midia/<id>/<arquivo>` | mídia cifrada (binário); gravar e apagar exigem `X-Admin` |

Não há API de configuração em texto claro nem de mídia. As rotas de sala só aceitam blobs cifrados (`<iv>.<dados>` em base64url) e guardam tudo em memória.

## Sincronizar TVs (salas)

Uma sala leva a configuração e as imagens e vídeos usados para várias TVs ao mesmo tempo. Cada **Salvar** do administrador chega às telas em menos de 1 segundo.

**Como usar**

1. No seu navegador, clique em **Sincronizar → Criar sala com a configuração atual**.
2. A janela mostra dois links. Os dois ficam mascarados, com 👁 para ver e um botão **Copiar**:
   - **Link de admin** (`https://seu-painel/#…`): edita a configuração e envia mídias. Guarde só para quem administra.
   - **Link de exibição** (`https://seu-painel/tv#…`): para as TVs.
3. Abra o link de exibição no navegador de cada TV. Ela entra na sala e já começa a exibição.

**Diferença entre os dois links**

| | Admin | Exibição (TV) |
|---|---|---|
| Ver o painel | ✔ | ✔ |
| Abrir a configuração | ✔ | ✖ (o ⚙/Esc só abre a janela da sala, para sair) |
| Ver os endereços (👁) e abrir em nova aba (↗) | ✔ | ✖ |
| Alterar a sala ou enviar mídias | ✔ | ✖ (o servidor recusa: 403) |
| Ao sair da sala | a configuração fica no navegador | a configuração e as mídias da sala são apagadas da TV |

Quando o link é aberto, ele sai da barra de endereço e fica guardado só naquele navegador, para não ficar à vista nem no histórico.

**Mídias na sala**

- Imagens e vídeos usados nos itens vão junto ao **Salvar**: o arquivo é cifrado no navegador e sobe antes da configuração. As TVs baixam, decifram e guardam no próprio navegador (IndexedDB).
- **Limites** (padrão, ajustáveis no `.env`): até **10 MB por arquivo** (`MIDIA_MB`), **100 MB por sala** (`SALA_MB`) e **400 MB no servidor todo** (`TOTAL_MB`). A janela **Sincronizar** mostra quanto a sala já usa.
- Arquivo maior que o limite não vai para a sala e aparece um aviso. Para vídeos grandes, use um link (YouTube ou um `.mp4` hospedado).
- As mídias ficam na **memória** do container, por isso o `docker-compose.yml` reserva `mem_limit: 512m`. Se aumentar `TOTAL_MB`, aumente o `mem_limit` também.
- Mídia que ninguém usa mais é apagada da sala no próximo **Salvar**.

**Privacidade: nem o dono do servidor lê (zero-knowledge)**

- A sala é `<id>.<chave>[.<admin>]`, sempre depois do `#` do link, e o navegador nunca envia essa parte ao servidor.
  - **id**: 16 bytes aleatórios, o endereço da sala no servidor.
  - **chave**: AES-256 aleatória. Cifra a configuração e as mídias (AES-GCM, Web Crypto) e nunca sai do navegador.
  - **admin**: 32 bytes aleatórios, só no link de admin. Vai no cabeçalho `X-Admin` ao gravar. O servidor guarda apenas o hash e recusa gravação sem ele. Conhecer esse segredo não abre nada, porque ler exige a chave.
- O servidor guarda só dados cifrados, em memória. Ele recusa texto claro. Nem o nome dos arquivos chega lá: o id de cada mídia é um hash da chave da sala com o nome.
- **Quem administra o servidor não consegue ver links, imagens nem vídeos sem o link da sala.** Por isso não existe mais PIN: com 6 dígitos, o próprio servidor poderia testar todas as combinações.
- Reiniciar o container apaga as salas. As TVs continuam exibindo o que já têm, e o admin manda tudo de novo no próximo **Salvar**. Salas sem ninguém conectado somem depois de 30 dias.
- **Limites honestos:**
  - O link de exibição precisa decifrar o conteúdo para mostrar. Na TV, a tela não mostra os endereços, mas quem tiver acesso ao navegador da TV (F12) consegue vê-los.
  - Quem tem o link de exibição vê a sala. Quem tem o link de admin edita. Trate os dois como senha.
  - Para dashboards com token, prefira usuário só leitura ou token que expira no próprio sistema.

**Protocolo (para quem for mexer no código):**

```text
Admin (/#id.chave.admin)                Servidor (memória)                     TV (/tv#id.chave)
------------------------                ------------------                     -----------------
idMidia = SHA-256(chave/nome)
cifrarBytes(chave, arquivo) --PUT /api/midia/<id>/<idMidia> + X-Admin--> guarda
cifrar(chave, config) ------PUT /api/sala/<id> + X-Admin---------------> guarda e repassa
                                        <--------GET /api/sala/<id> (SSE)---- abre o link
                                        --------- data: <blob> -------------> decifrar -> aplica
                                        <--------GET /api/midia/<id>/<idMidia> mídia que falta
                                        --------- bytes cifrados -----------> decifrarBytes -> IndexedDB
```

- `public/util.js`: criptografia (`novaSala`, `salaExibicao`, `salaAdmin`, `cifrar`/`decifrar`, `cifrarBytes`/`decifrarBytes`, `idMidia`), testada no Node pelo `test.js`.
- `public/index.html`: bloco "sala de sincronizacao". Contém `enviarSala` (mídias e depois configuração), `ouvirSala` (SSE), `baixarMidias`, o modo exibição (`soVer`) e a janela **Sincronizar**.
- `server.js`: blocos de sala e mídia (`rotaSala`, `rotaMidia`, `ehAdmin`), os limites, o TTL e o *keep-alive* do SSE a cada 25 s.
- Atrás de um proxy reverso, desligue o *buffering* para `/api/sala/` (no nginx, `proxy_buffering off`). O servidor já manda `X-Accel-Buffering: no`.

## Sites que aparecem em branco

Sites que mandam `X-Frame-Options` ou a CSP `frame-ancestors` não abrem dentro de outra página. O painel não consegue contornar isso; a liberação é feita no próprio sistema.

| Sistema | Como liberar |
|---|---|
| Grafana | `GF_SECURITY_ALLOW_EMBEDDING=true`. Para dispensar o login, use um usuário só leitura para a TV ou dashboards públicos |
| Zabbix | Administração → Geral → Outros → "Usar X-Frame-Options": coloque a origem do painel ou desligue |
| GLPI e outros | cabeçalho `X-Frame-Options` / `Content-Security-Policy` no servidor web (nginx/Apache) |

Para conferir um site: `curl -sI http://site | grep -i -E "x-frame|frame-ancestors"`.

## Segurança

O servidor não guarda nada legível de quem usa: cada navegador tem os seus próprios links, imagens e vídeos, e ninguém vê os dados de outra pessoa. Por isso o painel pode ficar aberto na internet sem login. Quem tem acesso ao computador/TV vê o que está cadastrado nele. Numa sala de sincronização, o link de exibição dá acesso para ver a sala e o de admin para editar: trate os dois como senha.

## Exibição: tamanho das áreas, login e atualizar

- **Tamanho das áreas:** com o mouse em movimento aparecem as divisórias entre as áreas; arraste para aumentar ou diminuir (fica salvo). Duplo clique volta ao padrão.
- **Barra e progresso:** só aparecem com o mouse em movimento; a troca acontece sozinha no tempo definido, sem aviso na tela.
- **Navegar / fazer login num painel:** clique na área (com o mouse parado há um tempo, o 1º clique seleciona a área e o seguinte já cai no campo) e use normalmente. A rotação daquela área pausa enquanto você usa; o selo amarelo "⏸ Em uso" volta à rotação (sozinha após 5 min).
- **Endereço escondido:** a barra mostra `••••••••` no lugar do link, porque a TV fica à vista de todos e o link pode ter token ou senha. O 👁 mostra o link e esconde de novo, só naquela área e só até trocar a tela.
- **Som:** vídeos enviados e do YouTube começam sem som, porque o navegador só deixa tocar sozinho no mudo. O botão 🔇/🔊 aparece na barra quando o item tem áudio. Ao ligar, aquela área continua com som nos próximos vídeos até alguém desligar. O vídeo enviado não recomeça; o YouTube recarrega com som. Páginas comuns, como dashboards, não têm esse botão.
- **Botões de cada área** (na barra de baixo): ↻ atualiza a área; ↗ abre o link numa aba nova. Use a aba nova para fazer login quando o sistema não deixa entrar dentro do iframe; depois de logado, atualize a área.
- Login dentro do iframe depende do sistema: Grafana precisa de `allow_embedding = true` (e `cookie_samesite = none` + HTTPS se o painel estiver em outro domínio); Zabbix precisa liberar o X-Frame-Options em *Administração → Geral → Outros*.

## Me pague um café

`CAFE_URL` (Buy Me a Coffee, Ko-fi...) e `PIX_CHAVE` no `.env`. Com Pix, o botão abre uma janela com as duas formas e o botão de copiar a chave.

## Dashboards da rede local pelo domínio https

Aberto por um endereço **https** (ex.: Cloudflare Tunnel), o navegador bloqueia dentro dele links **http** e IPs da rede local (Grafana em `http://172.25…`). A área mostra o aviso. Para liberar, no navegador da TV ou do PC, uma vez por site:

**Chrome/Edge:** cadeado ao lado do endereço → Configurações do site → **Conteúdo não seguro: Permitir** e **Acesso à rede local: Permitir** → recarregue.

O navegador precisa estar na mesma rede dos dashboards. Pelo endereço http da rede (`http://IP:porta`) nada disso é necessário, mas a configuração fica guardada por endereço: o que foi cadastrado no domínio não aparece pelo IP (use Importar / Exportar).
