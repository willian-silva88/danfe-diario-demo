/* Testes da etapa 4 (exportacao da aba aberta em Excel e PDF).
   Excel: o arquivo gerado e reaberto e comparado linha a linha com o conteudo da aba (o mesmo que a tela mostra).
   PDF: numero de linhas, cabecalho, acentos e quebra de pagina numa aba larga e numa curta. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/conversao.js');
const M = require('../src/motor.js');
const V = require('../src/vistas.js');
const X = require('../src/exportacao.js');
const A = require('./apoio.js');
const { XLSX } = A;
const jsPDF = A.carregarJsPDF();

const caso = A.casosInventados();
const REF = C.lerData(caso.data_referencia).dia;
const res = M.calcular({ notas: A.normalizarNotas(caso.notas), requisicoes: A.normalizarRequisicoes(caso.requisicoes), dataReferencia: REF });
const CTX = { ref: REF, filtro: 'todas as classificações', geradoEm: '19/11/2026 14:30' };
const vista = (aba, op) => V.montar(res, Object.assign({ aba }, op || {}));

/* Valor que a planilha deve ter, escrito a partir da regra da instrução 04 (independente do código da exportação). */
function esperadoNoExcel(v, tipo) {
  if (v === null || v === undefined || v === '') return null;
  if (tipo === 'moeda') return v / 100;
  if (tipo === 'data') return v + 25569;
  if (tipo === 'numero' || tipo === 'pct') return v;
  if (tipo === 'codigo') return Number(v);
  if (tipo === 'evidencia') return v ? 'BATE' : 'NÃO BATE';
  return String(v);
}
function reabrir(wb) { return XLSX.read(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellNF: true }); }
function linhasDaAba(wb, nome) { return XLSX.utils.sheet_to_json(wb.Sheets[nome], { header: 1, raw: true, defval: null, blankrows: true }); }
/* O que a aba mostra, linha a linha, no formato da planilha. */
function esperadoDoBloco(b) {
  const linhas = [];
  if (b.agrupado) linhas.push(b.colunas.map((c, i) => (i > 0 && c.grupo === b.colunas[i - 1].grupo ? null : (c.grupo || null))));
  linhas.push(b.colunas.map(c => c.titulo));
  if (!b.linhas.length) { linhas.push([b.vazio].concat(b.colunas.slice(1).map(() => null))); return linhas; }
  b.linhas.forEach(l => {
    if (!b.agrupado) { linhas.push(b.colunas.map(c => esperadoNoExcel(c.valor(l), c.tipo))); return; }
    l.sub.forEach((s, j) => linhas.push(b.colunas.map(c => (c.nivel === 'nota' && j > 0 ? null : esperadoNoExcel(c.valor(l, s), c.tipo)))));
  });
  return linhas;
}

test('nome dos arquivos: nota-diaria_<aba>_<data de referência>', () => {
  assert.equal(X.nomeArquivo(vista('controle'), REF, 'xlsx'), 'nota-diaria_controle-nf-x-req_2026-11-16.xlsx');
  assert.equal(X.nomeArquivo(vista('reqs'), REF, 'pdf'), 'nota-diaria_requisicoes-sem-nota_2026-11-16.pdf');
  assert.equal(X.nomeArquivo(vista('criticos'), REF, 'pdf'), 'nota-diaria_sem-vencimento-criticos_2026-11-16.pdf');
});

test('Excel: cada aba da tela, reaberta, tem as mesmas colunas e linhas, na mesma ordem', async (t) => {
  for (const a of V.ABAS) {
    await t.test(a.nome, () => {
      const v = vista(a.id, { filial: 10 });
      const wb = reabrir(X.planilhas(v, CTX, XLSX));
      const esperadas = ['Informações'].concat(v.grupos.length ? ['Indicadores'] : [], v.blocos.map(b => b.titulo.slice(0, 31)), v.barras ? [v.barras.titulo] : []);
      assert.deepEqual(wb.SheetNames, esperadas, 'uma planilha por bloco');
      v.blocos.forEach(b => assert.deepEqual(linhasDaAba(wb, b.titulo.slice(0, 31)), esperadoDoBloco(b), b.titulo));
    });
  }
});

test('Excel: dinheiro como número com formato de moeda, data como data, códigos como número, ausente vazio', () => {
  const wb = reabrir(X.planilhas(vista('controle'), CTX, XLSX));
  const ws = wb.Sheets['Notas fiscais × requisições'];
  const cab = linhasDaAba(wb, 'Notas fiscais × requisições')[0];
  const cel = (titulo, linha) => ws[XLSX.utils.encode_cell({ r: linha, c: cab.indexOf(titulo) })];
  const l1002 = 2; /* 1001 está na linha 1 (depois do cabeçalho), 1002 na 2 */
  assert.equal(cel('Valor NF', l1002).v, 250); assert.equal(cel('Valor NF', l1002).z, '"R$" #,##0.00'); assert.equal(cel('Valor NF', l1002).t, 'n');
  assert.equal(cel('Diferença', l1002).v, 10);
  assert.equal(cel('Emissão NF', l1002).v, C.diaDe(2026, 11, 1) + 25569); assert.equal(cel('Emissão NF', l1002).z, 'dd/mm/yyyy');
  assert.equal(cel('ID Documento', l1002).v, 1002); assert.equal(cel('ID Documento', l1002).t, 'n');
  assert.equal(cel('Nº Nota', l1002).v, 456); assert.equal(cel('Nº Nota', l1002).t, 'n');
  assert.equal(cel('Observação', l1002).v, 'NF 000456 material<br>limpeza');
  assert.equal(cel('Diferença', 7), undefined, 'sem requisição: célula vazia, nunca zero (nota 1007)');
  assert.equal(cel('Valor NF', 5).v, 0, 'valor zero continua zero (nota 1005)');
  const info = linhasDaAba(wb, 'Informações');
  assert.deepEqual(info.slice(1).map(l => l[0]), ['Aba', 'Data de referência', 'Filtro de classificação', 'Gerado em']);
  assert.equal(info[2][1], REF + 25569); assert.equal(info[3][1], 'todas as classificações');
});

