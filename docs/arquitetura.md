# Arquitetura

O FlightS é um agente em Python que roda no GitHub Actions e um site estático que mostra a mesma regra funcionando no navegador. Não há servidor nem banco de dados.

```mermaid
flowchart LR
  subgraph contrato["spec/, o contrato"]
    regra["rule.json<br/>parâmetros da regra"]
    textos["messages/<br/>avisos em 5 idiomas"]
    casos["golden/<br/>casos com a resposta certa"]
  end

  subgraph agente["Agente, Python"]
    direction TB
    relogio["GitHub Actions<br/>acorda a cada 2 h"] --> plano["planner<br/>vale gastar uma busca?"]
    plano --> fonte["serpapi<br/>calendário e confirmação"]
    fonte --> custo["cost<br/>tarifa, mala e assento"]
    custo --> decisao["rule<br/>cinco travas"]
    decisao --> saude["health<br/>quieto ou cego?"]
    decisao --> escrita["writer<br/>aviso e conferência"]
    escrita --> telegram["Telegram"]
    saude --> telegram
  end

  subgraph site["Site, TypeScript"]
    direction TB
    mercado["market<br/>preços simulados"] --> motor["engine<br/>a mesma regra"]
    motor --> tela["calendário, decisão<br/>e linha do tempo"]
  end

  contrato --> agente
  contrato --> site
  decisao --> memoria[("ramo dados<br/>estado.json, live.json")]
  memoria --> relogio
  memoria -. "vigia real, quando ligada" .-> tela
```

## O caminho de uma leitura

1. **Acordar.** O workflow `vigia.yml` acorda o agente e entrega a memória da última execução, que mora em um ramo só de dados.
2. **Ouvir.** O agente lê os comandos que chegaram no Telegram desde a última vez: mudar a meta, pausar, encerrar.
3. **Planejar.** O planejador divide a cota que sobra pelas horas que faltam no mês. Se ainda não é a vez, o agente grava e dorme sem gastar busca.
4. **Ler.** Uma busca traz o menor preço de cada dia da janela. O custo mínimo de cada data é a tarifa mais a mala mais barata entre as companhias.
5. **Decidir.** As cinco travas rodam sempre todas e guardam o valor lido e o limite de cada uma. Se só falta o preço exato, uma segunda busca confirma a companhia e o total.
6. **Avisar.** O aviso sai pronto dos fatos, no idioma da vigia. O Gemini pode acrescentar uma frase, que só segue se cada valor, cidade, companhia e mês dela existir nos fatos.
7. **Lembrar.** Leituras, avisos e buscas gastas voltam para o ramo de dados. Uma cópia resumida, `live.json`, é o que o site mostra no modo real.

## Onde mora cada decisão

| Módulo | Responde | Depende de |
| --- | --- | --- |
| [`planner.py`](../src/flights/planner.py) | Vale gastar uma busca agora? | cota, relógio e última leitura |
| [`cost.py`](../src/flights/cost.py) | Quanto custa de verdade? | tarifa, mala, assento e pontos |
| [`rule.py`](../src/flights/rule.py) | A pessoa precisa saber? | custo, limites e histórico |
| [`health.py`](../src/flights/health.py) | O silêncio é decisão ou falha? | última leitura boa |
| [`writer/`](../src/flights/writer) | O que dizer, e o que não pode ser dito? | fatos do aviso |
| [`agent.py`](../src/flights/agent.py) | Em que ordem tudo acontece? | todos acima |

Só `agent.py` toca em fonte, mensagem e memória. Os outros recebem valores e devolvem valores, por isso são testados sem rede, sem chave e sem modelo.

## Um contrato, dois motores

A demonstração precisa responder na hora, sem servidor, então a regra existe em Python e em TypeScript. O que impede as duas de se separarem é a pasta `spec/`:

- parâmetros, textos e tabela de malas são lidos dos mesmos arquivos pelos dois lados;
- `tools/build_golden.py` grava a resposta do motor em Python para um conjunto fixo de casos;
- os testes do site exigem a mesma resposta do motor em TypeScript, até no sorteio de cada preço simulado.

Mudar a regra de um lado só quebra os testes do outro.

## Site

| Parte | Arquivo |
| --- | --- |
| Motor da regra e do mercado simulado | [`site/src/engine/`](../site/src/engine) |
| Viagem na tela e simulação do mês | [`site/src/demo.ts`](../site/src/demo.ts) |
| Relevo da abertura, em canvas 2D | [`site/src/relief/`](../site/src/relief) |
| Textos nos cinco idiomas | [`site/src/i18n/`](../site/src/i18n) |

O build sai com caminhos relativos e com o texto em português já no HTML. A página serve a quem está sem JavaScript e funciona em qualquer pasta.

## Automação

| Workflow | Quando roda | O que faz |
| --- | --- | --- |
| [`testes.yml`](../.github/workflows/testes.yml) | todo pull request e antes de publicar | estilo, tipos, regra, casos compartilhados, build e navegador |
| [`site.yml`](../.github/workflows/site.yml) | mudança na `main` ou leitura nova | testa e publica no GitHub Pages |
| [`vigia.yml`](../.github/workflows/vigia.yml) | a cada 2 horas, se ligada | acorda o agente e guarda a memória |
