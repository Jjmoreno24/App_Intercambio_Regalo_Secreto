import { useState } from 'react';
import { AlertTriangle, ExternalLink, Gift, ShieldCheck, X } from 'lucide-react';
import { getSafeExternalLinkInfo, getSafeImageSrc } from '../shared/logic';
import type { AssignmentReveal } from '../shared/types';
import { SurpriseRibbonIcon } from './FestiveStatusArt';

interface RevealCardOverlayProps {
  assignment: AssignmentReveal;
  onClose: () => void;
}

export default function RevealCardOverlay({ assignment, onClose }: RevealCardOverlayProps) {
  const [brokenImgs, setBrokenImgs] = useState<Record<string, boolean>>({});

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="reveal-title"
      className="fixed inset-0 z-40 flex items-end justify-center bg-[#060B18]/65 p-0 sm:items-center sm:p-4"
    >
      <div className="glass-panel glass-noise animate-wish-reveal max-h-[88vh] w-full max-w-2xl overflow-y-auto rounded-t-3xl sm:rounded-2xl p-5 sm:p-7 text-[#F8F5EE]">
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium tracking-wider text-[#F6D98A]">Tu amigo secreto asignado</p>
            <div className="flex items-center gap-3">
              <span
                className="inline-block h-4 w-4 shrink-0 rounded-full border border-[#F8F5EE]/70"
                style={{ backgroundColor: assignment.recipientColor }}
                aria-hidden="true"
              />
              <h2 id="reveal-title" className="font-display text-2xl sm:text-3xl font-semibold text-[#F8F5EE]">
                Le regalas a {assignment.recipientName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar revelación"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#F8F5EE]/15 bg-[#060B18]/60 text-[#F8F5EE]/80 hover:border-[#E5B84B]/50 hover:text-[#F8F5EE]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {assignment.wishMode === 'surprise' ? (
          <div className="surprise-glow relative overflow-hidden rounded-2xl border border-[#E5B84B]/45 bg-[#060B18]/75 p-6 text-center">
            {/* Partículas doradas en espiral sutil */}
            <svg
              viewBox="0 0 240 120"
              className="mx-auto mb-2 h-28 w-56"
              aria-hidden="true"
            >
              <g>
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  from="0 120 60"
                  to="360 120 60"
                  dur="18s"
                  repeatCount="indefinite"
                />
                {[0, 45, 90, 135, 180, 225, 270, 315].map((deg, i) => {
                  const rad = (deg * Math.PI) / 180;
                  const dist = 28 + (i % 3) * 14;
                  return (
                    <circle
                      key={deg}
                      cx={120 + Math.cos(rad) * dist}
                      cy={60 + Math.sin(rad) * dist}
                      r={2.2 + (i % 2)}
                      fill="#F6D98A"
                      fillOpacity={0.75 - (i % 3) * 0.15}
                    />
                  );
                })}
              </g>
              <g transform="translate(88, 28)">
                <SurpriseRibbonIcon className="h-16 w-16" />
              </g>
            </svg>

            <h3 className="font-display text-2xl font-semibold text-[#F6D98A]">
              ¡Sorpresa a tu elección!
            </h3>
            <p className="mx-auto mt-2 max-w-md text-sm text-[#F8F5EE]/80">
              {assignment.recipientName} prefirió dejar el regalo en tus manos. Confía en tu criterio y sorpréndele.
            </p>
            {assignment.surpriseNote && (
              <div className="mx-auto mt-4 max-w-md rounded-xl border border-[#E5B84B]/30 bg-[#091124]/85 px-4 py-3 text-left text-xs leading-relaxed text-[#F8F5EE]/90">
                <span className="font-semibold text-[#F6D98A]">Nota compartida: </span>
                {assignment.surpriseNote}
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-xs font-medium text-[#F8F5EE]/75">
              Ideas registradas por {assignment.recipientName}:
            </p>

            {assignment.wishes.map((wish, idx) => {
              const linkInfo = wish.link ? getSafeExternalLinkInfo(wish.link) : null;
              const safeImageSrc = wish.imageUrl ? getSafeImageSrc(wish.imageUrl) : null;

              return (
                <article
                  key={wish.id}
                  style={{ animationDelay: `${idx * 90}ms` }}
                  className="animate-wish-reveal rounded-2xl border border-[#E5B84B]/25 bg-[#060B18]/65 p-4"
                >
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-2 flex-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <Gift className="h-4 w-4 shrink-0 text-[#E5B84B]" aria-hidden="true" />
                        <h3 className="text-base font-semibold text-[#F8F5EE]">{wish.title}</h3>
                      </div>

                      {wish.note && (
                        <p className="text-xs leading-relaxed text-[#F8F5EE]/80">
                          <span className="font-medium text-[#F6D98A]">Nota: </span>
                          {wish.note}
                        </p>
                      )}

                      {linkInfo ? (
                        <div className="space-y-1.5 pt-1">
                          <a
                            href={linkInfo.href}
                            target="_blank"
                            rel="noopener noreferrer"
                            referrerPolicy="no-referrer"
                            className="inline-flex max-w-full items-center gap-1.5 rounded-xl border border-[#E5B84B]/55 bg-[#E5B84B]/15 px-3 py-1.5 text-xs font-medium text-[#F6D98A] shadow-[0_0_16px_rgba(229,184,75,0.2)] transition-colors hover:bg-[#E5B84B]/28"
                          >
                            <ExternalLink className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{linkInfo.href}</span>
                          </a>
                          <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#F8F5EE]/65">
                            {linkInfo.isHttpOnly || linkInfo.hasPunycode ? (
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-[#E5B84B]" aria-hidden="true" />
                            ) : (
                              <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#4B8F5F]" aria-hidden="true" />
                            )}
                            <span>
                              Sitio externo: <strong className="text-[#F8F5EE]/85">{linkInfo.hostname}</strong>
                              {linkInfo.isHttpOnly
                                ? ' · Conexión sin cifrado (http); verifica antes de abrir.'
                                : linkInfo.hasPunycode
                                  ? ' · Dominio internacional; revisa bien la dirección.'
                                  : ' · Revisa que reconozcas la tienda antes de abrir.'}
                            </span>
                          </div>
                        </div>
                      ) : wish.link ? (
                        <p className="text-[11px] text-[#F8F5EE]/60">
                          Enlace oculto automáticamente por seguridad.
                        </p>
                      ) : null}
                    </div>

                    {/* Tarjeta flotante tipo Polaroid con entrada escalonada */}
                    {safeImageSrc && !brokenImgs[wish.id] && (
                      <div
                        style={{ animationDelay: `${idx * 120 + 80}ms` }}
                        className="animate-wish-reveal shrink-0 self-center rounded-xl bg-[#F8F5EE] p-2 pb-4 text-[#091124] shadow-[0_12px_28px_rgba(6,11,24,0.65)] sm:rotate-2"
                      >
                        <div className="h-28 w-28 overflow-hidden rounded-lg bg-[#091124]/10">
                          <img
                            src={safeImageSrc}
                            alt={`Referencia de ${wish.title}`}
                            referrerPolicy="no-referrer"
                            onError={() => setBrokenImgs((prev) => ({ ...prev, [wish.id]: true }))}
                            className="h-full w-full object-cover"
                          />
                        </div>
                        <p className="mt-1.5 max-w-[112px] truncate text-center text-[11px] font-semibold">
                          {wish.title}
                        </p>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
