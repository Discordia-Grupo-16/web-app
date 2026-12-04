import { useCallback, useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { getErrorDetail, type BannedWord } from '@discordia/api';
import { bannedWordsService } from '@/shared/api';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';

interface Props {
    serverId: string;
    onClose: () => void;
}

const PAGE_SIZE = 20;

export const BannedWordsModal = ({ serverId, onClose }: Props) => {
    const [words, setWords] = useState<BannedWord[]>([]);
    const [total, setTotal] = useState(0);
    const [offset, setOffset] = useState(0);
    const [newWord, setNewWord] = useState('');
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [confirmation, setConfirmation] = useState<
        | { action: 'ban'; word: string }
        | { action: 'unban'; word: BannedWord }
        | null
    >(null);

    const loadWords = useCallback(async (pageOffset: number) => {
        setLoading(true);
        setError(null);
        try {
            const page = await bannedWordsService.list(serverId, PAGE_SIZE, pageOffset);
            setWords(page.data);
            setTotal(page.meta.total);
            setOffset(page.meta.offset);
        } catch (err) {
            setError(getErrorDetail(err) ?? 'No se pudieron cargar las palabras baneadas');
        } finally {
            setLoading(false);
        }
    }, [serverId]);

    useEffect(() => {
        let cancelled = false;
        bannedWordsService
            .list(serverId, PAGE_SIZE, 0)
            .then(page => {
                if (cancelled) return;
                setWords(page.data);
                setTotal(page.meta.total);
                setOffset(page.meta.offset);
            })
            .catch(err => {
                if (!cancelled) {
                    setError(
                        getErrorDetail(err) ?? 'No se pudieron cargar las palabras baneadas',
                    );
                }
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [serverId]);

    const confirmChange = async () => {
        if (!confirmation) return;
        const action = confirmation;
        setSaving(true);
        setError(null);
        try {
            if (action.action === 'ban') {
                await bannedWordsService.ban(serverId, action.word);
                setNewWord('');
                await loadWords(offset);
            } else {
                await bannedWordsService.unban(serverId, action.word.id);
                await loadWords(Math.max(0, offset - (words.length === 1 ? PAGE_SIZE : 0)));
            }
            setConfirmation(null);
        } catch (err) {
            setError(getErrorDetail(err) ?? 'No se pudo actualizar la lista de palabras baneadas');
            setConfirmation(null);
        } finally {
            setSaving(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4"
            style={{ background: 'rgba(0,0,0,0.7)' }}
        >
            <section
                role="dialog"
                aria-modal="true"
                aria-labelledby="banned-words-title"
                className="relative w-full max-w-lg rounded-2xl p-8 shadow-2xl"
                style={{ background: '#36393f' }}
                onClick={event => event.stopPropagation()}
            >
                <button
                    type="button"
                    onClick={onClose}
                    aria-label="Cerrar"
                    className="absolute right-4 top-4 transition-colors"
                    style={{ color: '#99aab5', cursor: 'pointer' }}
                >
                    <X size={20} />
                </button>

                <h2
                    id="banned-words-title"
                    className="mb-2 text-xl font-black text-white"
                    style={{ fontFamily: 'Nunito, sans-serif' }}
                >
                    Palabras baneadas
                </h2>
                <p className="mb-5 text-sm" style={{ color: '#99aab5' }}>
                    Administrá las palabras que no se permiten en este servidor.
                </p>

                <form
                    className="mb-5 flex gap-2"
                    onSubmit={event => {
                        event.preventDefault();
                        const word = newWord.trim();
                        if (word) setConfirmation({ action: 'ban', word });
                    }}
                >
                    <input
                        value={newWord}
                        onChange={event => setNewWord(event.target.value)}
                        maxLength={20}
                        placeholder="Nueva palabra"
                        aria-label="Nueva palabra baneada"
                        className="min-w-0 flex-1 rounded-lg px-4 py-3 text-sm text-white outline-none"
                        style={{ background: '#23272a', border: '1.5px solid transparent' }}
                        onFocus={event => (event.currentTarget.style.borderColor = '#7289da')}
                        onBlur={event => (event.currentTarget.style.borderColor = 'transparent')}
                    />
                    <button
                        type="submit"
                        disabled={!newWord.trim() || saving}
                        className="rounded-lg px-4 py-3 text-sm font-bold text-white"
                        style={{
                            background: '#7289da',
                            cursor: !newWord.trim() || saving ? 'not-allowed' : 'pointer',
                            opacity: !newWord.trim() || saving ? 0.6 : 1,
                        }}
                    >
                        Banear
                    </button>
                </form>

                {error && (
                    <p role="alert" className="mb-4 text-sm" style={{ color: '#ed4245' }}>
                        {error}
                    </p>
                )}

                <div className="max-h-72 overflow-y-auto rounded-lg" style={{ background: '#2f3136' }}>
                    {loading ? (
                        <p className="p-4 text-sm" style={{ color: '#99aab5' }}>
                            Cargando palabras baneadas...
                        </p>
                    ) : words.length === 0 ? (
                        <p className="p-4 text-sm" style={{ color: '#99aab5' }}>
                            No hay palabras baneadas en este servidor.
                        </p>
                    ) : (
                        <ul>
                            {words.map(word => (
                                <li
                                    key={word.id}
                                    className="flex items-center justify-between gap-3 border-b px-4 py-3 last:border-b-0"
                                    style={{ borderColor: '#202225' }}
                                >
                                    <span className="break-all text-sm text-white">{word.word}</span>
                                    <button
                                        type="button"
                                        onClick={() => setConfirmation({ action: 'unban', word })}
                                        disabled={saving}
                                        className="shrink-0 rounded px-3 py-1 text-sm font-semibold transition-colors hover:bg-[#ed4245]/20"
                                        style={{
                                            color: '#ed4245',
                                            cursor: saving ? 'not-allowed' : 'pointer',
                                            opacity: saving ? 0.6 : 1,
                                        }}
                                    >
                                        Desbanear
                                    </button>
                                </li>
                            ))}
                        </ul>
                    )}
                </div>

                <div className="mt-4 flex items-center justify-between">
                    <span className="text-xs" style={{ color: '#99aab5' }}>
                        {total} palabra{total === 1 ? '' : 's'}
                    </span>
                    <div className="flex gap-2">
                        <button
                            type="button"
                            onClick={() => void loadWords(Math.max(0, offset - PAGE_SIZE))}
                            disabled={loading || offset === 0}
                            className="rounded-lg px-3 py-2 text-sm font-semibold text-white"
                            style={{
                                background: '#4f545c',
                                cursor: loading || offset === 0 ? 'not-allowed' : 'pointer',
                                opacity: loading || offset === 0 ? 0.5 : 1,
                            }}
                        >
                            Anterior
                        </button>
                        <button
                            type="button"
                            onClick={() => void loadWords(offset + PAGE_SIZE)}
                            disabled={loading || offset + words.length >= total}
                            className="rounded-lg px-3 py-2 text-sm font-semibold text-white"
                            style={{
                                background: '#4f545c',
                                cursor: loading || offset + words.length >= total ? 'not-allowed' : 'pointer',
                                opacity: loading || offset + words.length >= total ? 0.5 : 1,
                            }}
                        >
                            Siguiente
                        </button>
                    </div>
                </div>

            </section>

            {confirmation && (
                <ConfirmModal
                    title={confirmation.action === 'ban' ? 'Banear palabra' : 'Desbanear palabra'}
                    message={
                        confirmation.action === 'ban'
                            ? `¿Confirmás banear "${confirmation.word}" en este servidor?`
                            : `¿Confirmás desbanear "${confirmation.word.word}"?`
                    }
                    confirmLabel={confirmation.action === 'ban' ? 'Banear' : 'Desbanear'}
                    danger={confirmation.action === 'unban'}
                    onConfirm={() => void confirmChange()}
                    onCancel={() => {
                        if (!saving) setConfirmation(null);
                    }}
                />
            )}
        </div>
    );
};
