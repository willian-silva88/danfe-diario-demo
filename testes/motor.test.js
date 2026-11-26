/* Testes da etapa 1 (motor de calculo). Rodar na pasta do projeto: node --test testes/ */
const test = require('node:test');
const assert = require('node:assert/strict');
const C = require('../src/conversao.js');
const M = require('../src/motor.js');
const A = require('./apoio.js');

const ids = lista => lista.map(d => d.id).sort((a, b) => a - b);
const nros = lista => lista.map(q => q.nro).sort((a, b) => a - b);
const doc = (r, id) => r.documentos.find(d => d.id === id);
const req = (r, nro) => r.requisicoes.find(q => q.nro === nro);

/* Resultado do motor no mesmo formato do "esperado" dos casos inventados. */
function resumir(r) {
  const D = r.documentos, so = f => ids(D.filter(f)), sit = s => nros(M.requisicoesNaSituacao(r, s));
  const motivos = {};
  D.forEach(d => { if (d.motivos.length) motivos[String(d.id)] = d.motivos.map(m => m.codigo); });
  const porFilial = {};
  M.porFilial(D).forEach(f => { porFilial[String(f.codigo)] = f.documentos.length; });
  return {
    linhas_notas: r.linhasNotas, documentos: D.length, valor_total_centavos: M.resumo(D).valorCentavos,
    requisicoes_lidas: r.requisicoesLidas, requisicoes_no_escopo: r.requisicoesNoEscopo,
    conciliado: so(d => d.valorStatus === M.VALOR.CONCILIADO), divergencia: so(d => d.valorStatus === M.VALOR.DIVERGENCIA),
    revisar: so(d => d.vinculo === M.VINCULO.REVISAR), sem_requisicao: so(d => d.vinculo === M.VINCULO.SEM_REQUISICAO), motivos,
    req_vinculadas: sit(M.SITUACAO_REQ.VINCULADA), req_em_revisao: sit(M.SITUACAO_REQ.EM_REVISAO), req_sem_nota: sit(M.SITUACAO_REQ.SEM_NOTA),
    sem_vencimento: so(d => d.situacaoData === M.SITUACAO_DATA.SEM_VENCIMENTO), criticos: so(d => d.critico),
    vencidos: so(d => d.situacaoData === M.SITUACAO_DATA.VENCIDO), vence_hoje: so(d => d.situacaoData === M.SITUACAO_DATA.VENCE_HOJE),
    proximos_5: so(d => d.situacaoData === M.SITUACAO_DATA.PROXIMOS_5), agenda: M.agenda(D).map(d => d.id),
    alerta_valor_zero: so(d => d.alertas.includes(M.ALERTAS.valor_zero)), documentos_por_filial: porFilial
  };
}

