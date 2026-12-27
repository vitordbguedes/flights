/** Par de `cost.py`: custo total exato e o limite inferior usado na varredura. */

import { BAG_FEES } from "./spec";
import { legs, type Cost, type Offer, type Quote, type Watch } from "./types";

const HIGHEST_FEE = Math.max(...Object.values(BAG_FEES));

export const bagFee = (airline: string): number => BAG_FEES[airline] ?? HIGHEST_FEE;

export const exactCost = (watch: Watch, offer: Offer): Cost => ({
  fare: offer.fare,
  bags: bagFee(offer.airline) * watch.bags * legs(watch),
  seat: watch.seatFee * legs(watch),
  credit: watch.pointsCredit[offer.airline] ?? 0,
});

export function lowerBound(watch: Watch, quote: Quote): number {
  const airlines =
    watch.airlines.length > 0
      ? watch.airlines
      : [...new Set([...Object.keys(BAG_FEES), ...Object.keys(watch.pointsCredit)])];
  const extras = airlines.map(
    (code) => bagFee(code) * watch.bags * legs(watch) - (watch.pointsCredit[code] ?? 0),
  );
  return quote.fare + Math.min(...extras) + watch.seatFee * legs(watch);
}
