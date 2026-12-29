/** A página principal: o produto na primeira tela e, abaixo, como ele decide e o que foi medido. */

import { useEffect, useMemo, useState } from "preact/hooks";
import {
  OUTAGE_HOURS,
  calendarAt,
  defaultTrip,
  openingCheck,
  run,
  suggestLimits,
  toWatch,
  type Check,
  type Limits,
  type Trip,
} from "../demo";
import { HOUR, type Day } from "../engine/dates";
import type { Outage } from "../engine/simulation";
import type { Facts, Watch } from "../engine/types";
import { useLocale } from "../i18n";
import { seedFor } from "../seeds";
import { Briefing } from "./Briefing";
import { Calendar, type Domain } from "./Calendar";
import { LimitsSection, NextStep, ProjectSheet } from "./Closing";
import { DecisionPanel } from "./DecisionPanel";
import { DecisionPath } from "./DecisionPath";
import { Evidence } from "./Evidence";
import { FareRelief } from "./FareRelief";
import { Live } from "./Live";
import { Timeline } from "./Timeline";
import { Writer } from "./Writer";

const FRAME_MS = 140;

export function Product({ today }: { today: Day }) {
  const { lang, copy } = useLocale();
  const [seed, setSeed] = useState(() => seedFor(today));
  const [trip, setTrip] = useState<Trip>(() => defaultTrip(today));
  const [limits, setLimits] = useState<Limits>(() => suggestLimits(trip, seed, today));
  const [outage, setOutage] = useState<Outage | null>(null);
  const [playing, setPlaying] = useState(false);

  const watch = useMemo(() => toWatch(trip, limits, lang), [trip, limits, lang]);
  const checks = useMemo(
    () => run(watch, seed, today, outage ? [outage] : []),
    [watch, seed, today, outage],
  );
  const [position, setPosition] = useState(() => openingCheck(checks));
  const index = Math.min(position, checks.length - 1);
  const check = checks[index];
  const domain = useDomain(watch, seed, checks);

  useEffect(() => {
    if (!playing) return;
    const timer = setInterval(() => {
      setPosition((now) => {
        const next = Math.min(now, checks.length - 1) + 1;
        const done = next >= checks.length - 1;
        const event = checks[next];
        if (done || event?.facts || event?.health) setPlaying(false);
        return Math.min(next, checks.length - 1);
      });
    }, FRAME_MS);
    return () => {
      clearInterval(timer);
    };
  }, [playing, checks]);

  if (!check) return null;

  const reopen = (nextTrip: Trip, nextSeed: string) => {
    const next = suggestLimits(nextTrip, nextSeed, today);
    setPlaying(false);
    setOutage(null);
    setTrip(nextTrip);
    setSeed(nextSeed);
    setLimits(next);
    setPosition(openingCheck(run(toWatch(nextTrip, next, lang), nextSeed, today, [])));
  };
  const toggleOutage = () => {
    setPlaying(false);
    if (outage) {
      setOutage(null);
      return;
    }
    const from = checks[Math.min(index, checks.length - 12)]?.at ?? check.at;
    const cut = { from: from + HOUR / 2, to: from + OUTAGE_HOURS * HOUR };
    const after = run(watch, seed, today, [cut]);
    const warned = after.findIndex((item) => item.health?.kind === "blind");
    setOutage(cut);
    setPosition(warned >= 0 ? warned : index);
  };
  const lastRead = lastGood(checks, index);

  return (
    <main id="produto">
      <header class="hero">
        <div class="hero-title">
          <h1>{copy.hero.title}</h1>
        </div>
        <div class="hero-text">
          <p>{copy.hero.text}</p>
          <a class="call" href="#minha-viagem">
            {copy.own.call}
          </a>
          <p class="note">{copy.hero.note}</p>
        </div>
        <FareRelief
          watch={watch}
          seed={seed}
          today={today}
          checks={checks}
          index={index}
          domain={domain}
        />
      </header>
      <div class="plate">
        <Briefing
          trip={trip}
          limits={limits}
          today={today}
          onTrip={(next) => {
            reopen(next, seed);
          }}
          onLimits={setLimits}
        />
        <div class="plate-main">
          <Calendar
            watch={watch}
            days={calendarAt(watch, seed, lastRead.at)}
            reading={check.reading}
            staleSince={check.reading.outcome === "blind" ? lastRead.at : null}
            domain={domain}
            onTarget={(target) => {
              const floor = Math.max(10, domain.low);
              setLimits({ ...limits, target: Math.min(limits.ceiling, Math.max(floor, target)) });
            }}
          />
          <DecisionPanel check={check} number={index + 1} total={checks.length} />
        </div>
        <Timeline
          checks={checks}
          index={index}
          limits={limits}
          playing={playing}
          cut={outage !== null}
          onIndex={(next) => {
            setPlaying(false);
            setPosition(next);
          }}
          onPlay={() => {
            if (!playing && index >= checks.length - 1) setPosition(0);
            setPlaying(!playing);
          }}
          onCut={toggleOutage}
          onRedraw={() => {
            reopen(trip, `${seedFor(today)}-${Math.random().toString(36).slice(2, 8)}`);
          }}
        />
      </div>
      <Live />
      <DecisionPath check={check} number={index + 1} />
      <Writer facts={factsFor(checks, index)} />
      <Evidence />
      <LimitsSection />
      <NextStep trip={trip} limits={limits} />
      <ProjectSheet />
    </main>
  );
}

