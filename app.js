// Página de treinamentos: abre os arquivos com a senha e junta os módulos escolhidos em um PDF.
import { contar, tamanhoTitulo } from "./indice.js";

const $ = s => document.querySelector(s);
const el = (tag, props = {}, ...filhos) => { const n = Object.assign(document.createElement(tag), props); n.append(...filhos); return n; };
const deB64 = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const paraB64 = b => btoa(String.fromCharCode(...new Uint8Array(b)));
let chave, cat;

/* ---------- acesso ---------- */
const importar = bruta => crypto.subtle.importKey("raw", bruta, "AES-GCM", false, ["decrypt"]);
const abrir = (k, b) => crypto.subtle.decrypt({ name: "AES-GCM", iv: b.subarray(0, 12) }, k, b.subarray(12));

async function baixar(caminho) {
  const r = await fetch(caminho, { cache: "no-cache" });
  if (!r.ok) throw new Error("falha ao baixar " + caminho);
  return r;
}
const guardados = new Map();
function arquivo(nome) {
  if (!guardados.has(nome)) {
    const p = baixar("dados/" + nome).then(r => r.arrayBuffer()).then(b => abrir(chave, new Uint8Array(b)));
    p.catch(() => guardados.delete(nome));
    guardados.set(nome, p);
  }
  return guardados.get(nome);
}

async function chaveDaSenha(usuario, senha) {
  const enc = new TextEncoder();
  const { iteracoes, usuarios } = await (await baixar("usuarios.json")).json();
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(usuario.trim().toLowerCase())));
  const id = [...h].map(x => x.toString(16).padStart(2, "0")).join("").slice(0, 20);
  const u = usuarios.find(x => x.id === id);
  if (!u) return null;
  const base = await crypto.subtle.importKey("raw", enc.encode(senha), "PBKDF2", false, ["deriveKey"]);
  const k = await crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: deB64(u.sal), iterations: iteracoes }, base,
    { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
  try { return await abrir(k, deB64(u.chave)); } catch { return null; }
}

async function entrar(bruta) {
  chave = await importar(bruta);
  cat = JSON.parse(new TextDecoder().decode(await arquivo("catalogo")));
  sessionStorage.setItem("acesso", paraB64(bruta));
  mostrarProntos();
  mostrarGuias();
  mostrarModulos();
  sugerir();
  $("#entrada").hidden = true;
  $("#app").hidden = false;
}

$("#form-entrada").addEventListener("submit", async ev => {
  ev.preventDefault();
  const f = ev.target, bt = f.querySelector("button"), erro = $("#erro-entrada");
  bt.disabled = true; erro.textContent = "";
  try {
    const bruta = await chaveDaSenha(f.usuario.value, f.senha.value);
    if (bruta) { await entrar(bruta); f.reset(); } else erro.textContent = "Usuário ou senha incorretos";
  } catch { erro.textContent = "Não foi possível entrar. Confira a internet e tente de novo."; }
  bt.disabled = false;
});
$("#sair").addEventListener("click", () => { sessionStorage.clear(); location.reload(); });

for (const b of document.querySelectorAll("[data-aba]")) b.addEventListener("click", () => {
  for (const o of document.querySelectorAll("[data-aba]")) {
    o.toggleAttribute("aria-current", o === b);
    if (o === b) o.setAttribute("aria-current", "page");
    $("#" + o.dataset.aba).hidden = o !== b;
  }
  scrollTo(0, 0);
});

