# O registro da versão 1

A versão 1 vigiou uma viagem de verdade no GitHub Actions, de 23 de novembro a 3 de dezembro de 2026. O registro está em [`data/v1/registro.csv`](../../data/v1/registro.csv), com horário, disparo, resultado e causa. Ele não traz a rota, as datas nem os valores.

## Números

| | |
| --- | --- |
| Execuções com a vigia aberta | 32 |
| Leituras completas | 13 |
| Viraram aviso | 4 |
| Falhas | 19 |
| Menor preço, do primeiro para o último aviso | queda de 26% |

## As 19 falhas

| Causa | Execuções | O que mudou |
| --- | --- | --- |
| Cota esgotada | 11, seguidas | uma busca por leitura e um planejador ([decisões 2](../decisoes/0002-uma-busca-por-leitura.md) e [3](../decisoes/0003-a-cota-define-o-ritmo.md)) |
| Erro de sintaxe | 5 | testes, tipos e estilo antes de qualquer mudança entrar |
| Modelo fora do formato | 3 | o modelo saiu da decisão ([decisão 1](../decisoes/0001-a-regra-decide.md)) |

A mais cara foi a primeira. Durante 5 dias o agente não leu preço nenhum, e o silêncio parecia normal. É a origem da [decisão 4](../decisoes/0004-silencio-com-causa.md).

## O relógio do GitHub

O pedido era uma execução a cada 2 horas. O registro mostra uma a cada 7,7 horas na mediana, e uma espera de 26. Os intervalos entregues, sem nenhuma informação da viagem, estão em [`spec/cadence.json`](../../spec/cadence.json) e são os que a comparação usa.
