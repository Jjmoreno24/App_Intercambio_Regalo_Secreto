import { Edit3, Sparkles, Trash2, X } from 'lucide-react';
import { TREE_ORNAMENT_SLOTS } from '../shared/logic';
import { ORNAMENT_PALETTE, type PublicParticipant, type TreeOrnament } from '../shared/types';

interface OrnamentDetailPopoverProps {
  ornament: TreeOrnament;
  participants: PublicParticipant[];
  currentUserId: string;
  isAdmin: boolean;
  isDeleting: boolean;
  readOnly?: boolean;
  onEdit: (ornament: TreeOrnament) => void;
  onDelete: (ornamentId: string) => void;
  onClose: () => void;
}

const TYPE_LABELS: Record<TreeOrnament['type'], string> = {
  bauble: 'Bola pintada',
  snow_globe: 'Bola de nieve',
  shape: 'Adorno navideño',
};

const FINISH_LABELS: Record<TreeOrnament['finish'], string> = {
  shiny: 'Brillante',
  matte: 'Mate',
  glitter: 'Purpurina',
};

const SHAPE_LABELS: Record<TreeOrnament['shape'], string> = {
  star: 'Estrella',
  candy_cane: 'Bastón de caramelo',
  heart: 'Corazón',
};

export default function OrnamentDetailPopover({
  ornament,
  participants,
  currentUserId,
  isAdmin,
  isDeleting,
  readOnly = false,
  onEdit,
  onDelete,
  onClose,
}: OrnamentDetailPopoverProps) {
  const author = participants.find((p) => p.id === ornament.participantId);
  const canModify = !readOnly && (ornament.participantId === currentUserId || isAdmin);
  const colorName = ORNAMENT_PALETTE.find((c) => c.hex === ornament.color)?.label || '';
  const slotLabel = TREE_ORNAMENT_SLOTS.find((s) => s.id === ornament.slotId)?.label || 'Rama del árbol';

  const subtitle =
    ornament.type === 'bauble'
      ? `${TYPE_LABELS.bauble} · ${colorName} (${FINISH_LABELS[ornament.finish]})`
      : ornament.type === 'snow_globe'
        ? `${TYPE_LABELS.snow_globe} · Base ${colorName}`
        : `${SHAPE_LABELS[ornament.shape]} · ${colorName}`;

  const displayAuthor = ornament.fromName || author?.name || 'Invitado';

  return (
    <div
      role="dialog"
      aria-label="Detalle del adorno"
      className="pointer-events-auto fixed bottom-4 left-1/2 z-40 w-[calc(100%-2rem)] max-w-sm -translate-x-1/2 sm:bottom-6"
    >
      <div className="glass-panel glass-noise animate-wish-reveal rounded-2xl p-4 shadow-2xl space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <span
              className="h-4 w-4 shrink-0 rounded-full border border-[#F6D98A]/80"
              style={{ backgroundColor: ornament.color }}
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate font-display text-base font-semibold text-[#F6D98A]">
                De parte de: {displayAuthor}
              </p>
              <p className="truncate text-[11px] text-[#F8F5EE]/70">{subtitle}</p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle del adorno"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#F8F5EE]/15 text-[#F8F5EE]/75 hover:border-[#D4A94F]/50 hover:text-[#F8F5EE]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        {ornament.note ? (
          <div className="rounded-xl border border-[#D4A94F]/25 bg-[#060B18]/65 px-3 py-2.5 text-sm text-[#F8F5EE]">
            “{ornament.note}”
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-xs text-[#F8F5EE]/60">
            <Sparkles className="h-3.5 w-3.5 text-[#D4A94F]" aria-hidden="true" />
            <span>Colgado en {slotLabel}</span>
          </div>
        )}

        {canModify && (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => onEdit(ornament)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#D4A94F]/50 bg-[#D4A94F]/15 px-3 py-2 text-xs font-medium text-[#F6D98A] hover:bg-[#D4A94F]/25 disabled:opacity-50"
            >
              <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar</span>
            </button>
            <button
              type="button"
              disabled={isDeleting}
              onClick={() => onDelete(ornament.id)}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border border-[#A61C24]/55 bg-[#A61C24]/20 px-3 py-2 text-xs font-medium text-[#F8F5EE] hover:bg-[#A61C24]/35 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{isDeleting ? 'Retirando…' : 'Eliminar'}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
