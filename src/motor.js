/* Motor de calculo do Controle Diario de DANFEs.
   Funcoes puras: recebe as linhas ja normalizadas e devolve o resultado. Sem tela, sem leitura de
   arquivo e sem "data de agora" escondida (a data de referencia entra como parametro).
   Regras: docs/entrada-e-calculo.md.

   Entrada: { notas, requisicoes, dataReferencia, ignorarEscopo }
   - notas: linhas de item { id, codPessoa, nomePessoa, codFilial, nomeFilial, numero, serie,
     emissao, vencimento, valor, natureza, classificacao }
   - requisicoes: { nro, codFilial, tipo, codPessoa, nomePessoa, emissao, vencimento, valor,
     observacao, solicitante, departamento, formaPagto }
   - datas em dias (numero inteiro), valores em centavos, numero da nota como texto sem zeros a esquerda;
     null = ausente
   - ignorarEscopo: so para o teste da planilha ficticia (desliga o filtro de tipo de documento). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./conversao.js'));
  else raiz.Motor = fabrica(raiz.Conversao);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  var TOLERANCIA_CENTAVOS = 1;
  var DIAS_CRITICO = 5;   /* sem vencimento ha MAIS de 5 dias da emissao = critico */
  var DIAS_AGENDA = 5;    /* proximos 5 dias */
  var TIPOS_NO_ESCOPO = ['DANFE', 'CARTAO DE CREDITO'];

  var VINCULO = { VINCULADA: 'VINCULADA', SEM_REQUISICAO: 'SEM REQUISIÇÃO', REVISAR: 'REVISAR' };
  var VALOR = { CONCILIADO: 'CONCILIADO', DIVERGENCIA: 'DIVERGÊNCIA' };
  var SITUACAO_REQ = { VINCULADA: 'VINCULADA', EM_REVISAO: 'EM REVISÃO', SEM_NOTA: 'SEM NOTA' };
  var SITUACAO_DATA = { SEM_VENCIMENTO: 'SEM_VENCIMENTO', VENCIDO: 'VENCIDO', VENCE_HOJE: 'VENCE_HOJE', PROXIMOS_5: 'PROXIMOS_5', FUTURO: 'FUTURO' };
  var MOTIVOS = {
    fornecedor_sem_cadastro: 'Fornecedor sem cadastro (código 0)',
    citacao_incompativel: 'Nº da nota citado em requisição de outra filial/fornecedor',
    mais_de_uma: 'Mais de uma requisição possível',
    compartilhada: 'Requisição compartilhada com outra nota',
    possivel_par: 'Possível par: mesmo fornecedor e mesmo valor'
  };
  var ALERTAS = {
    valor_zero: 'Valor total zero',
    cabecalho_divergente: 'Linhas do mesmo documento com dados de cabeçalho diferentes'
  };
  var CAMPOS_CABECALHO = ['codPessoa', 'nomePessoa', 'codFilial', 'nomeFilial', 'numero', 'serie', 'emissao', 'vencimento', 'valor', 'natureza', 'classificacao'];

  function valoresBatem(a, b) { return a !== null && b !== null && Math.abs(a - b) <= TOLERANCIA_CENTAVOS; }
  function mesmoCodigo(a, b) { return a !== null && b !== null && a === b; }
  function tipoNoEscopo(tipo) { return TIPOS_NO_ESCOPO.indexOf(C.normTipo(tipo)) >= 0; }
  /* Codigo 0 nao identifica ninguem. Codigo vazio e tratado igual (vai para REVISAR). */
  function semCadastro(d) { return d.codPessoa === 0 || d.codPessoa === null; }

  function novoDocumento(l) {
    var d = { id: l.id, quantidadeItens: 0 };
    CAMPOS_CABECALHO.forEach(function (c) { d[c] = l[c] === undefined ? null : l[c]; });
    d.vinculo = null; d.valorStatus = null; d.motivos = []; d.requisicao = null; d.caminho = null;
    d.diferencaCentavos = null; d.evidencias = []; d.alertas = [];
    d.situacaoData = null; d.diasDesdeEmissao = null; d.critico = false; d.nomeFilialExibicao = null;
    return d;
  }
  function mesmoCabecalho(d, l) {
    return CAMPOS_CABECALHO.every(function (c) { return d[c] === (l[c] === undefined ? null : l[c]); });
  }
  function evidencias(d, q, blocos) {
    return {
      requisicao: q,
      filial: mesmoCodigo(q.codFilial, d.codFilial),
      codFornecedor: mesmoCodigo(q.codPessoa, d.codPessoa) && d.codPessoa !== 0, /* codigo 0 nao vale como prova */
      nomeFornecedor: C.normNome(d.nomePessoa) !== '' && C.normNome(d.nomePessoa) === C.normNome(q.nomePessoa),
      valor: valoresBatem(d.valor, q.valor),
      emissao: d.emissao !== null && q.emissao === d.emissao,
      numeroCitado: !!d.numero && blocos.has(d.numero)
    };
  }

  function calcular(entrada) {
    var ref = entrada.dataReferencia;
    if (typeof ref !== 'number' || !isFinite(ref)) throw new Error('dataReferencia obrigatória (número de dias).');

    /* 1. Documentos unicos: cabecalho da primeira ocorrencia, valor uma vez por ID. */
    var docs = [], porId = new Map();
    entrada.notas.forEach(function (l) {
      if (l.id === null || l.id === undefined) return;
      var d = porId.get(l.id);
      if (!d) { d = novoDocumento(l); porId.set(l.id, d); docs.push(d); }
      else if (!mesmoCabecalho(d, l)) d._cabecalhoDivergente = true;
      d.quantidadeItens++;
    });

    /* 2. Escopo: so DANFE e CARTAO DE CREDITO. As demais saem de tudo. */
    var reqs = entrada.requisicoes
      .filter(function (q) { return entrada.ignorarEscopo === true || tipoNoEscopo(q.tipo); })
      .map(function (q) { var c = Object.assign({}, q); c.situacao = null; return c; });
    var reqPorNro = new Map(), blocosDe = new Map(), notasCandidatas = new Map(), nomeDe = new Map();
    reqs.forEach(function (q) {
      reqPorNro.set(q.nro, q); blocosDe.set(q.nro, C.blocosNumericos(q.observacao));
      notasCandidatas.set(q.nro, []); nomeDe.set(q.nro, C.normNome(q.nomePessoa));
    });

    /* 3. Candidatas. A: numero citado + mesma filial + mesmo fornecedor.
          B: mesma filial + mesmo fornecedor + valor (1 centavo) + mesma emissao. */
    var candidatas = new Map(), citacoes = new Map();
    docs.forEach(function (d) {
      var cand = [], cit = [];
      reqs.forEach(function (q) {
        var mesmaFilialFornecedor = mesmoCodigo(q.codFilial, d.codFilial) && mesmoCodigo(q.codPessoa, d.codPessoa);
        var cita = !!d.numero && blocosDe.get(q.nro).has(d.numero);
        var a = cita && mesmaFilialFornecedor;
        var b = mesmaFilialFornecedor && valoresBatem(d.valor, q.valor) && d.emissao !== null && q.emissao === d.emissao;
        if (a || b) { cand.push({ req: q, caminho: a ? 'A' : 'B' }); notasCandidatas.get(q.nro).push(d.id); }
        else if (cita) cit.push(q);
      });
      candidatas.set(d.id, cand); citacoes.set(d.id, cit);
    });

    /* 4. Decisao, acumulando todos os motivos de REVISAR. */
    var vinculadas = new Map(), emRevisao = new Set();
    function motivo(d, codigo, nros, extra) {
      var m = { codigo: codigo, texto: MOTIVOS[codigo], requisicoes: nros.slice() };
      if (extra) Object.keys(extra).forEach(function (k) { m[k] = extra[k]; });
      d.motivos.push(m);
    }
    docs.forEach(function (d) {
      var cand = candidatas.get(d.id), cit = citacoes.get(d.id);
      var nros = cand.map(function (c) { return c.req.nro; });
      if (semCadastro(d)) motivo(d, 'fornecedor_sem_cadastro', nros);
      if (cit.length) motivo(d, 'citacao_incompativel', cit.map(function (q) { return q.nro; }));
      if (cand.length > 1) motivo(d, 'mais_de_uma', nros);
      if (cand.length === 1 && notasCandidatas.get(nros[0]).length > 1) {
        motivo(d, 'compartilhada', nros, { outrasNotas: notasCandidatas.get(nros[0]).filter(function (id) { return id !== d.id; }) });
      }
      if (d.motivos.length) {
        d.vinculo = VINCULO.REVISAR;
        nros.forEach(function (n) { emRevisao.add(n); });
        cit.forEach(function (q) { emRevisao.add(q.nro); });
      } else if (!cand.length) {
        d.vinculo = VINCULO.SEM_REQUISICAO;
      } else {
        var q = cand[0].req;
        d.vinculo = VINCULO.VINCULADA; d.requisicao = q; d.caminho = cand[0].caminho; vinculadas.set(q.nro, d.id);
        d.diferencaCentavos = (d.valor === null || q.valor === null) ? null : d.valor - q.valor;
        d.valorStatus = d.diferencaCentavos === null ? null : (Math.abs(d.diferencaCentavos) <= TOLERANCIA_CENTAVOS ? VALOR.CONCILIADO : VALOR.DIVERGENCIA);
      }
    });

    /* 5. Possivel par: so notas SEM REQUISICAO x requisicoes do escopo nao vinculadas.
          Mesmo nome de fornecedor (normalizado, nunca vazio) + mesmo valor. */
    docs.forEach(function (d) {
      if (d.vinculo !== VINCULO.SEM_REQUISICAO) return;
      var nome = C.normNome(d.nomePessoa);
      if (!nome) return;
      var pares = reqs.filter(function (q) { return !vinculadas.has(q.nro) && nomeDe.get(q.nro) === nome && valoresBatem(d.valor, q.valor); })
        .map(function (q) { return q.nro; });
      if (pares.length) {
        d.vinculo = VINCULO.REVISAR;
        motivo(d, 'possivel_par', pares);
        pares.forEach(function (n) { emRevisao.add(n); });
      }
    });

    /* 6. Requisicoes: vinculadas, em revisao, sem nota. */
    reqs.forEach(function (q) {
      q.situacao = vinculadas.has(q.nro) ? SITUACAO_REQ.VINCULADA : emRevisao.has(q.nro) ? SITUACAO_REQ.EM_REVISAO : SITUACAO_REQ.SEM_NOTA;
    });

    /* 7 e 8. Datas, evidencias, alertas e nome de exibicao da filial (primeira ocorrencia do codigo). */
    var nomesPorFilial = new Map(), alertasGerais = [];
    docs.forEach(function (d) {
      d.diasDesdeEmissao = d.emissao === null ? null : ref - d.emissao;
      if (d.vencimento === null) {
        d.situacaoData = SITUACAO_DATA.SEM_VENCIMENTO;
        d.critico = d.diasDesdeEmissao !== null && d.diasDesdeEmissao > DIAS_CRITICO;
      } else {
        var k = d.vencimento - ref;
        d.situacaoData = k < 0 ? SITUACAO_DATA.VENCIDO : k === 0 ? SITUACAO_DATA.VENCE_HOJE : k <= DIAS_AGENDA ? SITUACAO_DATA.PROXIMOS_5 : SITUACAO_DATA.FUTURO;
      }
      var envolvidas = [];
      if (d.requisicao) envolvidas.push(d.requisicao.nro);
      d.motivos.forEach(function (m) { m.requisicoes.forEach(function (n) { if (envolvidas.indexOf(n) < 0) envolvidas.push(n); }); });
      d.evidencias = envolvidas.map(function (n) { return evidencias(d, reqPorNro.get(n), blocosDe.get(n)); });
      if (d.valor === 0) d.alertas.push(ALERTAS.valor_zero);
      if (d._cabecalhoDivergente) d.alertas.push(ALERTAS.cabecalho_divergente);
      delete d._cabecalhoDivergente;
      if (!nomesPorFilial.has(d.codFilial)) nomesPorFilial.set(d.codFilial, []);
      var nomes = nomesPorFilial.get(d.codFilial);
      if (nomes.indexOf(d.nomeFilial) < 0) nomes.push(d.nomeFilial);
      d.nomeFilialExibicao = nomes[0];
    });
    nomesPorFilial.forEach(function (nomes, codigo) {
      if (nomes.length > 1) alertasGerais.push('A filial ' + codigo + ' aparece com nomes diferentes: ' + nomes.map(function (n) { return n || '(sem nome)'; }).join(' | '));
    });

    return {
      dataReferencia: ref,
      linhasNotas: entrada.notas.length,
      documentos: docs,
      requisicoesLidas: entrada.requisicoes.length,
      requisicoesNoEscopo: reqs.length,
      requisicoes: reqs,
      alertasGerais: alertasGerais
    };
  }

  /* ---------- indicadores (sobre a lista de documentos que a tela estiver mostrando) ---------- */
  function resumo(docs) {
    var r = { documentos: docs.length, valorCentavos: 0, semVencimento: 0, criticos: 0, vencidos: 0, venceHoje: 0, proximos5: 0,
      vinculadas: 0, conciliados: 0, divergencias: 0, semRequisicao: 0, revisar: 0, comAlerta: 0, valorZero: 0 };
    docs.forEach(function (d) {
      if (d.valor !== null) r.valorCentavos += d.valor;
      if (d.situacaoData === SITUACAO_DATA.SEM_VENCIMENTO) r.semVencimento++;
      if (d.critico) r.criticos++;
      if (d.situacaoData === SITUACAO_DATA.VENCIDO) r.vencidos++;
      if (d.situacaoData === SITUACAO_DATA.VENCE_HOJE) r.venceHoje++;
      if (d.situacaoData === SITUACAO_DATA.PROXIMOS_5) r.proximos5++;
      if (d.vinculo === VINCULO.VINCULADA) r.vinculadas++;
      if (d.valorStatus === VALOR.CONCILIADO) r.conciliados++;
      if (d.valorStatus === VALOR.DIVERGENCIA) r.divergencias++;
      if (d.vinculo === VINCULO.SEM_REQUISICAO) r.semRequisicao++;
      if (d.vinculo === VINCULO.REVISAR) r.revisar++;
      if (d.alertas.length) r.comAlerta++;
      if (d.alertas.indexOf(ALERTAS.valor_zero) >= 0) r.valorZero++;
    });
    return r;
  }
  /* Uma filial = um codigo presente no arquivo de notas. Ordem alfabetica do nome. */
  function porFilial(docs) {
    var mapa = new Map(), lista = [];
    docs.forEach(function (d) {
      var f = mapa.get(d.codFilial);
      if (!f) { f = { codigo: d.codFilial, nome: d.nomeFilialExibicao, documentos: [] }; mapa.set(d.codFilial, f); lista.push(f); }
      f.documentos.push(d);
    });
    lista.forEach(function (f) { f.documentos.sort(function (a, b) { return a.id - b.id; }); f.resumo = resumo(f.documentos); });
    lista.sort(function (a, b) { return String(a.nome || '').localeCompare(String(b.nome || ''), 'pt-BR') || a.codigo - b.codigo; });
    return lista;
  }
  /* Agenda: vencimento <= referencia + 5 (inclui todos os vencidos), ordem crescente de vencimento. */
  function agenda(docs) {
    return docs.filter(function (d) { return d.vencimento !== null && d.situacaoData !== SITUACAO_DATA.FUTURO; })
      .sort(function (a, b) { return a.vencimento - b.vencimento || a.id - b.id; });
  }
  /* Criticos: ordem decrescente de dias desde a emissao. */
  function criticos(docs) {
    return docs.filter(function (d) { return d.critico; })
      .sort(function (a, b) { return b.diasDesdeEmissao - a.diasDesdeEmissao || a.id - b.id; });
  }
  function requisicoesNaSituacao(resultado, situacao) {
    return resultado.requisicoes.filter(function (q) { return q.situacao === situacao; });
  }

  return {
    calcular: calcular, resumo: resumo, porFilial: porFilial, agenda: agenda, criticos: criticos,
    requisicoesNaSituacao: requisicoesNaSituacao, tipoNoEscopo: tipoNoEscopo,
    VINCULO: VINCULO, VALOR: VALOR, SITUACAO_REQ: SITUACAO_REQ, SITUACAO_DATA: SITUACAO_DATA, MOTIVOS: MOTIVOS, ALERTAS: ALERTAS
  };
});
