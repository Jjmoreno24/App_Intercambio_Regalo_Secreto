import { useState } from 'react';
import { Check, MapPin, Plus, Trash2, X } from 'lucide-react';
import {
  ORNAMENT_PALETTE,
  type OrnamentColorHex,
  type OrnamentFinish,
  type OrnamentShape,
  type OrnamentType,
  type TreeOrnament,
} from '../shared/types';
import OrnamentPreview3D from './OrnamentPreview3D';

export interface OrnamentDraft {
  ornamentId?: string;
  type: OrnamentType;
  color: OrnamentColorHex;
  finish: OrnamentFinish;
  ribbonColor: OrnamentColorHex;
  shape: OrnamentShape;
  fromName: string;
  note: string;
  currentSlotId?: string;
}

interface DecorateTreePanelProps {
  existingOrnament: TreeOrnament | null;
  myOrnaments: TreeOrnament[];
  maxOrnaments: number;
  defaultFromName: string;
  reduceMotion: boolean;
  isSaving: boolean;
  onSelectExistingOrnament: (ornament: TreeOrnament) => void;
  onStartNewOrnament: () => void;
  onStartPlacement: (draft: OrnamentDraft) => void;
  onQuickSaveExisting?: (draft: OrnamentDraft & { slotId: string }) => void;
  onDelete?: (ornamentId: string) => void;
  onClose: () => void;
}

const ORNAMENT_SHORT_LABELS: Record<OrnamentType, string> = {
  bauble: 'Bola',
  snow_globe: 'Nieve',
  shape: 'Forma',
};

