# 7. Sem servidor, com a memória em um ramo

Dezembro de 2026. Em vigor.

## Contexto

O agente trabalha poucos segundos por dia. O GitHub Actions faz isso de graça, mas apaga a máquina no fim de cada execução, e o agente precisa lembrar do que já leu e do que já avisou.

## Opções

- **Banco gerenciado.** Mais uma conta, mais uma chave, mais um lugar para falhar.
- **Cache do GitHub Actions.** Some depois de alguns dias sem uso, sem aviso.
- **Commit na `main`.** Mistura dado com código e suja o histórico.
- **Um ramo só de dados.**

## Decisão

A memória é um JSON no ramo `dados`, com um commit por leitura. O script `tools/memoria.sh` busca antes e grava depois, sem mexer no código que está na pasta.

O Telegram também não tem servidor: em vez de receber chamadas, o agente pergunta o que chegou desde a última vez.

## Consequência

- Cada leitura fica no histórico, com data, e pode ser conferida depois.
- Um comando no Telegram só vale quando o agente acorda. Pode levar algumas horas.
- Em repositório público, a memória é pública. Por isso a viagem de verdade fica em um privado.
