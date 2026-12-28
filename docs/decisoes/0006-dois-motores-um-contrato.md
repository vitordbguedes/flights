# 6. Dois motores, um contrato

Dezembro de 2026. Em vigor.

## Contexto

O agente é Python. O site precisa recalcular 30 dias de vigia a cada movimento da linha da meta, sem espera e sem servidor.

## Opções

- **Gravar respostas prontas.** Simples, mas a pessoa não poderia mudar a viagem.
- **Rodar o Python no navegador**, com Pyodide. Um código só, ao custo de mais de 10 MB para abrir a página.
- **Escrever a regra de novo em TypeScript.** Leve, com o risco de as duas versões se separarem.

## Decisão

Escrever de novo e amarrar as duas. Parâmetros, textos e tabela de malas moram em `spec/` e são lidos pelos dois lados. O motor em Python grava a resposta de um conjunto fixo de casos em `spec/golden/`, e os testes do site exigem a mesma resposta, até no preço sorteado para cada voo.

## Consequência

- Mudar a regra pede mexer em dois lugares, e o teste avisa quando falta um.
- O sorteio usa uma função de hash simples, igual nas duas linguagens, em vez da biblioteca de cada uma.
- O JavaScript inteiro do site, com os cinco idiomas, tem cerca de 85 KB compactados.
