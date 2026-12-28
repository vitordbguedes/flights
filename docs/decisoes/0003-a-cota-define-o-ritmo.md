# 3. A cota define o ritmo

Dezembro de 2026. Em vigor.

## Contexto

O agendamento do GitHub não é pontual. Pedindo uma execução a cada 2 horas, a versão 1 recebeu uma a cada 7,7 horas na mediana, e já esperou 26. Um intervalo fixo no código ou estoura a cota ou desperdiça metade dela, dependendo do dia.

## Decisão

O relógio só acorda o agente. Quem decide se vale gastar uma busca é o planejador:

```
intervalo = custo da leitura × horas até a renovação ÷ buscas que sobram
```

Uma reserva de 25 buscas fica guardada para confirmar preço. O intervalo nunca é menor que uma hora, porque a fonte guarda a mesma resposta por esse tempo.

## Consequência

- Depois de esperar esse intervalo e gastar a leitura, a razão entre horas e buscas continua igual. O ritmo é constante e a cota chega ao fim do mês.
- Se uma confirmação gasta uma busca a mais, o intervalo cresce e a conta se corrige sozinha.
- Várias vigias dividem a mesma cota. A que venceu há mais tempo vem primeiro.
- O ritmo não acelera perto do prazo. Foi uma escolha: a trava de prazo já cuida dos últimos dias.
