# 1. A regra decide, o modelo não

Dezembro de 2026. Em vigor.

## Contexto

Na versão 1, um modelo de linguagem recebia os preços e devolvia a análise em um formato fixo. Ele precisou de 9 a 15 tentativas por leitura para acertar o formato, e três execuções falharam por isso. Pior: quando ele dizia "vale a pena", não havia como saber por quê, nem como discordar.

## Opções

- **Melhorar o pedido ao modelo.** Reduz a falha de formato. Não resolve a falta de critério.
- **Modelo decide, regra confere.** Dá dois donos para a mesma decisão.
- **Regra decide, modelo escreve.** A decisão fica legível e repetível; o modelo perde importância.

## Decisão

Cinco travas em ordem fixa: leitura, teto, motivo, novidade e confirmação. As cinco são avaliadas sempre, mesmo depois da primeira que barra, e o registro guarda o valor lido e o limite de cada uma.

O aviso sai pronto dos fatos, em cinco idiomas. O Gemini pode acrescentar **uma** frase, em uma tentativa. O código confere cada valor, porcentagem, prazo, cidade, companhia e mês, e barra promessas como "vai subir". Se algo não existe nos fatos, a frase cai e o aviso segue.

## Consequência

- A regra inteira é testada sem rede e sem modelo.
- Dá para ligar sem chave do Gemini, e nada importante muda.
- O texto é menos solto do que um modelo escreveria. É o preço de poder confiar nele.