/* ======================= 1. Casos inventados ======================= */
test('1. casos inventados: resultado igual ao esperado, campo por campo', async (t) => {
  const caso = A.casosInventados();
  const r = M.calcular({ notas: A.normalizarNotas(caso.notas), requisicoes: A.normalizarRequisicoes(caso.requisicoes), dataReferencia: C.lerData(caso.data_referencia).dia });
  const obtido = resumir(r);
  for (const campo of Object.keys(caso.esperado)) {
    await t.test(campo, () => assert.deepEqual(obtido[campo], caso.esperado[campo]));
  }
  await t.test('detalhes por nota', () => {
    assert.equal(doc(r, 1001).quantidadeItens, 2); assert.equal(doc(r, 1001).valor, 10000); assert.equal(doc(r, 1001).caminho, 'B');
    assert.equal(doc(r, 1002).caminho, 'A'); assert.equal(doc(r, 1002).diferencaCentavos, 1000); assert.equal(doc(r, 1002).requisicao.nro, 9002);
    assert.equal(doc(r, 1003).diasDesdeEmissao, 11); assert.equal(doc(r, 1003).critico, true);
    assert.deepEqual(doc(r, 1003).motivos[0].requisicoes, [9003]);
    assert.equal(doc(r, 1004).diasDesdeEmissao, 5); assert.equal(doc(r, 1004).critico, false);
    assert.equal(doc(r, 1007).diferencaCentavos, null); assert.equal(doc(r, 1007).valorStatus, null);
    assert.deepEqual(doc(r, 1008).motivos[0].requisicoes, [9007, 9008]);
    assert.deepEqual(doc(r, 1009).motivos[0].outrasNotas, [1010]);
    assert.deepEqual(doc(r, 1006).motivos[0].requisicoes, [9005]);
    assert.ok(!r.requisicoes.some(q => q.nro === 9010), 'a requisição FATURA não pode aparecer');
    const filtro = r.documentos.filter(d => d.classificacao === 'CONTAS A PAGAR');
    assert.equal(filtro.length, 10, 'com o filtro só em CONTAS A PAGAR: 10 documentos');
  });
  await t.test('REVISAR nunca cria vínculo nem diferença', () => {
    r.documentos.filter(d => d.vinculo === M.VINCULO.REVISAR).forEach(d => {
      assert.equal(d.requisicao, null); assert.equal(d.diferencaCentavos, null); assert.equal(d.valorStatus, null);
    });
  });
  await t.test('evidências da nota 1003 (citação incompatível)', () => {
    const e = doc(r, 1003).evidencias[0];
    assert.equal(e.requisicao.nro, 9003);
    assert.deepEqual([e.filial, e.codFornecedor, e.nomeFornecedor, e.valor, e.emissao, e.numeroCitado], [false, false, false, false, true, true]);
  });
});

/* ======================= 2. Planilhas da demonstração ======================= */
test('2. as planilhas distribuídas preservam os resultados com e sem o filtro de escopo do motor', () => {
  const caso = A.casosInventados();
  const p = A.planilhasDemo();
  assert.equal(p.ok, true, p.erros.map(e => e.texto).join(' | '));
  const entrada = { notas: p.notas, requisicoes: p.requisicoes, dataReferencia: C.lerData(caso.data_referencia).dia };
  assert.deepEqual(resumir(M.calcular(entrada)), caso.esperado);

  const r = M.calcular({ ...entrada, ignorarEscopo: true });
  assert.equal(r.requisicoesNoEscopo, 11);
  assert.equal(doc(r, 1011).caminho, 'A');
  assert.equal(doc(r, 1011).requisicao.nro, 9010);
  assert.deepEqual(resumir(r), {
    ...caso.esperado, requisicoes_no_escopo: 11,
    conciliado: [1001, 1005, 1011], sem_requisicao: [1007], req_vinculadas: [9001, 9002, 9004, 9010]
  });
});

/* ======================= 3. Regras (uma por linha da secao 8) ======================= */
const D = (dia, mes) => C.diaDe(2026, mes, dia);
const REF = D(16, 11);
function nota(c) {
  return Object.assign({ id: 1, codPessoa: 100, nomePessoa: 'FORNECEDOR TESTE', codFilial: 1, nomeFilial: 'FILIAL TESTE', numero: '500', serie: '1',
    emissao: D(1, 11), vencimento: D(30, 11), valor: 10000, natureza: 'COMPRA', classificacao: 'CONTAS A PAGAR' }, c);
}
function requisicao(c) {
  return Object.assign({ nro: 1, codFilial: 1, tipo: 'DANFE', codPessoa: 100, nomePessoa: 'FORNECEDOR TESTE', emissao: D(1, 11), vencimento: D(30, 11),
    valor: 10000, observacao: '', solicitante: 'SOLICITANTE', departamento: 'DEPARTAMENTO', formaPagto: 'BOLETO' }, c);
}
const rodar = (notas, reqs, ref) => M.calcular({ notas, requisicoes: reqs, dataReferencia: ref === undefined ? REF : ref });

