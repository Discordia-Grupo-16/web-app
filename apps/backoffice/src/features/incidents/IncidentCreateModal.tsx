import { useEffect, useId, useState } from 'react';
import type { CreateIncidentRequest, IncidentService, IncidentType } from '@discordia/api';

const SERVICES: IncidentService[] = ['identity', 'community', 'chat', 'api-gateway'];
const TYPE_LABELS: Record<IncidentType, string> = {
    degraded: 'Rendimiento degradado', maintenance: 'Mantenimiento', outage: 'Interrupción', info: 'Información',
};

interface IncidentCreateModalProps {
    onCreate: (input: CreateIncidentRequest) => void;
    onClose: () => void;
    submitting: boolean;
    error: string | null;
}

export const IncidentCreateModal = ({ onCreate, onClose, submitting, error }: IncidentCreateModalProps) => {
    const [title, setTitle] = useState('');
    const [description, setDescription] = useState('');
    const [type, setType] = useState<IncidentType>('info');
    const [services, setServices] = useState<IncidentService[]>([]);
    const hasEmptyRequiredField = title.trim() === '' || description.trim() === '';
    const titleId = useId();
    const descriptionId = useId();
    const formTitleId = useId();

    useEffect(() => {
        const onKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape' && !submitting) onClose();
        };
        document.addEventListener('keydown', onKeyDown);
        return () => document.removeEventListener('keydown', onKeyDown);
    }, [onClose, submitting]);

    const toggleService = (service: IncidentService) => setServices((current) =>
        current.includes(service) ? current.filter((item) => item !== service) : [...current, service]);

    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto p-4" style={{ background: 'rgba(0,0,0,0.7)' }}
            onMouseDown={(event) => { if (event.target === event.currentTarget && !submitting) onClose(); }}>
            <section role="dialog" aria-modal="true" aria-labelledby={formTitleId}
                className="my-auto w-full max-w-lg rounded-2xl bg-discord-card p-6 shadow-2xl">
                <h2 id={formTitleId} className="text-lg font-black text-white">Crear incidente</h2>
                <form className="mt-5 space-y-4" onSubmit={(event) => {
                    event.preventDefault();
                    onCreate({ title: title.trim(), description: description.trim(), type, affected_services: services });
                }}>
                    <div>
                        <label htmlFor={titleId} className="mb-1 block text-sm font-semibold text-white">Título</label>
                        <input id={titleId} required maxLength={50} value={title} onChange={(event) => setTitle(event.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-blurple" />
                    </div>
                    <div>
                        <label htmlFor={descriptionId} className="mb-1 block text-sm font-semibold text-white">Descripción</label>
                        <textarea id={descriptionId} required maxLength={240} rows={3} value={description} onChange={(event) => setDescription(event.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-black/20 px-3 py-2 text-sm text-white outline-none focus:border-blurple" />
                    </div>
                    <div>
                        <label htmlFor={`${titleId}-type`} className="mb-1 block text-sm font-semibold text-white">Tipo</label>
                        <select id={`${titleId}-type`} value={type} onChange={(event) => setType(event.target.value as IncidentType)}
                            className="rounded-lg border border-white/10 bg-discord-card px-3 py-2 text-sm text-white">
                            {(Object.keys(TYPE_LABELS) as IncidentType[]).map((key) => <option key={key} value={key}>{TYPE_LABELS[key]}</option>)}
                        </select>
                    </div>
                    <fieldset>
                        <legend className="mb-2 text-sm font-semibold text-white">Servicios afectados (opcional)</legend>
                        <div className="flex flex-wrap gap-x-5 gap-y-2">
                            {SERVICES.map((service) => <label key={service} className="flex items-center gap-2 text-sm text-discord-muted">
                                <input type="checkbox" checked={services.includes(service)} onChange={() => toggleService(service)} />{service}
                            </label>)}
                        </div>
                    </fieldset>
                    {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={onClose} disabled={submitting} className="rounded-lg bg-white/10 px-3 py-2 text-sm font-semibold text-white hover:bg-white/20">Cancelar</button>
                        <button type="submit" disabled={submitting || hasEmptyRequiredField} className="rounded-lg bg-blurple px-3 py-2 text-sm font-semibold text-white hover:bg-blurple-dark disabled:cursor-not-allowed disabled:opacity-40">
                            {submitting ? 'Publicando…' : 'Crear incidente'}
                        </button>
                    </div>
                </form>
            </section>
        </div>
    );
};
