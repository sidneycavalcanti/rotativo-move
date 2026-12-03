// Painel rotativo: servidor HTTP puro (sem dependencias) que entrega a pagina.
// A configuracao e as imagens/videos ficam no navegador de cada pessoa (localStorage e IndexedDB).
// Unica excecao, opcional: salas de sincronizacao, que guardam em memoria so a configuracao ja cifrada no navegador.
const http = require("http");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const PORT = process.env.PORT || 3000;
const PUBLIC = path.join(__dirname, "public");
const INDEX = path.join(PUBLIC, "index.html");
const VERSAO = Date.now().toString(36);  // muda a cada vez que o container sobe (deploy)
const TIPOS = {".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
               ".json": "application/json; charset=utf-8", ".svg": "image/svg+xml", ".png": "image/png", ".ico": "image/x-icon"};
// "Me pague um cafe": link da pagina de pagamento (Buy Me a Coffee, Ko-fi, LivePix...). So http(s); vazio = sem botao
const CAFE = /^https?:\/\/\S+$/i.test(process.env.CAFE_URL || "") ? process.env.CAFE_URL : "";
const PIX = String(process.env.PIX_CHAVE || "").replace(/[^\w@.+-]/g, "").slice(0, 77);  // chave Pix (telefone, e-mail, CPF ou aleatoria)

function json(res, status, obj) {
  res.writeHead(status, {"Content-Type": TIPOS[".json"], "Cache-Control": "no-store"});
  res.end(JSON.stringify(obj));
}

// ---------- salas de sincronizacao (opcional) ----------
// So em memoria e so blobs cifrados no navegador: o servidor nao tem a chave e nao grava nada em disco.
// Reiniciar o container apaga as salas; os navegadores mantem a configuracao e o admin reenvia na proxima alteracao.
// Escrita so com o segredo de admin (cabecalho X-Admin): o servidor guarda apenas o hash dele, do primeiro envio.
// Conhecer esse segredo nao abre nada: ler exige a chave da sala, que nunca chega aqui.
const salas = new Map();     // id -> {blob, t, dono: sha256(segredo admin), ouvintes: Set<res>, midias: Map<idArquivo, Buffer>}
const ID = /^[\w-]{22}$/, BLOB = /^[\w-]+\.[\w-]+$/;
const MAX_BLOB = 1 << 20, MAX_OUVINTES = 50;                       // configuracao cifrada: ate 1 MB
const SALA_TTL = 30 * 864e5;                                       // sala parada ha 30 dias some
// Midias da sala (imagens e videos cifrados no navegador). Limites ajustaveis no .env; o container precisa de
// memoria para o total (mem_limit no docker-compose.yml). O nome do arquivo tambem nao chega aqui: o id e um hash com a chave.
const MB = 1 << 20, num = (v, padrao) => Number(v) > 0 ? Number(v) : padrao;
const MAX_ARQ = num(process.env.MIDIA_MB, 10) * MB;          // por arquivo
const MAX_SALA = num(process.env.SALA_MB, 100) * MB;         // por sala (configuracao + midias)
const MAX_TOTAL = num(process.env.TOTAL_MB, 400) * MB;       // todas as salas juntas
const tamSala = s => (s.blob ? s.blob.length : 0) + [...s.midias.values()].reduce((n, b) => n + b.length, 0);
const ocupado = () => [...salas.values()].reduce((n, s) => n + tamSala(s), 0);
// admin: o primeiro envio com X-Admin vira o dono da sala (o id tem 128 bits aleatorios, ninguem adivinha antes)
const hash = t => crypto.createHash("sha256").update(t).digest("hex");
function ehAdmin(req, res, s) {
  const t = String(req.headers["x-admin"] || "");
  if (!/^[\w-]{43}$/.test(t)) return json(res, 403, {erro: "so o link de admin altera a sala"}), false;
  if (!s.dono) s.dono = hash(t);
  if (!crypto.timingSafeEqual(Buffer.from(s.dono), Buffer.from(hash(t)))) return json(res, 403, {erro: "so o link de admin altera a sala"}), false;
  return true;
}
const novaSalaMem = id => { const s = {ouvintes: new Set(), midias: new Map(), t: Date.now()}; salas.set(id, s); return s; };

function lerBlob(req, res, f) {
  let n = 0; const partes = [];
  req.on("data", c => { n += c.length; if (n <= MAX_BLOB) partes.push(c); });
  req.on("end", () => {
    const b = Buffer.concat(partes).toString();
    if (n > MAX_BLOB) return json(res, 413, {erro: "configuracao grande demais"});
    if (!BLOB.test(b)) return json(res, 400, {erro: "esperado um blob cifrado"});
    if (ocupado() + b.length > MAX_TOTAL) return json(res, 507, {erro: "servidor sem espaco para salas agora"});
    f(b);
  });
}

// corpo binario (midia cifrada: iv de 12 bytes + dados); para de guardar quando passa do limite
function lerBytes(req, res, max, f) {
  let n = 0; const partes = [];
  req.on("data", c => { n += c.length; if (n <= max) partes.push(c); });
  req.on("end", () => n > max ? json(res, 413, {erro: `arquivo maior que ${max / MB} MB`}) : f(Buffer.concat(partes)));
}

