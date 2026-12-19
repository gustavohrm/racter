import Markdown from "react-markdown";
import type { Components } from "react-markdown";

import { useT } from "../i18n";

/** An image in a reply is never loaded, so no request leaves for whoever hosts it: it shows as what it says it is. */
function ImageAsText({ alt }: { alt: string | undefined }) {
  const t = useT();
  return <span className="message-image">{alt || t("story.message.image")}</span>;
}

const COMPONENTS: Components = {
  a({ href, children }) {
    // A link the sanitizer refused has no address left, and a link with none would open this page again.
    if (!href) {
      return <span>{children}</span>;
    }
    return (
      <a href={href} target="_blank" rel="noopener noreferrer">
        {children}
      </a>
    );
  },
  img({ alt }) {
    return <ImageAsText alt={alt} />;
  },
};

/**
 * A message's text as Markdown, for the user's messages and the character's.
 *
 * @remarks
 * The text is untrusted: react-markdown builds React elements and never sets HTML, and `skipHtml` drops the raw
 * HTML in it, so a reply cannot bring markup of its own. Left on its default, it would show that markup as
 * literal text instead. Links open in a new tab with `rel="noopener noreferrer"`, and an address with a scheme
 * the library does not know, such as `javascript:`, is removed. Text between single asterisks becomes an `em`,
 * which `.message-text em` styles as an action or narration.
 */
export function MessageMarkdown({ text }: { text: string }) {
  return (
    <div className="message-text">
      <Markdown skipHtml components={COMPONENTS}>
        {text}
      </Markdown>
    </div>
  );
}
