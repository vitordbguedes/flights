# 4. Silêncio com causa

Dezembro de 2026. Em vigor.

## Contexto

O FlightS promete ficar quieto quando não há o que decidir. Na versão 1, essa promessa escondeu a falha: a cota acabou, 11 execuções seguidas deram erro, e do lado de fora parecia só que o preço estava alto.

## Decisão

Uma leitura termina em um de três estados: avisou, ficou quieto ou não leu. "Não leu" nunca é tratado como "quieto".

Depois de 24 horas sem uma leitura boa, o agente manda uma mensagem dizendo há quanto tempo está cego e por quê. Manda uma vez só. Quando volta a ler, avisa que voltou.

## Consequência

- O silêncio passa a significar uma coisa só.
- Se o Telegram estiver fora do ar, a mensagem não chega. O agente não marca o aviso como enviado e tenta de novo na próxima.
- Se o próprio GitHub parar de acordar o agente, ninguém avisa. Esse limite continua aberto.
