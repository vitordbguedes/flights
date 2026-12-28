# Operação

Como ligar uma vigia com preço real, o que acompanhar e o que fazer quando algo para.

## Ligar

A viagem fica em um repositório **privado**. Quem vê `config/vigias.toml`, ou a memória do agente, vê para onde e quando a pessoa vai. A vigia que está neste repositório é pública de propósito: ela não é a viagem de ninguém.

1. **Descreva a viagem** em `config/vigias.toml`. O site monta esse arquivo com a viagem que está na tela. Confira com `uv run flights check`.
2. **Cadastre as chaves** em Settings, Secrets and variables, Actions, na aba Secrets:

   | Nome | De onde vem | Precisa? |
   | --- | --- | --- |
   | `SERPAPI_KEY` | conta na SerpApi, plano gratuito de 250 buscas por mês | sim |
   | `TELEGRAM_BOT_TOKEN` | conversa com o @BotFather | sim, para receber no Telegram |
   | `TELEGRAM_CHAT_ID` | `getUpdates` do bot, depois de mandar uma mensagem para ele | sim, junto com o token |
   | `GEMINI_API_KEY` | Google AI Studio | não, só acrescenta uma frase |

3. **Teste uma vez**: aba Actions, workflow Vigia, Run workflow. A execução mostra a leitura e quantas buscas gastou.
4. **Deixe sozinha**: na aba Variables, crie `VIGIA` com o valor `ligada`. A partir daí ela acorda a cada 2 horas.

Sem Telegram, o aviso sai no registro da execução. Em repositório público, esse registro também é público.

## Conversar com a vigia

Os comandos valem na próxima vez que o agente acordar. Cada idioma tem os seus; em português:

| Comando | O que faz |
| --- | --- |
| `/meta 850` | troca a meta de custo total |
| `/status` | responde com o preço de agora, o menor até aqui e as leituras feitas |
| `/parar` e `/voltar` | pausa e retoma |
| `/comprei` | encerra a vigia |

## O que acompanhar

- **Cota.** Cada execução termina com `cota: N de 250 buscas neste ciclo`. O ritmo se ajusta sozinho: se a cota cai mais rápido, as leituras se espaçam.
- **Silêncio.** Sem aviso, o preço não pediu decisão. Se o agente passa 24 horas sem conseguir ler, ele manda uma mensagem dizendo que está cego e por quê, e outra quando volta.
- **Memória.** O ramo `dados` tem um commit por leitura, com `estado.json` e `live.json`.

## Quando para

| Sinal | Causa provável | O que fazer |
| --- | --- | --- |
| "a cota de buscas do mês acabou" | outra ferramenta usa a mesma chave, ou há vigias demais | esperar a renovação ou reduzir as vigias |
| "a chave da fonte foi recusada" | `SERPAPI_KEY` errada ou revogada | trocar o Secret |
| "a fonte mudou o formato da resposta" | a SerpApi mudou o retorno | rodar `uv run pytest tests/test_serpapi.py` e ajustar `sources/serpapi.py` |
| nenhuma execução nova | o GitHub desliga agendamentos de repositórios públicos parados há 60 dias | abrir Actions e religar o workflow |
| `erro:` logo no começo | `config/vigias.toml` inválido | `uv run flights check` diz o campo |

## Desligar

Mude `VIGIA` para qualquer outro valor. A memória continua no ramo `dados`; para recomeçar do zero, apague esse ramo.

## Publicar o site

Em Settings, Pages, escolha GitHub Actions como origem. O workflow Site testa e publica a cada mudança na `main`, e de novo quando a vigia grava uma leitura. Enquanto o Pages está desligado, ele só testa.
