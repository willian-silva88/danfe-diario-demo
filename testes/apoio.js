/* Apoio dos testes. A normalizacao usa o mesmo codigo da pagina (src/entrada.js): os casos inventados
   e as planilhas de exemplo passam pelo mesmo caminho que os arquivos carregados na tela. */
const fs = require('fs');
const path = require('path');
const XLSX = require('../vendor/xlsx.full.min.js');
const Entrada = require('../src/entrada.js');

/* Lista de objetos (uma linha por objeto, chaves = nomes de coluna) -> "arquivo" no formato da entrada. */
function arquivoDeObjetos(tipo, objetos, nome) {
  const cabecalho = [];
  objetos.forEach(o => Object.keys(o).forEach(k => { if (!cabecalho.includes(k)) cabecalho.push(k); }));
  const mapa = {};
  cabecalho.forEach((c, i) => { mapa[c.trim().toLowerCase()] = i; });
  return { nome: nome || tipo + '.xlsx', tipo, cabecalho, mapa, linhas: objetos.map((o, i) => ({ numero: i + 2, valores: cabecalho.map(c => (o[c] === undefined ? null : o[c])) })) };
}
function normalizarSemErro(arquivo) {
  const r = Entrada.normalizar(arquivo);
  if (r.erros.length) throw new Error('dados de teste com erro: ' + r.erros.map(e => e.texto).join(' | '));
  return r.linhas;
}
const normalizarNotas = objetos => normalizarSemErro(arquivoDeObjetos('notas', objetos));
const normalizarRequisicoes = objetos => normalizarSemErro(arquivoDeObjetos('requisicoes', objetos));

function casosInventados() {
  return JSON.parse(fs.readFileSync(path.join(__dirname, 'casos_inventados.json'), 'utf8'));
}
function planilhasDemo() {
  const nomes = ['notas-demo.xlsx', 'requisicoes-demo.xlsx'];
  const resultados = nomes.map(nome => Entrada.lerArquivo(nome, fs.readFileSync(path.join(__dirname, '..', 'exemplos', nome)), XLSX));
  const selecao = Entrada.combinarSelecao(null, resultados);
  if (selecao.erros.length) throw new Error(selecao.erros.map(e => e.texto).join(' | '));
  return Entrada.validar(selecao.arquivos);
}
/* Gera um .xlsx (bytes) com uma aba (Dados por padrao) e cabecalho na linha 1. */
function xlsxDeObjetos(objetos, opcoes) {
  const o = opcoes || {};
  const wb = XLSX.utils.book_new();
  (o.abasAntes || []).forEach((linhas, i) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(linhas), 'Outra' + (i + 1)));
  XLSX.utils.book_append_sheet(wb, o.aoa ? XLSX.utils.aoa_to_sheet(o.aoa) : XLSX.utils.json_to_sheet(objetos), o.aba || 'Dados');
  return XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
}

/* jsPDF e o complemento de tabelas da pasta vendor, no Node (o complemento procura o modulo "jspdf"). */
function carregarJsPDF() {
  const Module = require('module');
  const original = Module._resolveFilename;
  Module._resolveFilename = function (pedido, ...resto) {
    if (pedido === 'jspdf') return path.join(__dirname, '..', 'vendor', 'jspdf.umd.min.js');
    return original.call(this, pedido, ...resto);
  };
  try {
    const { jsPDF } = require('../vendor/jspdf.umd.min.js');
    require('../vendor/jspdf.plugin.autotable.min.js');
    return jsPDF;
  } finally { Module._resolveFilename = original; }
}

module.exports = { carregarJsPDF, XLSX, Entrada, arquivoDeObjetos, normalizarNotas, normalizarRequisicoes, casosInventados, planilhasDemo, xlsxDeObjetos };
