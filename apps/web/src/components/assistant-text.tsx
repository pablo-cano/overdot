'use client';

import Markdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useTranslations } from 'next-intl';
import { isValidElement,type ReactNode } from 'react';
import { CodeBlock } from './code-block';

const elements = ['a', 'blockquote', 'br', 'code', 'del', 'em', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'hr', 'li', 'ol', 'p', 'pre', 'strong', 'table', 'tbody', 'td', 'th', 'thead', 'tr', 'ul'];

export function AssistantText({ text }: { text: string }) {
  const t = useTranslations('Chat');
  return <div dir="auto" className="min-w-0 space-y-3 text-sm leading-7 [overflow-wrap:anywhere] [&_blockquote]:border-l-2 [&_blockquote]:border-input [&_blockquote]:pl-3 [&_code]:rounded [&_code]:bg-sidebar [&_code]:px-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
    <Markdown remarkPlugins={[remarkGfm]} skipHtml allowedElements={elements} unwrapDisallowed urlTransform={() => ''} components={{
      a: ({ children }) => <span>{children}</span>,
      h1: ({ children }) => <h4 className="text-base font-semibold">{children}</h4>,
      h2: ({ children }) => <h4 className="text-base font-semibold">{children}</h4>,
      h3: ({ children }) => <h4 className="text-base font-semibold">{children}</h4>,
      pre: ({ children }) => {
        if(isValidElement<{className?:string;children?:ReactNode}>(children)&&typeof children.props.children==='string'){
          const language=/^language-([a-z0-9_+-]{1,24})$/iu.exec(children.props.className??'')?.[1]?.toLowerCase()??'';
          return <CodeBlock text={children.props.children} language={language}/>;
        }
        return <pre dir="ltr" aria-label={t('codeBlock')} tabIndex={0} className="max-h-96 overflow-auto rounded-lg border border-border bg-sidebar p-3 text-xs">{children}</pre>;
      },
      table: ({ children }) => <div role="region" aria-label={t('messageTable')} tabIndex={0} className="max-w-full overflow-auto rounded-lg border border-border"><table className="w-full text-left text-xs [&_td]:px-2 [&_td]:py-1 [&_th]:bg-sidebar [&_th]:px-2 [&_th]:py-1 [&_tr]:border-b [&_tr]:border-border">{children}</table></div>,
    }}>{text}</Markdown>
  </div>;
}
