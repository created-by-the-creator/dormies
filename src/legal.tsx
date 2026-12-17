import type { ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import termsOfUse from "./legal/terms-of-use.md?raw";
import privacyPolicy from "./legal/privacy-policy.md?raw";

type LegalDocument = "terms" | "privacy";
type LegalBlock =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; text: string }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "divider" };

function parseDocument(source: string): LegalBlock[] {
  const blocks: LegalBlock[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push({ type: "paragraph", text: paragraph.join(" ") });
    paragraph = [];
  };
  const flushList = () => {
    if (list) blocks.push({ type: "list", ...list });
    list = null;
  };

  for (const line of source.split(/\r?\n/)) {
    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*]\s+(.+)$/);
    const numbered = line.match(/^\s*\d+\.\s+(.+)$/);
    if (!line.trim()) {
      flushParagraph();
      flushList();
    } else if (heading) {
      flushParagraph();
      flushList();
      blocks.push({ type: "heading", level: heading[1].length, text: heading[2] });
    } else if (/^---+$/.test(line.trim())) {
      flushParagraph();
      flushList();
      blocks.push({ type: "divider" });
    } else if (bullet || numbered) {
      flushParagraph();
      const ordered = Boolean(numbered);
      if (list && list.ordered !== ordered) flushList();
      if (!list) list = { ordered, items: [] };
      list.items.push((bullet || numbered)![1]);
    } else {
      flushList();
      paragraph.push(line.trim());
    }
  }
  flushParagraph();
  flushList();
  return blocks;
}

function InlineText({ text }: { text: string }) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g).filter(Boolean);
  return <>{tokens.map((token, index) => {
    const link = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
    if (link) {
      const safeHref = /^(https:\/\/|mailto:)/i.test(link[2]) ? link[2] : undefined;
      return safeHref ? <a key={index} href={safeHref}>{link[1]}</a> : <span key={index}>{link[1]}</span>;
    }
    if (token.startsWith("**") && token.endsWith("**")) return <strong key={index}>{token.slice(2, -2)}</strong>;
    if (token.startsWith("`") && token.endsWith("`")) return <code key={index}>{token.slice(1, -1)}</code>;
    return <span key={index}>{token}</span>;
  })}</>;
}

function renderBlocks(blocks: LegalBlock[]): ReactNode[] {
  return blocks.map((block, index) => {
    if (block.type === "divider") return <hr key={index} />;
    if (block.type === "paragraph") return <p key={index}><InlineText text={block.text} /></p>;
    if (block.type === "list") {
      const List = block.ordered ? "ol" : "ul";
      return <List key={index}>{block.items.map((item, itemIndex) => <li key={itemIndex}><InlineText text={item} /></li>)}</List>;
    }
    const headingText = <InlineText text={block.text} />;
    if (block.level === 1) return <h1 key={index}>{headingText}</h1>;
    if (block.level === 2) return <h2 key={index}>{headingText}</h2>;
    if (block.level === 3) return <h3 key={index}>{headingText}</h3>;
    return <h4 key={index}>{headingText}</h4>;
  });
}

export function LegalDocumentPage({ document, inApp = false }: { document: LegalDocument; inApp?: boolean }) {
  const location = useLocation();
  const locationState = location.state as { returnTo?: unknown } | null;
  const returnCandidate = locationState?.returnTo;
  const returnTo = typeof returnCandidate === "string"
    && returnCandidate.startsWith("/app/")
    && returnCandidate !== "/app/terms-of-use"
    && returnCandidate !== "/app/privacy-policy"
    ? returnCandidate
    : "/app/home";
  const termsPath = inApp ? "/app/terms-of-use" : "/terms-of-use";
  const privacyPath = inApp ? "/app/privacy-policy" : "/privacy-policy";
  const title = document === "terms" ? "Terms of Use" : "Privacy Policy";
  const blocks = parseDocument(document === "terms" ? termsOfUse : privacyPolicy);
  return <main className="legal-page">
    <header className="legal-page-header">
      <Link to={inApp ? returnTo : "/welcome"} className="legal-back-link">{inApp ? "← Back to dashboard" : "← Dormies"}</Link>
      <nav className="legal-switcher" aria-label="Legal documents">
        <Link to={termsPath} state={inApp ? { returnTo } : undefined} aria-current={document === "terms" ? "page" : undefined}>Terms</Link>
        <Link to={privacyPath} state={inApp ? { returnTo } : undefined} aria-current={document === "privacy" ? "page" : undefined}>Privacy</Link>
      </nav>
    </header>
    <article className="legal-document" aria-label={title}>
      <div className="legal-document-content">{renderBlocks(blocks)}</div>
    </article>
  </main>;
}
