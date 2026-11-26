/* Testes da etapa 2 (leitura e validacao dos dois arquivos). Rodar na pasta do projeto: node --test "testes/*.test.js" */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const C = require('../src/conversao.js');
const M = require('../src/motor.js');
const A = require('./apoio.js');
const { XLSX, Entrada } = A;

const caso = A.casosInventados();
const copia = lista => lista.map(o => Object.assign({}, o));
const NOTAS = A.xlsxDeObjetos(caso.notas);
const REQS = A.xlsxDeObjetos(caso.requisicoes);

/* Faz o mesmo caminho da pagina: le cada arquivo, junta a escolha e valida o par. */
function carregar(lista, atual) {
  const sel = Entrada.combinarSelecao(atual || null, lista.map(([nome, bytes]) => Entrada.lerArquivo(nome, bytes, XLSX)));
  if (sel.erros.length) return { ok: false, erros: sel.erros, arquivos: sel.arquivos };
  return Object.assign({ arquivos: sel.arquivos }, Entrada.validar(sel.arquivos));
}
const textos = r => r.erros.map(e => e.texto).join('\n');

/* ======================= leitura correta ======================= */
test('a demonstração embute os mesmos arquivos de exemplo distribuídos', () => {
  const raiz = path.join(__dirname, '..');
  const html = fs.readFileSync(path.join(raiz, 'Nota Diária.html'), 'utf8');
  const amostra = JSON.parse(html.match(/<script>window\.Amostra = (.+);<\/script>/)[1]);
  assert.equal(amostra.referencia, caso.data_referencia);
  assert.deepEqual(amostra.arquivos.map(a => a.nome), ['notas-demo.xlsx', 'requisicoes-demo.xlsx']);
  const r = carregar(amostra.arquivos.map(a => {
    const bytes = Buffer.from(a.base64, 'base64');
    assert.deepEqual(bytes, fs.readFileSync(path.join(raiz, 'exemplos', a.nome)));
    return [a.nome, bytes];
  }));
  assert.equal(r.ok, true, r.erros && textos(r));
});

test('arquivos gerados dos casos inventados (aba Dados, datas em texto) devolvem as mesmas linhas', () => {
  const r = carregar([['requisicoes-teste.xlsx', REQS], ['notas-teste.xlsx', NOTAS]]);
  assert.equal(r.ok, true, r.erros && textos(r));
  assert.equal(r.arquivos.notas.nome, 'notas-teste.xlsx'); assert.equal(r.arquivos.notas.aba, 'Dados');
  assert.deepEqual(r.notas, A.normalizarNotas(caso.notas));
  assert.deepEqual(r.requisicoes, A.normalizarRequisicoes(caso.requisicoes));
  assert.deepEqual(r.leitura, { arquivoNotas: 'notas-teste.xlsx', arquivoRequisicoes: 'requisicoes-teste.xlsx', linhasNotas: 14, notasSemId: 0, requisicoesLidas: 11 });
  const res = M.calcular({ notas: r.notas, requisicoes: r.requisicoes, dataReferencia: C.lerData(caso.data_referencia).dia });
  assert.equal(res.documentos.length, 11); assert.equal(res.requisicoesNoEscopo, 10);
  assert.deepEqual(res.documentos.filter(d => d.valorStatus === M.VALOR.CONCILIADO).map(d => d.id), [1001, 1005]);
});

test('o tipo do arquivo vem das colunas, nunca do nome do arquivo ou da aba', () => {
  const bytes = A.xlsxDeObjetos(caso.requisicoes, { aba: 'Planilha1', abasAntes: [[['qualquer', 'coisa'], [1, 2]]] });
  const r = Entrada.lerArquivo('notas.xlsx', bytes, XLSX);
  assert.equal(r.ok, true); assert.equal(r.arquivo.tipo, 'requisicoes'); assert.equal(r.arquivo.aba, 'Planilha1');
});

