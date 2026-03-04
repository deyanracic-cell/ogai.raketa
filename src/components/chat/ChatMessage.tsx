import { memo } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import type { ChatMessage as ChatMessageType } from '@/types/workflow';
import { User, FileText } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import agentAvatar from '@/assets/agent-avatar.jpg';

/** Extract file names from <!--files:...--> prefix */
export function parseMessageFiles(content: string): { files: string[]; text: string } {
  const match = content.match(/^<!--files:(.+?)-->\n?/);
  if (!match) return { files: [], text: content };
  const files = match[1].split(',').map(f => f.trim()).filter(Boolean);
  const text = content.slice(match[0].length);
  return { files, text };
}

interface ChatMessageProps {
  message: ChatMessageType;
}

export const ChatMessage = memo(function ChatMessage({ message }: ChatMessageProps) {
  const isUser = message.role === 'user';
  const { files, text } = isUser ? parseMessageFiles(message.content) : { files: [], text: message.content };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      className={cn(
        "flex gap-3 p-4",
        isUser ? "bg-transparent" : "bg-secondary/30"
      )}
    >
      {isUser ? (
        <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 bg-secondary">
          <User className="w-4 h-4 text-muted-foreground" />
        </div>
      ) : (
        <img src={agentAvatar} alt="AI Agent" className="w-8 h-8 rounded-lg flex-shrink-0 object-cover" />
      )}
      <div className="flex-1 min-w-0">
        <p className="text-xs text-muted-foreground mb-1">
          {isUser ? 'Вы' : 'AI Ассистент'}
        </p>
        {files.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-2">
            {files.map((name, i) => (
              <span key={i} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded-md bg-secondary text-muted-foreground">
                <FileText className="w-3 h-3" />
                {name}
              </span>
            ))}
          </div>
        )}
        <div className="text-sm text-foreground prose prose-sm dark:prose-invert max-w-none">
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
              ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
              ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
              li: ({ children }) => <li className="text-sm">{children}</li>,
              code: ({ children }) => <code className="px-1.5 py-0.5 rounded bg-secondary text-xs font-mono">{children}</code>,
              pre: ({ children }) => <pre className="p-3 rounded-lg bg-secondary text-xs font-mono overflow-x-auto mb-2">{children}</pre>,
              strong: ({ children }) => <strong className="font-semibold">{children}</strong>,
              em: ({ children }) => <em className="italic">{children}</em>,
              h1: ({ children }) => <h1 className="text-lg font-bold mb-2">{children}</h1>,
              h2: ({ children }) => <h2 className="text-base font-semibold mb-2">{children}</h2>,
              h3: ({ children }) => <h3 className="text-sm font-medium mb-1">{children}</h3>,
              blockquote: ({ children }) => <blockquote className="border-l-2 border-primary pl-3 italic text-muted-foreground mb-2">{children}</blockquote>,
            }}
          >
            {text}
          </ReactMarkdown>
        </div>
      </div>
    </motion.div>
  );
});