test('3. testes de regra (seção 8)', async (t) => {
  await t.test('vários produtos não multiplicam o valor da nota', () => {
    const r = rodar([nota({ id: 1 }), nota({ id: 1 }), nota({ id: 1 })], [requisicao({ nro: 1 })]);
    assert.equal(r.documentos.length, 1); assert.equal(doc(r, 1).quantidadeItens, 3);
    assert.equal(M.resumo(r.documentos).valorCentavos, 10000); assert.equal(doc(r, 1).valorStatus, M.VALOR.CONCILIADO);
  });
  await t.test('5 dias exatos não é crítico; 6 é', () => {
    const r = rodar([nota({ id: 1, vencimento: null, emissao: REF - 5 }), nota({ id: 2, vencimento: null, emissao: REF - 6 })], []);
    assert.equal(doc(r, 1).critico, false); assert.equal(doc(r, 2).critico, true); assert.deepEqual(ids(M.criticos(r.documentos)), [2]);
  });
  await t.test('vencimento hoje não é vencido; +5 entra na agenda; +6 não', () => {
    const r = rodar([nota({ id: 1, vencimento: REF }), nota({ id: 2, vencimento: REF + 5 }), nota({ id: 3, vencimento: REF + 6 }), nota({ id: 4, vencimento: REF - 1 })], []);
    assert.equal(doc(r, 1).situacaoData, M.SITUACAO_DATA.VENCE_HOJE); assert.equal(doc(r, 2).situacaoData, M.SITUACAO_DATA.PROXIMOS_5);
    assert.equal(doc(r, 3).situacaoData, M.SITUACAO_DATA.FUTURO); assert.equal(doc(r, 4).situacaoData, M.SITUACAO_DATA.VENCIDO);
    assert.deepEqual(M.agenda(r.documentos).map(d => d.id), [4, 1, 2]);
  });
  await t.test('sem vencimento não vira data antiga; sem requisição → diferença em branco', () => {
    const r = rodar([nota({ id: 1, vencimento: null })], []);
    const d = doc(r, 1);
    assert.equal(d.vencimento, null); assert.equal(d.situacaoData, M.SITUACAO_DATA.SEM_VENCIMENTO); assert.deepEqual(M.agenda(r.documentos), []);
    assert.equal(d.vinculo, M.VINCULO.SEM_REQUISICAO); assert.equal(d.diferencaCentavos, null); assert.equal(d.valorStatus, null);
  });
  await t.test('só aparecem filiais presentes no arquivo de notas; nenhuma visão vazia conta "1 documento"', () => {
    const r = rodar([nota({ id: 1, codFilial: 2, nomeFilial: 'FILIAL B' }), nota({ id: 2, codFilial: 1, nomeFilial: 'FILIAL A' }), nota({ id: 3, codFilial: 1, nomeFilial: 'FILIAL A' })],
      [requisicao({ nro: 1, codFilial: 9 })]);
    const f = M.porFilial(r.documentos);
    assert.deepEqual(f.map(x => [x.codigo, x.nome, x.documentos.length]), [[1, 'FILIAL A', 2], [2, 'FILIAL B', 1]]);
    assert.deepEqual(M.porFilial([]), []);
  });
  await t.test('nº citado em requisição de outra filial/fornecedor → REVISAR, não vínculo', () => {
    const r = rodar([nota({ id: 1, numero: '777' }), nota({ id: 2, numero: '888', codPessoa: 101 })],
      [requisicao({ nro: 1, codFilial: 2, observacao: 'NF 777' }), requisicao({ nro: 2, codPessoa: 999, observacao: 'nota 888' })]);
    [[1, 1], [2, 2]].forEach(([id, nro]) => {
      const d = doc(r, id);
      assert.equal(d.vinculo, M.VINCULO.REVISAR); assert.equal(d.requisicao, null);
      assert.deepEqual(d.motivos.map(m => [m.codigo, m.requisicoes]), [['citacao_incompativel', [nro]]]);
      assert.equal(req(r, nro).situacao, M.SITUACAO_REQ.EM_REVISAO);
    });
  });
  await t.test('duas candidatas → REVISAR', () => {
    const r = rodar([nota({ id: 1 })], [requisicao({ nro: 1 }), requisicao({ nro: 2 })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.REVISAR); assert.deepEqual(doc(r, 1).motivos.map(m => [m.codigo, m.requisicoes]), [['mais_de_uma', [1, 2]]]);
    assert.deepEqual(nros(M.requisicoesNaSituacao(r, M.SITUACAO_REQ.EM_REVISAO)), [1, 2]);
  });
  await t.test('requisição candidata de duas notas → ambas REVISAR', () => {
    const r = rodar([nota({ id: 1, numero: '10' }), nota({ id: 2, numero: '11' })], [requisicao({ nro: 1 })]);
    [1, 2].forEach(id => { assert.equal(doc(r, id).vinculo, M.VINCULO.REVISAR); assert.equal(doc(r, id).motivos[0].codigo, 'compartilhada'); });
    assert.deepEqual(doc(r, 1).motivos[0].outrasNotas, [2]); assert.equal(doc(r, 1).diferencaCentavos, null);
  });
  await t.test('número 123 não casa com 1234; "NF;123)" casa com 123', () => {
    assert.equal(C.blocosNumericos('pedido 1234').has('123'), false); assert.equal(C.blocosNumericos('NF;123)').has('123'), true);
    const r1 = rodar([nota({ id: 1, numero: '123', emissao: D(2, 11) })], [requisicao({ nro: 1, observacao: 'pedido 1234', emissao: D(5, 11), valor: 1 })]);
    assert.equal(doc(r1, 1).vinculo, M.VINCULO.SEM_REQUISICAO);
    const r2 = rodar([nota({ id: 1, numero: '123', emissao: D(2, 11) })], [requisicao({ nro: 1, observacao: 'NF;123)', emissao: D(5, 11), valor: 1 })]);
    assert.equal(doc(r2, 1).vinculo, M.VINCULO.VINCULADA); assert.equal(doc(r2, 1).caminho, 'A');
  });
  await t.test('vinculada, conciliada e paga nunca são sinônimos', () => {
    const r = rodar([nota({ id: 1, numero: '55', valor: 10000 })], [requisicao({ nro: 1, observacao: 'NF 55', valor: 9000 })]);
    const d = doc(r, 1);
    assert.equal(d.vinculo, M.VINCULO.VINCULADA); assert.equal(d.valorStatus, M.VALOR.DIVERGENCIA); assert.equal(d.diferencaCentavos, 1000);
    const rs = M.resumo(r.documentos);
    assert.equal(rs.vinculadas, 1); assert.equal(rs.conciliados, 0); assert.equal(rs.divergencias, 1);
    const termos = [...Object.values(M.VINCULO), ...Object.values(M.VALOR), ...Object.values(M.SITUACAO_REQ), ...Object.values(M.SITUACAO_DATA)].join(' ');
    assert.doesNotMatch(termos, /PAG[OA]/, 'nenhum status do motor fala em pago');
  });
});

test('3. testes das regras de 16/11 (seção 8)', async (t) => {
  await t.test('000123 na observação casa com a nota 123; 1230 não casa', () => {
    const r1 = rodar([nota({ id: 1, numero: '123', emissao: D(2, 11) })], [requisicao({ nro: 1, observacao: 'NF 000123', emissao: D(9, 11), valor: 1 })]);
    assert.equal(doc(r1, 1).vinculo, M.VINCULO.VINCULADA); assert.equal(doc(r1, 1).caminho, 'A');
    const r2 = rodar([nota({ id: 1, numero: '123', emissao: D(2, 11) })], [requisicao({ nro: 1, observacao: 'NF 1230', emissao: D(9, 11), valor: 1 })]);
    assert.equal(doc(r2, 1).vinculo, M.VINCULO.SEM_REQUISICAO);
  });
  await t.test('requisição fora do escopo (FATURA) é ignorada mesmo batendo tudo e não aparece em requisições sem nota', () => {
    const r = rodar([nota({ id: 1, numero: '321' })], [requisicao({ nro: 1, tipo: 'FATURA', observacao: 'NF 321' })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.SEM_REQUISICAO); assert.deepEqual(doc(r, 1).motivos, []);
    assert.equal(r.requisicoesLidas, 1); assert.equal(r.requisicoesNoEscopo, 0); assert.deepEqual(r.requisicoes, []);
  });
  await t.test('tipo escrito "cartao de credito" (minúsculas, sem acento) entra no escopo', () => {
    ['cartao de credito', ' Cartão de Crédito ', 'CARTÃO DE CRÉDITO', ' Danfe ', 'danfe'].forEach(tipo => assert.ok(M.tipoNoEscopo(tipo), tipo));
    ['FATURA', 'BOLETO', '', 'DANFE X'].forEach(tipo => assert.ok(!M.tipoNoEscopo(tipo), tipo));
    const r = rodar([nota({ id: 1 })], [requisicao({ nro: 1, tipo: 'cartao de credito' })]);
    assert.equal(doc(r, 1).valorStatus, M.VALOR.CONCILIADO);
  });
  await t.test('nota com fornecedor código 0 → REVISAR, com ou sem candidata', () => {
    const r = rodar([nota({ id: 1, codPessoa: 0, nomePessoa: '' }), nota({ id: 2, codPessoa: 0, nomePessoa: '', codFilial: 5 })], [requisicao({ nro: 1, codPessoa: 0, nomePessoa: '' })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.REVISAR); assert.deepEqual(doc(r, 1).motivos.map(m => [m.codigo, m.requisicoes]), [['fornecedor_sem_cadastro', [1]]]);
    assert.equal(doc(r, 2).vinculo, M.VINCULO.REVISAR); assert.deepEqual(doc(r, 2).motivos.map(m => [m.codigo, m.requisicoes]), [['fornecedor_sem_cadastro', []]]);
    assert.equal(doc(r, 1).evidencias[0].codFornecedor, false, 'código 0 igual não vale como prova');
  });
  await t.test('nota com valor total zero → alerta, e o cruzamento segue', () => {
    const r = rodar([nota({ id: 1, valor: 0 })], [requisicao({ nro: 1, valor: 0 })]);
    assert.deepEqual(doc(r, 1).alertas, [M.ALERTAS.valor_zero]); assert.equal(doc(r, 1).valorStatus, M.VALOR.CONCILIADO);
    assert.equal(M.resumo(r.documentos).valorZero, 1);
  });
  await t.test('data em texto 05/08/2026 é 5 de agosto, nunca 8 de maio', () => {
    assert.equal(C.lerData('05/08/2026').dia, C.diaDe(2026, 8, 5)); assert.equal(C.fmtData(C.lerData('05/08/2026').dia), '05/08/2026');
    assert.deepEqual(C.partesDoDia(C.lerData('05/08/2026').dia), { ano: 2026, mes: 8, dia: 5 });
  });
  await t.test('observação com <br>: o motor separa os blocos e não altera o texto', () => {
    const r = rodar([nota({ id: 1, numero: '456', emissao: D(2, 11) })], [requisicao({ nro: 1, observacao: 'NF 000456 material<br>limpeza', emissao: D(3, 11), valor: 1 })]);
    assert.equal(doc(r, 1).caminho, 'A'); assert.equal(req(r, 1).observacao, 'NF 000456 material<br>limpeza');
  });
  await t.test('mesmo nome e mesmo valor, com emissão diferente → possível par; requisição em revisão', () => {
    const r = rodar([nota({ id: 1, emissao: D(5, 11) })], [requisicao({ nro: 1, emissao: D(7, 11) })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.REVISAR); assert.deepEqual(doc(r, 1).motivos.map(m => [m.codigo, m.requisicoes]), [['possivel_par', [1]]]);
    assert.equal(req(r, 1).situacao, M.SITUACAO_REQ.EM_REVISAO); assert.equal(doc(r, 1).diferencaCentavos, null);
  });
  await t.test('"Fornecedor Démo 01." e "FORNECEDOR DEMO 01" contam como o mesmo nome', () => {
    assert.equal(C.normNome('Fornecedor Démo 01.'), C.normNome('FORNECEDOR DEMO 01'));
    const r = rodar([nota({ id: 1, nomePessoa: 'Fornecedor Démo 01.', codPessoa: 1, codFilial: 1 })], [requisicao({ nro: 1, nomePessoa: 'FORNECEDOR  DEMO 01', codPessoa: 2, codFilial: 3 })]);
    assert.equal(doc(r, 1).motivos[0].codigo, 'possivel_par');
  });
  await t.test('mesmo valor, mesma filial e mesma data, com nome de fornecedor diferente → não é possível par', () => {
    const r = rodar([nota({ id: 1, codPessoa: 1, nomePessoa: 'TRANSPORTADORA DEMO A' })], [requisicao({ nro: 1, codPessoa: 2, nomePessoa: 'TRANSPORTADORA DEMO B' })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.SEM_REQUISICAO); assert.equal(req(r, 1).situacao, M.SITUACAO_REQ.SEM_NOTA);
  });
  await t.test('nota já vinculada não entra em possível par, e requisição já vinculada não é oferecida a outra nota', () => {
    const r = rodar([nota({ id: 1, numero: '1' }), nota({ id: 2, numero: '2', codFilial: 7 })], [requisicao({ nro: 1 }), requisicao({ nro: 2, codFilial: 8, emissao: D(9, 11) })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.VINCULADA); assert.equal(doc(r, 1).requisicao.nro, 1);
    assert.deepEqual(doc(r, 1).motivos, [], 'nota vinculada não ganha motivo de possível par');
    assert.deepEqual(doc(r, 2).motivos.map(m => [m.codigo, m.requisicoes]), [['possivel_par', [2]]], 'a requisição 1, já vinculada, não é oferecida');
  });
  await t.test('nome de fornecedor vazio nunca forma possível par', () => {
    const r = rodar([nota({ id: 1, nomePessoa: '', codPessoa: 1 }), nota({ id: 2, nomePessoa: '...', codPessoa: 3 })], [requisicao({ nro: 1, nomePessoa: '', codPessoa: 2 }), requisicao({ nro: 2, nomePessoa: '-', codPessoa: 4 })]);
    assert.equal(doc(r, 1).vinculo, M.VINCULO.SEM_REQUISICAO); assert.equal(doc(r, 2).vinculo, M.VINCULO.SEM_REQUISICAO);
  });
});

/* Itens da secao 8 que pertencem a outras etapas: ficam marcados como pendentes ate la. */
/* "observação com <br> aparece como texto e não altera a tela": testes/vistas.test.js (Controle NF x Req) e conferência no navegador da etapa 3 */
/* "dois arquivos do mesmo tipo, ou arquivo sem coluna obrigatória → erro claro e nada é processado": testes/entrada.test.js */
/* "a exportação (Excel e PDF) traz exatamente as linhas da aba aberta, com o filtro aplicado": testes/exportacao.test.js */

/* ======================= 4. Outros pontos da etapa 1 ======================= */
test('4. outros pontos do motor e da conversão', async (t) => {
  await t.test('vários motivos ao mesmo tempo aparecem todos', () => {
    const r = rodar([nota({ id: 1, codPessoa: 0, numero: '9' })], [requisicao({ nro: 1, codPessoa: 0 }), requisicao({ nro: 2, codPessoa: 0 }), requisicao({ nro: 3, codFilial: 2, observacao: 'NF 9' })]);
    assert.deepEqual(doc(r, 1).motivos.map(m => m.codigo), ['fornecedor_sem_cadastro', 'citacao_incompativel', 'mais_de_uma']);
    assert.deepEqual(doc(r, 1).evidencias.map(e => e.requisicao.nro), [1, 2, 3]);
  });
  await t.test('alertas: cabeçalho diferente no mesmo documento e filial com nomes diferentes', () => {
    const r = rodar([nota({ id: 1 }), nota({ id: 1, vencimento: D(1, 12) }), nota({ id: 2, nomeFilial: 'OUTRO NOME' })], []);
    assert.deepEqual(doc(r, 1).alertas, [M.ALERTAS.cabecalho_divergente]); assert.equal(doc(r, 1).vencimento, D(30, 11), 'vale a primeira ocorrência');
    assert.equal(r.alertasGerais.length, 1); assert.match(r.alertasGerais[0], /filial 1/);
    assert.equal(doc(r, 2).nomeFilialExibicao, 'FILIAL TESTE');
  });
  await t.test('caminho B exige emissão igual; diferença de 1 centavo ainda concilia', () => {
    const r = rodar([nota({ id: 1, valor: 10001 }), nota({ id: 2, numero: '7', codFilial: 2, valor: 10002 })], [requisicao({ nro: 1, valor: 10000 }), requisicao({ nro: 2, codFilial: 2, valor: 10000, emissao: D(2, 11), nomePessoa: 'OUTRO' })]);
    assert.equal(doc(r, 1).valorStatus, M.VALOR.CONCILIADO); assert.equal(doc(r, 1).diferencaCentavos, 1);
    assert.equal(doc(r, 2).vinculo, M.VINCULO.SEM_REQUISICAO);
  });
  await t.test('data de referência é obrigatória', () => {
    assert.throws(() => M.calcular({ notas: [], requisicoes: [] }));
  });
  await t.test('conversão de datas', () => {
    assert.equal(C.lerData('13/11/2026 09:15').dia, D(13, 11)); assert.equal(C.lerData('13/11/2026 09:15:30').dia, D(13, 11));
    assert.equal(C.lerData(46342).dia, D(16, 11)); assert.equal(C.lerData(46342.75).dia, D(16, 11));
    assert.equal(C.lerData(new Date(2026, 10, 16)).dia, D(16, 11));
    [null, undefined, '', '  ', 0, '0'].forEach(v => assert.deepEqual(C.lerData(v), { ok: true, dia: null }, String(v)));
    ['31/02/2026', '2026-11-16', '16/13/2026', '16/11/26', 'abc', '13/11/2026 25:00', true].forEach(v => assert.equal(C.lerData(v).ok, false, String(v)));
  });
  await t.test('conversão de valores: centavos inteiros e ausente não é zero', () => {
    assert.equal(C.lerValor(86.97).centavos, 8697); assert.equal(C.lerValor(0).centavos, 0); assert.equal(C.lerValor(null).centavos, null); assert.equal(C.lerValor('').centavos, null);
    assert.equal(C.lerValor('1.234,56').centavos, 123456); assert.equal(C.lerValor('R$ 1.234,56').centavos, 123456); assert.equal(C.lerValor('1234,5').centavos, 123450);
    assert.equal(C.lerValor('-10,00').centavos, -1000); assert.equal(C.lerValor('250').centavos, 25000);
    ['abc', '1,234.56', '12.34', '1.23,4,5'].forEach(v => assert.equal(C.lerValor(v).ok, false, v));
  });
  await t.test('conversão de códigos e do número da nota', () => {
    assert.equal(C.lerInteiro(510).valor, 510); assert.equal(C.lerInteiro(' 42 ').valor, 42); assert.equal(C.lerInteiro('').valor, null); assert.equal(C.lerInteiro(1.5).ok, false);
    assert.equal(C.lerNumeroNota(123).valor, '123'); assert.equal(C.lerNumeroNota('000123').valor, '123'); assert.equal(C.lerNumeroNota('0').valor, '0'); assert.equal(C.lerNumeroNota('12A').ok, false);
  });
  await t.test('hoje em America/Sao_Paulo, só o dia', () => {
    assert.equal(C.hojeSaoPaulo(new Date('2026-11-20T02:30:00Z')), D(19, 11), '23h30 de 19/11 em São Paulo');
    assert.equal(C.hojeSaoPaulo(new Date('2026-11-20T03:30:00Z')), D(20, 11));
  });
});
