import { useId, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { X } from 'lucide-react';
import { getErrorDetail } from '@discordia/api';
import { serversService } from '@/shared/api';

interface Props {
    serverId: string;
    serverName: string;
    onClose: () => void;
}

export const DeleteServerModal = ({ serverId, serverName, onClose }: Props) => {
    const navigate = useNavigate();
    const inputId = useId();
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const matches = input.trim() === serverName;

    const handleDelete = async () => {
        setLoading(true);
        setError(null);
        try {
            await serversService.deleteServer(serverId);
            onClose();
            navigate('/');
        } catch (err) {
            setError(getErrorDetail(err) ?? 'Error al eliminar el servidor');
            setLoading(false);
        }
    };

    return (
        <div
            className="fixed inset-0 z-50 flex items-center justify-center"
            style={{ background: 'rgba(0,0,0,0.7)' }}
            onClick={onClose}
        >
            <div
                role="dialog"
                aria-label="Eliminar servidor"
                className="relative w-full max-w-sm rounded-2xl p-6 shadow-2xl"
                style={{ background: '#36393f' }}
                onClick={e => e.stopPropagation()}
            >
                <button
                    onClick={onClose}
                    className="absolute top-4 right-4 transition-colors"
                    style={{ color: '#99aab5', cursor: 'pointer' }}
                    aria-label="Cerrar"
                >
                    <X size={18} />
                </button>
                <h2 className="text-lg font-black text-white mb-2">Eliminar servidor</h2>
                <p className="text-sm mb-4" style={{ color: '#99aab5' }}>
                    Esta acción es irreversible. Se borrarán todos los canales, mensajes y configuraciones del servidor.
                </p>
                <label htmlFor={inputId} className="block text-sm mb-2" style={{ color: '#99aab5' }}>
                    Escribí <span className="font-semibold text-white">{serverName}</span> para confirmar.
                </label>
                <input
                    id={inputId}
                    type="text"
                    value={input}
                    onChange={e => setInput(e.target.value)}
                    disabled={loading}
                    autoComplete="off"
                    className="w-full rounded-lg px-3 py-2 text-sm text-white mb-4"
                    style={{ background: '#23272a', border: '1px solid #4f545c', outline: 'none' }}
                />
                {error && <p className="text-sm mb-4" style={{ color: '#ed4245' }}>{error}</p>}
                <div className="flex gap-3 justify-end">
                    <button
                        onClick={onClose}
                        disabled={loading}
                        className="px-4 py-2 rounded-lg text-sm font-semibold transition-colors"
                        style={{ color: '#99aab5', background: '#2c2f33', cursor: 'pointer' }}
                        onMouseEnter={e => (e.currentTarget.style.background = '#3d4045')}
                        onMouseLeave={e => (e.currentTarget.style.background = '#2c2f33')}
                    >
                        Cancelar
                    </button>
                    <button
                        onClick={handleDelete}
                        disabled={loading || !matches}
                        className="px-4 py-2 rounded-lg text-sm font-bold text-white transition-colors"
                        style={{
                            background: '#ed4245',
                            cursor: loading || !matches ? 'not-allowed' : 'pointer',
                            opacity: loading || !matches ? 0.4 : 1,
                        }}
                    >
                        {loading ? 'Eliminando…' : 'Eliminar servidor'}
                    </button>
                </div>
            </div>
        </div>
    );
};
