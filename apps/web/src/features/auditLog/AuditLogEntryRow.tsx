import { Ban, DoorOpen, Mic, MicOff, ShieldX, Undo2, type LucideIcon } from 'lucide-react';
import { UNAVAILABLE_USER_NAME, type AuditEntryView, type AuditPerson } from '@discordia/core';
import type { AuditAction } from '@discordia/api';

const ICONS: Record<AuditAction, { Icon: LucideIcon; color: string; background: string }> = {
    kick: { Icon: DoorOpen, color: '#ed4245', background: 'rgba(237, 66, 69, 0.15)' },
    ban: { Icon: Ban, color: '#ed4245', background: 'rgba(237, 66, 69, 0.15)' },
    unban: { Icon: Undo2, color: '#3ba55c', background: 'rgba(59, 165, 92, 0.15)' },
    mute: { Icon: MicOff, color: '#faa61a', background: 'rgba(250, 166, 26, 0.15)' },
    unmute: { Icon: Mic, color: '#3ba55c', background: 'rgba(59, 165, 92, 0.15)' },
    role_delete: { Icon: ShieldX, color: '#b9bbbe', background: '#40444b' },
};

// A small photo next to each name: the photo, the initial, or a generic one for someone not available.
const SmallAvatar = ({ person }: { person: AuditPerson }) => {
    const photo = person.status === 'ready' ? person.avatarUrl : null;
    const initial = person.status === 'ready' ? (person.name.trim()[0] ?? '?').toUpperCase() : '';
    return (
        <span
            aria-hidden="true"
            data-testid="audit-avatar"
            className="inline-flex w-4 h-4 rounded-full shrink-0 items-center justify-center text-[10px] font-bold text-white overflow-hidden align-[-3px] mr-1"
            style={{ background: photo ? 'transparent' : person.status === 'ready' ? '#7289da' : '#4f545c' }}
        >
            {photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : initial}
        </span>
    );
};

const PersonName = ({ person }: { person: AuditPerson }) => {
    if (person.status === 'loading') {
        return (
            <span
                aria-label="Cargando"
                className="inline-block w-16 h-3 rounded align-middle"
                style={{ background: '#40444b' }}
            />
        );
    }
    return (
        <span className="font-semibold text-white">
            <SmallAvatar person={person} />
            {person.status === 'ready' ? person.name : UNAVAILABLE_USER_NAME}
        </span>
    );
};

/**
 * One entry of the audit log: the action's icon, the phrase with a small photo next to each name,
 * the detail under it and when it happened. A deleted role is only its name, with no photo or color.
 */
export const AuditLogEntryRow = ({ entry }: { entry: AuditEntryView }) => {
    const { Icon, color, background } = ICONS[entry.icon];
    return (
        <li className="flex items-start gap-3 px-6 py-3" style={{ borderTop: '1px solid #2f3136' }}>
            <span
                aria-hidden="true"
                className="w-8 h-8 rounded-full shrink-0 flex items-center justify-center"
                style={{ background, color }}
            >
                <Icon size={16} />
            </span>
            <div className="flex-1 min-w-0">
                <p className="text-sm leading-6" style={{ color: '#dcddde' }}>
                    {entry.phrase.map((part, index) => {
                        const gap = index > 0 ? ' ' : '';
                        if (part.kind === 'person') {
                            return (
                                <span key={index}>
                                    {gap}
                                    <PersonName person={part.person} />
                                </span>
                            );
                        }
                        if (part.kind === 'role') {
                            return (
                                <span key={index} className="font-semibold text-white">
                                    {gap}
                                    {part.name}
                                </span>
                            );
                        }
                        return (
                            <span key={index}>
                                {gap}
                                {part.text}
                            </span>
                        );
                    })}
                </p>
                {entry.detail && (
                    <p className="text-xs break-words" style={{ color: '#8e9297' }}>
                        {entry.detail}
                    </p>
                )}
            </div>
            <time className="text-xs shrink-0 pt-1" style={{ color: '#72767d' }}>
                {entry.when}
            </time>
        </li>
    );
};
