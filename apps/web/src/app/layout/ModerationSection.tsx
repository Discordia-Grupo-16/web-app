import type { ReactNode } from 'react';
import { REPORT_TEXTS } from '@discordia/core';

interface ModerationSectionProps {
    /** The links the caller may see. The panel only draws the section when there is one. */
    children: ReactNode;
}

/**
 * The "Moderación" section of the server panel.
 *
 * Its links depend on different bits, so the title lives here and not in any of them: whoever
 * may see only one of the links still sees the section.
 */
export const ModerationSection = ({ children }: ModerationSectionProps) => (
    <div className="mb-4">
        <div className="px-2 py-1">
            <span className="text-xs font-semibold uppercase tracking-wider" style={{ color: '#8e9297' }}>
                {REPORT_TEXTS.sectionTitle}
            </span>
        </div>
        {children}
    </div>
);
