/* Conversao dos valores lidos do Excel: datas, dinheiro, codigos e textos.
   Funcoes puras: rodam igual no Node (testes) e no navegador.
   Convencoes usadas no projeto inteiro:
   - data = numero inteiro de dias desde 01/01/1970 (so o dia: sem hora e sem fuso); null = ausente;
   - dinheiro = centavos inteiros; null = ausente (ausente nunca vira zero). */
(function (raiz, fabrica) {
  if (typeof module === 'object' && module.exports) module.exports = fabrica();
  else raiz.Conversao = fabrica();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MS_POR_DIA = 86400000;
  var SERIE_EXCEL_1970 = 25569; /* numero de serie do Excel que corresponde a 01/01/1970 */

  /* ---------- datas ---------- */
  function diaDe(ano, mes, dia) {
    return Math.round(Date.UTC(ano, mes - 1, dia) / MS_POR_DIA);
  }
  function partesDoDia(n) {
    var t = new Date(n * MS_POR_DIA);
    return { ano: t.getUTCFullYear(), mes: t.getUTCMonth() + 1, dia: t.getUTCDate() };
  }
  function dataExiste(ano, mes, dia) {
    if (ano < 1900 || ano > 2999 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return false;
    var p = partesDoDia(diaDe(ano, mes, dia));
    return p.ano === ano && p.mes === mes && p.dia === dia;
  }
  var RE_DATA_BR = /^(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

  /* Le uma data do Excel. Devolve { ok: true, dia } (dia null = ausente) ou { ok: false }.
     Aceita: texto dd/mm/aaaa (com ou sem hora depois), numero de serie do Excel e data nativa.
     Vazio ou zero = ausente. Nunca deixa o navegador adivinhar o formato. */
  function lerData(v) {
    if (v === null || v === undefined || v === 0) return { ok: true, dia: null };
    if (v instanceof Date) {
      if (isNaN(v.getTime())) return { ok: false };
      return { ok: true, dia: diaDe(v.getFullYear(), v.getMonth() + 1, v.getDate()) };
    }
    if (typeof v === 'number') {
      if (!isFinite(v) || v < 1) return { ok: false };
      var n = Math.floor(v) - SERIE_EXCEL_1970, p = partesDoDia(n);
      return p.ano >= 1900 && p.ano <= 2999 ? { ok: true, dia: n } : { ok: false };
    }
    if (typeof v !== 'string') return { ok: false };
    var s = v.trim();
    if (s === '' || s === '0') return { ok: true, dia: null };
    var m = RE_DATA_BR.exec(s);
    if (!m) return { ok: false };
    var dia = +m[1], mes = +m[2], ano = +m[3];
    if (!dataExiste(ano, mes, dia)) return { ok: false };
    if (m[4] !== undefined && (+m[4] > 23 || +m[5] > 59 || (m[6] !== undefined && +m[6] > 59))) return { ok: false };
    return { ok: true, dia: diaDe(ano, mes, dia) };
  }
  function fmtData(n) {
    if (n === null || n === undefined) return '';
    var p = partesDoDia(n);
    return String(p.dia).padStart(2, '0') + '/' + String(p.mes).padStart(2, '0') + '/' + p.ano;
  }
  function isoData(n) {
    var p = partesDoDia(n);
    return p.ano + '-' + String(p.mes).padStart(2, '0') + '-' + String(p.dia).padStart(2, '0');
  }
  /* Hoje em America/Sao_Paulo, so o dia. "agora" e opcional (usado nos testes). */
  function hojeSaoPaulo(agora) {
    var partes = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: 'numeric', day: 'numeric' })
      .formatToParts(agora || new Date());
    var x = {};
    partes.forEach(function (p) { x[p.type] = +p.value; });
    return diaDe(x.year, x.month, x.day);
  }

  /* ---------- dinheiro ---------- */
  var RE_VALOR_BR = /^-?(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d+)?$/;
  /* Le um valor em dinheiro. Devolve { ok: true, centavos } (null = ausente) ou { ok: false }.
     Numero do Excel ou texto no padrao brasileiro (1.234,56). */
  function lerValor(v) {
    if (v === null || v === undefined) return { ok: true, centavos: null };
    if (typeof v === 'number') return isFinite(v) ? { ok: true, centavos: Math.round(v * 100) } : { ok: false };
    if (typeof v !== 'string') return { ok: false };
    var s = v.trim().replace(/^R\$\s*/, '');
    if (s === '') return { ok: true, centavos: null };
    if (!RE_VALOR_BR.test(s)) return { ok: false };
    return { ok: true, centavos: Math.round(parseFloat(s.replace(/\./g, '').replace(',', '.')) * 100) };
  }

  /* ---------- codigos e numeros ---------- */
  /* Inteiro. Devolve { ok: true, valor } (null = ausente) ou { ok: false }. */
  function lerInteiro(v) {
    if (v === null || v === undefined) return { ok: true, valor: null };
    if (typeof v === 'number') return Number.isInteger(v) ? { ok: true, valor: v } : { ok: false };
    if (typeof v !== 'string') return { ok: false };
    var s = v.trim();
    if (s === '') return { ok: true, valor: null };
    return /^-?\d+$/.test(s) ? { ok: true, valor: parseInt(s, 10) } : { ok: false };
  }
  /* Numero da nota como texto de digitos, sem zeros a esquerda (000123 -> "123"). */
  function lerNumeroNota(v) {
    if (v === null || v === undefined) return { ok: true, valor: null };
    var s;
    if (typeof v === 'number') { if (!Number.isInteger(v) || v < 0) return { ok: false }; s = String(v); }
    else if (typeof v === 'string') { s = v.trim(); if (s === '') return { ok: true, valor: null }; if (!/^\d+$/.test(s)) return { ok: false }; }
    else return { ok: false };
    return { ok: true, valor: s.replace(/^0+/, '') || '0' };
  }

  /* ---------- textos ---------- */
  function texto(v) { return (v === null || v === undefined) ? '' : String(v).trim(); }
  function semAcento(s) { return String(s).normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  /* Tipo de documento: sem diferenciar maiusculas, acentos e espacos nas pontas. */
  function normTipo(v) { return semAcento(texto(v)).toUpperCase(); }
  /* Nome de fornecedor (so no possivel par): sem acentos, maiusculas, pontuacao vira espaco, espacos juntados. */
  function normNome(v) { return semAcento(texto(v)).toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim(); }
  /* Blocos numericos da observacao: tudo que nao e letra nem numero vira espaco; dos blocos so de
     digitos, tira os zeros a esquerda. O numero da nota casa quando e IGUAL a um bloco. */
  function blocosNumericos(obs) {
    var blocos = new Set();
    String(obs === null || obs === undefined ? '' : obs).replace(/[^\p{L}\p{N}]+/gu, ' ').split(' ').forEach(function (b) {
      if (/^[0-9]+$/.test(b)) blocos.add(b.replace(/^0+/, '') || '0');
    });
    return blocos;
  }

  return {
    diaDe: diaDe, partesDoDia: partesDoDia, lerData: lerData, fmtData: fmtData, isoData: isoData, hojeSaoPaulo: hojeSaoPaulo,
    lerValor: lerValor, lerInteiro: lerInteiro, lerNumeroNota: lerNumeroNota,
    texto: texto, normTipo: normTipo, normNome: normNome, blocosNumericos: blocosNumericos
  };
});
