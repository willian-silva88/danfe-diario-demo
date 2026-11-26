/* Testes da etapa 3: conteudo de cada aba (colunas, linhas, ordem e textos) conferido contra o esperado
   dos casos inventados. O desenho na tela e conferido no navegador. */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/conversao.js');
const M = require('../src/motor.js');
const V = require('../src/vistas.js');
const A = require('./apoio.js');

const caso = A.casosInventados();
const res = M.calcular({ notas: A.normalizarNotas(caso.notas), requisicoes: A.normalizarRequisicoes(caso.requisicoes), dataReferencia: C.lerData(caso.data_referencia).dia });
const esp = caso.esperado;
const sp = s => s.replace(/ /g, ' '); /* o formato de moeda usa espaco fixo depois do R$ */
const titulos = b => b.colunas.map(c => c.titulo);
const celula = (b, linha, titulo) => { const c = b.colunas.find(x => x.titulo === titulo); return sp(V.formatar(c.valor(linha), c.tipo)); };
const cartoes = v => Object.fromEntries(v.grupos.flatMap(g => g.cartoes).map(c => [c.rotulo, c.valor]));
const aba = (id, op) => V.montar(res, Object.assign({ aba: id }, op || {}));

test('formatação: moeda, data, ausente, nome vazio e porcentagem', () => {
  assert.equal(sp(V.formatar(123456, 'moeda')), 'R$ 1.234,56'); assert.equal(sp(V.formatar(-1000, 'moeda')), '-R$ 10,00');
  assert.equal(V.formatar(C.diaDe(2026, 8, 5), 'data'), '05/08/2026');
  [null, undefined, ''].forEach(v => assert.equal(V.formatar(v, 'moeda'), '—'));
  assert.equal(V.formatar(0, 'moeda').replace(/ /g, ' '), 'R$ 0,00', 'zero é zero; só ausente vira "—"');
  assert.equal(V.formatar(0.4, 'pct'), '40%'); assert.equal(V.formatar(true, 'evidencia'), 'BATE'); assert.equal(V.formatar(false, 'evidencia'), 'NÃO BATE');
});

test('as 7 abas, na ordem da instrução', () => {
  assert.deepEqual(V.ABAS.map(a => a.nome), ['Painel Executivo', 'Controle NF x Req', 'Revisar', 'Requisições sem nota', 'Visões por filial', 'Sem vencimento críticos', 'Agenda de vencimentos']);
});

test('Painel Executivo: cartões, resumo por filial e gráfico de críticos', () => {
  const v = aba('painel');
  assert.deepEqual(v.grupos.map(g => [g.titulo, g.cartoes.map(c => c.rotulo)]), [
    ['Volume', ['Documentos únicos', 'Valor total']],
    ['Pontos de atenção', ['Sem vencimento', 'Críticos > 5 dias', 'Vencidos', 'Revisar', 'Alertas']]]);
  assert.deepEqual(cartoes(v), { 'Documentos únicos': 11, 'Valor total': esp.valor_total_centavos, 'Sem vencimento': 2, 'Críticos > 5 dias': 1, Vencidos: 1, Revisar: 6, Alertas: 1 });
  const b = v.blocos[0];
  assert.deepEqual(titulos(b), ['Filial', 'Documentos', 'Valor Total', 'Sem Vencimento', 'Críticos >5d', 'Vencidos', 'Próx. 5 dias (inclui hoje)', '% sem vencimento', 'Notas sem Requisição', 'Revisar']);
  assert.deepEqual(b.linhas.map(f => [f.nome, f.codigo, f.documentos.length]), [['FILIAL LESTE', 30, 2], ['FILIAL NORTE', 10, 5], ['FILIAL SUL', 20, 4]], 'ordem alfabética do nome');
  const norte = b.linhas[1];
  assert.equal(celula(b, norte, 'Próx. 5 dias (inclui hoje)'), '2', '1005 vence hoje + 1001 nos próximos 5 dias');
  assert.equal(celula(b, b.linhas[2], '% sem vencimento'), '50%'); assert.equal(celula(b, b.linhas[2], 'Revisar'), '4');
  assert.deepEqual(v.barras.itens.map(i => [i.rotulo, i.valor, i.total]), [['FILIAL LESTE (30)', 0, 2], ['FILIAL NORTE (10)', 0, 5], ['FILIAL SUL (20)', 1, 4]]);
});

