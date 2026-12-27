import { useLocale } from "../i18n";

export function Analysis() {
  const { copy } = useLocale();
  return (
    <main id="analise">
      <h1>{copy.analysis.title}</h1>
    </main>
  );
}
