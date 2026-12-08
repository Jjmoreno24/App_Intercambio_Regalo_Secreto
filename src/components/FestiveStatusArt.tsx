export function GrowingTreeLoader({ label = 'Preparando la sala navideña…' }: { label?: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 py-6 text-center" role="status" aria-live="polite">
      <svg viewBox="0 0 80 88" className="h-16 w-16" aria-hidden="true">
        <defs>
          <linearGradient id="tree-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2A8F56" />
            <stop offset="100%" stopColor="#1D6F42" />
          </linearGradient>
        </defs>
        <rect x="35" y="66" width="10" height="14" rx="2" fill="#5C3B24" />
        <polygon points="40,34 14,68 66,68" fill="url(#tree-grad)">
          <animateTransform
            attributeName="transform"
            type="scale"
            values="0.82 0.82;1 1;0.82 0.82"
            dur="1.8s"
            repeatCount="indefinite"
            additive="sum"
          />
        </polygon>
        <polygon points="40,20 20,48 60,48" fill="#23824E" />
        <polygon points="40,10 26,32 54,32" fill="#2B995D" />
        <polygon
          points="40,2 42.2,7.2 47.8,7.4 43.4,10.8 45,16.2 40,13 35,16.2 36.6,10.8 32.2,7.4 37.8,7.2"
          fill="#F6D98A"
        />
      </svg>
      <p className="text-sm font-medium text-[#F8F5EE]/85">{label}</p>
    </div>
  );
}

export function DimOrnamentEmpty({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2.5 py-6 text-center">
      <svg viewBox="0 0 64 72" className="h-14 w-14 opacity-80" aria-hidden="true">
        <path d="M32 4 V14" stroke="#E5B84B" strokeWidth="2" strokeLinecap="round" strokeOpacity="0.45" />
        <rect x="26" y="13" width="12" height="6" rx="1.5" fill="#9B8347" fillOpacity="0.6" />
        <circle cx="32" cy="41" r="21" fill="#182542" stroke="#E5B84B" strokeOpacity="0.3" strokeWidth="1.5" />
        <path d="M22 33 Q27 25 35 27" stroke="#F8F5EE" strokeOpacity="0.2" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      <p className="text-sm font-semibold text-[#F8F5EE]">{title}</p>
      <p className="max-w-xs text-xs text-[#F8F5EE]/65">{subtitle}</p>
    </div>
  );
}

export function WiltedSnowflakeError({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-3 rounded-xl border border-[#C92A37]/45 bg-[#C92A37]/15 px-3.5 py-3 text-left" role="alert">
      <svg viewBox="0 0 32 32" className="mt-0.5 h-5 w-5 shrink-0 text-[#F6D98A]" aria-hidden="true">
        <path
          d="M16 4 V28 M6 10 L26 22 M26 10 L6 22"
          stroke="#F8F5EE"
          strokeOpacity="0.7"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <path d="M16 28 Q20 26 22 29" stroke="#C92A37" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      <p className="text-xs leading-relaxed text-[#F8F5EE]">{message}</p>
    </div>
  );
}

export function SurpriseRibbonIcon({ className = 'h-10 w-10' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="gold-ribbon" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#F6D98A" />
          <stop offset="55%" stopColor="#E5B84B" />
          <stop offset="100%" stopColor="#B88725" />
        </linearGradient>
      </defs>
      {/* Lazo dorado envolviendo el signo de interrogación */}
      <path
        d="M32 16 C22 7, 10 12, 15 21 C18 27, 27 24, 32 19 C37 24, 46 27, 49 21 C54 12, 42 7, 32 16 Z"
        fill="none"
        stroke="url(#gold-ribbon)"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <path d="M27 21 L18 33 M37 21 L46 33" stroke="url(#gold-ribbon)" strokeWidth="2.5" strokeLinecap="round" />
      {/* Interrogante luminoso */}
      <path
        d="M25.5 31 C25.5 26.5, 38.5 26.5, 38.5 32.5 C38.5 37, 32 37.5, 32 42.5"
        fill="none"
        stroke="#F8F5EE"
        strokeWidth="3.6"
        strokeLinecap="round"
      />
      <circle cx="32" cy="50" r="2.6" fill="#F6D98A" />
    </svg>
  );
}

export function ToastSparkIcon({ kind }: { kind: 'snowflake' | 'spark' | 'error' }) {
  if (kind === 'error') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#F6D98A]" aria-hidden="true">
        <path d="M12 4 V20 M5 8 L19 16 M19 8 L5 16" stroke="#C92A37" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'snowflake') {
    return (
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#F8F5EE]" aria-hidden="true">
        <path
          d="M12 2 V22 M3.5 7 L20.5 17 M20.5 7 L3.5 17 M9.5 4.5 L12 7 L14.5 4.5 M9.5 19.5 L12 17 L14.5 19.5"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[#F6D98A]" aria-hidden="true">
      <path
        d="M12 2 L14.4 9.6 L22 12 L14.4 14.4 L12 22 L9.6 14.4 L2 12 L9.6 9.6 Z"
        fill="currentColor"
      />
    </svg>
  );
}
