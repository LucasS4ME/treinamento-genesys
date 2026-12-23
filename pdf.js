// Junta os módulos (PDFs sem numeração) e escreve capa, índice, números e rodapé.
import "./vendor/pdf-lib.min.js";
import "./vendor/fontkit.umd.min.js";
const { PDFDocument, PDFName, PDFString, rgb } = window.PDFLib;

const MM = 72 / 25.4, W = 595.28, H = 841.89;
const cor = h => rgb(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255));
const MARINHO = cor("#0b345b"), CLARO = cor("#218bc5"), APOIO = cor("#41566d"), TEXTO = cor("#0b1f33"), LINHA = cor("#dbe3ee"), BRANCO = cor("#ffffff"), GELO = cor("#b9cde4");

function quebrar(texto, fonte, tam, larg) {
  const linhas = [];
  let atual = "";
  for (let pal of texto.split(/\s+/)) {
    const teste = atual ? atual + " " + pal : pal;
    if (atual && fonte.widthOfTextAtSize(teste, tam) > larg) { linhas.push(atual); atual = ""; }
    // palavra maior que a linha: corta
    while (fonte.widthOfTextAtSize(pal, tam) > larg) {
      let n = pal.length;
      while (n > 1 && fonte.widthOfTextAtSize(pal.slice(0, n), tam) > larg) n--;
      linhas.push(pal.slice(0, n)); pal = pal.slice(n);
    }
    atual = atual ? atual + " " + pal : pal;
  }
  return [...linhas, atual];
}

// Índice e "O que já sei fazer": divide em colunas/páginas antes de desenhar, para saber quantas páginas ocupam
function dividir(mods, altura, alturaModulo, alturaLicao) {
  const partes = [[]];
  let y = 0;
  for (const m of mods) {
    const h = alturaModulo + m.licoes.length * alturaLicao;
    if (y && y + h > altura) { partes.push([]); y = 0; }
    partes.at(-1).push(m); y += h;
  }
  return partes;
}

