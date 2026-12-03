import { Fragment, useMemo } from 'react';
import { Text } from 'react-native';
import type { MentionsDto } from '@discordia/api';
import { mentionText, splitMentions, type MentionNames } from '@discordia/core';

interface MessageContentProps {
  content: string;
  /** What `chat` resolved. Absent on a message still being sent: nothing stands out yet. */
  mentions?: MentionsDto | null;
  names: MentionNames;
}

// The text of a message with its mentions (SCRUM-47), as pieces of the parent <Text>. A mention the
// server resolved stands out; any other mark is plain text (CA4), with the name if it is known and
// never the raw id.
export const MessageContent = ({ content, mentions, names }: MessageContentProps) => {
  const segments = useMemo(() => splitMentions(content, mentions), [content, mentions]);
  return (
    <>
      {segments.map((segment, index) => {
        if (segment.kind === 'text') return <Fragment key={index}>{segment.text}</Fragment>;
        const text = mentionText(segment, names);
        if (!segment.resolved) return <Fragment key={index}>{text}</Fragment>;
        return (
          <Text
            key={index}
            testID={`mention-${segment.kind}`}
            className="font-semibold text-[#dee0fc]"
            style={{ backgroundColor: 'rgba(88, 101, 242, 0.3)' }}
          >
            {text}
          </Text>
        );
      })}
    </>
  );
};
