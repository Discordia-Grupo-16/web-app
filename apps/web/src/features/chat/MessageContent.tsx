import { Fragment, useMemo } from 'react';
import type { MentionsDto } from '@discordia/api';
import { mentionText, splitMentions, type MentionNames } from '@discordia/core';

interface MessageContentProps {
    content: string;
    /** What `chat` resolved. Absent on a message still being sent: nothing stands out yet. */
    mentions?: MentionsDto | null;
    names: MentionNames;
}

// The text of a message with its mentions (SCRUM-47). A mention the server resolved stands out; any
// other mark is shown as plain text (CA4), with the name if it is known, and never as the raw id.
// Everything is rendered as text, never as HTML: the content comes from other users.
export const MessageContent = ({ content, mentions, names }: MessageContentProps) => {
    const segments = useMemo(() => splitMentions(content, mentions), [content, mentions]);
    return (
        <>
            {segments.map((segment, index) => {
                if (segment.kind === 'text') return <Fragment key={index}>{segment.text}</Fragment>;
                const text = mentionText(segment, names);
                if (!segment.resolved) return <Fragment key={index}>{text}</Fragment>;
                return (
                    <span
                        key={index}
                        data-mention={segment.kind}
                        className="rounded px-0.5 font-medium"
                        style={{ backgroundColor: 'rgba(88, 101, 242, 0.3)', color: '#dee0fc' }}
                    >
                        {text}
                    </span>
                );
            })}
        </>
    );
};
