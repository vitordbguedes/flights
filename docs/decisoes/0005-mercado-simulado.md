# 5. Um mercado simulado, calibrado em fonte pública

Dezembro de 2026. Em vigor.

## Contexto

Escolher os números da regra pede história: centenas de viagens, com o preço de cada dia. Esse histórico por voo não é público no Brasil. A versão 1 deixou 13 leituras de uma viagem só, o que não prova nada.

## Opções

- **Esperar.** Juntar dados reais levaria meses, com a cota gratuita, e a regra ficaria sem teste até lá.
- **Comprar histórico.** Caro para um projeto pessoal, e o dado não poderia ser publicado.
- **Simular.** Barato e repetível, mas só vale se o mercado simulado se comportar como o real.

## Decisão

Simular, com duas âncoras públicas:

- **Nível:** a tarifa média de cada rota e companhia vem das tarifas vendidas que a ANAC publica.
- **Movimento:** quantas vezes o preço muda, quanto sobe até o embarque e o que acontece aos 21, 14 e 7 dias vêm do estudo de Kevin Williams, de Yale, com voos domésticos dos Estados Unidos.

Depois de pronto, o simulador é medido com a mesma régua das fontes. O resultado está em [calibração](../analise/calibracao.md).

## Consequência

- Tudo o que o site mostra como simulado está escrito como simulado.
- O sorteio é o mesmo em Python e em TypeScript, então a demonstração roda no navegador, sem servidor.
- O movimento é americano. Se o Brasil se mexe de outro jeito, a economia estimada muda. Só o preço real responde, e é o próximo passo do projeto.
