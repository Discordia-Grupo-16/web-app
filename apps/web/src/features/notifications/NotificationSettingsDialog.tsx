import { useState } from 'react';
import { X } from 'lucide-react';
import type { NotificationLevel } from '@discordia/api';
import {
    DEFAULT_NOTIFICATION_LEVEL,
    NOTIFICATION_LEVEL_LABELS,
    notificationSettingErrorText,
    type ScopeNotificationSetting,
} from '@discordia/core';

const LEVELS: NotificationLevel[] = ['all', 'mentions', 'none'];
const INHERIT = 'inherit';

interface NotificationSettingsDialogProps {
    title: string;
    setting: ScopeNotificationSetting;
    /** Only for a channel: the option that sends `level: null`, with what it means right now. */
    inheritLabel?: string;
    /** A line under the switch, for a channel whose server is muted. */
    note?: string;
    onClose: () => void;
}

const statusOf = (err: unknown) => (err as { response?: { status?: number } } | null)?.response?.status;

/**
 * The level and the silence of a server or a channel (SCRUM-77, SCRUM-78). Every change is sent at
 * once and the dialog shows what the server answered: there is no "Guardar" and no optimistic state.
 * Muting does not touch the level, so unmuting brings back the one chosen (CA3 of SCRUM-77).
 */
export const NotificationSettingsDialog = ({ title, setting, inheritLabel, note, onClose }: NotificationSettingsDialogProps) => {
    const [error, setError] = useState<string | null>(null);
    const { level, muted, pending, custom } = setting;

    const run = async (request: () => Promise<void>) => {
        setError(null);
        try {
            await request();
        } catch (err) {
            const text = notificationSettingErrorText(err);
            // The channel was deleted or the user lost access to it: there is nothing left to set.
            if (statusOf(err) === 403 || statusOf(err) === 404) {
                window.alert(text);
                onClose();
                return;
            }
            setError(text);
        }
    };

    // A server with nothing chosen is on the default; a channel with nothing chosen inherits.
    const selected = level ?? (inheritLabel ? INHERIT : DEFAULT_NOTIFICATION_LEVEL);
    const options = [
        ...(inheritLabel ? [{ value: INHERIT, label: inheritLabel }] : []),
        ...LEVELS.map(value => ({ value, label: NOTIFICATION_LEVEL_LABELS[value] })),
    ];

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.7)' }}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label={title}
                className="relative w-full max-w-sm rounded-2xl p-6 shadow-2xl"
                style={{ background: '#36393f' }}
                onClick={e => e.stopPropagation()}
            >
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 transition-colors"
                    style={{ color: '#99aab5' }}
                    aria-label="Cerrar"
                >
                    <X size={18} />
                </button>
                <h2 className="text-lg font-black text-white mb-4 pr-6">{title}</h2>

                <fieldset disabled={pending} className="mb-4">
                    <legend className="text-xs font-semibold uppercase tracking-wider mb-2" style={{ color: '#8e9297' }}>
                        Notificar
                    </legend>
                    {options.map(option => (
                        <label key={option.value} className="flex items-center gap-2 py-1 text-sm cursor-pointer" style={{ color: '#dcddde' }}>
                            <input
                                type="radio"
                                name="notification-level"
                                value={option.value}
                                checked={selected === option.value}
                                onChange={() => {
                                    const next = option.value === INHERIT ? null : (option.value as NotificationLevel);
                                    void run(() => setting.set({ level: next, muted }));
                                }}
                            />
                            {option.label}
                        </label>
                    ))}
                </fieldset>

                <label className="flex items-center justify-between gap-2 text-sm cursor-pointer" style={{ color: '#dcddde' }}>
                    Silenciar
                    <input
                        type="checkbox"
                        role="switch"
                        checked={muted}
                        disabled={pending}
                        onChange={() => void run(() => setting.set({ level, muted: !muted }))}
                    />
                </label>
                {note && <p className="text-xs mt-2" style={{ color: '#faa61a' }}>{note}</p>}

                {error && <p role="alert" className="text-xs mt-3" style={{ color: '#ed4245' }}>{error}</p>}

                <div className="flex justify-end mt-6">
                    <button
                        onClick={() => void run(setting.reset)}
                        disabled={pending || !custom}
                        className="px-4 py-2 rounded-lg text-sm font-bold text-white disabled:opacity-40 disabled:cursor-not-allowed"
                        style={{ background: '#4f545c' }}
                    >
                        Restablecer
                    </button>
                </div>
            </div>
        </div>
    );
};
