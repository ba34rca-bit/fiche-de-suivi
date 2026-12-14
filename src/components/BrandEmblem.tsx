import { useState } from 'react';
import {
  Cpu,
  Settings,
  Shield,
  Smartphone,
  Snowflake,
  Thermometer,
  Wind,
  Wrench,
  Zap,
} from 'lucide-react';
import type { BrandMarkKey } from '../types';

interface BrandEmblemProps {
  mark: BrandMarkKey;
  logoUrl?: string;
  companyName: string;
  accentColor: string;
  monochrome?: boolean;
  inverted?: boolean;
  size?: 'xxs' | 'xs' | 'sm' | 'md' | 'lg';
}

const ICONS: Record<BrandMarkKey, typeof Wrench> = {
  snowflake: Snowflake,
  wind: Wind,
  thermometer: Thermometer,
  wrench: Wrench,
  cpu: Cpu,
  shield: Shield,
  zap: Zap,
  smartphone: Smartphone,
  settings: Settings,
};

export function BrandEmblem({
  mark,
  logoUrl,
  companyName,
  accentColor,
  monochrome = false,
  inverted = false,
  size = 'md',
}: BrandEmblemProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const Icon = ICONS[mark] ?? Wrench;

  const boxClass =
    size === 'xxs'
      ? 'w-5 h-5 rounded-[3px]'
      : size === 'xs'
        ? 'w-6 h-6 rounded'
        : size === 'sm'
          ? 'w-7 h-7 rounded-md'
          : size === 'lg'
            ? 'w-11 h-11 rounded-lg'
            : 'w-9 h-9 rounded-md';
  const iconClass =
    size === 'xxs'
      ? 'w-3 h-3'
      : size === 'xs'
        ? 'w-3.5 h-3.5'
        : size === 'sm'
          ? 'w-4 h-4'
          : size === 'lg'
            ? 'w-6 h-6'
            : 'w-5 h-5';

  const shouldShowImg = Boolean(logoUrl && logoUrl.startsWith('https://') && !imgFailed);

  if (shouldShowImg) {
    return (
      <div
        className={`${boxClass} overflow-hidden shrink-0 flex items-center justify-center border ${
          inverted ? 'border-white/30 bg-white' : monochrome ? 'border-black bg-white' : 'border-slate-200 bg-white'
        }`}
      >
        <img
          src={logoUrl}
          alt={companyName || 'Logo'}
          referrerPolicy="no-referrer"
          className={`w-full h-full object-contain p-0.5 ${monochrome ? 'grayscale contrast-125' : ''}`}
          onError={() => setImgFailed(true)}
        />
      </div>
    );
  }

  return (
    <div
      className={`${boxClass} shrink-0 flex items-center justify-center ${
        inverted
          ? 'bg-white text-slate-900'
          : monochrome
            ? 'bg-black text-white'
            : 'text-white'
      }`}
      style={!inverted && !monochrome ? { backgroundColor: accentColor } : undefined}
      aria-hidden="true"
    >
      <Icon className={iconClass} strokeWidth={2.2} />
    </div>
  );
}
