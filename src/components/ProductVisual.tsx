import { useState } from 'react';
import { Package } from 'lucide-react';

interface ProductVisualProps {
  src: string;
  alt: string;
  className?: string;
}

function renderStudioIllustration(token: string) {
  const key = token.replace('svg:', '');

  // Palette coordinated with ClickKart blue, amber yellow, and architectural neutral studio
  const palettes: Record<string, { bg: string; primary: string; accent: string; label: string }> = {
    'phone-display': { bg: '#F1F5F9', primary: '#1E293B', accent: '#0D9488', label: 'AMOLED 120Hz' },
    'phone-camera': { bg: '#E2E8F0', primary: '#334155', accent: '#EAB308', label: '50MP Triple Array' },
    'headphones-side': { bg: '#F1F5F9', primary: '#0F172A', accent: '#0D9488', label: '45mm Beryllium' },
    'headphones-case': { bg: '#E2E8F0', primary: '#334155', accent: '#64748B', label: 'Travel Hardcase' },
    'laptop-ports': { bg: '#F1F5F9', primary: '#1E293B', accent: '#0D9488', label: 'USB-C & MagCharge' },
    'laptop-keyboard': { bg: '#E2E8F0', primary: '#0F172A', accent: '#94A3B8', label: 'Backlit Precision' },
    'sneaker-sole': { bg: '#F1F5F9', primary: '#0F766E', accent: '#FACC15', label: 'Dual-Density Foam' },
    'sneaker-profile': { bg: '#E2E8F0', primary: '#0F172A', accent: '#0D9488', label: 'Carbon Heel' },
    'brewer-cutaway': { bg: '#F1F5F9', primary: '#475569', accent: '#92400E', label: '304 Steel Chamber' },
    'brewer-walnut': { bg: '#E2E8F0', primary: '#78350F', accent: '#F59E0B', label: 'Solid Walnut Grip' },
    'mens-jacket': { bg: '#EEF2F6', primary: '#115E59', accent: '#FACC15', label: '320 GSM Twill' },
    'mens-fabric': { bg: '#E2E8F0', primary: '#334155', accent: '#64748B', label: 'Organic Weave' },
    'mens-collar': { bg: '#F1F5F9', primary: '#1E293B', accent: '#0D9488', label: 'Corozo Hardware' },
    'womens-dress': { bg: '#F3F4F6', primary: '#0F766E', accent: '#F59E0B', label: 'European Flax' },
    'womens-linen': { bg: '#E5E7EB', primary: '#475569', accent: '#0D9488', label: 'Knife-Pleat Detail' },
    'womens-silhouette': { bg: '#F1F5F9', primary: '#0F172A', accent: '#EAB308', label: 'Tailored Fit' },
    'furniture-chair': { bg: '#F5F5F4', primary: '#92400E', accent: '#D6D3D1', label: 'White Oak Frame' },
    'furniture-wood': { bg: '#E7E5E4', primary: '#78350F', accent: '#A8A29E', label: 'Mortise Joinery' },
    'furniture-dims': { bg: '#F1F5F9', primary: '#44403C', accent: '#0D9488', label: '74 x 78 x 76 cm' },
    'beauty-serum': { bg: '#F8FAFC', primary: '#92400E', accent: '#F59E0B', label: '15% Vit C + Ferulic' },
    'beauty-dropper': { bg: '#F1F5F9', primary: '#1E293B', accent: '#D97706', label: 'UV Amber Glass' },
    'beauty-actives': { bg: '#FEF3C7', primary: '#92400E', accent: '#0D9488', label: 'Clinical Formula' },
    'book-hardcover': { bg: '#F0FDFA', primary: '#115E59', accent: '#FACC15', label: 'Clothbound 540p' },
    'book-spread': { bg: '#F1F5F9', primary: '#0F172A', accent: '#0D9488', label: '110 GSM Archival' },
    'book-spine': { bg: '#E2E8F0', primary: '#0F766E', accent: '#F59E0B', label: 'FolioPress' },
    'sports-kettlebell': { bg: '#F1F5F9', primary: '#0F172A', accent: '#0D9488', label: '4–18 kg Quick-Lock' },
    'sports-plates': { bg: '#E2E8F0', primary: '#334155', accent: '#EAB308', label: '7 Weight Steps' },
    'sports-grip': { bg: '#F8FAFC', primary: '#1E293B', accent: '#0D9488', label: '35mm Matte Handle' },
    'toys-blocks': { bg: '#FEF9C3', primary: '#0F766E', accent: '#EF4444', label: '64 Beechwood Blocks' },
    'toys-crate': { bg: '#F0FDFA', primary: '#D97706', accent: '#0D9488', label: 'FSC Certified' },
    'toys-shapes': { bg: '#F1F5F9', primary: '#0F172A', accent: '#FACC15', label: 'EN-71 Non-Toxic' },
    'grocery-coffee': { bg: '#F5F5F4', primary: '#451A03', accent: '#D97706', label: 'Single-Estate Arabica' },
    'grocery-beans': { bg: '#EFEBE9', primary: '#5D4037', accent: '#F59E0B', label: 'Chikmagalur 1,350m' },
    'grocery-roast': { bg: '#F1F5F9', primary: '#3E2723', accent: '#0D9488', label: 'Small-Batch Roast' },
    'auto-dashcam': { bg: '#F1F5F9', primary: '#0F172A', accent: '#0D9488', label: '4K STARVIS 2' },
    'auto-sensor': { bg: '#E2E8F0', primary: '#1E293B', accent: '#EAB308', label: 'F1.8 Night Vision' },
    'auto-mount': { bg: '#F8FAFC', primary: '#334155', accent: '#0D9488', label: 'Dual-Channel GPS' },
  };

  const p = palettes[key] || { bg: '#F1F5F9', primary: '#1E293B', accent: '#0D9488', label: 'ClickKart Studio' };

  return (
    <svg viewBox="0 0 400 300" className="w-full h-full object-cover select-none" role="img" aria-label={p.label}>
      <rect width="400" height="300" fill={p.bg} />
      <defs>
        <radialGradient id={`g-${key}`} cx="50%" cy="45%" r="55%">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.9" />
          <stop offset="100%" stopColor={p.bg} stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="400" height="300" fill={`url(#g-${key})`} />
      {/* Studio Pedestal */}
      <rect x="70" y="218" width="260" height="22" rx="4" fill="#CBD5E1" opacity="0.45" />
      <rect x="85" y="212" width="230" height="8" rx="2" fill="#FFFFFF" opacity="0.8" />

      {/* Category-specific architectural silhouette */}
      {key.startsWith('mens') && (
        <g transform="translate(135, 52)">
          <path d="M25,18 L50,8 L80,8 L105,18 L128,55 L108,68 L96,48 L96,154 L34,154 L34,48 L22,68 L2,55 Z" fill={p.primary} />
          <path d="M50,8 L65,28 L80,8" fill="none" stroke={p.accent} strokeWidth="3" />
          <rect x="44" y="54" width="20" height="24" rx="2" fill="#FFFFFF" opacity="0.18" />
          <circle cx="65" cy="48" r="2.5" fill={p.accent} />
          <circle cx="65" cy="72" r="2.5" fill={p.accent} />
          <circle cx="65" cy="96" r="2.5" fill={p.accent} />
        </g>
      )}

      {key.startsWith('womens') && (
        <g transform="translate(140, 48)">
          <path d="M40,10 L80,10 L85,42 L114,158 L6,158 L35,42 Z" fill={p.primary} />
          <rect x="35" y="64" width="50" height="7" rx="2" fill={p.accent} />
          <line x1="44" y1="74" x2="34" y2="152" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.35" />
          <line x1="60" y1="74" x2="60" y2="152" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.35" />
          <line x1="76" y1="74" x2="86" y2="152" stroke="#FFFFFF" strokeWidth="1.5" opacity="0.35" />
        </g>
      )}

      {key.startsWith('furniture') && (
        <g transform="translate(115, 62)">
          <rect x="30" y="18" width="110" height="62" rx="14" fill="#E7E5E4" stroke={p.primary} strokeWidth="6" />
          <rect x="24" y="76" width="122" height="32" rx="10" fill="#D6D3D1" stroke={p.primary} strokeWidth="5" />
          <line x1="36" y1="108" x2="26" y2="148" stroke={p.primary} strokeWidth="7" strokeLinecap="round" />
          <line x1="134" y1="108" x2="144" y2="148" stroke={p.primary} strokeWidth="7" strokeLinecap="round" />
        </g>
      )}

      {key.startsWith('beauty') && (
        <g transform="translate(160, 46)">
          <rect x="28" y="4" width="24" height="22" rx="4" fill="#0F172A" />
          <rect x="20" y="26" width="40" height="14" rx="2" fill="#CBD5E1" />
          <rect x="12" y="40" width="56" height="122" rx="10" fill={p.accent} opacity="0.88" />
          <rect x="20" y="68" width="40" height="66" rx="3" fill="#FFFFFF" opacity="0.92" />
          <line x1="26" y1="86" x2="54" y2="86" stroke={p.primary} strokeWidth="3" />
          <line x1="26" y1="98" x2="48" y2="98" stroke="#64748B" strokeWidth="2" />
        </g>
      )}

      {key.startsWith('book') && (
        <g transform="translate(135, 48)">
          <rect x="14" y="10" width="106" height="146" rx="4" fill={p.primary} />
          <rect x="14" y="10" width="14" height="146" rx="2" fill="#0F172A" opacity="0.35" />
          <rect x="38" y="34" width="66" height="6" rx="2" fill={p.accent} />
          <rect x="38" y="48" width="52" height="4" rx="1" fill="#FFFFFF" opacity="0.7" />
          <circle cx="72" cy="102" r="24" fill="none" stroke={p.accent} strokeWidth="3" />
          <circle cx="72" cy="102" r="8" fill="#FFFFFF" opacity="0.85" />
        </g>
      )}

      {key.startsWith('sports') && (
        <g transform="translate(145, 58)">
          <path d="M28,46 C28,12 82,12 82,46" fill="none" stroke={p.primary} strokeWidth="12" strokeLinecap="round" />
          <circle cx="55" cy="98" r="48" fill={p.primary} />
          <circle cx="55" cy="98" r="28" fill="none" stroke={p.accent} strokeWidth="4" />
          <text x="55" y="104" textAnchor="middle" fill="#FFFFFF" fontSize="14" fontWeight="700">18 KG</text>
        </g>
      )}

      {key.startsWith('toys') && (
        <g transform="translate(125, 65)">
          <rect x="12" y="76" width="56" height="56" rx="6" fill={p.primary} />
          <rect x="74" y="76" width="56" height="56" rx="6" fill="#FACC15" />
          <polygon points="75,18 112,72 38,72" fill={p.accent} />
          <circle cx="40" cy="104" r="10" fill="#FFFFFF" opacity="0.35" />
        </g>
      )}

      {key.startsWith('grocery') && (
        <g transform="translate(145, 48)">
          <path d="M18,16 L92,16 L100,152 L10,152 Z" fill={p.primary} rx="8" />
          <rect x="24" y="44" width="62" height="68" rx="4" fill="#FAF5F0" />
          <circle cx="55" cy="70" r="12" fill={p.accent} />
          <rect x="34" y="90" width="42" height="4" rx="2" fill={p.primary} />
        </g>
      )}

      {key.startsWith('auto') && (
        <g transform="translate(120, 68)">
          <rect x="14" y="24" width="132" height="74" rx="12" fill={p.primary} />
          <circle cx="56" cy="61" r="24" fill="#334155" stroke={p.accent} strokeWidth="3" />
          <circle cx="56" cy="61" r="10" fill="#0F172A" />
          <rect x="96" y="42" width="36" height="38" rx="4" fill="#1E293B" />
          <circle cx="114" cy="61" r="4" fill="#EF4444" />
        </g>
      )}

      {(key.startsWith('phone') || key.startsWith('laptop') || key.startsWith('headphones') || key.startsWith('sneaker') || key.startsWith('brewer')) && (
        <g transform="translate(130, 56)">
          <rect x="10" y="14" width="120" height="120" rx="18" fill={p.primary} opacity="0.12" />
          <rect x="28" y="26" width="84" height="96" rx="12" fill={p.primary} />
          <circle cx="70" cy="62" r="20" fill="none" stroke={p.accent} strokeWidth="4" />
          <circle cx="70" cy="62" r="6" fill="#FFFFFF" />
          <rect x="44" y="96" width="52" height="5" rx="2.5" fill="#FFFFFF" opacity="0.6" />
        </g>
      )}

      <text
        x="200"
        y="268"
        textAnchor="middle"
        fill="#475569"
        fontSize="12"
        fontWeight="600"
        fontFamily="Plus Jakarta Sans, sans-serif"
      >
        {p.label}
      </text>
    </svg>
  );
}

export function ProductVisual({ src, alt, className = '' }: ProductVisualProps) {
  const [failed, setFailed] = useState(false);

  if (!src || src.startsWith('svg:') || failed) {
    if (src && src.startsWith('svg:')) {
      return <div className={`w-full h-full overflow-hidden ${className}`}>{renderStudioIllustration(src)}</div>;
    }
    return (
      <div
        className={`w-full h-full bg-slate-100 flex flex-col items-center justify-center p-4 text-slate-400 ${className}`}
      >
        <Package className="w-8 h-8 mb-1.5 text-slate-400" />
        <span className="text-xs font-medium text-center text-slate-500 line-clamp-2">{alt}</span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      loading="lazy"
      onError={() => setFailed(true)}
      className={`w-full h-full object-cover ${className}`}
    />
  );
}