export default function DecorateTreePanel({
  existingOrnament,
  myOrnaments,
  maxOrnaments,
  defaultFromName,
  reduceMotion,
  isSaving,
  onSelectExistingOrnament,
  onStartNewOrnament,
  onStartPlacement,
  onQuickSaveExisting,
  onDelete,
  onClose,
}: DecorateTreePanelProps) {
  const [type, setType] = useState<OrnamentType>(existingOrnament?.type || 'bauble');
  const [color, setColor] = useState<OrnamentColorHex>(existingOrnament?.color || '#A61C24');
  const [finish, setFinish] = useState<OrnamentFinish>(existingOrnament?.finish || 'shiny');
  const [ribbonColor, setRibbonColor] = useState<OrnamentColorHex>(existingOrnament?.ribbonColor || '#D4A94F');
  const [shape, setShape] = useState<OrnamentShape>(existingOrnament?.shape || 'star');
  const [fromName, setFromName] = useState<string>(existingOrnament ? existingOrnament.fromName : defaultFromName);
  const [note, setNote] = useState<string>(existingOrnament?.note || '');

  const reachedMaxForNew = !existingOrnament && myOrnaments.length >= maxOrnaments;

  const buildDraft = (): OrnamentDraft => ({
    ornamentId: existingOrnament?.id,
    type,
    color,
    finish,
    ribbonColor,
    shape,
    fromName: fromName.trim(),
    note: note.trim(),
    currentSlotId: existingOrnament?.slotId,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="decorate-tree-title"
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#060B18]/72 p-0 sm:items-center sm:p-4"
    >
      <div className="glass-panel glass-noise animate-wish-reveal flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-[#D4A94F]/25 px-5 py-3.5">
          <div>
            <h2 id="decorate-tree-title" className="font-display text-xl font-semibold text-[#F6D98A]">
              {existingOrnament ? 'Editar adorno' : 'Decorar árbol'}
            </h2>
            <p className="text-xs text-[#F8F5EE]/70">
              {existingOrnament
                ? `Editando uno de tus adornos (${myOrnaments.length}/${maxOrnaments}).`
                : `Diseña hasta ${maxOrnaments} adornos navideños (${myOrnaments.length}/${maxOrnaments} colgados).`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel de decoración"
            className="flex h-8 w-8 items-center justify-center rounded-full border border-[#F8F5EE]/15 text-[#F8F5EE]/75 hover:border-[#D4A94F]/50 hover:text-[#F8F5EE]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {/* Selector rápido de tus adornos ya colgados */}
          {myOrnaments.length > 0 && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#F8F5EE]/80">
                Tus adornos ({myOrnaments.length}/{maxOrnaments})
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                {myOrnaments.map((orn, idx) => {
                  const active = existingOrnament?.id === orn.id;
                  return (
                    <button
                      key={orn.id}
                      type="button"
                      onClick={() => onSelectExistingOrnament(orn)}
                      aria-label={`Editar adorno ${idx + 1}: ${ORNAMENT_SHORT_LABELS[orn.type]}`}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? 'border-[#D4A94F] bg-[#D4A94F]/25 text-[#F6D98A]'
                          : 'border-[#F8F5EE]/15 bg-[#060B18]/55 text-[#F8F5EE]/80 hover:border-[#D4A94F]/50'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-[#F8F5EE]/60"
                        style={{ backgroundColor: orn.color }}
                        aria-hidden="true"
                      />
                      <span>#{idx + 1} {ORNAMENT_SHORT_LABELS[orn.type]}</span>
                    </button>
                  );
                })}
                {existingOrnament && myOrnaments.length < maxOrnaments && (
                  <button
                    type="button"
                    onClick={onStartNewOrnament}
                    className="inline-flex items-center gap-1 rounded-xl border border-dashed border-[#D4A94F]/55 px-2.5 py-1 text-xs font-medium text-[#F6D98A] hover:bg-[#D4A94F]/15"
                  >
                    <Plus className="h-3 w-3" aria-hidden="true" />
                    <span>Nuevo</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {/* Vista previa 3D giratoria */}
          <OrnamentPreview3D
            type={type}
            color={color}
            finish={finish}
            ribbonColor={ribbonColor}
            shape={shape}
            reduceMotion={reduceMotion}
          />

          {/* Tipo de adorno */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#F8F5EE]/85">Tipo de adorno</span>
            <div className="grid grid-cols-3 gap-1.5 rounded-xl border border-[#F8F5EE]/12 bg-[#060B18]/65 p-1">
              {[
                { id: 'bauble' as const, label: 'Bola' },
                { id: 'snow_globe' as const, label: 'Bola de nieve' },
                { id: 'shape' as const, label: 'Forma' },
              ].map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setType(opt.id)}
                  className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                    type === opt.id
                      ? 'bg-[#D4A94F] text-[#091124]'
                      : 'text-[#F8F5EE]/75 hover:text-[#F8F5EE]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {/* Paleta única de 5 colores */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-[#F8F5EE]/85">
              {type === 'snow_globe' ? 'Color de la base' : 'Color del adorno'}
            </span>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F8F5EE]/12 bg-[#060B18]/55 px-3 py-2">
              {ORNAMENT_PALETTE.map((swatch) => {
                const selected = color === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    aria-label={swatch.label}
                    aria-pressed={selected}
                    title={swatch.label}
                    onClick={() => setColor(swatch.hex)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 transition-transform ${
                      selected ? 'scale-110 border-[#F6D98A]' : 'border-[#F8F5EE]/25 hover:scale-105'
                    }`}
                    style={{ backgroundColor: swatch.hex }}
                  >
                    {selected && (
                      <Check
                        className={`h-4 w-4 ${swatch.hex === '#EFE6D2' || swatch.hex === '#D4A94F' ? 'text-[#091124]' : 'text-[#F8F5EE]'}`}
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Opciones específicas por tipo */}
          {type === 'bauble' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#F8F5EE]/85">Acabado</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'shiny' as const, label: 'Brillante' },
                  { id: 'matte' as const, label: 'Mate' },
                  { id: 'glitter' as const, label: 'Purpurina' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setFinish(opt.id)}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                      finish === opt.id
                        ? 'border-[#D4A94F] bg-[#D4A94F]/20 text-[#F6D98A]'
                        : 'border-[#F8F5EE]/15 bg-[#060B18]/45 text-[#F8F5EE]/75 hover:border-[#F8F5EE]/35'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {type === 'snow_globe' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#F8F5EE]/85">Color del lazo superior</span>
              <div className="flex items-center justify-between gap-2 rounded-xl border border-[#F8F5EE]/12 bg-[#060B18]/55 px-3 py-2">
                {ORNAMENT_PALETTE.map((swatch) => {
                  const selected = ribbonColor === swatch.hex;
                  return (
                    <button
                      key={`rib-${swatch.hex}`}
                      type="button"
                      aria-label={`Lazo ${swatch.label}`}
                      aria-pressed={selected}
                      title={`Lazo ${swatch.label}`}
                      onClick={() => setRibbonColor(swatch.hex)}
                      className={`flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform ${
                        selected ? 'scale-110 border-[#F6D98A]' : 'border-[#F8F5EE]/25 hover:scale-105'
                      }`}
                      style={{ backgroundColor: swatch.hex }}
                    >
                      {selected && (
                        <Check
                          className={`h-3.5 w-3.5 ${swatch.hex === '#EFE6D2' || swatch.hex === '#D4A94F' ? 'text-[#091124]' : 'text-[#F8F5EE]'}`}
                          aria-hidden="true"
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {type === 'shape' && (
            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-[#F8F5EE]/85">Forma</span>
              <div className="grid grid-cols-3 gap-1.5">
                {[
                  { id: 'star' as const, label: 'Estrella' },
                  { id: 'candy_cane' as const, label: 'Bastón' },
                  { id: 'heart' as const, label: 'Corazón' },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setShape(opt.id)}
                    className={`rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors ${
                      shape === opt.id
                        ? 'border-[#D4A94F] bg-[#D4A94F]/20 text-[#F6D98A]'
                        : 'border-[#F8F5EE]/15 bg-[#060B18]/45 text-[#F8F5EE]/75 hover:border-[#F8F5EE]/35'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Campos opcionales: De parte de y Nota */}
          <div className="grid grid-cols-1 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F8F5EE]/85">De parte de (opcional)</span>
              <input
                type="text"
                maxLength={40}
                value={fromName}
                onChange={(e) => setFromName(e.target.value)}
                placeholder="Tu nombre o apodo"
                className="w-full rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/80 px-3 py-2 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/35 focus:border-[#D4A94F] focus:outline-none"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#F8F5EE]/85">Nota al tocar el adorno (opcional)</span>
              <textarea
                rows={2}
                maxLength={180}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Ej. ¡Felices fiestas a todos en la sala!"
                className="w-full resize-none rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/80 px-3 py-2 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/35 focus:border-[#D4A94F] focus:outline-none"
              />
            </label>
          </div>
        </div>

        <div className="flex flex-col gap-2 border-t border-[#D4A94F]/20 bg-[#060B18]/65 px-5 py-3.5">
          {reachedMaxForNew ? (
            <p className="rounded-xl border border-[#D4A94F]/30 bg-[#060B18]/75 px-3 py-2 text-center text-xs text-[#F6D98A]">
              Ya colgaste {maxOrnaments} de {maxOrnaments} adornos. Selecciona uno arriba para editarlo o retirarlo.
            </p>
          ) : (
            <button
              type="button"
              disabled={isSaving}
              onClick={() => onStartPlacement(buildDraft())}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#D4A94F] px-4 py-2.5 text-sm font-semibold text-[#091124] shadow-lg transition-colors hover:bg-[#F6D98A] disabled:opacity-50"
            >
              <MapPin className="h-4 w-4" aria-hidden="true" />
              <span>{existingOrnament ? 'Mover a otra rama' : 'Elegir dónde colgarlo'}</span>
            </button>
          )}

          {existingOrnament && (
            <div className="flex items-center justify-between gap-2">
              {onQuickSaveExisting && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onQuickSaveExisting({ ...buildDraft(), slotId: existingOrnament.slotId })}
                  className="flex-1 rounded-xl border border-[#D4A94F]/40 px-3 py-2 text-xs font-medium text-[#F6D98A] hover:bg-[#D4A94F]/15 disabled:opacity-50"
                >
                  {isSaving ? 'Guardando…' : 'Guardar en la misma rama'}
                </button>
              )}
              {onDelete && (
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => onDelete(existingOrnament.id)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[#A61C24]/50 px-3 py-2 text-xs font-medium text-[#F8F5EE]/85 hover:bg-[#A61C24]/25 disabled:opacity-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Retirar</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
