/**
 * Escolhe a semente da demonstração de cada dia: a primeira em que a história mostra a regra
 * inteira. Sem isso, em muitos dias a página abriria no aviso de prazo, sem nenhuma data na meta.
 *
 * A meta é a sugerida, igual para todas as sementes; o que se escolhe é o sorteio do mercado,
 * nunca a regra. O botão "Sortear outro mercado" mostra meses sem escolha.
 *
 * Uso: npm run seeds -- [dias]
 */

import { writeFileSync } from "node:fs";
import { dayOf } from "../src/engine/dates";
import { codeOf, pick } from "../src/seeds";

const days = Number(process.argv[2] ?? 1100);
const start = dayOf(Date.now()) - 1;
let codes = "";
let missed = 0;
let last: number | null = null;
for (let day = start; day < start + days; day += 1) {
  last = pick(day, last);
  if (last === null) missed += 1;
  codes += codeOf(last ?? 0);
}
writeFileSync(
  new URL("../src/seeds.json", import.meta.url),
  `${JSON.stringify({ inicio: start, sementes: codes }, null, 2)}\n`,
);
console.log(`${days} dias, ${missed} sem semente que mostre a regra inteira`);
