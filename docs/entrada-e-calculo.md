# Entrada e cálculo

## Contrato de entrada

Cada arquivo deve ser um `.xlsx` independente. A leitura usa a primeira aba cujo cabeçalho tenha a coluna-chave de um dos tipos. O nome da aba e o do arquivo não classificam a entrada. Os cabeçalhos são comparados sem distinguir maiúsculas de minúsculas e ignorando espaços nas pontas.

**Notas**, chave `id_documento`: `id_documento`, `codigo_pessoa`, `nome_pessoa`, `codigo_filial`, `nome_filial`, `numero`, `serie`, `data_emissao`, `data_vencimento`, `valor_total`, `natureza_operacao`, `classificacao`.

**Requisições**, chave `Nro_Requisicao`: `Nro_Requisicao`, `Codigo_Filial_Requisicao`, `Tipo_Documento`, `Codigo_Pessoa`, `Nome_Pessoa`, `Data_Emissao`, `Data_Vencimento`, `Valor`, `Observacao`, `Solicitante`, `Departamento`, `Forma_Pagto`.

- Ambas as planilhas e todos os cabeçalhos exigidos devem estar presentes. Uma seleção que inclui dois arquivos do mesmo tipo é rejeitada; uma aba com as duas chaves também é rejeitada.
- Linhas vazias não contam. Uma linha de nota sem ID é ignorada e contabilizada no resumo de leitura. Se houver ID, ele deve ser numérico, e a nota exige código de filial e emissão válidos. Número de requisição é obrigatório e não pode se repetir.
- Datas aceitam texto no formato brasileiro (`dd/mm/aaaa`, com hora opcional) ou datas numéricas do Excel. Vencimento vazio ou zero é ausente. Valores podem ser numéricos ou texto no padrão `1.234,56`. Códigos informados devem ser inteiros; números de nota informados devem conter só algarismos.
- A validação aponta o arquivo e, quando aplicável, a linha e a coluna, e sugere como corrigir. Um erro bloqueia o cálculo; não há resultado parcial.

## Do item à decisão

1. **Deduplicar** por ID da nota. Manter o cabeçalho e o total da primeira linha, contar itens e sinalizar divergências de cabeçalho ou valor zero.
2. **Delimitar o escopo** a requisições do tipo DANFE ou cartão de crédito, sem distinguir acentos ou caixa. As demais contam na leitura, mas não participam do cruzamento nem da lista de requisições sem nota.
3. **Encontrar candidatos.** Em ambos os caminhos, os códigos de filial e de fornecedor precisam coincidir. No **A**, o número da nota aparece como bloco numérico inteiro na observação, ignorando zeros à esquerda; `NF;000123)` encontra `123`, mas `1234` não. No **B**, a emissão é igual e a diferença monetária não passa de 1 centavo. Um par que satisfaz os dois é registrado como A; caminhos distintos não desempatam candidatos diferentes.
4. **Decidir.** Código do fornecedor vazio ou zero, citação de outra filial ou fornecedor, mais de uma candidata ou candidata compartilhada levam a **REVISAR**. Um candidato único sem impedimentos resulta em **VINCULADA**. Sem candidato, o resultado é **SEM REQUISIÇÃO**. Para notas que sobraram sem requisição, mesmo nome normalizado e mesmo valor (com a tolerância de 1 centavo), numa requisição não vinculada, sinalizam **possível par** para revisão, sem vínculo automático.
5. **Conciliar separadamente.** Para notas vinculadas com os dois valores informados, calcular a diferença em centavos: `valor da nota − valor da requisição`. O valor absoluto de até 1 centavo é **CONCILIADO**; acima disso, **DIVERGÊNCIA**. Sem valores comparáveis não há status de conciliação.
6. **Classificar as requisições** em vinculadas, em revisão ou sem nota correspondente. “Sem nota correspondente” significa que a requisição não encontrou par pelo cruzamento, e não que uma nota não exista.

## Prazos

O motor recebe uma data de referência explícita e faz a conta em dias civis. Até carregar a amostra, a tela inicial usa o dia atual no fuso de São Paulo. Sem vencimento, o documento é crítico se `referência − emissão > 5`. Com vencimento, dias negativos em relação à referência são vencidos, zero vence hoje, 1 a 5 entram no próximo intervalo da agenda e acima de 5 ficam fora dela. Nenhuma dessas classificações informa se houve pagamento.