test('colunas localizadas pelo nome, sem diferenciar maiúsculas e espaços nas pontas, em qualquer ordem', () => {
  const cab = Object.keys(caso.notas[0]).reverse();
  const aoa = [cab.map(c => '  ' + c.toUpperCase() + ' ')].concat(caso.notas.map(o => cab.map(c => o[c])));
  const r = carregar([['a.xlsx', A.xlsxDeObjetos(null, { aoa })], ['b.xlsx', REQS]]);
  assert.equal(r.ok, true, r.erros && textos(r));
  assert.deepEqual(r.notas, A.normalizarNotas(caso.notas));
});

test('formatos aceitos: data em texto com hora, data nativa do Excel, valor em texto no padrão brasileiro; vazio fica ausente', () => {
  const n = copia(caso.notas);
  n[0].data_emissao = '10/11/2026 14:30'; n[1].data_emissao = '10/11/2026 14:30:15';
  n[2].data_emissao = 46336; /* número de série do Excel = 10/11/2026 */
  n[3].valor_total = '250,00'; n[4].valor_total = '1.234,56';
  n[5].data_vencimento = null;
  const bytes = A.xlsxDeObjetos(n);
  const r = carregar([['a.xlsx', bytes], ['b.xlsx', REQS]]);
  assert.equal(r.ok, true, r.erros && textos(r));
  [0, 1, 2].forEach(i => assert.equal(r.notas[i].emissao, C.diaDe(2026, 11, 10)));
  assert.equal(r.notas[3].valor, 25000); assert.equal(r.notas[4].valor, 123456); assert.equal(r.notas[5].vencimento, null);
});

test('data nativa do Excel (célula numérica com formato de data) é lida pelo valor, não pelo texto formatado', () => {
  const ws = XLSX.utils.json_to_sheet(caso.notas);
  const cel = ws[XLSX.utils.encode_cell({ r: 1, c: Object.keys(caso.notas[0]).indexOf('data_emissao') })];
  cel.t = 'n'; cel.v = 46336; cel.z = 'mm/dd/yyyy'; /* formato americano de propósito: o valor manda */
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Dados');
  const r = carregar([['a.xlsx', XLSX.write(wb, { type: 'array', bookType: 'xlsx' })], ['b.xlsx', REQS]]);
  assert.equal(r.ok, true, r.erros && textos(r)); assert.equal(r.notas[0].emissao, C.diaDe(2026, 11, 10));
});

test('linhas totalmente vazias são ignoradas; nota com id_documento vazio é ignorada e contada', () => {
  const cab = Object.keys(caso.notas[0]);
  const semId = Object.assign({}, caso.notas[0], { id_documento: null });
  const aoa = [cab, cab.map(() => null)].concat(caso.notas.map(o => cab.map(c => o[c]))).concat([cab.map(c => semId[c]), cab.map(() => '  ')]);
  const r = carregar([['a.xlsx', A.xlsxDeObjetos(null, { aoa })], ['b.xlsx', REQS]]);
  assert.equal(r.ok, true, r.erros && textos(r));
  assert.equal(r.notas.length, 14); assert.equal(r.leitura.notasSemId, 1); assert.equal(r.leitura.linhasNotas, 15);
});

test('observação com <br> é lida como texto, sem mudança', () => {
  const r = carregar([['a.xlsx', NOTAS], ['b.xlsx', REQS]]);
  assert.equal(r.requisicoes.find(q => q.nro === 9002).observacao, 'NF 000456 material<br>limpeza');
});

test('trocar um arquivo substitui só o do mesmo tipo', () => {
  const primeiro = carregar([['notas1.xlsx', NOTAS], ['reqs1.xlsx', REQS]]);
  const r = carregar([['notas2.xlsx', NOTAS]], primeiro.arquivos);
  assert.equal(r.ok, true); assert.equal(r.arquivos.notas.nome, 'notas2.xlsx'); assert.equal(r.arquivos.requisicoes.nome, 'reqs1.xlsx');
});

/* ======================= erros (um teste por item da lista) ======================= */
test('erro: faltou um dos dois arquivos', () => {
  const r = carregar([['a.xlsx', NOTAS]]);
  assert.equal(r.ok, false); assert.equal(r.erros.length, 1);
  assert.match(r.erros[0].texto, /Falta o arquivo de requisições/); assert.match(r.erros[0].acao, /REQUISIÇÕES DE PAGAMENTO/);
  const nada = Entrada.validar({ notas: null, requisicoes: null });
  assert.deepEqual(nada.erros.map(e => e.texto), ['Falta o arquivo de notas.', 'Falta o arquivo de requisições.']);
});

