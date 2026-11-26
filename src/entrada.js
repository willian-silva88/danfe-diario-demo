/* Leitura e validacao dos dois arquivos exportados do sistema (notas e requisicoes).
   Sem tela: recebe os bytes do arquivo e a biblioteca de Excel (SheetJS) e devolve linhas
   normalizadas no formato do motor, ou a lista de erros. Roda no Node (testes) e no navegador.
   Regras: docs/entrada-e-calculo.md.

   Erros sao objetos { texto, acao, arquivo?, nomeArquivo?, linha?, coluna? }:
   "texto" diz o que aconteceu e "acao" diz o que fazer. Com qualquer erro, nada e calculado. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./conversao.js'));
  else raiz.Entrada = fabrica(raiz.Conversao);
})(typeof self !== 'undefined' ? self : this, function (C) {
  'use strict';

  var TIPOS = {
    notas: {
      chave: 'id_documento', nome: 'notas', consulta: 'NOTAS FISCAIS',
      colunas: ['id_documento', 'codigo_pessoa', 'nome_pessoa', 'codigo_filial', 'nome_filial', 'numero', 'serie', 'data_emissao',
        'data_vencimento', 'valor_total', 'natureza_operacao', 'classificacao']
    },
    requisicoes: {
      chave: 'Nro_Requisicao', nome: 'requisições', consulta: 'REQUISIÇÕES DE PAGAMENTO',
      colunas: ['Nro_Requisicao', 'Codigo_Filial_Requisicao', 'Tipo_Documento', 'Codigo_Pessoa', 'Nome_Pessoa', 'Data_Emissao',
        'Data_Vencimento', 'Valor', 'Observacao', 'Solicitante', 'Departamento', 'Forma_Pagto']
    }
  };
  var ACAO = {
    linha: 'Confira as linhas apontadas no sistema e exporte o arquivo de novo.',
    colunas: 'Exporte a consulta de novo, completa, sem apagar nem renomear colunas.',
    escolha: 'Escolha um arquivo de notas e um de requisições.'
  };

  /* Nome de coluna comparado sem diferenciar maiusculas e espacos nas pontas. */
  function chaveColuna(nome) { return String(nome === null || nome === undefined ? '' : nome).trim().toLowerCase(); }
  function mapaCabecalho(cabecalho) {
    var m = {};
    cabecalho.forEach(function (c, i) { var k = chaveColuna(c); if (k && m[k] === undefined) m[k] = i; });
    return m;
  }
  function aspas(nome) { return '"' + nome + '"'; }
  function mostrar(v) {
    var s = typeof v === 'string' ? v : String(v);
    if (s.length > 40) s = s.slice(0, 40) + '…';
    return '"' + s + '"';
  }

  /* Uma aba -> { cabecalho, mapa, linhas: [{ numero (linha do Excel), valores: [...] }] }. Le os valores crus. */
  function tabelaDaAba(ws, XLSX) {
    if (!ws || !ws['!ref']) return { cabecalho: [], mapa: {}, linhas: [] };
    var inicio = XLSX.utils.decode_range(ws['!ref']).s.r;
    var tabela = XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: null, blankrows: true });
    var cabecalho = tabela[0] || [];
    return {
      cabecalho: cabecalho, mapa: mapaCabecalho(cabecalho),
      linhas: tabela.slice(1).map(function (valores, i) { return { numero: inicio + 2 + i, valores: valores }; })
    };
  }

  /* Le um arquivo e descobre o tipo pelas colunas (nunca pelo nome do arquivo ou da aba).
     Usa a primeira aba que tenha a coluna-chave. */
  function lerArquivo(nome, bytes, XLSX) {
    if (!/\.xlsx$/i.test(nome)) {
      return { ok: false, erro: { texto: 'O arquivo ' + aspas(nome) + ' não é uma planilha .xlsx.', acao: 'Use o arquivo exportado do sistema, sem converter.' } };
    }
    var wb;
    try {
      wb = XLSX.read(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), { type: 'array' });
    } catch (e) {
      return { ok: false, erro: { texto: 'Não foi possível abrir ' + aspas(nome) + ' como planilha do Excel.', acao: 'Feche o arquivo se ele estiver aberto em outro programa, ou exporte de novo.' } };
    }
    for (var i = 0; i < wb.SheetNames.length; i++) {
      var aba = wb.SheetNames[i], t = tabelaDaAba(wb.Sheets[aba], XLSX);
      var temNotas = t.mapa[chaveColuna(TIPOS.notas.chave)] !== undefined, temReqs = t.mapa[chaveColuna(TIPOS.requisicoes.chave)] !== undefined;
      if (temNotas && temReqs) {
        return { ok: false, erro: { texto: 'O arquivo ' + aspas(nome) + ' tem colunas das duas consultas (id_documento e Nro_Requisicao).', acao: 'Use os arquivos exportados do sistema, um de cada consulta, sem juntar.' } };
      }
      if (temNotas || temReqs) {
        return { ok: true, arquivo: { nome: nome, tipo: temNotas ? 'notas' : 'requisicoes', aba: aba, cabecalho: t.cabecalho, mapa: t.mapa, linhas: t.linhas } };
      }
    }
    return { ok: false, erro: {
      texto: 'O arquivo ' + aspas(nome) + ' não é a consulta de notas nem a de requisições (não tem a coluna id_documento nem a coluna Nro_Requisicao).',
      acao: 'Confira se exportou as consultas certas: ' + TIPOS.notas.consulta + ' e ' + TIPOS.requisicoes.consulta + '.' } };
  }

  /* Junta uma nova escolha de arquivos ao que ja estava carregado.
     atual: { notas, requisicoes } (arquivos ja lidos ou null); resultados: retornos de lerArquivo.
     Com erro, nada muda. Sem erro, cada arquivo novo substitui o do mesmo tipo. */
  function combinarSelecao(atual, resultados) {
    var erros = [], porTipo = { notas: [], requisicoes: [] };
    resultados.forEach(function (r) { if (r.ok) porTipo[r.arquivo.tipo].push(r.arquivo); else erros.push(r.erro); });
    Object.keys(porTipo).forEach(function (tipo) {
      if (porTipo[tipo].length > 1) {
        erros.push({ texto: 'Os arquivos ' + porTipo[tipo].map(function (a) { return aspas(a.nome); }).join(' e ') + ' são todos de ' + TIPOS[tipo].nome + '.', acao: ACAO.escolha });
      }
    });
    var arquivos = { notas: atual && atual.notas || null, requisicoes: atual && atual.requisicoes || null };
    if (!erros.length) {
      if (porTipo.notas.length) arquivos.notas = porTipo.notas[0];
      if (porTipo.requisicoes.length) arquivos.requisicoes = porTipo.requisicoes[0];
    }
    return { arquivos: arquivos, erros: erros };
  }

  function colunasFaltando(arquivo) {
    return TIPOS[arquivo.tipo].colunas.filter(function (c) { return arquivo.mapa[chaveColuna(c)] === undefined; });
  }
  function linhaVazia(valores) {
    return valores.every(function (v) { return v === null || v === undefined || (typeof v === 'string' && v.trim() === ''); });
  }

  /* Linhas de um arquivo -> linhas no formato do motor + erros por linha e coluna. */
  function normalizar(arquivo) {
    var tipo = arquivo.tipo, linhas = [], erros = [], lidas = 0, semId = 0, vistos = new Map();
    arquivo.linhas.forEach(function (l) {
      if (linhaVazia(l.valores)) return;
      lidas++;
      function cru(col) { var i = arquivo.mapa[chaveColuna(col)]; var v = i === undefined ? null : l.valores[i]; return v === undefined ? null : v; }
      function erro(col, texto) {
        erros.push({ arquivo: tipo, nomeArquivo: arquivo.nome, linha: l.numero, coluna: col, acao: ACAO.linha,
          texto: 'Arquivo de ' + TIPOS[tipo].nome + ' (' + aspas(arquivo.nome) + '), linha ' + l.numero + ', coluna ' + col + ': ' + texto + '.' });
      }
      function data(col) { var r = C.lerData(cru(col)); if (!r.ok) { erro(col, mostrar(cru(col)) + ' não é uma data válida (dd/mm/aaaa)'); return null; } return r.dia; }
      function valor(col) { var r = C.lerValor(cru(col)); if (!r.ok) { erro(col, mostrar(cru(col)) + ' não é um valor em reais'); return null; } return r.centavos; }
      function codigo(col) { var r = C.lerInteiro(cru(col)); if (!r.ok) { erro(col, mostrar(cru(col)) + ' não é um código numérico'); return null; } return r.valor; }

      if (tipo === 'notas') {
        var id = C.lerInteiro(cru('id_documento'));
        if (id.ok && id.valor === null) { semId++; return; } /* nota sem identificador: ignorada e contada */
        if (!id.ok) { erro('id_documento', mostrar(cru('id_documento')) + ' não é um identificador numérico'); return; }
        var numero = C.lerNumeroNota(cru('numero'));
        if (!numero.ok) erro('numero', mostrar(cru('numero')) + ' não é um número de nota (só algarismos)');
        var emissao = data('data_emissao');
        if (emissao === null && C.lerData(cru('data_emissao')).ok) erro('data_emissao', 'a data de emissão está vazia (o painel precisa dela para calcular os prazos)');
        var codFilial = codigo('codigo_filial');
        if (codFilial === null && C.lerInteiro(cru('codigo_filial')).ok) erro('codigo_filial', 'o código da filial está vazio');
        linhas.push({
          id: id.valor, codPessoa: codigo('codigo_pessoa'), nomePessoa: C.texto(cru('nome_pessoa')), codFilial: codFilial,
          nomeFilial: C.texto(cru('nome_filial')), numero: numero.ok ? numero.valor : null, serie: C.texto(cru('serie')),
          emissao: emissao, vencimento: data('data_vencimento'), valor: valor('valor_total'),
          natureza: C.texto(cru('natureza_operacao')), classificacao: C.texto(cru('classificacao'))
        });
      } else {
        var nro = C.lerInteiro(cru('Nro_Requisicao'));
        if (!nro.ok) { erro('Nro_Requisicao', mostrar(cru('Nro_Requisicao')) + ' não é um número de requisição'); return; }
        if (nro.valor === null) { erro('Nro_Requisicao', 'o número da requisição está vazio'); return; }
        if (!vistos.has(nro.valor)) vistos.set(nro.valor, []);
        vistos.get(nro.valor).push(l.numero);
        var obs = cru('Observacao');
        linhas.push({
          nro: nro.valor, codFilial: codigo('Codigo_Filial_Requisicao'), tipo: C.texto(cru('Tipo_Documento')), codPessoa: codigo('Codigo_Pessoa'),
          nomePessoa: C.texto(cru('Nome_Pessoa')), emissao: data('Data_Emissao'), vencimento: data('Data_Vencimento'), valor: valor('Valor'),
          observacao: obs === null ? '' : String(obs), solicitante: C.texto(cru('Solicitante')), departamento: C.texto(cru('Departamento')),
          formaPagto: C.texto(cru('Forma_Pagto'))
        });
      }
    });
    vistos.forEach(function (linhasDoNro, nro) {
      if (linhasDoNro.length > 1) {
        erros.push({ arquivo: tipo, nomeArquivo: arquivo.nome, linha: linhasDoNro[1], coluna: 'Nro_Requisicao',
          texto: 'A requisição ' + nro + ' aparece mais de uma vez no arquivo de requisições (' + aspas(arquivo.nome) + '): linhas ' + linhasDoNro.join(', ') + '.',
          acao: 'Cada requisição deve aparecer uma vez só. Exporte a consulta de novo.' });
      }
    });
    return { linhas: linhas, erros: erros, linhasLidas: lidas, semId: semId };
  }

  /* Confere o par de arquivos carregados. Com qualquer erro: ok = false e nada vai para o motor. */
  function validar(arquivos) {
    var erros = [];
    ['notas', 'requisicoes'].forEach(function (tipo) {
      if (!arquivos || !arquivos[tipo]) {
        erros.push({ texto: 'Falta o arquivo de ' + TIPOS[tipo].nome + '.', acao: 'Carregue a planilha de ' + TIPOS[tipo].consulta + ' no formato .xlsx. São necessários os dois arquivos: o de notas e o de requisições.' });
      }
    });
    if (erros.length) return { ok: false, erros: erros };
    ['notas', 'requisicoes'].forEach(function (tipo) {
      var falta = colunasFaltando(arquivos[tipo]);
      if (falta.length) {
        erros.push({ arquivo: tipo, nomeArquivo: arquivos[tipo].nome, colunas: falta, acao: ACAO.colunas,
          texto: 'No arquivo de ' + TIPOS[tipo].nome + ' (' + aspas(arquivos[tipo].nome) + ') ' + (falta.length > 1 ? 'faltam as colunas: ' : 'falta a coluna: ') + falta.join(', ') + '.' });
      }
    });
    if (erros.length) return { ok: false, erros: erros };
    var n = normalizar(arquivos.notas), q = normalizar(arquivos.requisicoes);
    erros = n.erros.concat(q.erros);
    if (erros.length) return { ok: false, erros: erros };
    return {
      ok: true, erros: [], notas: n.linhas, requisicoes: q.linhas,
      leitura: { arquivoNotas: arquivos.notas.nome, arquivoRequisicoes: arquivos.requisicoes.nome, linhasNotas: n.linhasLidas, notasSemId: n.semId, requisicoesLidas: q.linhas.length }
    };
  }

  /* Acoes distintas de uma lista de erros, na ordem em que aparecem (para a tela mostrar uma vez so). */
  function acoes(erros) {
    var vistas = [];
    erros.forEach(function (e) { if (e.acao && vistas.indexOf(e.acao) < 0) vistas.push(e.acao); });
    return vistas;
  }

  return { TIPOS: TIPOS, tabelaDaAba: tabelaDaAba, lerArquivo: lerArquivo, combinarSelecao: combinarSelecao, normalizar: normalizar, validar: validar, acoes: acoes };
});
