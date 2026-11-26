/* Conteudo de cada aba do Nota Diária: cartoes, blocos (colunas + linhas) e grafico.
   Sem tela e sem regra de negocio: so organiza o que o motor calculou. A tela desenha esta estrutura e a
   exportacao grava a mesma estrutura, para que Excel e PDF tenham as mesmas colunas e linhas.
   Abas: docs/interface-e-aceite.md. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./conversao.js'), require('./motor.js'));
  else raiz.Vistas = fabrica(raiz.Conversao, raiz.Motor);
})(typeof self !== 'undefined' ? self : this, function (C, M) {
  'use strict';

  var ABAS = [
    { id: 'painel', nome: 'Painel Executivo' },
    { id: 'controle', nome: 'Controle NF x Req' },
    { id: 'revisar', nome: 'Revisar' },
    { id: 'reqs', nome: 'Requisições sem nota' },
    { id: 'filial', nome: 'Visões por filial' },
    { id: 'criticos', nome: 'Sem vencimento críticos' },
    { id: 'agenda', nome: 'Agenda de vencimentos' }
  ];
  var AUSENTE = '—';
  var SEM_NOME = '(sem nome)';
  var MOEDA = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
  var NUMERO = new Intl.NumberFormat('pt-BR');
  var PCT = new Intl.NumberFormat('pt-BR', { style: 'percent', maximumFractionDigits: 0 });

  /* Texto de exibicao. Ausente aparece como "—", nunca como zero. */
  function formatar(v, tipo) {
    if (v === null || v === undefined || v === '') return AUSENTE;
    if (tipo === 'moeda') return MOEDA.format(v / 100);
    if (tipo === 'data') return C.fmtData(v);
    if (tipo === 'numero') return NUMERO.format(v);
    if (tipo === 'pct') return PCT.format(v);
    if (tipo === 'evidencia') return v ? 'BATE' : 'NÃO BATE';
    return String(v);
  }
  /* Estilo da etiqueta de status. */
  function estiloEtiqueta(texto) {
    switch (texto) {
      case 'CONCILIADO': case 'CONCILIADA': case 'BATE': return 'ok';
      case 'VINCULADA': case 'PRÓXIMOS 5 DIAS': return 'info';
      case 'REVISAR': case 'DIVERGÊNCIA': case 'VINCULADA – DIVERGÊNCIA': case 'VENCE HOJE': case 'NÃO BATE': return 'atencao';
      case 'VENCIDO': case 'SEM VENCIMENTO INFORMADO': return 'critico';
      default: return 'neutro';
    }
  }
  function nomeOu(v) { return v ? v : SEM_NOME; }
  function filialRotulo(d) { return nomeOu(d.nomeFilialExibicao) + ' (' + d.codFilial + ')'; }
  function col(titulo, tipo, valor, extra) {
    var c = { titulo: titulo, tipo: tipo, valor: valor };
    Object.keys(extra || {}).forEach(function (k) { c[k] = extra[k]; });
    return c;
  }
  function cartao(rotulo, valor, tipo, categoria, sub) { return { rotulo: rotulo, valor: valor, tipo: tipo, categoria: categoria, sub: sub || null }; }
  function porId(a, b) { return a.id - b.id; }
  function porNro(a, b) { return a.nro - b.nro; }

  var CRITERIO = { A: 'Nº da nota na observação + filial + fornecedor', B: 'Filial + fornecedor + valor + emissão' };
  var STATUS_DATA = { VENCIDO: 'VENCIDO', VENCE_HOJE: 'VENCE HOJE', PROXIMOS_5: 'PRÓXIMOS 5 DIAS' };
  function requisicaoNaFilial(d) {
    if (d.vinculo === M.VINCULO.REVISAR) return 'REVISAR';
    if (d.vinculo === M.VINCULO.SEM_REQUISICAO) return 'PENDENTE DE REQUISIÇÃO';
    if (d.valorStatus === M.VALOR.CONCILIADO) return 'CONCILIADA';
    if (d.valorStatus === M.VALOR.DIVERGENCIA) return 'VINCULADA – DIVERGÊNCIA';
    return 'VINCULADA'; /* vinculada sem valor para comparar */
  }
  function textoMotivos(d) {
    return d.motivos.map(function (m) {
      return m.codigo === 'compartilhada' && m.outrasNotas && m.outrasNotas.length ? m.texto + ' (nota ' + m.outrasNotas.join(', ') + ')' : m.texto;
    }).join('; ');
  }

  /* ---------- filtro de classificacao: muda so o que e exibido e contado ---------- */
  function classificacoes(res) {
    var vistas = [];
    res.documentos.forEach(function (d) { if (vistas.indexOf(d.classificacao) < 0) vistas.push(d.classificacao); });
    return vistas.sort(function (a, b) { return a.localeCompare(b, 'pt-BR'); });
  }
  /* desmarcadas: lista das classificacoes que a pessoa desmarcou (vazia = todas marcadas) */
  function documentosVisiveis(res, desmarcadas) {
    var fora = desmarcadas || [];
    return res.documentos.filter(function (d) { return fora.indexOf(d.classificacao) < 0; });
  }
  function filiais(res) {
    return M.porFilial(res.documentos).map(function (f) { return { codigo: f.codigo, nome: nomeOu(f.nome) }; });
  }

  /* ---------- colunas reutilizadas ---------- */
  function colunasRequisicao() {
    return [
      col('Nº Requisição', 'codigo', function (q) { return q.nro; }),
      col('Tipo', 'texto', function (q) { return q.tipo; }),
      col('Cód. Filial', 'codigo', function (q) { return q.codFilial; }),
      col('Emissão', 'data', function (q) { return q.emissao; }),
      col('Vencimento', 'data', function (q) { return q.vencimento; }),
      col('Cód. Pessoa', 'codigo', function (q) { return q.codPessoa; }),
      col('Fornecedor', 'texto', function (q) { return nomeOu(q.nomePessoa); }),
      col('Valor', 'moeda', function (q) { return q.valor; }),
      col('Solicitante', 'texto', function (q) { return q.solicitante; }),
      col('Departamento', 'texto', function (q) { return q.departamento; }),
      col('Forma Pagto.', 'texto', function (q) { return q.formaPagto; }),
      col('Observação', 'longo', function (q) { return q.observacao; })
    ];
  }

  /* Monta a aba pedida. op: { aba, desmarcadas, filial } */
  function montar(res, op) {
    var aba = op.aba || 'painel';
    var docs = documentosVisiveis(res, op.desmarcadas), r = M.resumo(docs);
    var semNota = M.requisicoesNaSituacao(res, M.SITUACAO_REQ.SEM_NOTA).slice().sort(porNro);
    var emRevisao = M.requisicoesNaSituacao(res, M.SITUACAO_REQ.EM_REVISAO).slice().sort(porNro);
    var nomeAba = ABAS.filter(function (a) { return a.id === aba; })[0].nome;
    var v = { aba: aba, nome: nomeAba, grupos: [], blocos: [], barras: null, seletorFilial: null };

    if (aba === 'painel') {
      var fs = M.porFilial(docs);
      v.grupos = [
        { titulo: 'Volume', cartoes: [cartao('Documentos únicos', r.documentos, 'numero', 'volume'), cartao('Valor total', r.valorCentavos, 'moeda', 'volume')] },
        { titulo: 'Pontos de atenção', cartoes: [
          cartao('Sem vencimento', r.semVencimento, 'numero', 'critico'),
          cartao('Críticos > 5 dias', r.criticos, 'numero', 'critico'),
          cartao('Vencidos', r.vencidos, 'numero', 'critico'),
          cartao('Revisar', r.revisar, 'numero', 'atencao'),
          cartao('Alertas', r.comAlerta, 'numero', 'atencao', 'documentos com alerta')] }
      ];
      v.blocos.push({ titulo: 'Resumo por filial', vazio: 'Nenhum documento com o filtro atual.', linhas: fs, colunas: [
        col('Filial', 'texto', function (f) { return nomeOu(f.nome) + ' (' + f.codigo + ')'; }),
        col('Documentos', 'numero', function (f) { return f.resumo.documentos; }),
        col('Valor Total', 'moeda', function (f) { return f.resumo.valorCentavos; }),
        col('Sem Vencimento', 'numero', function (f) { return f.resumo.semVencimento; }),
        col('Críticos >5d', 'numero', function (f) { return f.resumo.criticos; }),
        col('Vencidos', 'numero', function (f) { return f.resumo.vencidos; }),
        col('Próx. 5 dias (inclui hoje)', 'numero', function (f) { return f.resumo.proximos5 + f.resumo.venceHoje; }),
        col('% sem vencimento', 'pct', function (f) { return f.resumo.documentos ? f.resumo.semVencimento / f.resumo.documentos : null; }),
        col('Notas sem Requisição', 'numero', function (f) { return f.resumo.semRequisicao; }),
        col('Revisar', 'numero', function (f) { return f.resumo.revisar; })
      ] });
      v.barras = { titulo: 'Críticos por filial', sub: 'Documentos sem vencimento há mais de 5 dias da emissão.', vazio: 'Nenhum documento com o filtro atual.',
        itens: fs.map(function (f) { return { rotulo: nomeOu(f.nome) + ' (' + f.codigo + ')', codigo: f.codigo, valor: f.resumo.criticos, total: f.resumo.documentos }; }) };
    } else if (aba === 'controle') {
      v.grupos = [{ titulo: null, cartoes: [
        cartao('Notas únicas', r.documentos, 'numero', 'volume'),
        cartao('Valor total das notas', r.valorCentavos, 'moeda', 'volume'),
        cartao('Conciliadas', r.conciliados, 'numero', 'conciliado'),
        cartao('Sem requisição', r.semRequisicao, 'numero', 'neutro'),
        cartao('Revisar', r.revisar, 'numero', 'atencao'),
        cartao('Requisições sem nota', semNota.length, 'numero', 'neutro')] }];
      var req = function (f) { return function (d) { return d.requisicao ? f(d.requisicao) : null; }; };
      v.blocos.push({ titulo: 'Notas fiscais × requisições', vazio: 'Nenhum documento com o filtro atual.', linhas: docs.slice().sort(porId), colunas: [
        col('Vínculo', 'etiqueta', function (d) { return d.vinculo; }),
        col('Valor', 'etiqueta', function (d) { return d.valorStatus; }),
        col('ID Documento', 'codigo', function (d) { return d.id; }),
        col('Cód. Filial', 'codigo', function (d) { return d.codFilial; }),
        col('Filial', 'texto', function (d) { return nomeOu(d.nomeFilialExibicao); }),
        col('Nº Nota', 'codigo', function (d) { return d.numero; }),
        col('Série', 'texto', function (d) { return d.serie; }),
        col('Emissão NF', 'data', function (d) { return d.emissao; }),
        col('Vencimento', 'data', function (d) { return d.vencimento; }),
        col('Cód. Pessoa', 'codigo', function (d) { return d.codPessoa; }),
        col('Fornecedor', 'texto', function (d) { return nomeOu(d.nomePessoa); }),
        col('Valor NF', 'moeda', function (d) { return d.valor; }),
        col('Nº Requisição', 'codigo', req(function (q) { return q.nro; })),
        col('Emissão Req.', 'data', req(function (q) { return q.emissao; })),
        col('Valor Req.', 'moeda', req(function (q) { return q.valor; })),
        col('Diferença', 'moeda', function (d) { return d.diferencaCentavos; }),
        col('Solicitante', 'texto', req(function (q) { return q.solicitante; })),
        col('Departamento', 'texto', req(function (q) { return q.departamento; })),
        col('Forma Pagto.', 'texto', req(function (q) { return q.formaPagto; })),
        col('Critério de vínculo', 'texto', function (d) { return d.caminho ? CRITERIO[d.caminho] : null; }),
        col('Observação', 'longo', req(function (q) { return q.observacao; })),
        col('Alertas', 'longo', function (d) { return d.alertas.join('; '); })
      ] });
    } else if (aba === 'revisar') {
      var linhas = docs.filter(function (d) { return d.vinculo === M.VINCULO.REVISAR; }).sort(porId).map(function (d) {
        var sub = d.evidencias.map(function (e) { return { q: e.requisicao, e: e }; });
        return { nota: d, sub: sub.length ? sub : [{ q: null, e: null }] };
      });
      var daNota = function (f) { return function (l) { return f(l.nota); }; };
      var daReq = function (f) { return function (l, s) { return s && s.q ? f(s.q) : null; }; };
      var evid = function (k) { return function (l, s) { return s && s.e ? s.e[k] : null; }; };
      v.blocos.push({ titulo: 'Notas para revisar', agrupado: true, vazio: 'Nada para revisar.',
        aviso: 'Nenhum destes casos foi vinculado. Para cada requisição envolvida, as evidências mostram o que bate e o que não bate com a nota. Quem decide é você.',
        linhas: linhas, colunas: [
          col('ID Documento', 'codigo', daNota(function (d) { return d.id; }), { nivel: 'nota', grupo: 'Nota' }),
          col('Filial', 'texto', daNota(filialRotulo), { nivel: 'nota', grupo: 'Nota' }),
          col('Nº Nota', 'codigo', daNota(function (d) { return d.numero; }), { nivel: 'nota', grupo: 'Nota' }),
          col('Cód. Pessoa', 'codigo', daNota(function (d) { return d.codPessoa; }), { nivel: 'nota', grupo: 'Nota' }),
          col('Fornecedor', 'texto', daNota(function (d) { return nomeOu(d.nomePessoa); }), { nivel: 'nota', grupo: 'Nota' }),
          col('Valor NF', 'moeda', daNota(function (d) { return d.valor; }), { nivel: 'nota', grupo: 'Nota' }),
          col('Emissão NF', 'data', daNota(function (d) { return d.emissao; }), { nivel: 'nota', grupo: 'Nota' }),
          col('Motivos', 'longo', daNota(textoMotivos), { nivel: 'nota', grupo: 'Nota' }),
          col('Nº Requisição', 'codigo', daReq(function (q) { return q.nro; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Tipo', 'texto', daReq(function (q) { return q.tipo; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Cód. Filial', 'codigo', daReq(function (q) { return q.codFilial; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Cód. Pessoa', 'codigo', daReq(function (q) { return q.codPessoa; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Fornecedor', 'texto', daReq(function (q) { return nomeOu(q.nomePessoa); }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Valor Req.', 'moeda', daReq(function (q) { return q.valor; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Emissão Req.', 'data', daReq(function (q) { return q.emissao; }), { nivel: 'req', grupo: 'Requisição envolvida' }),
          col('Filial', 'evidencia', evid('filial'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Cód. fornecedor', 'evidencia', evid('codFornecedor'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Nome', 'evidencia', evid('nomeFornecedor'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Valor', 'evidencia', evid('valor'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Emissão', 'evidencia', evid('emissao'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Nº citado', 'evidencia', evid('numeroCitado'), { nivel: 'req', grupo: 'Evidências (bate / não bate)' }),
          col('Observação da requisição', 'longo', daReq(function (q) { return q.observacao; }), { nivel: 'req', grupo: '' })
        ] });
    } else if (aba === 'reqs') {
      v.blocos.push({ titulo: 'Requisições sem nota correspondente', vazio: 'Nenhuma requisição sem nota.', linhas: semNota, colunas: colunasRequisicao(),
        aviso: 'Requisição não usada pelo cruzamento. Isso não prova que a nota não existe.' });
      v.blocos.push({ titulo: 'Requisições em revisão', vazio: 'Nenhuma requisição em revisão.', linhas: emRevisao, colunas: colunasRequisicao() });
    } else if (aba === 'filial') {
      var opcoes = filiais(res), escolhida = opcoes.filter(function (f) { return f.codigo === op.filial; })[0] || opcoes[0] || null;
      v.seletorFilial = { opcoes: opcoes, selecionada: escolhida ? escolhida.codigo : null };
      var ds = escolhida ? docs.filter(function (d) { return d.codFilial === escolhida.codigo; }).sort(porId) : [];
      var rf = M.resumo(ds);
      v.grupos = [{ titulo: null, cartoes: [cartao('Documentos únicos', rf.documentos, 'numero', 'volume'), cartao('Valor total', rf.valorCentavos, 'moeda', 'volume'),
        cartao('Data de referência', res.dataReferencia, 'data', 'volume')] }];
      v.blocos.push({ titulo: escolhida ? escolhida.nome + ' (' + escolhida.codigo + ')' : 'Filial', vazio: 'Nenhum documento desta filial com o filtro atual.', linhas: ds, colunas: [
        col('ID Documento', 'codigo', function (d) { return d.id; }),
        col('Cód. Pessoa', 'codigo', function (d) { return d.codPessoa; }),
        col('Nome Pessoa', 'texto', function (d) { return nomeOu(d.nomePessoa); }),
        col('Cód. Filial', 'codigo', function (d) { return d.codFilial; }),
        col('Nome Filial', 'texto', function (d) { return nomeOu(d.nomeFilialExibicao); }),
        col('Número', 'codigo', function (d) { return d.numero; }),
        col('Série', 'texto', function (d) { return d.serie; }),
        col('Emissão', 'data', function (d) { return d.emissao; }),
        col('Vencimento', 'data', function (d) { return d.vencimento; }),
        col('Valor Total', 'moeda', function (d) { return d.valor; }),
        col('Natureza da Operação', 'texto', function (d) { return d.natureza; }),
        col('Classificação', 'texto', function (d) { return d.classificacao; }),
        col('Requisição', 'etiqueta', requisicaoNaFilial)
      ] });
    } else if (aba === 'criticos') {
      v.blocos.push({ titulo: 'Documentos sem vencimento há mais de 5 dias da emissão', vazio: 'Sem documentos críticos', linhas: M.criticos(docs), colunas: [
        col('ID Documento', 'codigo', function (d) { return d.id; }),
        col('Filial', 'texto', function (d) { return nomeOu(d.nomeFilialExibicao); }),
        col('Pessoa', 'texto', function (d) { return nomeOu(d.nomePessoa); }),
        col('Número', 'codigo', function (d) { return d.numero; }),
        col('Emissão', 'data', function (d) { return d.emissao; }),
        col('Dias desde a emissão', 'numero', function (d) { return d.diasDesdeEmissao; }),
        col('Valor Total', 'moeda', function (d) { return d.valor; }),
        col('Situação', 'etiqueta', function () { return 'SEM VENCIMENTO INFORMADO'; })
      ] });
    } else if (aba === 'agenda') {
      v.blocos.push({ titulo: 'Agenda de vencimentos', vazio: 'Sem vencimentos no período', linhas: M.agenda(docs),
        aviso: 'A base não tem data de pagamento; vencido não significa não pago.', colunas: [
          col('ID Documento', 'codigo', function (d) { return d.id; }),
          col('Filial', 'texto', function (d) { return nomeOu(d.nomeFilialExibicao); }),
          col('Pessoa', 'texto', function (d) { return nomeOu(d.nomePessoa); }),
          col('Vencimento', 'data', function (d) { return d.vencimento; }),
          col('Valor Total', 'moeda', function (d) { return d.valor; }),
          col('Status', 'etiqueta', function (d) { return STATUS_DATA[d.situacaoData]; })
        ] });
    }
    return v;
  }

  return { ABAS: ABAS, AUSENTE: AUSENTE, SEM_NOME: SEM_NOME, formatar: formatar, estiloEtiqueta: estiloEtiqueta, montar: montar,
    classificacoes: classificacoes, documentosVisiveis: documentosVisiveis, filiais: filiais };
});