test('erro: dois arquivos do mesmo tipo (e nada muda no que já estava carregado)', () => {
  const antes = carregar([['n.xlsx', NOTAS], ['q.xlsx', REQS]]).arquivos;
  const r = carregar([['a.xlsx', NOTAS], ['b.xlsx', NOTAS]], antes);
  assert.equal(r.ok, false); assert.match(textos(r), /Os arquivos "a\.xlsx" e "b\.xlsx" são todos de notas/);
  assert.match(r.erros[0].acao, /um arquivo de notas e um de requisições/);
  assert.equal(r.arquivos.notas.nome, 'n.xlsx');
});

test('erro: arquivo que não é nenhum dos dois tipos (inclusive outro formato, arquivo estragado e consultas juntas)', () => {
  const outro = Entrada.lerArquivo('relatorio.xlsx', A.xlsxDeObjetos([{ cliente: 'X', total: 1 }]), XLSX);
  assert.equal(outro.ok, false); assert.match(outro.erro.texto, /não é a consulta de notas nem a de requisições/); assert.match(outro.erro.texto, /id_documento.*Nro_Requisicao/);
  const pdf = Entrada.lerArquivo('notas.pdf', NOTAS, XLSX);
  assert.equal(pdf.ok, false); assert.match(pdf.erro.texto, /não é uma planilha \.xlsx/);
  const estragado = Entrada.lerArquivo('notas.xlsx', new Uint8Array([80, 75, 3, 4, 1, 2, 3]), XLSX);
  assert.equal(estragado.ok, false); assert.match(estragado.erro.texto, /Não foi possível abrir "notas\.xlsx"/);
  const juntas = Entrada.lerArquivo('j.xlsx', A.xlsxDeObjetos([{ id_documento: 1, Nro_Requisicao: 2 }]), XLSX);
  assert.equal(juntas.ok, false); assert.match(juntas.erro.texto, /colunas das duas consultas/);
  const r = carregar([['relatorio.xlsx', A.xlsxDeObjetos([{ cliente: 'X' }])], ['b.xlsx', REQS]]);
  assert.equal(r.ok, false); assert.equal(r.arquivos.requisicoes, null, 'com erro, o arquivo bom da mesma escolha também não entra');
});

test('erro: falta coluna obrigatória (diz qual e em qual arquivo)', () => {
  const n = caso.notas.map(o => { const c = Object.assign({}, o); delete c.serie; delete c.classificacao; return c; });
  const q = caso.requisicoes.map(o => { const c = Object.assign({}, o); delete c.Forma_Pagto; return c; });
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', A.xlsxDeObjetos(q)]]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.erros.map(e => [e.nomeArquivo, e.colunas]), [['notas.xlsx', ['serie', 'classificacao']], ['reqs.xlsx', ['Forma_Pagto']]]);
  assert.equal(r.erros[0].texto, 'No arquivo de notas ("notas.xlsx") faltam as colunas: serie, classificacao.');
  assert.equal(r.erros[1].texto, 'No arquivo de requisições ("reqs.xlsx") falta a coluna: Forma_Pagto.');
});

test('erro: data inválida (diz arquivo, linha e coluna)', () => {
  const n = copia(caso.notas); n[2].data_vencimento = '31/02/2026';
  const q = copia(caso.requisicoes); q[0].Data_Emissao = '2026-11-10';
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', A.xlsxDeObjetos(q)]]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.erros.map(e => [e.nomeArquivo, e.linha, e.coluna]), [['notas.xlsx', 4, 'data_vencimento'], ['reqs.xlsx', 2, 'Data_Emissao']]);
  assert.equal(r.erros[0].texto, 'Arquivo de notas ("notas.xlsx"), linha 4, coluna data_vencimento: "31/02/2026" não é uma data válida (dd/mm/aaaa).');
  assert.match(r.erros[0].acao, /Confira as linhas apontadas/);
});