test('Controle NF x Req: cartões, colunas na ordem pedida e uma linha por nota', () => {
  const v = aba('controle');
  assert.deepEqual(cartoes(v), { 'Notas únicas': 11, 'Valor total das notas': esp.valor_total_centavos, Conciliadas: 2, 'Sem requisição': 2, Revisar: 6, 'Requisições sem nota': 2 });
  const b = v.blocos[0];
  assert.deepEqual(titulos(b), ['Vínculo', 'Valor', 'ID Documento', 'Cód. Filial', 'Filial', 'Nº Nota', 'Série', 'Emissão NF', 'Vencimento', 'Cód. Pessoa', 'Fornecedor', 'Valor NF',
    'Nº Requisição', 'Emissão Req.', 'Valor Req.', 'Diferença', 'Solicitante', 'Departamento', 'Forma Pagto.', 'Critério de vínculo', 'Observação', 'Alertas']);
  assert.deepEqual(b.linhas.map(d => d.id), [1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011]);
  const d = id => b.linhas.find(x => x.id === id);
  assert.equal(celula(b, d(1002), 'Vínculo'), 'VINCULADA'); assert.equal(celula(b, d(1002), 'Valor'), 'DIVERGÊNCIA');
  assert.equal(celula(b, d(1002), 'Diferença'), 'R$ 10,00'); assert.equal(celula(b, d(1002), 'Nº Requisição'), '9002');
  assert.equal(celula(b, d(1002), 'Critério de vínculo'), 'Nº da nota na observação + filial + fornecedor');
  assert.equal(celula(b, d(1002), 'Observação'), 'NF 000456 material<br>limpeza', 'a observação é texto, com o <br> visível');
  assert.equal(celula(b, d(1001), 'Critério de vínculo'), 'Filial + fornecedor + valor + emissão');
  assert.equal(celula(b, d(1007), 'Vínculo'), 'SEM REQUISIÇÃO'); assert.equal(celula(b, d(1007), 'Valor'), '—'); assert.equal(celula(b, d(1007), 'Diferença'), '—');
  assert.equal(celula(b, d(1007), 'Nº Requisição'), '—');
  assert.equal(celula(b, d(1003), 'Vencimento'), '—', 'sem vencimento aparece como "—"');
  assert.equal(celula(b, d(1004), 'Fornecedor'), '(sem nome)');
  assert.equal(celula(b, d(1005), 'Alertas'), 'Valor total zero'); assert.equal(celula(b, d(1005), 'Valor NF'), 'R$ 0,00');
  assert.equal(celula(b, d(1008), 'Diferença'), '—', 'REVISAR não tem diferença');
});

test('Revisar: uma linha por nota, todos os motivos e as evidências de cada requisição envolvida', () => {
  const b = aba('revisar').blocos[0];
  assert.deepEqual(b.linhas.map(l => l.nota.id), esp.revisar);
  assert.deepEqual(b.linhas.map(l => [l.nota.id, l.sub.map(s => s.q ? s.q.nro : null)]), [[1003, [9003]], [1004, [null]], [1006, [9005]], [1008, [9007, 9008]], [1009, [9009]], [1010, [9009]]]);
  const l = id => b.linhas.find(x => x.nota.id === id);
  const ev = (id, i) => b.colunas.filter(c => c.tipo === 'evidencia').map(c => V.formatar(c.valor(l(id), l(id).sub[i]), c.tipo));
  assert.deepEqual(b.colunas.filter(c => c.tipo === 'evidencia').map(c => c.titulo), ['Filial', 'Cód. fornecedor', 'Nome', 'Valor', 'Emissão', 'Nº citado']);
  assert.deepEqual(ev(1003, 0), ['NÃO BATE', 'NÃO BATE', 'NÃO BATE', 'NÃO BATE', 'BATE', 'BATE']);
  assert.deepEqual(ev(1006, 0), ['BATE', 'BATE', 'BATE', 'BATE', 'NÃO BATE', 'NÃO BATE'], 'possível par: emissão diferente');
  assert.deepEqual(ev(1004, 0), ['—', '—', '—', '—', '—', '—'], 'sem requisição envolvida');
  const mot = id => sp(V.formatar(b.colunas.find(c => c.titulo === 'Motivos').valor(l(id)), 'longo'));
  assert.equal(mot(1003), 'Nº da nota citado em requisição de outra filial/fornecedor');
  assert.equal(mot(1004), 'Fornecedor sem cadastro (código 0)');
  assert.equal(mot(1009), 'Requisição compartilhada com outra nota (nota 1010)');
  assert.ok(b.aviso.includes('Quem decide é você'));
});

test('Requisições sem nota: duas listas separadas, colunas pedidas e aviso', () => {
  const v = aba('reqs');
  assert.deepEqual(v.blocos.map(b => b.titulo), ['Requisições sem nota correspondente', 'Requisições em revisão']);
  assert.deepEqual(v.blocos[0].linhas.map(q => q.nro), esp.req_sem_nota); assert.deepEqual(v.blocos[1].linhas.map(q => q.nro), esp.req_em_revisao);
  assert.equal(v.blocos[0].aviso, 'Requisição não usada pelo cruzamento. Isso não prova que a nota não existe.');
  assert.deepEqual(titulos(v.blocos[0]), ['Nº Requisição', 'Tipo', 'Cód. Filial', 'Emissão', 'Vencimento', 'Cód. Pessoa', 'Fornecedor', 'Valor', 'Solicitante', 'Departamento', 'Forma Pagto.', 'Observação']);
  assert.ok(!v.blocos.some(b => b.linhas.some(q => q.nro === 9010)), 'a requisição FATURA não aparece');
});

