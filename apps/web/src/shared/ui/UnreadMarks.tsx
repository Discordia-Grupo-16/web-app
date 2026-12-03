interface UnreadMarksProps {
    mentionCount: number;
    /** What the mark is about, for the screen reader: "el canal general". */
    what: string;
}

// The server stops counting at 100 (SCRUM-47), so from there on the pill says "99+".
const pillText = (mentionCount: number): string => (mentionCount > 99 ? '99+' : String(mentionCount));

// The mark of something unread. A mention stands out from plain activity: a red pill with the count
// instead of the white dot.
export const UnreadMarks = ({ mentionCount, what }: UnreadMarksProps) =>
    mentionCount > 0 ? (
        <span
            role="img"
            aria-label={`${mentionCount} ${mentionCount === 1 ? 'mención sin leer' : 'menciones sin leer'} en ${what}`}
            className="ml-auto shrink-0 rounded-full px-1.5 text-xs font-bold text-white"
            style={{ background: '#ed4245', minWidth: 18, textAlign: 'center' }}
        >
            {pillText(mentionCount)}
        </span>
    ) : (
        <span
            role="img"
            aria-label={`Mensajes sin leer en ${what}`}
            className="ml-auto shrink-0 rounded-full"
            style={{ background: '#fff', width: 8, height: 8 }}
        />
    );
