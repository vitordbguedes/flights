# Trabalhos de terceiros

O copyright de Vitor Guedes vale para o que foi feito neste repositório. O que vem de fora mantém o crédito e a licença do autor.

| O que | Para quê | Licença |
| --- | --- | --- |
| [B612 e B612 Mono](https://github.com/polarsys/b612) | tipografia do site | SIL Open Font License 1.1 |
| [Preact](https://github.com/preactjs/preact) | interface do site | MIT |
| [d3-contour](https://github.com/d3/d3-contour) e [d3-array](https://github.com/d3/d3-array) | curvas de nível do relevo | ISC |
| [voos-em-numeros](https://github.com/ivadivad/voos-em-numeros) | tarifa média por rota, agregada a partir da ANAC (`data/rotas`, `data/analise/mercado.json`) | MIT |
| [OurAirports](https://github.com/davidmegginson/ourairports-data) | código e posição dos aeroportos (`data/rotas`) | domínio público |

O texto completo das licenças do que vai no site publicado está em [`site/public/licencas.txt`](site/public/licencas.txt).

As bibliotecas do agente e as ferramentas de desenvolvimento não são copiadas para cá: são baixadas na instalação, com a licença de cada uma. A lista está em [`uv.lock`](uv.lock) e [`site/package-lock.json`](site/package-lock.json).

Fatos citados, sem cópia de conteúdo: o estudo de Kevin Williams sobre preço dinâmico, as tarifas públicas de bagagem de GOL, LATAM e Azul, com a fonte em [`spec/fees.json`](spec/fees.json), e os preços do Google Flights lidos pela SerpApi quando a vigia real está ligada.
