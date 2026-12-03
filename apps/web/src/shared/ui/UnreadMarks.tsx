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

const dot = (label: string, background: string) => (
    <span role="img" aria-label={label} className="ml-auto shrink-0 rounded-full" style={{ background, width: 8, height: 8 }} />
);

// The mark of something unread. A mention stands out from plain activity: a red pill with the count
// instead of the white dot. A muted channel never gets a count, only the white dot (CA1 of SCRUM-77).
export const UnreadMarks = ({ mentionCount, highlight, what }: UnreadMarksProps) =>
    mentionCount > 0 ? (
        <span
            role="img"
            aria-label={`${mentionCount} ${mentionCount === 1 ? 'mención sin leer' : 'menciones sin leer'} en ${what}`}
            className="ml-auto shrink-0 rounded-full px-1.5 text-xs font-bold text-white"
            style={{ background: '#ed4245', minWidth: 18, textAlign: 'center' }}
        >
            {pillText(mentionCount)}
        </span>
    ) : highlight ? (
        dot(`Mensajes nuevos en ${what}`, '#ed4245')
    ) : (
        dot(`Mensajes sin leer en ${what}`, '#fff')
    );
