/* Tela do Nota Diária: carregar os dois arquivos (botao ou arrastar), data de referencia, filtro de
   classificacao, resumo de leitura, erros de entrada e as 7 abas. A tela so MOSTRA: o calculo e do motor
   e o conteudo de cada aba vem de vistas.js.
   Texto vindo do Excel e sempre exibido com textContent (nunca como HTML). Nada e guardado no navegador. */
(function () {
  'use strict';
  var C = window.Conversao, M = window.Motor, E = window.Entrada, V = window.Vistas, X = window.Exportacao, XLSX = window.XLSX;
  var MAX_ERROS_NA_TELA = 30;

  var S = {
    arquivos: { notas: null, requisicoes: null }, /* arquivos lidos (substituidos a cada nova escolha) */
    errosEscolha: [], validacao: null, resultado: null, erros: [],
    ref: C.hojeSaoPaulo(), lendo: false,
    aba: 'painel', desmarcadas: [], filial: null
  };

  function $(id) { return document.getElementById(id); }
  function el(tag, atributos, filhos) {
    var e = document.createElement(tag);
    Object.keys(atributos || {}).forEach(function (k) {
      var v = atributos[k];
      if (v === null || v === undefined) return;
      if (k === 'texto') e.textContent = v;
      else if (k === 'classe') e.className = v;
      else e.setAttribute(k, v);
    });
    (filhos || []).forEach(function (f) { if (f) e.appendChild(f); });
    return e;
  }
  var NUMERO = new Intl.NumberFormat('pt-BR');

  /* ---------- leitura dos arquivos ---------- */
  function lerBytes(arquivo) {
    return new Promise(function (ok, falha) {
      var fr = new FileReader();
      fr.onload = function () { ok(new Uint8Array(fr.result)); };
      fr.onerror = function () { falha(fr.error); };
      fr.readAsArrayBuffer(arquivo);
    });
  }
  function receberArquivos(lista) {
    var arquivos = Array.prototype.slice.call(lista || []);
    if (!arquivos.length || S.lendo) return;
    S.lendo = true; desenhar();
    /* pequena pausa para a tela mostrar "Lendo arquivos..." antes do trabalho pesado */
    setTimeout(function () {
      Promise.all(arquivos.map(function (a) {
        return lerBytes(a).then(function (bytes) { return E.lerArquivo(a.name, bytes, XLSX); }, function () {
          return { ok: false, erro: { texto: 'Não foi possível abrir "' + a.name + '".', acao: 'Feche o arquivo se ele estiver aberto em outro programa, ou exporte de novo.' } };
        });
      })).then(function (resultados) {
        var escolha = E.combinarSelecao(S.arquivos, resultados);
        S.arquivos = escolha.arquivos; S.errosEscolha = escolha.erros;
        S.lendo = false; processar(); desenhar();
      });
    }, 30);
  }
  function carregarExemplo() {
    if (S.lendo || S.exportando) return;
    var exemplo = window.Amostra;
    var arquivos = exemplo.arquivos.map(function (a) {
      return new File([Uint8Array.from(atob(a.base64), function (c) { return c.charCodeAt(0); })], a.nome);
    });
    S.ref = C.lerData(exemplo.referencia).dia;
    $('dataRef').value = C.isoData(S.ref);
    S.aba = 'painel'; S.filial = null;
    receberArquivos(arquivos);
  }
  /* Valida o par e calcula. Com qualquer erro, nada e calculado. Arquivos novos voltam o filtro para "todas". */
  function processar() {
    S.validacao = null; S.resultado = null; S.erros = []; S.desmarcadas = [];
    if (S.errosEscolha.length) { S.erros = S.errosEscolha; return; }
    if (!S.arquivos.notas && !S.arquivos.requisicoes) return; /* tela inicial */
    var v = E.validar(S.arquivos);
    if (!v.ok) { S.erros = v.erros; return; }
    S.validacao = v; calcular();
  }
  /* Recalcula do zero a partir das linhas lidas (troca de data de referencia). */
  function calcular() {
    S.resultado = S.validacao ? M.calcular({ notas: S.validacao.notas, requisicoes: S.validacao.requisicoes, dataReferencia: S.ref }) : null;
  }

  /* ---------- barra lateral (arquivos, data, filtro, telas, exportar) ---------- */
  function desenhar() {
    var n = S.arquivos.notas, q = S.arquivos.requisicoes;
    [['arqNotas', n], ['arqReqs', q]].forEach(function (p) {
      var c = $(p[0]); c.textContent = p[1] ? p[1].nome : 'não carregado'; c.className = 'valor-campo' + (p[1] ? '' : ' vazio-campo');
      if (p[1]) c.title = p[1].nome; else c.removeAttribute('title');
    });
    $('btnCarregar').disabled = S.lendo;
    $('btnExemplo').disabled = S.lendo || S.exportando;
    $('btnCarregar').textContent = S.lendo ? 'Lendo arquivos…' : 'Carregar arquivos';

    var R = S.resultado;
    $('campoFiltro').hidden = !R; $('blocoTelas').hidden = !R; $('leituraNotas').hidden = !R; $('leituraReqs').hidden = !R;
    $('btnExcel').disabled = $('btnPdf').disabled = !R || S.exportando;
    if (!R) { $('statusExportar').textContent = ''; $('statusExportar').className = 'status-exportar'; }
    if (R) {
      var L = S.validacao.leitura;
      $('leituraNotas').textContent = NUMERO.format(L.linhasNotas) + ' linhas · ' + NUMERO.format(R.documentos.length) + ' documentos únicos' +
        (L.notasSemId ? ' · ' + NUMERO.format(L.notasSemId) + ' sem identificador (ignoradas)' : '');
      $('leituraReqs').textContent = NUMERO.format(R.requisicoesLidas) + ' lidas · ' + NUMERO.format(R.requisicoesNoEscopo) + ' no escopo (DANFE e cartão de crédito)';
      desenharFiltro();
    }
    desenharAbas();
    desenharConteudo();
  }
  function desenharFiltro() {
    var caixa = $('filtro'); caixa.textContent = '';
    V.classificacoes(S.resultado).forEach(function (c) {
      var marca = el('input', { type: 'checkbox' });
      marca.checked = S.desmarcadas.indexOf(c) < 0;
      marca.addEventListener('change', function () {
        S.desmarcadas = S.desmarcadas.filter(function (x) { return x !== c; });
        if (!marca.checked) S.desmarcadas.push(c);
        desenharConteudo();
      });
      caixa.appendChild(el('label', {}, [marca, el('span', { texto: c || '(sem classificação)' })]));
    });
  }
  function desenharAbas() {
    var nav = $('abas');
    nav.querySelectorAll('.aba').forEach(function (b) {
      var ativa = b.dataset.aba === S.aba;
      b.setAttribute('aria-selected', ativa ? 'true' : 'false'); b.tabIndex = ativa ? 0 : -1;
    });
    posicionarIndicador();
  }
  function posicionarIndicador() {
    var ativa = $('abas').querySelector('.aba[aria-selected="true"]'), ind = $('indicador');
    if (!ativa || $('blocoTelas').hidden) return;
    ind.style.top = ativa.offsetTop + 'px'; ind.style.height = ativa.offsetHeight + 'px';
  }

  /* ---------- conteudo da aba aberta ---------- */
  function desenharConteudo() {
    var main = $('conteudo'); main.textContent = '';
    if (S.lendo) { main.appendChild(el('p', { classe: 'lendo', texto: 'Lendo arquivos…' })); return; }
    if (S.erros.length) { main.appendChild(caixaDeErro(S.erros)); return; }
    if (!S.resultado) {
      main.appendChild(vazio('Carregue os dados de exemplo ou selecione duas planilhas .xlsx: notas e requisições.', 'O processamento é local. Use dados fictícios ao gravar ou compartilhar a demo.'));
      return;
    }
    var v = V.montar(S.resultado, { aba: S.aba, desmarcadas: S.desmarcadas, filial: S.filial });
    if (v.seletorFilial) S.filial = v.seletorFilial.selecionada;
    var partes = S.resultado.alertasGerais.map(function (a) { return el('div', { classe: 'alerta', role: 'note', texto: a }); });
    if (v.seletorFilial) partes.push(seletorFilial(v.seletorFilial));
    v.grupos.forEach(function (g) { partes.push(grupoCartoes(g)); });
    v.blocos.forEach(function (b) { partes.push(bloco(v, b)); });
    if (v.barras) partes.push(grafico(v, v.barras));
    partes.forEach(function (p, i) { p.classList.add('entra'); if (i < 3) p.style.animationDelay = (i * 25) + 'ms'; main.appendChild(p); });
  }
  function vazio(frase, complemento) {
    return el('div', { classe: 'estado-vazio' }, [
      el('div', { classe: 'simbolo', texto: '○', 'aria-hidden': 'true' }),
      el('div', { classe: 'frase', texto: frase }),
      complemento ? el('div', { classe: 'complemento', texto: complemento }) : null
    ]);
  }
  function caixaDeErro(erros) {
    var itens = erros.slice(0, MAX_ERROS_NA_TELA).map(function (e) { return el('li', { texto: e.texto }); });
    if (erros.length > MAX_ERROS_NA_TELA) itens.push(el('li', { texto: '… e mais ' + (erros.length - MAX_ERROS_NA_TELA) + ' problema(s) do mesmo tipo.' }));
    var acoes = E.acoes(erros);
    return el('div', { classe: 'erro entra', role: 'alert' }, [
      el('p', { classe: 'erro-titulo', texto: 'Não foi possível processar. Nada foi calculado.' }),
      el('ul', {}, itens),
      acoes.length ? el('div', { classe: 'erro-acoes' }, [el('span', { classe: 'rotulo', texto: 'O que fazer' }), el('ul', {}, acoes.map(function (a) { return el('li', { texto: a }); }))]) : null
    ]);
  }
  function seletorFilial(sf) {
    var sel = el('select', { id: 'seletorFilial' }, sf.opcoes.map(function (f) {
      var o = el('option', { value: String(f.codigo), texto: f.nome + ' (' + f.codigo + ')' });
      if (f.codigo === sf.selecionada) o.selected = true;
      return o;
    }));
    sel.addEventListener('change', function () { S.filial = Number(sel.value); desenharConteudo(); var s = $('seletorFilial'); if (s) s.focus(); });
    return el('label', { classe: 'campo campo-filial' }, [el('span', { classe: 'rotulo', texto: 'Filial' }), sel]);
  }
  var COR_CATEGORIA = { volume: 'var(--petroleo)', conciliado: 'var(--success)', atencao: 'var(--warning)', critico: 'var(--danger)', neutro: 'var(--neutral)', info: 'var(--info)' };
  function grupoCartoes(g) {
    var cartoes = el('div', { classe: 'cartoes' }, g.cartoes.map(function (c) {
      var destaque = (c.categoria === 'atencao' || c.categoria === 'critico') && c.valor > 0 ? ' destaque-' + c.categoria : '';
      var k = el('div', { classe: 'kpi' + (c.tipo === 'moeda' ? ' kpi-largo' : '') }, [
        el('span', { classe: 'kpi-rotulo', texto: c.rotulo }),
        el('span', { classe: 'kpi-valor' + destaque, texto: V.formatar(c.valor, c.tipo) }),
        c.sub ? el('span', { classe: 'kpi-sub', texto: c.sub }) : null
      ]);
      k.style.setProperty('--kpi-cor', COR_CATEGORIA[c.categoria] || COR_CATEGORIA.volume);
      return k;
    }));
    return el('div', { classe: 'grupo-cartoes' }, [g.titulo ? el('span', { classe: 'eyebrow', texto: g.titulo }) : null, cartoes]);
  }
  function cabecalhoBloco(v, titulo, qtd) {
    var h = el('h2', { classe: 'titulo', texto: titulo });
    if (qtd !== null && qtd !== undefined) h.appendChild(el('span', { classe: 'qtd', texto: NUMERO.format(qtd) + (qtd === 1 ? ' linha' : ' linhas') }));
    return [el('span', { classe: 'eyebrow', texto: v.nome }), h];
  }
  function bloco(v, b) {
    var filhos = cabecalhoBloco(v, b.titulo, b.linhas.length);
    if (b.aviso) filhos.push(el('div', { classe: 'aviso', texto: b.aviso }));
    filhos.push(b.linhas.length ? tabela(b) : vazio(b.vazio));
    return el('section', { classe: 'secao' }, filhos);
  }
  var NUMERICO = { moeda: true, numero: true, pct: true };
  function celula(c, valor, extra) {
    var texto = V.formatar(valor, c.tipo);
    var classes = [NUMERICO[c.tipo] ? 'num' : '', c.tipo === 'longo' ? 'longo' : '', extra || ''].join(' ').trim();
    if ((c.tipo === 'etiqueta' || c.tipo === 'evidencia') && texto !== V.AUSENTE) {
      return el('td', { classe: classes || null }, [el('span', { classe: 'etiqueta ' + V.estiloEtiqueta(texto), texto: texto })]);
    }
    return el('td', { classe: classes || null, texto: texto });
  }
  function tabela(b) {
    var thead = el('thead');
    if (b.agrupado) {
      var linhaGrupo = el('tr', { classe: 'grupo' }), atual = null, th = null;
      b.colunas.forEach(function (c) {
        if (th && c.grupo === atual) { th.colSpan += 1; return; }
        atual = c.grupo; th = el('th', { scope: 'colgroup', texto: c.grupo || '' }); th.colSpan = 1; linhaGrupo.appendChild(th);
      });
      thead.appendChild(linhaGrupo);
    }
    thead.appendChild(el('tr', {}, b.colunas.map(function (c) { return el('th', { scope: 'col', classe: NUMERICO[c.tipo] ? 'num' : null, texto: c.titulo }); })));
    var tbody = el('tbody');
    b.linhas.forEach(function (l, i) {
      var classeLinha = i % 2 ? 'par' : null;
      if (!b.agrupado) {
        tbody.appendChild(el('tr', { classe: classeLinha }, b.colunas.map(function (c) { return celula(c, c.valor(l)); })));
        return;
      }
      var trs = l.sub.map(function (s, j) {
        var tr = el('tr', { classe: classeLinha });
        b.colunas.forEach(function (c) {
          if (c.nivel === 'nota') {
            if (j > 0) return;
            var td = celula(c, c.valor(l, s), 'nota-grupo'); td.rowSpan = l.sub.length; tr.appendChild(td);
          } else tr.appendChild(celula(c, c.valor(l, s)));
        });
        return tr;
      });
      /* passar o mouse em qualquer linha da nota realca o grupo inteiro */
      trs.forEach(function (tr) {
        tr.addEventListener('mouseenter', function () { trs.forEach(function (x) { x.classList.add('foco'); }); });
        tr.addEventListener('mouseleave', function () { trs.forEach(function (x) { x.classList.remove('foco'); }); });
        tbody.appendChild(tr);
      });
    });
    var caixa = el('div', { classe: 'tabela-caixa', tabindex: '0', role: 'region', 'aria-label': b.titulo }, [el('table', {}, [thead, tbody])]);
    return caixa;
  }
  function grafico(v, g) {
    var filhos = cabecalhoBloco(v, g.titulo, null);
    filhos.push(el('p', { classe: 'nota-apoio', texto: g.sub }));
    if (!g.itens.length) { filhos.push(vazio(g.vazio)); return el('section', { classe: 'secao' }, filhos); }
    var maximo = Math.max.apply(null, g.itens.map(function (i) { return i.valor; }).concat([1]));
    filhos.push(el('div', { classe: 'grafico', role: 'list' }, g.itens.map(function (i) {
      var pct = (i.valor / maximo * 100) + '%';
      var frase = NUMERO.format(i.valor) + (i.valor === 1 ? ' crítico' : ' críticos') + ' de ' + NUMERO.format(i.total) + (i.total === 1 ? ' documento' : ' documentos');
      var barra = el('div', { classe: 'barra' }); barra.style.width = pct;
      var dica = el('span', { classe: 'dica-barra', texto: frase, 'aria-hidden': 'true' }); dica.style.left = 'max(40px, min(' + pct + ', calc(100% - 40px)))';
      return el('div', { classe: 'barra-linha', role: 'listitem', tabindex: '0', 'aria-label': i.rotulo + ': ' + frase }, [
        el('span', { classe: 'barra-rotulo', texto: i.rotulo, title: i.rotulo }),
        el('div', { classe: 'trilho' }, [barra, dica]),
        el('span', { classe: 'barra-valor', texto: NUMERO.format(i.valor) })
      ]);
    })));
    return el('section', { classe: 'secao' }, filhos);
  }

  /* ---------- exportacao da aba aberta (com filtro e data de referencia) ---------- */
  function textoDoFiltro() {
    var todas = V.classificacoes(S.resultado);
    var marcadas = todas.filter(function (c) { return S.desmarcadas.indexOf(c) < 0; });
    if (marcadas.length === todas.length) return 'todas as classificações';
    if (!marcadas.length) return 'nenhuma classificação';
    return marcadas.map(function (c) { return c || '(sem classificação)'; }).join(', ');
  }
  function agora() {
    return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
      .format(new Date()).replace(',', '');
  }
  /* Entrega o arquivo para a pessoa salvar (nada vai para a internet). */
  function salvar(nome, bytes, tipo) {
    var url = URL.createObjectURL(new Blob([bytes], { type: tipo }));
    var a = document.createElement('a'); a.href = url; a.download = nome; a.style.display = 'none';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);
  }
  function exportar(formato) {
    if (!S.resultado || S.exportando) return;
    var status = $('statusExportar');
    S.exportando = true; desenharBotoesExportar(formato); status.className = 'status-exportar'; status.textContent = 'Gerando o arquivo…';
    setTimeout(function () {
      try {
        var v = V.montar(S.resultado, { aba: S.aba, desmarcadas: S.desmarcadas, filial: S.filial });
        var ctx = { ref: S.ref, filtro: textoDoFiltro(), geradoEm: agora() }, nome = X.nomeArquivo(v, S.ref, formato === 'excel' ? 'xlsx' : 'pdf');
        if (formato === 'excel') {
          window.NotaDiaria.salvar(nome, XLSX.write(X.planilhas(v, ctx, XLSX), { type: 'array', bookType: 'xlsx' }), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
        } else {
          window.NotaDiaria.salvar(nome, X.pdf(v, ctx, window.jspdf.jsPDF).doc.output('arraybuffer'), 'application/pdf');
        }
        status.textContent = 'Arquivo gerado: ' + nome;
      } catch (e) {
        status.className = 'status-exportar falhou'; status.textContent = 'Não foi possível gerar o arquivo. Tente de novo; se continuar, avise o responsável pelo painel.';
      }
      S.exportando = false; desenharBotoesExportar();
    }, 30);
  }
  function desenharBotoesExportar(formato) {
    $('btnExcel').disabled = $('btnPdf').disabled = !S.resultado || S.exportando;
    $('btnExemplo').disabled = S.lendo || S.exportando;
    $('btnExcel').textContent = S.exportando && formato === 'excel' ? 'Gerando…' : 'Excel';
    $('btnPdf').textContent = S.exportando && formato === 'pdf' ? 'Gerando…' : 'PDF';
  }

  /* ---------- inicio ---------- */
  function iniciar() {
    $('btnExcel').addEventListener('click', function () { exportar('excel'); });
    $('btnPdf').addEventListener('click', function () { exportar('pdf'); });
    var entrada = $('entradaArquivos'), soltar = $('soltar'), data = $('dataRef'), nav = $('abas');
    $('btnCarregar').addEventListener('click', function () { entrada.click(); });
    $('btnExemplo').addEventListener('click', carregarExemplo);
    entrada.addEventListener('change', function () { receberArquivos(entrada.files); entrada.value = ''; });
    ['dragenter', 'dragover'].forEach(function (t) { soltar.addEventListener(t, function (ev) { ev.preventDefault(); soltar.classList.add('ativo'); }); });
    ['dragleave', 'drop'].forEach(function (t) { soltar.addEventListener(t, function () { soltar.classList.remove('ativo'); }); });
    soltar.addEventListener('drop', function (ev) { ev.preventDefault(); receberArquivos(ev.dataTransfer && ev.dataTransfer.files); });
    /* arquivo solto fora da area: nao deixa o navegador abrir o arquivo no lugar da pagina */
    ['dragover', 'drop'].forEach(function (t) { window.addEventListener(t, function (ev) { ev.preventDefault(); }); });
    data.value = C.isoData(S.ref);
    data.addEventListener('change', function () {
      var p = /^(\d{4})-(\d{2})-(\d{2})$/.exec(data.value);
      if (!p) { data.value = C.isoData(S.ref); return; } /* data apagada: volta para a anterior */
      S.ref = C.diaDe(+p[1], +p[2], +p[3]); calcular(); desenhar();
    });
    V.ABAS.forEach(function (a) {
      var b = el('button', { type: 'button', classe: 'aba', role: 'tab', 'data-aba': a.id, texto: a.nome });
      b.addEventListener('click', function () { if (S.aba === a.id) return; irPara(a.id); });
      nav.appendChild(b);
    });
    /* setas do teclado trocam de tela */
    nav.addEventListener('keydown', function (ev) {
      var avanca = ev.key === 'ArrowDown' || ev.key === 'ArrowRight', volta = ev.key === 'ArrowUp' || ev.key === 'ArrowLeft';
      if (!avanca && !volta) return;
      ev.preventDefault();
      var i = V.ABAS.map(function (a) { return a.id; }).indexOf(S.aba), n = V.ABAS.length;
      irPara(V.ABAS[(i + (avanca ? 1 : n - 1)) % n].id);
      nav.querySelector('.aba[aria-selected="true"]').focus();
    });
    window.addEventListener('resize', posicionarIndicador);
    desenhar();
  }
  /* Ponto de entrada para conferencias automaticas (recebe objetos File). */
  /* Troca a tela do painel e volta o conteudo para o topo. */
  function irPara(aba) { S.aba = aba; desenharAbas(); desenharConteudo(); window.scrollTo(0, 0); }
  window.NotaDiaria = { receberArquivos: receberArquivos, estado: S, salvar: salvar, exportar: exportar, irPara: irPara };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
