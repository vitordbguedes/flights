# FlightS

Um agente que vigia o preço de uma passagem, soma a mala à tarifa e só chama no Telegram quando vale comprar.

[Abrir o site](https://vitordbguedes.github.io/flights/) | [Arquitetura](docs/arquitetura.md) | [Decisões](docs/decisoes/README.md) | [Análise](docs/analise/README.md) | [Operação](docs/operacao.md)

![O calendário de custo como relevo, ao lado do título do site](site/public/og.jpg)

## O problema

Passagem muda de preço todo dia. Olhar todo dia não cabe na rotina. O FlightS vigia a viagem que você descreve e fica quieto no resto do tempo, registrando o motivo.

## O que o produto faz

- **No site:** uma demonstração com preços simulados. Você descreve a viagem, vê o calendário de custo e acompanha cada leitura passar pelas travas.
- **No GitHub Actions:** o mesmo agente, com preço real do Google Flights via SerpApi. Quando a regra manda avisar, a mensagem vai para o Telegram.
- **No aviso:** o custo confirmado, a rota, as datas e o link para comprar. O agente não compra nem reserva.

A demonstração usa a tarifa média de cada rota na ANAC para o nível de preço. O sobe e desce vem de um estudo com voos domésticos nos Estados Unidos. Nenhum desses preços está à venda.

## Como ele decide

A decisão é regra escrita, não modelo. Toda leitura passa pelas cinco travas na mesma ordem e guarda onde parou.

| Trava | O que confere |
| --- | --- |
| Leitura | Sem preço lido não há decisão. Depois de 24 horas sem ler, ele avisa uma vez que está cego, e avisa quando volta. |
| Teto | O custo é a tarifa mais a mala dos dois trechos. Acima do teto ele não chama, mesmo que o preço tenha caído. |
| Motivo | Precisa de um entre três: chegou à meta; está entre as leituras mais baixas desta busca e abaixo do comum, depois de um mínimo de leituras; ou o prazo está acabando e o custo cabe no teto. |
| Novidade | Depois de um aviso, só volta a falar se o custo cair de novo, se o motivo ficar mais forte ou se o preço subir e voltar depois de um intervalo. |
| Confirmação | O calendário não diz a companhia, e cada uma cobra uma mala diferente. Antes de chamar, uma busca a mais confirma o total exato. |

O aviso já sai pronto dos fatos, em português, inglês, espanhol, italiano e francês. O Gemini só pode acrescentar uma frase. Cada valor, cidade, companhia e mês dela precisa existir nos fatos. Se um não existir, a frase cai e o aviso segue sem ela. Sem `GEMINI_API_KEY`, o texto padrão vai sozinho.

Os parâmetros padrão estão em [`spec/rule.json`](spec/rule.json). O site e o agente leem os mesmos arquivos.

## Evidência

A versão 1 rodou no GitHub Actions entre novembro e dezembro de 2026, vigiando uma viagem. Fez 13 leituras completas, 4 viraram aviso e, do primeiro para o último, o menor preço caiu 26%. Também falhou de um jeito que só apareceu depois, lendo o registro.

| O que aconteceu | O que mudou na versão 2 |
| --- | --- |
| Cada leitura gastava 18 buscas. A cota de 250 por mês acabou em 5 dias. | Uma busca por leitura, e o planejador divide a cota pelos dias que faltam. |
| Sem cota, 11 execuções seguidas falharam e ninguém foi avisado. | 24 horas sem ler viram mensagem: ele diz que está cego e por quê. |
| O modelo precisou de 9 a 15 tentativas por leitura para devolver o formato certo. | Decisão e aviso saem do código. O modelo é opcional e tem uma chance. |

A versão 2 ainda não rodou com preço real. Na comparação com 2.000 viagens simuladas, ela pagou em média 6,5% a menos que comprar no primeiro dia. Quem olhasse o calendário todo dia, sem falhar nenhum, pagaria 4,7% a menos. O ganho maior é não precisar olhar. A versão 1, neste mercado, não teria sido melhor que comprar na hora.

O método, os cenários e o registro da versão 1 estão na [análise](docs/analise/README.md). Os números saem de [`data/backtest/resultado.json`](data/backtest/resultado.json) e [`data/v1/registro.csv`](data/v1/registro.csv).

## Usar na sua viagem

Em [Minha viagem](https://vitordbguedes.github.io/flights/#minha-viagem), informe a rota e as datas e anote os preços que encontrar. O site soma a mala, aplica as mesmas cinco travas do agente e diz se vale comprar ou esperar. Os dados ficam só no navegador. O cálculo está em [`site/src/own.ts`](site/src/own.ts).

Quem busca o preço é a pessoa: um site sem servidor não pode guardar a chave da fonte. Para o preço chegar sozinho, ligue o agente pelo [guia de operação](docs/operacao.md).

## Como rodar

O agente usa Python 3.12 e [uv](https://docs.astral.sh/uv/). O site usa Node 22.

```sh
# agente
uv sync
uv run flights check          # confere config/vigias.toml
uv run flights simulate       # uma vigia no mercado simulado, sem chave
uv run flights backtest       # refaz a comparação entre formas de comprar
uv run pytest                 # testes do agente

# site
cd site
npm ci
npm run dev                   # demonstração no navegador
npm run typecheck && npm run lint && npm test && npm run build
npm run e2e                   # testes no navegador, sobre o build
```

`uv run flights run` acorda o agente uma vez, com as chaves do ambiente. Para uma vigia de verdade, com chaves, Telegram e agendamento, siga o [guia de operação](docs/operacao.md). A viagem fica em um repositório privado: quem vê `config/vigias.toml` vê para onde e quando a pessoa vai.

## Onde está cada coisa

| Pasta | O que tem |
| --- | --- |
| `src/flights/` | Agente: regra, custo, cota, Telegram e o texto do aviso |
| `spec/` | Parâmetros, mensagens e casos em que o site e o agente precisam concordar |
| `site/` | Demonstração em Preact, nos cinco idiomas |
| `config/vigias.toml` | A vigia pública que o site mostra no modo real |
| `data/` | Rotas, mercado simulado, backtest e o registro da versão 1 |
| `docs/` | Arquitetura, decisões, análise e operação |
| `tests/` | Testes do agente |
| `tools/` | Rotas, mercado, casos compartilhados e a memória do agente |

O site lê o idioma de `?lang=`, depois de `localStorage vg-lang`, a mesma chave do portfólio.

## Limites

- Os preços da demonstração são simulados. A versão 2 ainda não rodou com preço real.
- O valor da mala é o da tabela pública de cada companhia. Muda sem aviso.
- Ele não compra nem reserva. O aviso leva ao Google Flights e a compra é da pessoa.
- Só uma pessoa usou a versão 1. Ainda não dá para dizer se a regra serve para quem viaja a trabalho ou em família.
- O sobe e desce de preço de voos americanos, usado na simulação, pode não valer igual para o Brasil.

## Autoria

Problema, regra de decisão, produto e validação são de Vitor Guedes. O código foi construído com agentes de IA.

O código está público para leitura e avaliação. Copiar, modificar, distribuir ou usar comercialmente depende de autorização por escrito: ver [LICENSE](LICENSE). Fontes, bibliotecas e bases de terceiros mantêm o crédito e a licença delas: ver [TERCEIROS.md](TERCEIROS.md).

© 2026 Vitor Guedes. Todos os direitos reservados.
