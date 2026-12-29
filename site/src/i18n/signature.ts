/** Selo e copyright do autor, nos cinco idiomas dos botões do topo. */

import type { Lang } from "../engine/spec";

export const AUTHOR = {
  name: "Vitor Guedes",
  linkedin: "https://www.linkedin.com/in/vitormbguedes",
} as const;

interface Signature {
  copyright: string;
  portfolio: string;
  links: string;
}

export const SIGNATURE: Readonly<Record<Lang, Signature>> = {
  pt: {
    copyright: "© 2026 Vitor Guedes. Todos os direitos reservados.",
    portfolio: "Portfólio",
    links: "Vitor Guedes na rede",
  },
  en: {
    copyright: "© 2026 Vitor Guedes. All rights reserved.",
    portfolio: "Portfolio",
    links: "Vitor Guedes online",
  },
  es: {
    copyright: "© 2026 Vitor Guedes. Todos los derechos reservados.",
    portfolio: "Portafolio",
    links: "Vitor Guedes en la red",
  },
  it: {
    copyright: "© 2026 Vitor Guedes. Tutti i diritti riservati.",
    portfolio: "Portfolio",
    links: "Vitor Guedes in rete",
  },
  fr: {
    copyright: "© 2026 Vitor Guedes. Tous droits réservés.",
    portfolio: "Portfolio",
    links: "Vitor Guedes en ligne",
  },
};
