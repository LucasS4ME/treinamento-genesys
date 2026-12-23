// Contas do índice, usadas pelo PDF e pela capa ao vivo (as duas precisam dar o mesmo número de página).
const MM = 72 / 25.4;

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
export const folhasIndice = mods => dividir(mods, 222 * MM, 26, 15.5);
export const colunasRevisao = mods => dividir(mods, 215 * MM, 28, 15.5);
export const tamanhoTitulo = t => t.length > 34 ? 32 : 43;

export function contar(temas, fixos) {
  const mods = temas.flatMap(t => t.modulos);
  let pag = 1 + folhasIndice(mods).length + fixos.como.paginas + 1;
  const inicio = mods.map(m => { const p = pag; pag += m.paginas; return p; });
  const total = pag - 1 + temas.reduce((s, t) => s + t.glossario.paginas, 0) + Math.ceil(colunasRevisao(mods).length / 2) + 1;
  return { inicio, total };
}
