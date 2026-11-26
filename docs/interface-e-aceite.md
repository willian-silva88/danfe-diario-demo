# Interface, exportação e critérios de aceite

O painel usa fundo claro, cabeçalho verde-petróleo, acento violeta e tipografia do sistema. A barra lateral concentra arquivos, telas, data de referência, classificações e exportação. Status usam rótulos de texto, não apenas cores. As tabelas largas têm rolagem horizontal própria; a navegação por abas também aceita as setas do teclado. Textos importados são exibidos como texto, não como HTML.

| Tela | Pergunta que responde |
| --- | --- |
| Painel Executivo | Onde estão o volume, os alertas e as pendências críticas por filial? |
| Controle NF x Req | Qual requisição foi vinculada, por qual critério e com qual diferença? |
| Revisar | Por que uma nota exige revisão e quais evidências sustentam cada hipótese? |
| Requisições sem nota | O que está sem correspondência e o que está em revisão? |
| Visões por filial | Como estão os documentos da filial selecionada? |
| Sem vencimento críticos | Quais notas sem vencimento estão há mais de 5 dias desde a emissão? |
| Agenda de vencimentos | Quais documentos venceram, vencem hoje ou vencem nos próximos 5 dias? |

O filtro de classificação atua nas notas exibidas, não no motor. As listas de requisições sem nota e em revisão exibem o resultado global, já que a classificação pertence à nota. Exibir um valor ausente como “—”, e não como zero, evita confundir falta de informação com um valor conhecido.

## Exportação

Os dois botões exportam o mesmo recorte da aba aberta, com a data de referência e a indicação do filtro. As saídas usam o nome `nota-diaria_<aba>_<aaaa-mm-dd>.xlsx` ou `.pdf`.

- **Excel:** folha de informações e folhas para indicadores e blocos, conforme a aba. Preserva números, valores monetários e datas como células tipadas; ausências ficam vazias.
- **PDF:** A4 paisagem, cabeçalho com contexto, paginação e, no Painel Executivo, gráfico de críticos. Uma tabela larga pode ser dividida em páginas, repetindo a coluna de identificação.

## Conferência com dados sintéticos

1. Abra o HTML local e carregue o exemplo. Na data **16/11/2026**, espere **11 documentos únicos**, **6 notas em Revisar** e **1 sem vencimento crítico**.
2. Abra **Revisar** e confira que as requisições envolvidas têm etiquetas de evidência. No **Controle NF x Req**, a sequência `<br>` na observação da requisição 9002 deve aparecer literalmente como texto.
3. Desmarque **ADMINISTRATIVO**. O controle deve passar de **11** para **10** notas, sem refazer os vínculos. Exporte o Controle para Excel e PDF e confira o contexto e as linhas no arquivo.
4. Para testar uma rejeição, abra uma cópia da planilha de notas sem o cabeçalho `data_emissao` e confirme que a mensagem explica a coluna faltante e bloqueia o cálculo.

A suíte Node automatiza as verificações de entrada, cálculo, visualizações e construção dos arquivos exportados. Este é um recorte de portfólio, não uma validação operacional com dados de uma empresa.
