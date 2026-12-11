import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, Link2, ListPlus, Plus, Send, Trash2, X } from 'lucide-react';
import { getSafeImageSrc, validateWishLetter } from '../shared/logic';
import type { WishItem, WishLetter, WishMode } from '../shared/types';
import { christmasAudio } from '../audio/christmasAudio';
import { SurpriseRibbonIcon, WiltedSnowflakeError } from './FestiveStatusArt';

interface WishLetterModalProps {
  initialLetter: WishLetter;
  isSaving: boolean;
  onSave: (payload: WishLetter) => Promise<void>;
  onClose: () => void;
}

function createEmptyWish(index: number): WishItem {
  return {
    id: `wish-${Date.now()}-${index}`,
    title: '',
    link: '',
    imageUrl: '',
    note: '',
  };
}

async function compressImageFileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('No pudimos leer el archivo de imagen.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('El archivo no es una imagen válida.'));
      img.onload = () => {
        const maxDim = 480;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('No se pudo procesar la imagen.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export default function WishLetterModal({ initialLetter, isSaving, onSave, onClose }: WishLetterModalProps) {
  const [wishMode, setWishMode] = useState<WishMode>(initialLetter.wishMode || 'list');
  const [wishes, setWishes] = useState<WishItem[]>(() =>
    initialLetter.wishes.length > 0 ? initialLetter.wishes : [createEmptyWish(1)]
  );
  const [surpriseNote, setSurpriseNote] = useState(initialLetter.surpriseNote || '');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [generalError, setGeneralError] = useState('');
  const [shakeKey, setShakeKey] = useState(0);
  const [brokenPreviews, setBrokenPreviews] = useState<Record<string, boolean>>({});

  const addWishOption = () => {
    if (wishes.length >= 3) return;
    setWishes((prev) => [...prev, createEmptyWish(prev.length + 1)]);
  };

  const removeWishOption = (index: number) => {
    if (wishes.length <= 1) return;
    setWishes((prev) => prev.filter((_, i) => i !== index));
    setFieldErrors({});
  };

  const updateWish = (index: number, patch: Partial<WishItem>) => {
    setWishes((prev) => prev.map((w, i) => (i === index ? { ...w, ...patch } : w)));
    if (patch.imageUrl !== undefined) {
      setBrokenPreviews((prev) => ({ ...prev, [wishes[index]?.id || index]: false }));
    }
  };

  const handleImageUpload = async (index: number, e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageFileToDataUrl(file);
      updateWish(index, { imageUrl: dataUrl });
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[`wish_${index}_imageUrl`];
        return next;
      });
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'No pudimos cargar esa imagen.');
      setShakeKey((k) => k + 1);
      christmasAudio.playValidationBump();
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setGeneralError('');
    setFieldErrors({});

    const check = validateWishLetter(wishMode, wishes, surpriseNote);
    if (!check.valid || !check.sanitized) {
      setFieldErrors(check.errors);
      setGeneralError(check.errors.general || 'Revisa los campos resaltados antes de enviar tu carta.');
      setShakeKey((k) => k + 1);
      christmasAudio.playValidationBump();
      return;
    }

    try {
      await onSave(check.sanitized);
    } catch (err) {
      setGeneralError(err instanceof Error ? err.message : 'No pudimos guardar tu carta.');
      setShakeKey((k) => k + 1);
      christmasAudio.playValidationBump();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="wish-letter-title"
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#060B18]/70 p-0 sm:items-center sm:p-4"
    >
      <div className="glass-panel glass-noise max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 text-[#F8F5EE]">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-wider text-[#F6D98A]">Totalmente confidencial</p>
            <h2 id="wish-letter-title" className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F5EE]">
              Tu carta de deseos
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-[#F8F5EE]/75">
              Solo la persona que te regale podrá ver lo que elijas aquí.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar carta de deseos"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/60 text-[#F8F5EE]/80 transition-colors hover:border-[#E5B84B]/50 hover:text-[#F8F5EE]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Dos opciones igual de visibles */}
        <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Tipo de carta">
          <button
            type="button"
            role="radio"
            aria-checked={wishMode === 'list'}
            onClick={() => {
              setWishMode('list');
              setGeneralError('');
              setFieldErrors({});
            }}
            className={`flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200 ${
              wishMode === 'list'
                ? 'border-[#E5B84B] bg-[#E5B84B]/16 shadow-[0_0_24px_rgba(229,184,75,0.18)]'
                : 'border-[#F8F5EE]/15 bg-[#060B18]/55 hover:border-[#E5B84B]/45'
            }`}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#C92A37]/25 text-[#F6D98A]">
              <ListPlus className="h-6 w-6" aria-hidden="true" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F8F5EE]">Escribir ideas de regalo</p>
              <p className="mt-0.5 text-xs text-[#F8F5EE]/70">De 1 a 3 opciones con enlace o foto</p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={wishMode === 'surprise'}
            onClick={() => {
              setWishMode('surprise');
              setGeneralError('');
              setFieldErrors({});
            }}
            className={`surprise-glow flex items-center gap-3.5 rounded-2xl border p-4 text-left transition-all duration-200 ${
              wishMode === 'surprise'
                ? 'border-[#E5B84B] bg-[#E5B84B]/18'
                : 'border-[#E5B84B]/30 bg-[#060B18]/55 hover:border-[#E5B84B]/60'
            }`}
          >
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-[#E5B84B]/15">
              <SurpriseRibbonIcon className="h-10 w-10" />
            </div>
            <div>
              <p className="text-sm font-semibold text-[#F6D98A]">Prefiero sorpresa</p>
              <p className="mt-0.5 text-xs text-[#F8F5EE]/70">Deja que tu amigo secreto te sorprenda</p>
            </div>
          </button>
        </div>

        {generalError && (
          <div key={shakeKey} className="mb-4 animate-shake">
            <WiltedSnowflakeError message={generalError} />
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          {wishMode === 'list' ? (
            <div className="space-y-4">
              {wishes.map((wish, idx) => {
                const titleErr = fieldErrors[`wish_${idx}_title`];
                const linkErr = fieldErrors[`wish_${idx}_link`];
                const imgErr = fieldErrors[`wish_${idx}_imageUrl`];
                const previewFailed = brokenPreviews[wish.id];
                const safePreviewSrc = wish.imageUrl ? getSafeImageSrc(wish.imageUrl) : null;

                return (
                  <div
                    key={wish.id}
                    className="animate-wish-reveal rounded-2xl border border-[#F8F5EE]/15 bg-[#060B18]/55 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-[#F6D98A]">Idea de regalo {idx + 1}</span>
                      {wishes.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removeWishOption(idx)}
                          aria-label={`Eliminar idea ${idx + 1}`}
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-[#F8F5EE]/65 transition-colors hover:bg-[#C92A37]/20 hover:text-[#F8F5EE]"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Quitar</span>
                        </button>
                      )}
                    </div>

                    <div>
                      <label htmlFor={`wish-title-${idx}`} className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                        Nombre o descripción *
                      </label>
                      <input
                        id={`wish-title-${idx}`}
                        type="text"
                        required
                        value={wish.title}
                        onChange={(e) => updateWish(idx, { title: e.target.value })}
                        placeholder="Ej. Bufanda de lana tejida o libro de fotografía"
                        className={`w-full rounded-xl border bg-[#091124]/85 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:outline-none ${
                          titleErr
                            ? 'animate-shake border-[#C92A37]'
                            : 'border-[#F8F5EE]/20 focus:border-[#E5B84B]'
                        }`}
                      />
                      {titleErr && <p className="mt-1 text-xs text-[#F6D98A]">{titleErr}</p>}
                    </div>

                    <div>
                      <label htmlFor={`wish-link-${idx}`} className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                        Enlace completo del producto (opcional)
                      </label>
                      <div className="relative">
                        <Link2
                          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#F8F5EE]/45"
                          aria-hidden="true"
                        />
                        <input
                          id={`wish-link-${idx}`}
                          type="url"
                          value={wish.link}
                          onChange={(e) => updateWish(idx, { link: e.target.value })}
                          placeholder="https://tienda.ejemplo.com/producto?talla=M#modelo"
                          className={`w-full rounded-xl border bg-[#091124]/85 py-2.5 pl-9 pr-3.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:outline-none ${
                            linkErr
                              ? 'animate-shake border-[#C92A37]'
                              : 'border-[#F8F5EE]/20 focus:border-[#E5B84B]'
                          }`}
                        />
                      </div>
                      {linkErr ? (
                        <p className="mt-1 text-xs text-[#F6D98A]">{linkErr}</p>
                      ) : (
                        <p className="mt-1 text-[11px] text-[#F8F5EE]/50">
                          Solo se aceptan enlaces web públicos (https:// o http://).
                        </p>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
                      <div>
                        <label htmlFor={`wish-img-${idx}`} className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                          Imagen de referencia (URL o subir archivo, opcional)
                        </label>
                        <div className="flex gap-2">
                          <input
                            id={`wish-img-${idx}`}
                            type="url"
                            value={wish.imageUrl.startsWith('data:') ? '' : wish.imageUrl}
                            onChange={(e) => updateWish(idx, { imageUrl: e.target.value })}
                            placeholder={wish.imageUrl.startsWith('data:') ? 'Imagen cargada desde tu equipo' : 'https://...'}
                            className={`w-full rounded-xl border bg-[#091124]/85 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:outline-none ${
                              imgErr
                                ? 'animate-shake border-[#C92A37]'
                                : 'border-[#F8F5EE]/20 focus:border-[#E5B84B]'
                            }`}
                          />
                          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-[#E5B84B]/40 bg-[#E5B84B]/15 px-3 py-2 text-xs font-medium text-[#F6D98A] transition-colors hover:bg-[#E5B84B]/25 whitespace-nowrap">
                            <ImagePlus className="h-4 w-4 shrink-0" aria-hidden="true" />
                            <span>Subir</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/gif"
                              onChange={(e) => void handleImageUpload(idx, e)}
                              className="sr-only"
                            />
                          </label>
                        </div>
                        {imgErr && <p className="mt-1 text-xs text-[#F6D98A]">{imgErr}</p>}
                      </div>

                      {safePreviewSrc && !previewFailed && (
                        <div className="flex items-center gap-2.5">
                          <div className="h-14 w-14 overflow-hidden rounded-full border-2 border-[#E5B84B] bg-[#091124] shadow-[0_0_16px_rgba(229,184,75,0.35)]">
                            <img
                              src={safePreviewSrc}
                              alt={`Vista previa de ${wish.title || `idea ${idx + 1}`}`}
                              referrerPolicy="no-referrer"
                              onError={() => setBrokenPreviews((prev) => ({ ...prev, [wish.id]: true }))}
                              className="h-full w-full object-cover"
                            />
                          </div>
                          <button
                            type="button"
                            onClick={() => updateWish(idx, { imageUrl: '' })}
                            aria-label={`Quitar imagen de idea ${idx + 1}`}
                            className="text-xs text-[#F8F5EE]/65 underline hover:text-[#F8F5EE]"
                          >
                            Quitar
                          </button>
                        </div>
                      )}
                    </div>

                    <div>
                      <label htmlFor={`wish-note-${idx}`} className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                        Nota (talla, color, marca, etc. — opcional)
                      </label>
                      <input
                        id={`wish-note-${idx}`}
                        type="text"
                        value={wish.note}
                        onChange={(e) => updateWish(idx, { note: e.target.value })}
                        placeholder="Ej. Talla M, color verde pino o azul marino"
                        className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#091124]/85 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
                      />
                    </div>
                  </div>
                );
              })}

              {wishes.length < 3 && (
                <button
                  type="button"
                  onClick={addWishOption}
                  className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-[#E5B84B]/50 bg-[#E5B84B]/8 px-4 py-3 text-sm font-medium text-[#F6D98A] transition-colors hover:bg-[#E5B84B]/16"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                  <span>+ Agregar otra idea ({wishes.length}/3)</span>
                </button>
              )}
            </div>
          ) : (
            <div className="animate-wish-reveal surprise-glow rounded-2xl border border-[#E5B84B]/45 bg-[#060B18]/65 p-5 space-y-3">
              <div className="flex items-center gap-3.5">
                <SurpriseRibbonIcon className="h-12 w-12 shrink-0" />
                <div>
                  <p className="font-display text-lg font-semibold text-[#F6D98A]">
                    ¡Sorpresa a tu elección!
                  </p>
                  <p className="text-xs text-[#F8F5EE]/75">
                    No necesitas escribir ideas específicas. Si quieres, deja una pista breve o déjalo vacío.
                  </p>
                </div>
              </div>

              <div>
                <label htmlFor="surprise-note" className="mb-1 block text-xs font-medium text-[#F8F5EE]/85">
                  Nota breve opcional (alergias, gustos generales)
                </label>
                <textarea
                  id="surprise-note"
                  rows={3}
                  value={surpriseNote}
                  onChange={(e) => setSurpriseNote(e.target.value)}
                  placeholder="Ej. Me encantan el café, las velas y el chocolate amargo. Sin nueces, por favor."
                  className="w-full rounded-xl border border-[#F8F5EE]/20 bg-[#091124]/85 px-3.5 py-2.5 text-sm text-[#F8F5EE] placeholder-[#F8F5EE]/40 focus:border-[#E5B84B] focus:outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex flex-col-reverse gap-2.5 pt-2 sm:flex-row sm:justify-end">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-[#F8F5EE]/20 px-4 py-2.5 text-sm font-medium text-[#F8F5EE]/85 transition-colors hover:bg-[#F8F5EE]/10"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isSaving}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#E5B84B] px-5 py-2.5 text-sm font-semibold text-[#091124] shadow-lg transition-transform duration-150 hover:bg-[#F6D98A] active:scale-[0.98] disabled:opacity-60"
            >
              <Send className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{isSaving ? 'Sellando carta…' : 'Guardar y sellar carta'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
