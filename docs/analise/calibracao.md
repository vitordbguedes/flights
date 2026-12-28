# Calibração do mercado simulado

O simulador precisa errar parecido com o mercado: mudar de preço com a mesma frequência, subir na mesma hora e variar na mesma medida. Esta página mostra a régua e o resultado.

## Quanto varia dentro da mesma rota

A ANAC publica quantos assentos domésticos saíram por até R$ 300, até R$ 500 e acima de R$ 1.500. Uma curva lognormal ajustada a esses três pontos dá a variação total. Tirando a parte que vem da diferença entre rotas, sobra a variação dentro de uma mesma rota, no mesmo mês.

De outubro de 2025 a setembro de 2026, ela foi em média **81,6%** do total, com mínimo de 76,3% e máximo de 85,8%. Quando e em que voo se compra pesa mais que para onde se vai. É o que justifica vigiar uma janela de datas.

O ajuste é conferido contra a tarifa média publicada: nos meses medidos, o erro ficou em torno de 1%.

## Simulador contra referência

São 3.000 voos simulados, com preço a cada 6 horas nos 60 dias antes da partida.

| O que imitar | Referência | Simulador | Fonte |
| --- | --- | --- | --- |
| Mudanças de preço por voo em 60 dias | 10,6 | 10,3 | Williams |
| Preços diferentes por voo | 7 | 7,5 | Williams |
| Preço no embarque sobre o de 60 dias antes | 2,0 | 2,04 | Williams |
| Voos que sobem ao cruzar 21 dias | pouco menos de 50% | 48% | Williams |
| Voos que sobem ao cruzar 14 dias | pouco mais de 50% | 51% | Williams |
| Voos que sobem ao cruzar 7 dias | quase 60% | 58% | Williams |
| Dispersão dentro da rota (desvio do log) | 0,64 | 0,56 | ANAC |
| Oscilação mensal por rota e companhia | 0,12 | 0,12 | ANAC |

A dispersão dentro da rota ficou abaixo da real. O mercado simulado é um pouco mais comportado, então a chance de pegar um preço muito baixo está, se algo, subestimada.

## O que é suposição

- O movimento de preço de voos americanos vale para o Brasil.
- As campanhas duram cerca de 8 dias e se repetem a cada 20. São os valores que reproduzem a oscilação mensal da ANAC.
- Ida e volta são dois trechos da mesma companhia, sem desconto.
- A taxa de embarque não entra na simulação. Com preço real ela entra.

## Refazer

```sh
uv run --group dados python tools/build_routes.py      # tarifa média por rota, data/rotas
uv run --group dados python tools/measure_market.py    # o que a ANAC mostra, data/analise/mercado.json
uv run python tools/check_market.py                    # simulador contra referência, data/analise/calibracao.json
```

## Fontes

- Kevin R. Williams, *The Welfare Effects of Dynamic Pricing: Evidence from Airline Markets*, Cowles Foundation, Yale: [texto](https://cowles.yale.edu/sites/default/files/2022-09/d2103-r.pdf).
- ANAC, tarifas aéreas domésticas comercializadas, no agregado [voos-em-numeros](https://github.com/ivadivad/voos-em-numeros), fixado em um commit e conferido por hash.