test('erro: valor que não é número (diz arquivo, linha e coluna)', () => {
  const n = copia(caso.notas); n[0].valor_total = 'cem reais';
  const q = copia(caso.requisicoes); q[3].Valor = '1,234.56';
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', A.xlsxDeObjetos(q)]]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.erros.map(e => [e.nomeArquivo, e.linha, e.coluna]), [['notas.xlsx', 2, 'valor_total'], ['reqs.xlsx', 5, 'Valor']]);
  assert.match(r.erros[0].texto, /"cem reais" não é um valor em reais/);
});

test('erro: número de requisição repetido', () => {
  const q = copia(caso.requisicoes); q[5].Nro_Requisicao = 9001;
  const r = carregar([['notas.xlsx', NOTAS], ['reqs.xlsx', A.xlsxDeObjetos(q)]]);
  assert.equal(r.ok, false); assert.equal(r.erros.length, 1);
  assert.equal(r.erros[0].texto, 'A requisição 9001 aparece mais de uma vez no arquivo de requisições ("reqs.xlsx"): linhas 2, 7.');
});

test('erro: nota com data de emissão vazia (caso sem regra definida: tratado como erro)', () => {
  const n = copia(caso.notas); n[1].data_emissao = null;
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', REQS]]);
  assert.equal(r.ok, false); assert.deepEqual(r.erros.map(e => [e.linha, e.coluna]), [[3, 'data_emissao']]);
  assert.match(r.erros[0].texto, /a data de emissão está vazia/);
});

test('erro: códigos e número da nota que não são números; filial e número da requisição vazios', () => {
  const n = copia(caso.notas); n[0].codigo_pessoa = 'X1'; n[1].numero = '12A'; n[2].codigo_filial = null;
  const q = copia(caso.requisicoes); q[1].Nro_Requisicao = null; q[2].Codigo_Pessoa = 'abc';
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', A.xlsxDeObjetos(q)]]);
  assert.equal(r.ok, false);
  assert.deepEqual(r.erros.map(e => [e.nomeArquivo, e.linha, e.coluna]), [
    ['notas.xlsx', 2, 'codigo_pessoa'], ['notas.xlsx', 3, 'numero'], ['notas.xlsx', 4, 'codigo_filial'], ['reqs.xlsx', 3, 'Nro_Requisicao'], ['reqs.xlsx', 4, 'Codigo_Pessoa']]);
});

test('código de fornecedor vazio não é erro: vai para o motor como ausente (e a nota vai para REVISAR)', () => {
  const n = copia(caso.notas); n[0].codigo_pessoa = null; n[1].codigo_pessoa = null;
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', REQS]]);
  assert.equal(r.ok, true); assert.equal(r.notas[0].codPessoa, null);
  const res = M.calcular({ notas: r.notas, requisicoes: r.requisicoes, dataReferencia: C.lerData(caso.data_referencia).dia });
  assert.equal(res.documentos.find(d => d.id === 1001).vinculo, M.VINCULO.REVISAR);
});

test('a linha apontada no erro é a linha do Excel, mesmo com linhas vazias no meio', () => {
  const cab = Object.keys(caso.notas[0]);
  const ruim = Object.assign({}, caso.notas[0], { valor_total: 'abc' });
  const aoa = [cab, cab.map(() => null), cab.map(() => null), cab.map(c => ruim[c])];
  const arq = Entrada.lerArquivo('n.xlsx', A.xlsxDeObjetos(null, { aoa }), XLSX).arquivo;
  const r = Entrada.normalizar(arq);
  assert.deepEqual(r.erros.map(e => [e.linha, e.coluna]), [[4, 'valor_total']]);
});

test('com qualquer erro, nada é calculado: a validação não devolve linhas', () => {
  const n = copia(caso.notas); n[0].data_emissao = '99/99/2026';
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', REQS]]);
  assert.equal(r.ok, false); assert.equal(r.notas, undefined); assert.equal(r.requisicoes, undefined);
});

test('ações repetidas aparecem uma vez só', () => {
  const n = copia(caso.notas); n[0].valor_total = 'x'; n[1].valor_total = 'y';
  const r = carregar([['notas.xlsx', A.xlsxDeObjetos(n)], ['reqs.xlsx', REQS]]);
  assert.equal(r.erros.length, 2); assert.equal(Entrada.acoes(r.erros).length, 1);
});