export async function montarPdf({ titulo, empresa, temas, fixos, fontes, arquivo }) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(window.fontkit);
  const [forte, normal, semi] = await Promise.all(["Montserrat-Bold", "Inter-Regular", "Inter-SemiBold"].map(async n => doc.embedFont(await arquivo(fontes[n]), { subset: false })));
  // troca o que a fonte não tem (emoji, por exemplo) para não falhar no meio
  const tem = new Set(normal.getCharacterSet());
  const limpar = t => [...t].filter(c => tem.has(c.codePointAt(0))).join("").trim();
  titulo = limpar(titulo) || "Manual de treinamento"; empresa = limpar(empresa);

  const varios = temas.length > 1;
  const mods = temas.flatMap(t => t.modulos.map(m => ({ ...m, tema: t.nome })));
  mods.forEach((m, i) => m.n = i + 1);
  // baixa tudo em paralelo; o navegador limita sozinho
  const pecas = [fixos.capa, fixos.como, ...mods, ...temas.map(t => t.glossario), fixos.contracapa];
  await Promise.all(pecas.map(p => arquivo(p.arquivo)));
  const juntar = async peca => {
    const src = await PDFDocument.load(await arquivo(peca.arquivo));
    return (await doc.copyPages(src, src.getPageIndices())).map(p => doc.addPage(p));
  };

  /* capa */
  const [capa] = await juntar(fixos.capa);
  const tam = titulo.length > 34 ? 32 : 43;
  let y = H - 186 * MM - tam * .95;
  for (const l of quebrar(titulo, forte, tam, W - 40 * MM)) { capa.drawText(l, { x: 20 * MM, y, size: tam, font: forte, color: BRANCO }); y -= tam * 1.08; }
  capa.drawText("Genesys Cloud, passo a passo", { x: 20 * MM, y: y + tam * 1.08 - tam * .3 - 5 * MM - 14, size: 16, font: normal, color: GELO });
  if (empresa) capa.drawText(empresa, { x: W - 20 * MM - normal.widthOfTextAtSize(empresa, 10), y: 18 * MM + 3, size: 10, font: normal, color: GELO });

  /* índice: reserva as páginas agora e escreve no fim */
  const partes = dividir(mods, 222 * MM, 26, 15.5);
  const indice = partes.map(() => doc.addPage([W, H]));
  const como = await juntar(fixos.como);
  const numerar = [...indice, ...como];

  /* módulos */
  for (const m of mods) {
    m.pag = doc.getPageCount();                 // posição (0 = capa)
    const [abre, ...resto] = m.folhas = await juntar(m);
    abre.drawText(String(m.n), { x: 20 * MM, y: H - 20 * MM - 55, size: 64, font: forte, color: BRANCO });
    if (varios) {
      const t = m.tema, w = semi.widthOfTextAtSize(t, 11);
      abre.drawText(t, { x: W - 20 * MM - w, y: H - 27 * MM, size: 11, font: semi, color: GELO });
    }
    numerar.push(...resto);
  }

  /* consulta */
  const consulta = doc.getPageCount();
  for (const t of temas) numerar.push(...await juntar(t.glossario));
  const colunas = dividir(mods, 215 * MM, 28, 15.5);
  for (let c = 0; c < colunas.length; c += 2) {
    const p = doc.addPage([W, H]); numerar.push(p);
    p.drawText("O que já sei fazer", { x: 16 * MM, y: H - 18 * MM - 20, size: 24, font: forte, color: MARINHO });
    p.drawText("Marque cada lição quando conseguir fazer sem olhar o manual.", { x: 16 * MM, y: H - 18 * MM - 46, size: 12, font: normal, color: TEXTO });
    colunas.slice(c, c + 2).forEach((lista, k) => {
      const x = (16 + k * 92) * MM;
      let y = H - 18 * MM - 78;
      for (const m of lista) {
        p.drawText(`${m.n}. ${m.titulo}`, { x, y, size: 11, font: forte, color: MARINHO, maxWidth: 88 * MM }); y -= 17;
        for (const l of m.licoes) {
          let s = 10; while (normal.widthOfTextAtSize(l, s) > 78 * MM) s -= .25;
          p.drawRectangle({ x, y: y - 2, width: 10, height: 10, borderWidth: .8, borderColor: APOIO });
          p.drawText(l, { x: x + 18, y, size: s, font: normal, color: TEXTO }); y -= 15.5;
        }
        y -= 11;
      }
    });
  }
  await juntar(fixos.contracapa);

  /* índice */
  const folhas = doc.getPages();
  const ligar = (p, x, y, w, h, destino) => {
    const ref = doc.context.register(doc.context.obj({ Type: "Annot", Subtype: "Link", Rect: [x, y, x + w, y + h], Border: [0, 0, 0], Dest: [folhas[destino].ref, "Fit"] }));
    p.node.addAnnot(ref);
  };
  const x0 = 16 * MM, x1 = W - 16 * MM;
  const numero = (p, t, y, f, s) => p.drawText(t, { x: x1 - f.widthOfTextAtSize(t, s), y, size: s, font: f, color: APOIO });
  partes.forEach((lista, i) => {
    const p = indice[i];
    p.drawText(i ? "Conteúdo (continuação)" : "Conteúdo", { x: x0, y: H - 18 * MM - 20, size: 24, font: forte, color: MARINHO });
    let y = H - 18 * MM - 50;
    for (const m of lista) {
      p.drawText(String(m.n), { x: x0, y, size: 11.5, font: forte, color: MARINHO });
      p.drawText(m.titulo, { x: x0 + 32, y, size: 11.5, font: forte, color: MARINHO });
      if (varios) p.drawText(m.tema, { x: x0 + 32 + forte.widthOfTextAtSize(m.titulo, 11.5) + 10, y, size: 9, font: normal, color: APOIO });
      numero(p, String(m.pag + 1), y, forte, 11.5);
      ligar(p, x0, y - 4, x1 - x0, 15, m.pag);
      p.drawLine({ start: { x: x0, y: y - 5 }, end: { x: x1, y: y - 5 }, thickness: .7, color: LINHA });
      y -= 18.5;
      m.licoes.forEach((l, j) => {
        const pag = m.pag + m.inicio[j];
        p.drawText(`${m.n}.${j + 1}`, { x: x0, y, size: 10, font: semi, color: CLARO });
        p.drawText(l, { x: x0 + 32, y, size: 10, font: normal, color: TEXTO });
        numero(p, String(pag + 1), y, normal, 10);
        ligar(p, x0, y - 4, x1 - x0, 14, pag);
        y -= 15.5;
      });
      y -= 7.5;
    }
    if (i === partes.length - 1) {
      p.drawText("Para consultar no dia a dia", { x: x0 + 32, y, size: 11.5, font: forte, color: MARINHO });
      numero(p, String(consulta + 1), y, forte, 11.5);
      ligar(p, x0, y - 4, x1 - x0, 15, consulta);
    }
  });

  /* rodapé */
  const pos = new Map(folhas.map((p, i) => [p.ref, i + 1]));
  for (const p of numerar) {
    const n = String(pos.get(p.ref));
    p.drawText(`Solve4ME · ${titulo}`, { x: x0, y: 25, size: 8, font: normal, color: APOIO });
    p.drawText(n, { x: x1 - forte.widthOfTextAtSize(n, 9), y: 25, size: 9, font: forte, color: MARINHO });
  }

  /* favoritos (painel lateral do leitor) */
  const raiz = doc.context.nextRef(), itens = mods.map(() => doc.context.nextRef());
  const texto = t => PDFString.fromText ? PDFString.fromText(t) : window.PDFLib.PDFHexString.fromText(t);
  mods.forEach((m, i) => doc.context.assign(itens[i], doc.context.obj({
    Title: texto(`${m.n}. ${m.titulo}`), Parent: raiz, Dest: [folhas[m.pag].ref, "Fit"],
    ...(i ? { Prev: itens[i - 1] } : {}), ...(i < mods.length - 1 ? { Next: itens[i + 1] } : {}) })));
  doc.context.assign(raiz, doc.context.obj({ Type: "Outlines", First: itens[0], Last: itens.at(-1), Count: itens.length }));
  doc.catalog.set(PDFName.of("Outlines"), raiz);

  doc.setTitle(`${titulo} · Genesys Cloud`); doc.setAuthor("Solve4ME"); doc.setSubject("Treinamento4ME"); doc.setLanguage("pt-BR");
  return doc.save();
}