// /api/midia/<sala>            GET: lista {id: tamanho} (o navegador descobre o que falta enviar/baixar)
// /api/midia/<sala>/<arquivo>  PUT: guarda | GET: devolve | DELETE: apaga
function rotaMidia(req, res, id, arq) {
  if (!ID.test(id) || arq !== undefined && !ID.test(arq)) return json(res, 400, {erro: "id invalido"});
  const s = salas.get(id) || (req.method === "PUT" ? novaSalaMem(id) : null);
  if (arq === undefined) {
    if (req.method !== "GET") return json(res, 405, {erro: "metodo nao permitido"});
    return json(res, 200, {lista: s ? Object.fromEntries([...s.midias].map(([k, b]) => [k, b.length])) : {},
                           limites: {arquivo: MAX_ARQ, sala: MAX_SALA}, usado: s ? tamSala(s) : 0});
  }
  if ((req.method === "PUT" || req.method === "DELETE") && !ehAdmin(req, res, s || novaSalaMem(id))) return;
  if (req.method === "PUT") return lerBytes(req, res, MAX_ARQ + 28, b => {  // +28: iv e etiqueta do AES-GCM
    if (b.length < 29) return json(res, 400, {erro: "esperado um arquivo cifrado"});
    const antes = s.midias.has(arq) ? s.midias.get(arq).length : 0;
    if (tamSala(s) - antes + b.length > MAX_SALA) return json(res, 507, {erro: `a sala passou de ${MAX_SALA / MB} MB de mídia`});
    if (ocupado() - antes + b.length > MAX_TOTAL) return json(res, 507, {erro: "servidor sem espaco para midias agora"});
    s.midias.set(arq, b); s.t = Date.now();
    json(res, 200, {ok: true});
  });
  if (req.method === "DELETE") { if (s) s.midias.delete(arq); return json(res, 200, {ok: true}); }
  if (req.method !== "GET") return json(res, 405, {erro: "metodo nao permitido"});
  const b = s && s.midias.get(arq);
  if (!b) return json(res, 404, {erro: "midia nao esta na sala"});
  res.writeHead(200, {"Content-Type": "application/octet-stream", "Content-Length": b.length, "Cache-Control": "no-store"});
  res.end(b);
}

function rotaSala(req, res, id) {
  if (!ID.test(id)) return json(res, 400, {erro: "id invalido"});
  let s = salas.get(id);
  if (req.method === "PUT") {
    if (!s) s = novaSalaMem(id);
    if (!ehAdmin(req, res, s)) return;
  }
  if (req.method === "PUT") return lerBlob(req, res, blob => {
    if (tamSala(s) - (s.blob ? s.blob.length : 0) + blob.length > MAX_SALA) return json(res, 507, {erro: "sala cheia de midias"});
    s.blob = blob; s.t = Date.now();
    for (const o of s.ouvintes) o.write(`data: ${blob}\n\n`);
    json(res, 200, {ok: true});
  });
  if (req.method !== "GET") return json(res, 405, {erro: "metodo nao permitido"});
  if (!s) s = novaSalaMem(id);
  if (s.ouvintes.size >= MAX_OUVINTES) return json(res, 429, {erro: "sala cheia"});
  // SSE: manda o estado atual e depois cada alteracao; ": ok" a cada 25 s mantem proxy/CDN com a conexao aberta
  res.writeHead(200, {"Content-Type": "text/event-stream", "Cache-Control": "no-store", "X-Accel-Buffering": "no"});
  res.write(s.blob ? `data: ${s.blob}\n\n` : ": ok\n\n");
  s.ouvintes.add(res);
  const vivo = setInterval(() => res.write(": ok\n\n"), 25e3);
  req.on("close", () => { clearInterval(vivo); s.ouvintes.delete(res); s.t = Date.now(); });
}

setInterval(() => {  // TTL: limpa salas sem ninguem ha 30 dias
  const agora = Date.now();
  // sem configuracao ha mais de 10 min = sala abandonada (ou so midia enviada e nunca usada)
  for (const [id, s] of salas) if (!s.ouvintes.size && (!s.blob && agora - s.t > 10 * 60e3 || agora - s.t > SALA_TTL)) salas.delete(id);
}, 60e3).unref();

http.createServer((req, res) => {
  let rota;
  try { rota = decodeURIComponent(new URL(req.url, "http://x").pathname); } catch { return json(res, 400, {erro: "url invalida"}); }
  if (rota === "/health") return json(res, 200, {ok: true});
  if (rota === "/api/info" && req.method === "GET") return json(res, 200, {cafe: CAFE, pix: PIX});
  const m = /^\/api\/sala\/([^/]+)$/.exec(rota);
  if (m) return rotaSala(req, res, m[1]);
  const md = /^\/api\/midia\/([^/]+)(?:\/([^/]+))?$/.exec(rota);
  if (md) return rotaMidia(req, res, md[1], md[2]);
  if (req.method !== "GET" && req.method !== "HEAD") return json(res, 405, {erro: "metodo nao permitido"});
  const arq = path.normalize(path.join(PUBLIC, rota === "/" || rota === "/tv" ? "index.html" : rota));  // /tv#<sala>: link da TV
  if (!arq.startsWith(PUBLIC + path.sep)) return json(res, 403, {erro: "proibido"});
  if (arq === INDEX) {  // scripts com ?v=<versao>: proxy/CDN (Cloudflare guarda .js por horas) nunca serve um util.js velho
    res.writeHead(200, {"Content-Type": TIPOS[".html"], "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"});
    return res.end(req.method === "HEAD" ? undefined : fs.readFileSync(INDEX, "utf8").replace(/src="(\w+\.js)"/g, `src="$1?v=${VERSAO}"`));
  }
  fs.stat(arq, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, {erro: "nao encontrado"});
    res.writeHead(200, {"Content-Type": TIPOS[path.extname(arq).toLowerCase()] || "application/octet-stream",
                        "Content-Length": st.size, "Cache-Control": "no-cache", "X-Content-Type-Options": "nosniff"});
    req.method === "HEAD" ? res.end() : fs.createReadStream(arq).pipe(res);
  });
}).listen(PORT, () => console.log(`painel-rotativo na porta ${PORT} (dados ficam no navegador; salas so com blobs cifrados, em memoria)`));
