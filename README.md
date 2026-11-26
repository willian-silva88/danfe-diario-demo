# Nota Diária — controle de DANFEs

Uma demonstração de portfólio para triagem de notas fiscais e requisições de pagamento. Todos os registros da amostra são sintéticos; não representam uma empresa, pessoas ou transações reais.

## Problema e proposta

A equipe de Contas a Pagar precisa conferir duas planilhas que não compartilham uma chave única: uma traz notas fiscais (uma linha por item); a outra traz requisições de pagamento. Somar a primeira planilha sem deduplicar conta valores em dobro. Cruzar as duas apenas pelo valor pode ligar a nota à requisição errada.

O Nota Diária transforma itens em documentos únicos, cruza os registros com critérios explícitos e mostra por que casos ambíguos precisam de revisão humana. Também separa as prioridades por data. **Vincular é identificar uma correspondência; conciliar é conferir os valores. Nenhum dos dois prova pagamento.** O painel não acessa sistemas externos nem efetua pagamentos.

## Como abrir

1. Extraia a pasta do ZIP e abra **`Nota Diária.html`** no Chrome ou Edge. Não é necessário servidor, internet ou instalar dependências.
2. Clique em **Carregar dados de exemplo** para ver o **Painel Executivo** com a data de referência de **16/11/2026**. A amostra tem **14 linhas de notas, 11 documentos únicos e 10 requisições no escopo** (de 11 lidas).
3. Para testar a importação, use **Carregar arquivos** ou arraste as duas planilhas de [exemplos/](exemplos/) para o painel. Se fizer a importação manual, ajuste a data para 16/11/2026 para reproduzir o cenário da demo.

Use apenas o exemplo ao gravar uma tela pública. A leitura e as exportações ocorrem localmente; a aplicação não envia arquivos pela rede nem mantém os dados entre sessões.

## Regras em resumo

- **Entrada:** dois arquivos `.xlsx`, identificados pelos cabeçalhos, não pelos nomes. O par deve ter todas as colunas exigidas e passar pelas validações antes de qualquer cálculo.
- **Documentos únicos:** agrupar pelo ID, usar o cabeçalho da primeira ocorrência e contar o valor uma vez. Cabeçalhos conflitantes e valor zero recebem alerta.
- **Vínculo:** mesmo código de filial e de fornecedor, mais o número da nota na observação da requisição **ou** a mesma emissão com valores a até R$ 0,01 de distância. Código de fornecedor ausente ou zero, citações incompatíveis e candidatos ambíguos pedem revisão.
- **Conciliação:** só após um vínculo. A diferença é valor da nota menos valor da requisição, em centavos. Até 1 centavo de diferença absoluta é conciliado; acima disso é divergência. Valor ausente não vira zero.
- **Prazo:** sem vencimento é crítico se passaram **mais de 5 dias** da emissão. A agenda reúne vencidos, vencimentos de hoje e dos 5 dias seguintes. O filtro de classificação muda a visualização, não o cruzamento.

[Contrato dos arquivos e regras detalhadas](docs/entrada-e-calculo.md) · [Interface, exportação e critérios de aceite](docs/interface-e-aceite.md)

## Arquitetura e fluxo

```mermaid
flowchart LR
    A["Dois XLSX: upload ou exemplo"] --> E["entrada: ler e validar"]
    E -->|erro| T["tela: mensagem ou painel"]
    C["conversao: datas, valores e texto"] --> E
    E -->|linhas normalizadas| M["motor: deduplicar, cruzar e classificar"]
    C --> M
    M --> V["vistas: aba, filtro e filial"]
    V --> T
    V --> X["exportacao: Excel e PDF"]
```

| Em `src/` | Responsabilidade |
| --- | --- |
| `entrada.js` | Lê os XLSX, identifica o tipo, valida cabeçalhos e linhas e devolve erros acionáveis. |
| `conversao.js` | Converte datas para dias e valores para centavos; normaliza códigos, nomes e números citados. |
| `motor.js` | Calcula vínculos, diferenças, motivos de revisão e vencimentos. A data de referência é um parâmetro explícito. |
| `vistas.js` | Prepara indicadores, tabelas e gráfico a partir do resultado e dos filtros. |
| `exportacao.js` | Gera o Excel e o PDF a partir do mesmo modelo de visualização, não a partir do HTML. |
| `tela.js`, `corpo.html`, `estilo.css` | Orquestram o fluxo de importação, os controles e a renderização no navegador. |

## Regerar e testar

Abra um terminal na pasta da demo, com **Node.js 20 ou superior**. Não é preciso rodar `npm install`.

```sh
node montar.js
node --test testes/*.test.js
```

O primeiro comando gera o HTML autônomo e as duas planilhas de `exemplos/` a partir de `testes/casos_inventados.json`. O botão de exemplo usa essas mesmas planilhas, embutidas no HTML, e passa pela mesma validação da importação manual. A suíte verifica entrada, motor, visualizações e exportações com dados fictícios. Opcionalmente, `python3 testes/referencia_calculo.py` confere o gabarito da amostra com um cálculo de referência independente.

## Roteiro para vídeo (aprox. 45 segundos)

1. **Carregar dados de exemplo.** Mostre que 14 linhas viram 11 documentos e aponte o cartão de notas críticas.
2. **Revisar.** Mostre uma nota com mais de uma requisição possível; aponte os critérios “BATE” e “NÃO BATE”. Explique: “o sistema indica o motivo; não inventa um vínculo”.
3. **Controle NF x Req.** Desmarque **ADMINISTRATIVO** para mostrar o total cair de 11 para 10 notas. Clique em **Excel** ou **PDF** para exportar esse recorte.
4. **Agenda de vencimentos.** Mostre a ordem por data e faça a ressalva: “vencido não significa não pago”.
