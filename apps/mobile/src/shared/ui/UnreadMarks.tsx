import { Text, View } from 'react-native';

interface UnreadMarksProps {
  mentionCount: number;
  /**
   * Whether the level of the channel highlights what is unread (SCRUM-78). With mentions it is the
   * pill; without them (level `all`) a red dot instead of the white one.
   */
  highlight: boolean;
  /** What the mark is about, for the screen reader: "el canal general". */
  what: string;
}

// The server stops counting at 100 (SCRUM-47), so from there on the pill says "99+".
const pillText = (mentionCount: number): string => (mentionCount > 99 ? '99+' : String(mentionCount));

// The mark of something unread. A mention stands out from plain activity: a red pill with the count
// instead of the white dot. A muted channel never gets a count, only the white dot (CA1 of SCRUM-77).
export function UnreadMarks({ mentionCount, highlight, what }: UnreadMarksProps) {
  if (mentionCount > 0) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={`${mentionCount} ${mentionCount === 1 ? 'mención sin leer' : 'menciones sin leer'} en ${what}`}
        className="ml-2 rounded-full bg-[#ed4245] px-1.5 items-center justify-center"
        style={{ minWidth: 18 }}
      >
        <Text className="text-white text-xs font-bold">{pillText(mentionCount)}</Text>
      </View>
    );
  }
  if (highlight) {
    return (
      <View
        accessibilityRole="image"
        accessibilityLabel={`Mensajes nuevos en ${what}`}
        testID="highlight-dot"
        className="ml-2 rounded-full bg-[#ed4245]"
        style={{ width: 8, height: 8 }}
      />
    );
  }
  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={`Mensajes sin leer en ${what}`}
      testID="unread-dot"
      className="ml-2 rounded-full bg-white"
      style={{ width: 8, height: 8 }}
    />
  );
}
