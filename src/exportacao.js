/* Exportacao da aba aberta do Nota Diária em Excel (.xlsx) e PDF.
   Recebe a mesma estrutura que a tela desenha (vistas.js), entao as colunas e as linhas saem iguais,
   com o filtro de classificacao e a data de referencia ja aplicados. Nada de impressao do navegador.
   Regras: docs/interface-e-aceite.md.
   Roda no Node (testes) e no navegador; as bibliotecas (SheetJS e jsPDF) entram como parametro. */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica(require('./conversao.js'), require('./vistas.js'));
  else raiz.Exportacao = fabrica(raiz.Conversao, raiz.Vistas);
})(typeof self !== 'undefined' ? self : this, function (C, V) {
  'use strict';

  var SERIE_EXCEL_1970 = 25569;
  var FORMATO = { moeda: '"R$" #,##0.00', data: 'dd/mm/yyyy', pct: '0%', numero: '#,##0' };

  function semAcento(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function slug(s) { return semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''); }
  /* nota-diaria_<aba>_<AAAA-MM-DD da referencia>.<ext> */
  function nomeArquivo(vista, ref, ext) { return 'nota-diaria_' + slug(vista.nome) + '_' + C.isoData(ref) + '.' + ext; }

  /* ======================= Excel ======================= */
  /* Celula da planilha: dinheiro, data, codigo e contagem como numero; ausente = celula vazia. */
  function celulaExcel(v, tipo) {
    if (v === null || v === undefined || v === '') return null;
    if (tipo === 'moeda') return { t: 'n', v: v / 100, z: FORMATO.moeda };
    if (tipo === 'data') return { t: 'n', v: v + SERIE_EXCEL_1970, z: FORMATO.data };
    if (tipo === 'numero') return { t: 'n', v: v, z: FORMATO.numero };
    if (tipo === 'pct') return { t: 'n', v: v, z: FORMATO.pct };
    if (tipo === 'codigo') {
      var n = Number(v);
      return (typeof v === 'number' || /^\d+$/.test(String(v))) && isFinite(n) ? { t: 'n', v: n } : { t: 's', v: String(v) };
    }
    if (tipo === 'evidencia') return { t: 's', v: V.formatar(v, 'evidencia') };
    return { t: 's', v: String(v) };
  }
  function texto(v) { return v === null || v === undefined ? null : { t: 's', v: String(v) }; }
  /* Linhas de celulas -> aba do Excel, com largura de coluna pelo conteudo e celulas mescladas. */
  function montarAba(XLSX, linhas, mesclas) {
    var ws = {}, largura = [], maxC = 0;
    linhas.forEach(function (linha, r) {
      linha.forEach(function (cel, c) {
        maxC = Math.max(maxC, c);
        if (!cel) return;
        ws[XLSX.utils.encode_cell({ r: r, c: c })] = cel;
        var n = cel.t === 's' ? String(cel.v).length : (cel.z === FORMATO.moeda ? String(Math.round(cel.v)).length + 7 : 12);
        largura[c] = Math.min(60, Math.max(largura[c] || 8, n + 2));
      });
    });
    ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(0, linhas.length - 1), c: maxC } });
    ws['!cols'] = largura.map(function (w) { return { wch: w || 10 }; });
    if (mesclas && mesclas.length) ws['!merges'] = mesclas;
    return ws;
  }
  function nomeDeAba(nome, usados) {
    var base = String(nome).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Planilha', n = base, i = 2;
    while (usados[n.toLowerCase()]) { var suf = ' ' + i++; n = base.slice(0, 31 - suf.length) + suf; }
    usados[n.toLowerCase()] = true;
    return n;
  }
  /* Um bloco (tabela da tela) -> linhas de celulas e mesclas. Mesmas colunas, mesmas linhas, mesma ordem. */
  function blocoParaLinhas(b) {
    var linhas = [], mesclas = [];
    if (b.agrupado) {
      var grupo = [], atual = null, inicio = 0;
      b.colunas.forEach(function (c, i) {
        if (i > 0 && c.grupo === atual) { grupo.push(null); return; }
        if (i > 0 && i - 1 > inicio) mesclas.push({ s: { r: 0, c: inicio }, e: { r: 0, c: i - 1 } });
        atual = c.grupo; inicio = i; grupo.push(texto(c.grupo || null));
      });
      if (b.colunas.length - 1 > inicio) mesclas.push({ s: { r: 0, c: inicio }, e: { r: 0, c: b.colunas.length - 1 } });
      linhas.push(grupo);
    }
    linhas.push(b.colunas.map(function (c) { return texto(c.titulo); }));
    if (!b.linhas.length) { linhas.push([texto(b.vazio)]); return { linhas: linhas, mesclas: mesclas }; }
    b.linhas.forEach(function (l) {
      if (!b.agrupado) { linhas.push(b.colunas.map(function (c) { return celulaExcel(c.valor(l), c.tipo); })); return; }
      var primeira = linhas.length;
      l.sub.forEach(function (s, j) {
        linhas.push(b.colunas.map(function (c) { return c.nivel === 'nota' && j > 0 ? null : celulaExcel(c.valor(l, s), c.tipo); }));
      });
      if (l.sub.length > 1) {
        b.colunas.forEach(function (c, i) { if (c.nivel === 'nota') mesclas.push({ s: { r: primeira, c: i }, e: { r: primeira + l.sub.length - 1, c: i } }); });
      }
    });
    return { linhas: linhas, mesclas: mesclas };
  }
  /* ctx: { ref (dia), filtro (texto), geradoEm (texto) } */
  function planilhas(vista, ctx, XLSX) {
    var wb = XLSX.utils.book_new(), usados = {};
    function adicionar(nome, linhas, mesclas) { XLSX.utils.book_append_sheet(wb, montarAba(XLSX, linhas, mesclas), nomeDeAba(nome, usados)); }
    adicionar('Informações', [
      [texto('Nota Diária — Controle Diário de DANFEs')],
      [texto('Aba'), texto(vista.nome)],
      [texto('Data de referência'), celulaExcel(ctx.ref, 'data')],
      [texto('Filtro de classificação'), texto(ctx.filtro)],
      [texto('Gerado em'), texto(ctx.geradoEm)]
    ]);
    if (vista.grupos.length) {
      var comGrupo = vista.grupos.some(function (g) { return g.titulo; });
      var linhas = [comGrupo ? [texto('Grupo'), texto('Indicador'), texto('Valor')] : [texto('Indicador'), texto('Valor')]];
      vista.grupos.forEach(function (g) {
        g.cartoes.forEach(function (c) {
          var lin = [texto(c.rotulo), celulaExcel(c.valor, c.tipo)];
          linhas.push(comGrupo ? [texto(g.titulo)].concat(lin) : lin);
        });
      });
      adicionar('Indicadores', linhas);
    }
    vista.blocos.forEach(function (b) { var r = blocoParaLinhas(b); adicionar(b.titulo, r.linhas, r.mesclas); });
    if (vista.barras) {
      adicionar(vista.barras.titulo, [[texto('Filial'), texto('Críticos'), texto('Documentos')]].concat(vista.barras.itens.map(function (i) {
        return [texto(i.rotulo), celulaExcel(i.valor, 'numero'), celulaExcel(i.total, 'numero')];
      })));
    }
    return wb;
  }

  /* ======================= PDF ======================= */
  var COR = {
    petroleo: [22, 63, 64], ink: [45, 45, 45], inkMid: [92, 92, 92], inkLight: [140, 140, 140], border: [214, 214, 214], borderLt: [235, 235, 235],
    surface: [244, 244, 242], branco: [255, 255, 255], success: [26, 107, 60], warning: [122, 78, 0], danger: [160, 28, 28], info: [22, 63, 64], neutral: [92, 92, 92]
  };
  var COR_ETIQUETA = { ok: COR.success, info: COR.info, atencao: COR.warning, critico: COR.danger, neutro: COR.neutral };
  var COR_CATEGORIA = { volume: COR.petroleo, conciliado: COR.success, atencao: COR.warning, critico: COR.danger, neutro: COR.neutral, info: COR.info };
  var PAGINA = { largura: 841.89, altura: 595.28, margem: 30, topo: 74, rodape: 34 };
  var TAMANHOS = [8, 7, 6]; /* 6 pt = minimo legivel */
  var LARGURA_TEXTO_LONGO = 26; /* em "ems": coluna de texto longo quebra linha nessa largura */

  function textoPdf(v, tipo) { return V.formatar(v, tipo); }
  /* Colunas repetidas quando a tabela e dividida em mais de uma pagina: o ID do documento (ou o numero da
     requisicao) e, na aba Revisar, tambem o numero da requisicao de cada sub-linha. */
  function colunasDeIdentificacao(b) {
    var titulos = b.colunas.map(function (c) { return c.titulo; });
    var doc = titulos.indexOf('ID Documento'), req = titulos.indexOf('Nº Requisição');
    if (b.agrupado) return [doc, req].filter(function (i) { return i >= 0; });
    if (doc >= 0) return [doc];
    if (req >= 0) return [req];
    return [0];
  }
  /* Na aba Revisar o grupo vai na propria coluna, em duas linhas (a linha de grupos com celulas
     mescladas desalinha quando a tabela e dividida entre paginas). */
  function rotuloGrupo(g) {
    if (!g) return '';
    if (/^Evid/.test(g)) return 'BATE?';
    if (/^Requisi/.test(g)) return 'REQUISIÇÃO';
    return g.toUpperCase();
  }
  function tituloPdf(b, c) {
    var g = b.agrupado ? rotuloGrupo(c.grupo) : '';
    return (g ? g + '\n' : '') + c.titulo.toUpperCase();
  }
  function corpoPdf(b) {
    var corpo = [];
    b.linhas.forEach(function (l, li) {
      var fundo = li % 2 ? COR.surface : COR.branco;
      var subs = b.agrupado ? l.sub : [null];
      subs.forEach(function (s, j) {
        var linha = [];
        b.colunas.forEach(function (c) {
          if (b.agrupado && c.nivel === 'nota' && j > 0) return;
          var v = b.agrupado ? c.valor(l, s) : c.valor(l), t = textoPdf(v, c.tipo);
          var cel = { content: t, styles: { fillColor: fundo } };
          if ((c.tipo === 'etiqueta' || c.tipo === 'evidencia') && t !== V.AUSENTE) cel.styles.textColor = COR_ETIQUETA[V.estiloEtiqueta(t)];
          if (b.agrupado && c.nivel === 'nota' && subs.length > 1) cel.rowSpan = subs.length;
          linha.push(cel);
        });
        corpo.push(linha);
      });
    });
    return corpo;
  }
  function cabecalhoPdf(b) {
    return [b.colunas.map(function (c) { return { content: tituloPdf(b, c) }; })];
  }
  /* Largura que a tabela precisa num tamanho de fonte: maior texto de cada coluna (texto longo quebra). */
  function larguraNecessaria(doc, b, corpo, tamanho) {
    doc.setFontSize(tamanho);
    var folga = 2 * (tamanho > 6 ? 4 : 3) + 1, total = 0;
    b.colunas.forEach(function (c, i) {
      var w = Math.max.apply(null, tituloPdf(b, c).split('\n').map(function (t) { return doc.getTextWidth(t); }));
      b.linhas.forEach(function (l) {
        (b.agrupado ? l.sub : [null]).forEach(function (s) { w = Math.max(w, doc.getTextWidth(textoPdf(b.agrupado ? c.valor(l, s) : c.valor(l), c.tipo))); });
      });
      if (c.tipo === 'longo') w = Math.min(w, LARGURA_TEXTO_LONGO * tamanho);
      total += w + folga;
    });
    return total;
  }

  /* ctx: { ref, filtro, geradoEm }. Devolve { doc, info } (info: o que foi desenhado, para conferencia). */
  function pdf(vista, ctx, jsPDF) {
    var doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'a4' });
    var W = PAGINA.largura, H = PAGINA.altura, M = PAGINA.margem, util = W - 2 * M, y = PAGINA.topo;
    var info = { tabelas: [], cartoes: 0, barras: 0 };
    doc.setFont('helvetica', 'normal');
    function cor(c) { doc.setTextColor(c[0], c[1], c[2]); }
    function espaco(h) { if (y + h > H - PAGINA.rodape - 10) { doc.addPage(); y = PAGINA.topo; } }
    function tituloBloco(titulo, apoio) {
      espaco(60);
      doc.setFontSize(11); cor(COR.petroleo); doc.text(titulo, M, y + 10); y += 18;
      if (apoio) { doc.setFontSize(8); cor(COR.inkMid); var ls = doc.splitTextToSize(apoio, util); doc.text(ls, M, y + 6); y += 10 * ls.length + 2; }
    }

    /* cartoes */
    vista.grupos.forEach(function (g) {
      espaco(64);
      if (g.titulo) { doc.setFontSize(7); cor(COR.inkLight); doc.text(g.titulo.toUpperCase(), M, y + 6); y += 11; }
      var n = g.cartoes.length, gap = 8, w = Math.min(128, (util - gap * (n - 1)) / n), h = 42;
      g.cartoes.forEach(function (c, i) {
        var x = M + i * (w + gap), k = COR_CATEGORIA[c.categoria] || COR.petroleo;
        doc.setDrawColor(COR.borderLt[0], COR.borderLt[1], COR.borderLt[2]); doc.setFillColor(255, 255, 255); doc.setLineWidth(0.6); doc.rect(x, y, w, h, 'FD');
        doc.setFillColor(k[0], k[1], k[2]); doc.rect(x, y, w, 2, 'F');
        doc.setFontSize(6.5); cor(COR.inkLight); doc.text(doc.splitTextToSize(c.rotulo.toUpperCase(), w - 12)[0], x + 6, y + 13);
        doc.setFontSize(13); cor((c.categoria === 'atencao' || c.categoria === 'critico') && c.valor > 0 ? k : COR.ink); doc.text(V.formatar(c.valor, c.tipo), x + 6, y + 32);
        info.cartoes++;
      });
      y += h + 14;
    });

    /* tabelas */
    vista.blocos.forEach(function (b) {
      tituloBloco(b.titulo + '  (' + b.linhas.length + (b.linhas.length === 1 ? ' linha)' : ' linhas)'), b.aviso);
      if (!b.linhas.length) { doc.setFontSize(9); cor(COR.inkMid); doc.text(b.vazio, M, y + 8); y += 26; info.tabelas.push({ titulo: b.titulo, linhas: 0, fonte: null, dividida: false }); return; }
      var corpo = corpoPdf(b), tamanho = null;
      for (var i = 0; i < TAMANHOS.length; i++) { if (larguraNecessaria(doc, b, corpo, TAMANHOS[i]) <= util) { tamanho = TAMANHOS[i]; break; } }
      var dividida = tamanho === null; if (dividida) tamanho = TAMANHOS[TAMANHOS.length - 1];
      var repetir = colunasDeIdentificacao(b), estilosColuna = {};
      b.colunas.forEach(function (c, ci) {
        var e = {};
        if (c.tipo === 'moeda' || c.tipo === 'numero' || c.tipo === 'pct') e.halign = 'right';
        e.cellWidth = c.tipo === 'longo' ? LARGURA_TEXTO_LONGO * tamanho : (dividida ? 'wrap' : 'auto');
        estilosColuna[ci] = e;
      });
      var opcoes = {
        startY: y, margin: { top: PAGINA.topo, bottom: PAGINA.rodape + 6, left: M, right: M }, theme: 'plain',
        head: cabecalhoPdf(b), body: corpo, showHead: 'everyPage', rowPageBreak: 'avoid',
        styles: { font: 'helvetica', fontStyle: 'normal', fontSize: tamanho, textColor: COR.ink, cellPadding: tamanho > 6 ? 4 : 3, overflow: 'linebreak', valign: 'top', lineWidth: 0 },
        headStyles: { fillColor: COR.surface, textColor: COR.inkLight, fontSize: Math.max(6, tamanho - 1), valign: 'bottom' },
        columnStyles: estilosColuna,
        didDrawCell: function (d) {
          if (d.section === 'head') {
            doc.setDrawColor(COR.border[0], COR.border[1], COR.border[2]); doc.setLineWidth(1); doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
          } else if (d.section === 'body') {
            doc.setDrawColor(COR.borderLt[0], COR.borderLt[1], COR.borderLt[2]); doc.setLineWidth(0.5); doc.line(d.cell.x, d.cell.y + d.cell.height, d.cell.x + d.cell.width, d.cell.y + d.cell.height);
          }
        }
      };
      if (dividida) { opcoes.horizontalPageBreak = true; opcoes.horizontalPageBreakRepeat = repetir; opcoes.tableWidth = 'wrap'; }
      doc.autoTable(opcoes);
      info.tabelas.push({ titulo: b.titulo, linhas: b.linhas.length, linhasPdf: corpo.length, fonte: tamanho, dividida: dividida,
        repete: dividida ? repetir.map(function (i) { return b.colunas[i].titulo; }) : null });
      y = doc.lastAutoTable.finalY + 22;
    });

    /* grafico de criticos por filial: barras desenhadas em vetor (qualidade de impressao) */
    if (vista.barras) {
      var g = vista.barras;
      tituloBloco(g.titulo, g.sub);
      if (!g.itens.length) { doc.setFontSize(9); cor(COR.inkMid); doc.text(g.vazio, M, y + 8); y += 26; }
      var maximo = Math.max.apply(null, g.itens.map(function (i) { return i.valor; }).concat([1]));
      var xTrilho = M + 210, larguraTrilho = util - 210 - 40;
      g.itens.forEach(function (it) {
        espaco(16);
        doc.setFontSize(8); cor(COR.inkMid); doc.text(doc.splitTextToSize(it.rotulo, 200)[0], M, y + 7);
        doc.setFillColor(COR.surface[0], COR.surface[1], COR.surface[2]); doc.rect(xTrilho, y, larguraTrilho, 8, 'F');
        if (it.valor > 0) { doc.setFillColor(COR.danger[0], COR.danger[1], COR.danger[2]); doc.rect(xTrilho, y, larguraTrilho * it.valor / maximo, 8, 'F'); }
        cor(COR.ink); doc.text(String(it.valor), W - M, y + 7, { align: 'right' });
        y += 15; info.barras++;
      });
    }

    /* cabecalho e rodape em todas as paginas */
    var total = doc.internal.getNumberOfPages();
    for (var p = 1; p <= total; p++) {
      doc.setPage(p);
      doc.setFontSize(15); cor(COR.petroleo); doc.text('Nota Diária', M, 32);
      var xSub = M + doc.getTextWidth('Nota Diária') + 10;
      doc.setFontSize(10); cor(COR.inkMid); doc.text('Controle Diário de DANFEs — ' + vista.nome, xSub, 32);
      doc.setFontSize(8); cor(COR.inkMid);
      var dados = doc.splitTextToSize('Data de referência: ' + C.fmtData(ctx.ref) + '   ·   Filtro de classificação: ' + ctx.filtro + '   ·   Gerado em ' + ctx.geradoEm, util).slice(0, 2);
      doc.text(dados, M, 46);
      var linhaY = 54 + (dados.length - 1) * 9;
      doc.setDrawColor(COR.border[0], COR.border[1], COR.border[2]); doc.setLineWidth(0.6); doc.line(M, linhaY, W - M, linhaY);
      doc.setFontSize(7.5); cor(COR.inkLight);
      doc.text('Nota Diária', M, H - 16); doc.text('Página ' + p + ' de ' + total, W - M, H - 16, { align: 'right' });
    }
    info.paginas = total;
    return { doc: doc, info: info };
  }

  return { nomeArquivo: nomeArquivo, celulaExcel: celulaExcel, planilhas: planilhas, pdf: pdf, FORMATO: FORMATO };
});