test('Excel: aba Revisar mescla os dados da nota nas linhas das requisições (igual à tela)', () => {
  const v = vista('revisar');
  const wb = reabrir(X.planilhas(v, CTX, XLSX));
  const ws = wb.Sheets['Notas para revisar'];
  const linha1008 = 2 + 3; /* 2 linhas de cabeçalho; 1008 é a 4ª nota */
  const notas = v.blocos[0].colunas.filter(c => c.nivel === 'nota').length;
  const mesclas1008 = (ws['!merges'] || []).filter(m => m.s.r === linha1008 && m.e.r === linha1008 + 1);
  assert.equal(mesclas1008.length, notas, 'cada coluna da nota 1008 ocupa as 2 linhas das requisições 9007 e 9008');
});

test('Excel e PDF com o filtro de classificação trazem só o que está na tela', () => {
  const op = { desmarcadas: ['ADMINISTRATIVO'] };
  const ctx = Object.assign({}, CTX, { filtro: 'CONTAS A PAGAR' });
  const v = vista('controle', op);
  const wb = reabrir(X.planilhas(v, ctx, XLSX));
  const linhas = linhasDaAba(wb, 'Notas fiscais × requisições');
  assert.equal(linhas.length - 1, 10); assert.ok(!linhas.some(l => l[2] === 1011));
  assert.equal(linhasDaAba(wb, 'Informações')[3][1], 'CONTAS A PAGAR');
  const p = X.pdf(v, ctx, jsPDF);
  assert.equal(p.info.tabelas[0].linhas, 10); assert.ok(p.doc.output().includes('CONTAS A PAGAR'));
});

test('Excel: bloco vazio leva o cabeçalho e a mesma mensagem da tela', () => {
  const cedo = M.calcular({ notas: A.normalizarNotas(caso.notas), requisicoes: A.normalizarRequisicoes(caso.requisicoes), dataReferencia: C.diaDe(2026, 11, 6) });
  const v = V.montar(cedo, { aba: 'criticos' });
  const linhas = linhasDaAba(reabrir(X.planilhas(v, CTX, XLSX)), v.blocos[0].titulo.slice(0, 31));
  assert.equal(linhas.length, 2); assert.equal(linhas[1][0], 'Sem documentos críticos');
});

/* ======================= PDF ======================= */
const pdfTexto = p => p.doc.output();

test('PDF de aba larga (Controle NF x Req): fonte reduzida até 6 pt e colunas divididas repetindo o ID', () => {
  const p = X.pdf(vista('controle'), CTX, jsPDF);
  const t = p.info.tabelas[0];
  assert.deepEqual([t.linhas, t.fonte, t.dividida, t.repete], [11, 6, true, ['ID Documento']]);
  assert.ok(p.info.paginas >= 2, 'a tabela larga ocupa mais de uma página');
  const s = pdfTexto(p);
  assert.ok(s.includes('(Nota Diária)')); assert.ok(s.includes('Controle NF x Req')); assert.ok(s.includes('16/11/2026')); assert.ok(s.includes('19/11/2026 14:30'));
  assert.ok(s.includes('P\xe1gina 1 de ' + p.info.paginas), 'rodapé "Página X de Y" com acento');
  assert.ok(s.includes('\x97'), 'o travessão "—" das células ausentes sai como caractere do PDF, não como lixo');
});

test('PDF de aba curta (Agenda de vencimentos): cabe numa página, fonte normal, sem dividir', () => {
  const p = X.pdf(vista('agenda'), CTX, jsPDF);
  assert.deepEqual([p.info.tabelas[0].linhas, p.info.tabelas[0].fonte, p.info.tabelas[0].dividida, p.info.paginas], [4, 8, false, 1]);
  const s = pdfTexto(p);
  assert.ok(s.includes('A base n\xe3o tem data de pagamento; vencido n\xe3o significa n\xe3o pago.'), 'aviso fixo com acentos');
  assert.ok(s.includes('PR\xd3XIMOS 5 DIAS')); assert.ok(s.includes('Controle Di\xe1rio de DANFEs'));
});

test('PDF do Painel: cartões, resumo por filial e gráfico de críticos', () => {
  const p = X.pdf(vista('painel'), CTX, jsPDF);
  assert.equal(p.info.cartoes, 7); assert.equal(p.info.barras, 3);
  assert.deepEqual([p.info.tabelas[0].titulo, p.info.tabelas[0].linhas, p.info.tabelas[0].dividida], ['Resumo por filial', 3, false]);
  assert.ok(pdfTexto(p).includes('Cr\xedticos por filial'));
});

test('PDF da aba Revisar: uma linha por nota, com as sub-linhas das requisições', () => {
  const p = X.pdf(vista('revisar'), CTX, jsPDF);
  assert.equal(p.info.tabelas[0].linhas, 6); assert.equal(p.info.tabelas[0].linhasPdf, 7, 'a nota 1008 tem duas requisições');
  assert.deepEqual(p.info.tabelas[0].repete, ['ID Documento', 'Nº Requisição'], 'ao dividir, cada página mostra a nota e a requisição da linha');
});

test('PDF de todas as abas é gerado sem erro', () => {
  V.ABAS.forEach(a => { const p = X.pdf(vista(a.id, { filial: 20 }), CTX, jsPDF); assert.ok(p.info.paginas >= 1, a.nome); });
});
