/** Selo e copyright do autor, nos cinco idiomas dos botões do topo. */

import type { Lang } from "../engine/spec";

export const AUTHOR = {
  name: "Vitor Guedes",
  linkedin: "https://www.linkedin.com/in/vitormbguedes",
} as const;

interface Signature {
  project: string;
  copyright: string;
  portfolio: string;
  links: string;
}

export const SIGNATURE: Readonly<Record<Lang, Signature>> = {
  pt: {
    project: "Projeto de Vitor Guedes",
    copyright: "© 2026 Vitor Guedes. Todos os direitos reservados.",
    portfolio: "Portfólio",
    links: "Vitor Guedes na rede",
  },
  en: {
    project: "A project by Vitor Guedes",
    copyright: "© 2026 Vitor Guedes. All rights reserved.",
    portfolio: "Portfolio",
    links: "Vitor Guedes online",
  },
  es: {
    project: "Proyecto de Vitor Guedes",
    copyright: "© 2026 Vitor Guedes. Todos los derechos reservados.",
    portfolio: "Portafolio",
    links: "Vitor Guedes en la red",
  },
  it: {
    project: "Progetto di Vitor Guedes",
    copyright: "© 2026 Vitor Guedes. Tutti i diritti riservati.",
    portfolio: "Portfolio",
    links: "Vitor Guedes in rete",
  },
  fr: {
    project: "Projet de Vitor Guedes",
    copyright: "© 2026 Vitor Guedes. Tous droits réservés.",
    portfolio: "Portfolio",
    links: "Vitor Guedes en ligne",
  },
};