/** Última leitura que trouxe preço, para o calendário nunca ficar vazio. */
function lastGood(checks: readonly Check[], index: number): Check {
  for (let i = index; i >= 0; i -= 1) {
    const check = checks[i];
    if (check && check.reading.outcome !== "blind") return check;
  }
  const first = checks[0];
  if (!first) throw new Error("simulação sem leituras");
  return first;
}

/** O aviso mostrado; se a leitura não virou aviso, o mais próximo que existir. */
function factsFor(checks: readonly Check[], index: number): Facts {
  const alerts = checks.flatMap((check, i) =>
    check.facts ? [{ facts: check.facts, distance: Math.abs(i - index) }] : [],
  );
  const [nearest] = alerts.sort((a, b) => a.distance - b.distance);
  return nearest?.facts ?? SAMPLE_FACTS;
}

const SAMPLE_FACTS: Facts = {
  kind: "target",
  lang: "pt",
  origin: "São Paulo",
  destination: "Recife",
  depart: 20_870,
  comeback: 20_875,
  airline: "LATAM",
  cost: { fare: 360, bags: 280, seat: 0, credit: 0 },
  target: 670,
  ceiling: 900,
  daysLeft: 12,
  readings: 41,
  lastAlert: null,
  returned: false,
};

/** Escala única para todas as leituras: o calendário não pula quando a linha do tempo anda. */
function useDomain(watch: Watch, seed: string, checks: readonly Check[]): Domain {
  const { origin, destination, departFrom, departTo, stayDays, buyBy, bags } = watch;
  const key = [seed, origin, destination, departFrom, departTo, stayDays, buyBy, bags].join("|");
  return useMemo(() => {
    const sample = checks.filter((_, i) => i % 6 === 0);
    const bounds = sample.flatMap((check) =>
      calendarAt(watch, seed, check.at).map((day) => day.bound),
    );
    bounds.sort((a, b) => a - b);
    const low = bounds[0] ?? 0;
    // Os poucos dias muito caros batem no topo; esticar a escala por eles esconderia os baratos.
    const high = bounds[Math.floor(bounds.length * 0.94)] ?? low + 100;
    return {
      low: Math.floor((low - (high - low) * 0.1) / 10) * 10,
      high: Math.ceil(high / 10) * 10,
    };
    // A meta não muda os preços: refazer a escala a cada arraste só custaria tempo.
  }, [key]);
}
