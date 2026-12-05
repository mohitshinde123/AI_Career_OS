import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { parseMarkdownBlocks } from '../../utils/markdownParser.js';

function renderInlineTokens(tokens, keyPrefix) {
  return (tokens || []).map((token, idx) => {
    const key = `${keyPrefix}-${idx}`;
    switch (token.type) {
      case 'bold':
        return (
          <strong key={key} className="font-semibold text-[var(--text-primary)]">
            {token.value}
          </strong>
        );
      case 'italic':
        return (
          <em key={key} className="italic text-[var(--text-primary)]">
            {token.value}
          </em>
        );
      case 'bold_italic':
        return (
          <strong key={key} className="font-semibold italic text-[var(--text-primary)]">
            {token.value}
          </strong>
        );
      case 'code':
        return (
          <code
            key={key}
            className="mx-0.5 inline-block rounded-md border border-[var(--border-color)] bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[12px] font-medium text-[var(--text-primary)]"
          >
            {token.value}
          </code>
        );
      case 'link': {
        const isInternal = token.href.startsWith('/');
        if (isInternal) {
          return (
            <Link
              key={key}
              to={token.href}
              className="font-medium text-[var(--color-primary)] underline decoration-[var(--color-primary)]/40 underline-offset-2 transition-colors hover:text-[var(--color-primary-hover)]"
            >
              {token.label}
            </Link>
          );
        }
        return (
          <a
            key={key}
            href={token.href}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[var(--color-primary)] underline decoration-[var(--color-primary)]/40 underline-offset-2 transition-colors hover:text-[var(--color-primary-hover)]"
          >
            {token.label}
          </a>
        );
      }
      default: {
        const lines = String(token.value || '').split('\n');
        return (
          <Fragment key={key}>
            {lines.map((line, lineIdx) => (
              <Fragment key={`${key}-l-${lineIdx}`}>
                {lineIdx > 0 ? <br /> : null}
                {line}
              </Fragment>
            ))}
          </Fragment>
        );
      }
    }
  });
}

export default function MarkdownRenderer({ content = '', className = '' }) {
  const blocks = parseMarkdownBlocks(content);
  if (blocks.length === 0) return null;

  return (
    <div className={`space-y-2.5 text-sm leading-relaxed text-[var(--text-primary)] ${className}`}>
      {blocks.map((block, idx) => {
        const key = `md-${idx}`;
        switch (block.type) {
          case 'heading': {
            if (block.level === 1) {
              return (
                <h3 key={key} className="m-0 pt-1 text-base font-bold tracking-tight text-[var(--text-primary)]">
                  {renderInlineTokens(block.tokens, key)}
                </h3>
              );
            }
            if (block.level === 2) {
              return (
                <h4 key={key} className="m-0 pt-1 text-sm font-bold tracking-tight text-[var(--text-primary)]">
                  {renderInlineTokens(block.tokens, key)}
                </h4>
              );
            }
            return (
              <h5 key={key} className="m-0 pt-0.5 text-xs font-bold uppercase tracking-wide text-[var(--text-primary)]">
                {renderInlineTokens(block.tokens, key)}
              </h5>
            );
          }
          case 'ul':
            return (
              <ul key={key} className="m-0 list-disc space-y-1.5 pl-5 text-sm text-[var(--text-primary)]">
                {block.items.map((itemTokens, itemIdx) => (
                  <li key={`${key}-li-${itemIdx}`} className="leading-relaxed">
                    {renderInlineTokens(itemTokens, `${key}-li-${itemIdx}`)}
                  </li>
                ))}
              </ul>
            );
          case 'ol':
            return (
              <ol key={key} className="m-0 list-decimal space-y-1.5 pl-5 text-sm text-[var(--text-primary)]">
                {block.items.map((itemTokens, itemIdx) => (
                  <li key={`${key}-oli-${itemIdx}`} className="leading-relaxed marker:font-mono marker:font-semibold marker:text-[var(--text-secondary)]">
                    {renderInlineTokens(itemTokens, `${key}-oli-${itemIdx}`)}
                  </li>
                ))}
              </ol>
            );
          case 'blockquote':
            return (
              <blockquote
                key={key}
                className="m-0 rounded-r-lg border-l-2 border-[var(--color-soft-green)] bg-[var(--bg-elevated)] px-3.5 py-2 text-xs leading-relaxed text-[var(--text-primary)]"
              >
                {renderInlineTokens(block.tokens, key)}
              </blockquote>
            );
          case 'code_block':
            return (
              <pre
                key={key}
                className="m-0 overflow-x-auto rounded-lg border border-[var(--border-color)] bg-[#151C17] px-3.5 py-3 font-mono text-xs leading-relaxed text-[#F3F4F6]"
              >
                <code>{block.code}</code>
              </pre>
            );
          case 'table':
            return (
              <div key={key} className="overflow-x-auto rounded-lg border border-[var(--border-color)]">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="bg-[var(--bg-elevated)] text-[var(--text-primary)]">
                    <tr>
                      {block.headers.map((headerTokens, hIdx) => (
                        <th key={`${key}-th-${hIdx}`} className="border-b border-[var(--border-color)] px-3 py-2 font-semibold">
                          {renderInlineTokens(headerTokens, `${key}-th-${hIdx}`)}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--border-color)]">
                    {block.rows.map((row, rIdx) => (
                      <tr key={`${key}-tr-${rIdx}`}>
                        {row.map((cellTokens, cIdx) => (
                          <td key={`${key}-td-${rIdx}-${cIdx}`} className="px-3 py-2 text-[var(--text-primary)]">
                            {renderInlineTokens(cellTokens, `${key}-td-${rIdx}-${cIdx}`)}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'hr':
            return <hr key={key} className="my-2 border-[var(--border-color)]" />;
          default:
            return (
              <p key={key} className="m-0 leading-relaxed">
                {renderInlineTokens(block.tokens, key)}
              </p>
            );
        }
      })}
    </div>
  );
}
