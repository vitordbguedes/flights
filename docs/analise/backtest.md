# Comparação entre formas de comprar

**Pergunta:** quem deixa o FlightS vigiando paga menos do que quem compra na hora ou olha o preço todo dia?

## Desenho

- 2.000 viagens sorteadas entre as rotas mais vendidas, com data, duração e mala sorteadas.
- 30 dias para comprar, janela de 28 datas de ida, meta 10% abaixo do primeiro preço e teto 20% acima.
- O agente do teste é o código que roda no GitHub, com regra, planejador e memória, acordando nos intervalos que o GitHub entregou à versão 1 ([`spec/cadence.json`](../../spec/cadence.json)).
- Quem recebe um aviso compra **2 horas depois**, pelo preço que encontrar.
- Quem chega ao prazo sem comprar paga o melhor preço daquele momento. Esperar tem custo.
- 100 é o preço de quem compra no primeiro dia.

## Resultado

| Forma de comprar | Média paga | Margem de 95% | Pagou menos | Pagou mais | Buscas |
| --- | --- | --- | --- | --- | --- |
| Comprar no primeiro dia | 100,0 | | | | |
| Versão 1 | 101,0 | ± 1,0 | 51% | 42% | 223 |
| Olhar todo dia, sem falhar | 95,3 | ± 1,0 | 65% | 30% | |
| **Versão 2** | **93,5** | ± 0,8 | 70% | 23% | 45 |
| Menor preço que existiu | 85,6 | ± 0,6 | 78% | 0% | |

A versão 2 pagou em média 6,5% a menos que comprar na hora, e um pouco menos que uma pessoa disciplinada que abre o calendário todo dia. Em 23% das viagens ela pagou mais: esperar foi pior. A versão 1 não teria sido melhor que comprar na hora.

O menor preço que existiu só é conhecido depois. Ele está na tabela para mostrar o teto do que qualquer regra poderia economizar.

## O resultado muda com a viagem?

Média paga, com 600 viagens por cenário.

| Cenário | Versão 1 | Olhar todo dia | Versão 2 |
| --- | --- | --- | --- |
| Uma data só | 96,6 | 96,4 | 95,4 |
| Janela de 7 dias | 101,4 | 94,7 | 93,5 |
| Janela de 28 dias | 100,8 | 94,6 | 93,0 |
| Janela de 56 dias | 100,1 | 94,8 | 93,3 |
| Meta 5% abaixo | 100,8 | 94,1 | 93,3 |
| Meta 15% abaixo | 100,8 | 95,7 | 92,8 |

Com uma data só, a versão 1 gasta 3 buscas por leitura e a cota dura o mês. Nesse caso a diferença entre as formas de comprar fica dentro da margem.

## Quanto cada parâmetro importa

Mudando um parâmetro por vez, só três alterações pioram o resultado além da margem:

1. aceitar qualquer queda como raridade (`min_drop_pct` em 0);
2. tirar o aviso de preço raro;
3. receber esse aviso e não comprar.

Os outros valores testados empatam. Ficaram os mais fáceis de explicar para quem vai usar: queda mínima de 3%, 10% de leituras mais baixas, 12 leituras de história e 2 dias de último chamado.

## Um erro que mudou o resultado

Na primeira rodada, a versão 1 pagava menos que o menor preço possível em viagens de uma data só. Isso é impossível, e era defeito do teste: a simulação dela olhava datas fora da janela. Corrigido em [`policies.py`](../../src/flights/backtest/policies.py), com um teste que impede a volta: nenhuma forma de comprar pode pagar menos que o menor preço que existiu.

## Limites

- Os preços são simulados. A economia real só aparece com preço real.
- As metas são sugeridas pelo primeiro preço. Uma pessoa pode escolher pior, ou melhor.
- A simulação não mostra quem desiste da viagem.

## Refazer

```sh
uv run flights backtest        # grava data/backtest/resultado.json, com a mesma semente
```
