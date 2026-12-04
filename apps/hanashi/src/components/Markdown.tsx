import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Code, Typography } from '@mantine/core'

export function Markdown({ text }: { text: string }) {
  return (
    <Typography fz="sm" style={{ overflowWrap: 'anywhere' }}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ node: _node, ...props }) => <a {...props} target="_blank" rel="noreferrer" />,
          code: ({ node: _node, className, children }) => {
            const isBlock = /language-/.test(className ?? '') || String(children).includes('\n')
            return isBlock ? (
              <Code block style={{ whiteSpace: 'pre', overflowX: 'auto' }}>
                {String(children).replace(/\n$/, '')}
              </Code>
            ) : (
              <Code>{children}</Code>
            )
          },
          pre: ({ children }) => <>{children}</>,
        }}
      >
        {text}
      </ReactMarkdown>
    </Typography>
  )
}
