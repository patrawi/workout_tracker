import { memo } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";

// Hoisted once (rendering-hoist-jsx): a stable components map so react-markdown
// doesn't get a new object every render.
const components: Components = {
    p: ({ children }) => <p className="my-2 first:mt-0 last:mb-0 leading-relaxed">{children}</p>,
    strong: ({ children }) => <strong className="font-semibold text-[var(--foreground)]">{children}</strong>,
    em: ({ children }) => <em className="italic">{children}</em>,
    h1: ({ children }) => <h1 className="mt-3 mb-2 first:mt-0 text-lg font-bold text-[var(--foreground)]">{children}</h1>,
    h2: ({ children }) => <h2 className="mt-3 mb-2 first:mt-0 text-base font-bold text-[var(--foreground)]">{children}</h2>,
    h3: ({ children }) => <h3 className="mt-3 mb-1.5 first:mt-0 text-[15px] font-bold text-[var(--foreground)]">{children}</h3>,
    ul: ({ children }) => <ul className="my-2 pl-5 list-disc flex flex-col gap-1 min-w-0">{children}</ul>,
    ol: ({ children }) => <ol className="my-2 pl-5 list-decimal flex flex-col gap-1 min-w-0">{children}</ol>,
    li: ({ children }) => <li className="leading-relaxed min-w-0 break-words">{children}</li>,
    a: ({ href, children }) => (
        <a href={href} target="_blank" rel="noopener noreferrer" className="text-[var(--primary)] underline break-words">
            {children}
        </a>
    ),
    code: ({ children }) => (
        <code className="px-1 py-0.5 rounded bg-white/10 text-[13px] font-mono break-words">{children}</code>
    ),
    // Fenced blocks land in a <pre>; without this a long line stretches the bubble.
    pre: ({ children }) => (
        <pre className="my-2 p-3 rounded-xl bg-white/[0.06] border border-[var(--border)] overflow-x-auto max-w-full text-[13px]">
            {children}
        </pre>
    ),
    blockquote: ({ children }) => (
        <blockquote className="my-2 pl-3 border-l-2 border-[var(--border)] text-[var(--muted-foreground)]">{children}</blockquote>
    ),
    hr: () => <hr className="my-3 border-[var(--border)]" />,
    table: ({ children }) => (
        <div
            tabIndex={0}
            role="region"
            aria-label="Data table"
            className="responsive-table-wrap my-2.5 min-w-0 max-w-full"
        >
            <table className="w-full text-[13px]">{children}</table>
        </div>
    ),
    th: ({ children }) => (
        <th className="border-b border-r last:border-r-0 border-[var(--border)] px-3 py-2 text-left font-semibold bg-[var(--color-surface-200)] whitespace-nowrap">
            {children}
        </th>
    ),
    td: ({ children }) => (
        <td className="border-b border-r last:border-r-0 border-[var(--border)] px-3 py-2 align-top">
            {children}
        </td>
    ),
};

function MarkdownMessageImpl({ text }: { text: string }) {
    return (
        <div className="text-[15px] text-[var(--foreground)] min-w-0 max-w-full break-words">
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>
                {text}
            </ReactMarkdown>
        </div>
    );
}

// rerender-memo: bubbles are immutable once added — memoize so appending a new
// message doesn't re-parse markdown for every existing message.
export const MarkdownMessage = memo(MarkdownMessageImpl);
