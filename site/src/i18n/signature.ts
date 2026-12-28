/** Assinatura e copyright do autor, nos cinco idiomas dos botões do topo. */

import type { Lang } from "../engine/spec";

export const AUTHOR = {
  name: "Vitor Guedes",
  portfolio: "https://vitordbguedes.github.io/vitor-guedes-portfolio/",
  linkedin: "https://www.linkedin.com/in/vitormbguedes",
} as const;

interface Signature {
  by: string;
  copyright: string;
  portfolio: string;
  links: string;
}

export const SIGNATURE: Readonly<Record<Lang, Signature>> = {
  pt: {
    by: "por",
    copyright: "© 2026 Vitor Guedes · FlightS, projeto autoral. Todos os direitos reservados.",
    portfolio: "Portfólio",
    links: "Vitor Guedes na rede",
  },
  en: {
    by: "by",
    copyright: "© 2026 Vitor Guedes · FlightS, an original project. All rights reserved.",
    portfolio: "Portfolio",
    links: "Vitor Guedes online",
  },
  es: {
    by: "de",
    copyright:
      "© 2026 Vitor Guedes · FlightS, proyecto de autoría propia. Todos los derechos reservados.",
    portfolio: "Portafolio",
    links: "Vitor Guedes en la red",
  },
  it: {
    by: "di",
    copyright: "© 2026 Vitor Guedes · FlightS, progetto originale. Tutti i diritti riservati.",
    portfolio: "Portfolio",
    links: "Vitor Guedes in rete",
  },
  fr: {
    by: "par",
    copyright: "© 2026 Vitor Guedes · FlightS, projet original. Tous droits réservés.",
    portfolio: "Portfolio",
    links: "Vitor Guedes en ligne",
  },
};