test('Visões por filial: seletor com as filiais do arquivo de notas, cartões e etiquetas de requisição', () => {
  const v = aba('filial', { filial: 10 });
  assert.deepEqual(v.seletorFilial.opcoes.map(f => [f.codigo, f.nome]), [[30, 'FILIAL LESTE'], [10, 'FILIAL NORTE'], [20, 'FILIAL SUL']]);
  assert.equal(v.seletorFilial.selecionada, 10);
  assert.deepEqual(cartoes(v), { 'Documentos únicos': 5, 'Valor total': 184900, 'Data de referência': C.diaDe(2026, 11, 16) });
  const b = v.blocos[0];
  assert.equal(b.titulo, 'FILIAL NORTE (10)');
  assert.deepEqual(titulos(b), ['ID Documento', 'Cód. Pessoa', 'Nome Pessoa', 'Cód. Filial', 'Nome Filial', 'Número', 'Série', 'Emissão', 'Vencimento', 'Valor Total', 'Natureza da Operação', 'Classificação', 'Requisição']);
  assert.deepEqual(b.linhas.map(d => [d.id, celula(b, d, 'Requisição')]), [[1001, 'CONCILIADA'], [1002, 'VINCULADA – DIVERGÊNCIA'], [1005, 'CONCILIADA'], [1008, 'REVISAR'], [1011, 'PENDENTE DE REQUISIÇÃO']]);
  assert.equal(aba('filial').seletorFilial.selecionada, 30, 'sem escolha, abre na primeira filial da lista');
});

test('Sem vencimento críticos: colunas, ordem decrescente de dias e mensagem vazia', () => {
  const b = aba('criticos').blocos[0];
  assert.deepEqual(titulos(b), ['ID Documento', 'Filial', 'Pessoa', 'Número', 'Emissão', 'Dias desde a emissão', 'Valor Total', 'Situação']);
  assert.deepEqual(b.linhas.map(d => [d.id, celula(b, d, 'Dias desde a emissão'), celula(b, d, 'Situação')]), [[1003, '11', 'SEM VENCIMENTO INFORMADO']]);
  const cedo = M.calcular({ notas: A.normalizarNotas(caso.notas), requisicoes: A.normalizarRequisicoes(caso.requisicoes), dataReferencia: C.diaDe(2026, 11, 6) });
  const vazio = V.montar(cedo, { aba: 'criticos' }).blocos[0];
  assert.equal(vazio.linhas.length, 0); assert.equal(vazio.vazio, 'Sem documentos críticos');
});

test('Agenda de vencimentos: ordem crescente, status e aviso fixo', () => {
  const b = aba('agenda').blocos[0];
  assert.deepEqual(titulos(b), ['ID Documento', 'Filial', 'Pessoa', 'Vencimento', 'Valor Total', 'Status']);
  assert.deepEqual(b.linhas.map(d => [d.id, celula(b, d, 'Status')]), [[1002, 'VENCIDO'], [1005, 'VENCE HOJE'], [1001, 'PRÓXIMOS 5 DIAS'], [1006, 'PRÓXIMOS 5 DIAS']]);
  assert.equal(b.aviso, 'A base não tem data de pagamento; vencido não significa não pago.');
  assert.equal(b.vazio, 'Sem vencimentos no período');
});

test('filtro de classificação muda só o que é exibido e contado (o cruzamento não muda)', () => {
  assert.deepEqual(V.classificacoes(res), ['ADMINISTRATIVO', 'CONTAS A PAGAR']);
  const op = { desmarcadas: ['ADMINISTRATIVO'] };
  assert.equal(cartoes(aba('painel', op))['Documentos únicos'], 10);
  assert.equal(aba('controle', op).blocos[0].linhas.length, 10);
  assert.ok(!aba('controle', op).blocos[0].linhas.some(d => d.id === 1011));
  assert.deepEqual(aba('reqs', op).blocos[0].linhas.map(q => q.nro), esp.req_sem_nota, 'requisições não têm classificação: não mudam');
  assert.equal(aba('filial', Object.assign({ filial: 10 }, op)).blocos[0].linhas.length, 4);
  const nada = aba('controle', { desmarcadas: ['ADMINISTRATIVO', 'CONTAS A PAGAR'] });
  assert.equal(nada.blocos[0].linhas.length, 0); assert.equal(cartoes(nada)['Notas únicas'], 0);
});

test('etiquetas de status seguem o DS (vinculada e conciliada com cores diferentes)', () => {
  assert.equal(V.estiloEtiqueta('CONCILIADO'), 'ok'); assert.equal(V.estiloEtiqueta('VINCULADA'), 'info');
  assert.equal(V.estiloEtiqueta('REVISAR'), 'atencao'); assert.equal(V.estiloEtiqueta('VINCULADA – DIVERGÊNCIA'), 'atencao');
  assert.equal(V.estiloEtiqueta('VENCIDO'), 'critico'); assert.equal(V.estiloEtiqueta('SEM VENCIMENTO INFORMADO'), 'critico');
  assert.equal(V.estiloEtiqueta('PRÓXIMOS 5 DIAS'), 'info'); assert.equal(V.estiloEtiqueta('PENDENTE DE REQUISIÇÃO'), 'neutro'); assert.equal(V.estiloEtiqueta('SEM REQUISIÇÃO'), 'neutro');
});
