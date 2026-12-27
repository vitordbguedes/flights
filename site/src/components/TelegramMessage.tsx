import type { Message } from "../engine/template";

/** O texto exato que o agente envia, sem imitar a tela do Telegram. */
export function TelegramMessage({ title, message }: { title: string; message: Message }) {
  return (
    <figure class="message">
      <figcaption>{title}</figcaption>
      <blockquote>
        <strong>{message.title}</strong>
        {message.lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <p class="message-foot">{message.footer}</p>
      </blockquote>
    </figure>
  );
}