/* ---------- prontos ---------- */
const paginas = n => n === 1 ? "1 página" : n + " páginas";
function avisar(texto) {
  const a = $("#aviso"); a.textContent = texto; a.hidden = false;
  clearTimeout(avisar.t); avisar.t = setTimeout(() => a.hidden = true, 6000);
}
function salvar(bytes, nome) {
  const url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
  el("a", { href: url, download: nome }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
async function baixarPronto(bt, item) {
  bt.setAttribute("aria-busy", "true");
  try { salvar(await arquivo(item.arquivo), item.nome); } catch { avisar("O PDF não baixou. Tente de novo"); }
  bt.removeAttribute("aria-busy");
}
const semAcento = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function botaoBaixar(texto, item) {
  const b = el("button", { className: "completo" });
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5"/></svg>' + texto;
  b.onclick = () => baixarPronto(b, item);
  return b;
}
function mostrarGuias() {
  $("#lista-guias").replaceChildren(...cat.guias.map(g => el("section", { className: "guia" },
    el("div", {}, el("h2", { textContent: g.titulo }), el("p", { textContent: g.descricao })),
    el("small", { textContent: paginas(g.paginas) }), botaoBaixar("Baixar PDF", g))));
}

function mostrarProntos() {
  const termos = semAcento($("#busca").value).split(/\s+/).filter(Boolean);
  const bate = t => termos.every(x => semAcento(t).includes(x));
  const blocos = cat.temas.flatMap(t => {
    const itens = t.assuntos.filter(a => bate(a.titulo + " " + t.nome));
    if (!itens.length) return [];
    const manual = botaoBaixar("Manual completo", t.manual);
    return el("section", { className: "tema" },
      el("div", {}, el("h2", { textContent: t.nome }), el("p", { textContent: paginas(t.manual.paginas) }), manual),
      el("ul", { className: "assuntos" }, ...itens.map(a => {
        const b = el("button", {}, a.titulo, el("span", { textContent: a.paginas + " p." }));
        b.onclick = () => baixarPronto(b, a);
        return el("li", {}, b);
      })));
  });
  $("#lista-prontos").replaceChildren(...(blocos.length ? blocos : [el("p", { textContent: "Nenhum assunto com essas palavras. Tente uma só, como escala ou fila" })]));
}
$("#busca").addEventListener("input", mostrarProntos);

/* ---------- montar ---------- */
const caixas = () => [...document.querySelectorAll(".modulos input")];
const opcoes = () => { const d = new FormData($("#operacao")); return { licenca: +d.get("licenca"), canais: d.getAll("canal"), publicos: d.getAll("publico") }; };

function mostrarModulos() {
  $("#lista-modulos").replaceChildren(...cat.temas.map(t => {
    const todos = el("input", { type: "checkbox" });
    const lista = el("div", { className: "modulos" }, ...t.modulos.map(m => el("label", {},
      el("input", { type: "checkbox", value: m.id }),
      el("span", {}, el("span", { className: "nome" }, m.titulo, el("small", { textContent: m.paginas + " p." })), el("small", { textContent: m.descricao }), el("small", { className: "extra" })))));
    const g = el("div", { className: "grupo" }, el("label", {}, todos, el("h3", { textContent: t.nome })), lista);
    todos.onchange = () => { lista.querySelectorAll("input").forEach(c => c.checked = todos.checked); atualizar(); };
    lista.onchange = atualizar;
    return g;
  }));
}

function sugerir() {
  const { licenca, canais, publicos } = opcoes();
  const mods = Object.fromEntries(cat.temas.flatMap(t => t.modulos).map(m => [m.id, m]));
  for (const c of caixas()) {
    const m = mods[c.value], cabe = m.licenca <= licenca;
    c.checked = cabe && (!m.canal || canais.includes(m.canal)) && m.publico.some(p => publicos.includes(p));
    c.closest("label").querySelector(".extra").textContent = !cabe ? `Incluído a partir do CX ${m.licenca}. Antes, só como adicional.` : m.consumo ? "Consome unidades de IA." : "";
  }
  // "Acesso" serve para todos: uma versão basta
  const op = caixas().find(c => c.value === "operador/acesso"), ge = caixas().find(c => c.value === "supervisor/acesso");
  ge.checked = publicos.length > 0 && !op.checked;
  atualizar();
}
$("#operacao").addEventListener("change", sugerir);
$("#limpar").addEventListener("click", () => { caixas().forEach(c => c.checked = false); atualizar(); });

const escolhidos = () => {
  const ids = new Set(caixas().filter(c => c.checked).map(c => c.value));
  return cat.temas.map(t => ({ ...t, modulos: t.modulos.filter(m => ids.has(m.id)) })).filter(t => t.modulos.length);
};
function atualizar() {
  for (const g of document.querySelectorAll(".grupo")) {
    const cs = [...g.querySelectorAll(".modulos input")], n = cs.filter(c => c.checked).length, t = g.querySelector("input");
    t.checked = n === cs.length; t.indeterminate = n > 0 && n < cs.length;
  }
  previa();
}

/* capa e índice ao vivo: o manual que vai sair */
function previa(recado) {
  const f = $("#gerar"), titulo = f.titulo.value.trim() || "Manual de treinamento";
  $("#capa-titulo").textContent = titulo;
  $("#capa-titulo").classList.toggle("menor", tamanhoTitulo(titulo) < 43);
  $("#capa-empresa").textContent = f.empresa.value.trim();
  const ts = escolhidos(), ms = ts.flatMap(t => t.modulos), { inicio, total } = contar(ts, cat.fixos);
  $("#indice").replaceChildren(...(ms.length ? ms.map((m, i) => el("li", {}, el("b", { textContent: i + 1 }), el("span", { textContent: m.titulo }), el("small", { textContent: inicio[i] })))
    : [el("li", { className: "vazio", textContent: "Marque um módulo para montar o índice" })]));
  $("#resumo").textContent = recado || (ms.length ? `${ms.length} ${ms.length === 1 ? "módulo" : "módulos"}, ${total} páginas` : "Nenhum módulo marcado");
  $("#gerar button").disabled = !ms.length;
}
$("#gerar").addEventListener("input", () => previa());

$("#gerar").addEventListener("submit", async ev => {
  ev.preventDefault();
  const f = ev.target, bt = f.querySelector("button"), titulo = f.titulo.value.trim() || "Manual de treinamento", empresa = f.empresa.value.trim();
  let recado;
  bt.disabled = true; bt.textContent = "Gerando…";
  try {
    const { montarPdf } = await import("./pdf.js");
    const bytes = await montarPdf({ titulo, empresa, temas: escolhidos(), fixos: cat.fixos, fontes: cat.fontes, arquivo });
    salvar(bytes, `${[titulo, empresa].filter(Boolean).join(" - ").replace(/[\\/:*?"<>|]/g, " ")}.pdf`);
    recado = "PDF gerado. Ele está na pasta de downloads";
  } catch (e) { console.error(e); recado = "O PDF não foi gerado. Confira a internet e tente de novo"; }
  bt.textContent = "Gerar PDF"; previa(recado);
});

/* ---------- início ---------- */
const salvo = sessionStorage.getItem("acesso");
if (salvo) entrar(deB64(salvo)).catch(() => { sessionStorage.clear(); $("#entrada").hidden = false; });
else $("#entrada").hidden = false;
