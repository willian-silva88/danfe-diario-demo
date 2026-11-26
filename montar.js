/* Junta tudo em um unico arquivo: node montar.js  ->  "Nota Diária.html"
   Bibliotecas e codigo vao embutidos na pagina; nada e carregado da internet. */
const fs = require('fs');
const path = require('path');
const XLSX = require('./vendor/xlsx.full.min.js');

const raiz = __dirname;
const ler = f => fs.readFileSync(path.join(raiz, f), 'utf8');
const script = f => '<script>\n' + ler(f).replace(/<\/script/gi, '<\\/script') + '\n</script>';

const SCRIPTS = ['vendor/xlsx.full.min.js', 'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
  'src/conversao.js', 'src/motor.js', 'src/entrada.js', 'src/vistas.js', 'src/exportacao.js'];

const caso = JSON.parse(ler('testes/casos_inventados.json'));
const pastaExemplos = path.join(raiz, 'exemplos');
fs.mkdirSync(pastaExemplos, { recursive: true });
const exemplos = ['notas', 'requisicoes'].map(tipo => {
  const nome = tipo + '-demo.xlsx';
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(caso[tipo]), 'Dados');
  const bytes = Buffer.from(XLSX.write(wb, { type: 'buffer', bookType: 'xlsx' }));
  fs.writeFileSync(path.join(pastaExemplos, nome), bytes);
  return { nome, base64: bytes.toString('base64') };
});
/* Politica de seguranca: a pagina nao pode buscar nada fora dela mesma (nenhuma chamada de rede). */
const POLITICA = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:";

const html = [
  '<!DOCTYPE html>',
  '<html lang="pt-BR">',
  '<head>',
  '<meta charset="utf-8">',
  '<meta http-equiv="Content-Security-Policy" content="' + POLITICA + '">',
  '<meta name="viewport" content="width=device-width, initial-scale=1">',
  '<title>Nota Diária</title>',
  '<style>\n' + ler('src/estilo.css') + '\n</style>',
  '</head>',
  '<body>',
  ler('src/corpo.html'),
  SCRIPTS.map(script).join('\n'),
  '<script>window.Amostra = ' + JSON.stringify({ referencia: caso.data_referencia, arquivos: exemplos }).replace(/</g, '\\u003c') + ';</script>',
  script('src/tela.js'),
  '</body>',
  '</html>',
  ''
].join('\n');

const destino = path.join(raiz, 'Nota Diária.html');
fs.writeFileSync(destino, html);
console.log('gerado "Nota Diária.html" (' + Math.round(Buffer.byteLength(html) / 1024) + ' KB)');
