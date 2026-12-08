import { Download, RefreshCw, Sparkles, X } from 'lucide-react';
import type { PublicRoom } from '../shared/types';
import { GrowingTreeLoader } from './FestiveStatusArt';

interface KeepsakeMockupModalProps {
  room: PublicRoom;
  mockupUrl: string | null;
  generating: boolean;
  onRegenerate: () => void;
  onClose: () => void;
}

export default function KeepsakeMockupModal({
  room,
  mockupUrl,
  generating,
  onRegenerate,
  onClose,
}: KeepsakeMockupModalProps) {
  const downloadFilename = `recuerdo-${room.code.toLowerCase()}.png`;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="keepsake-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#060B18]/85 p-3 sm:p-6 backdrop-blur-sm"
    >
      <div className="glass-panel glass-noise animate-wish-reveal relative flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-3xl p-4 sm:p-6 text-[#F8F5EE] shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <p className="inline-flex items-center gap-1.5 text-xs font-medium tracking-wider text-[#F6D98A]">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Recuerdo navideño · {room.name}</span>
            </p>
            <h2 id="keepsake-modal-title" className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F5EE]">
              Así quedó nuestro árbol y regalos
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar recuerdo navideño"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#F8F5EE]/20 text-[#F8F5EE]/80 hover:border-[#E5B84B]/60 hover:text-[#F8F5EE]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="relative flex min-h-[260px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-[#E5B84B]/30 bg-[#060B18]/70 p-2">
          {generating || !mockupUrl ? (
            <div className="py-10">
              <GrowingTreeLoader label="Preparando tu postal navideña…" />
            </div>
          ) : (
            <img
              src={mockupUrl}
              alt={`Postal de recuerdo del intercambio ${room.name} con el árbol decorado y los regalos`}
              className="max-h-[60vh] w-auto rounded-xl object-contain shadow-xl"
            />
          )}
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-[#F8F5EE]/70">
            Esta postal conserva cómo quedó decorado el árbol y los regalos sin revelar el amigo secreto de nadie.
          </p>

          <div className="flex flex-wrap items-center gap-2.5 ml-auto">
            <button
              type="button"
              disabled={generating}
              onClick={onRegenerate}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[#F8F5EE]/20 px-3.5 py-2.5 text-xs font-medium text-[#F8F5EE]/85 hover:border-[#E5B84B]/50 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Actualizar captura</span>
            </button>

            {mockupUrl ? (
              <a
                href={mockupUrl}
                download={downloadFilename}
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5B84B] px-4 py-2.5 text-sm font-semibold text-[#091124] shadow-lg transition-transform hover:bg-[#F6D98A] active:scale-[0.98]"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Guardar recuerdo (PNG)</span>
              </a>
            ) : (
              <button
                type="button"
                disabled
                className="inline-flex items-center gap-2 rounded-xl bg-[#E5B84B]/50 px-4 py-2.5 text-sm font-semibold text-[#091124]"
              >
                <Download className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>Guardar recuerdo (PNG)</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
