import type { LucideIcon } from 'lucide-react';

/** The four icon sizes. `sm` sits in sm/md controls and beside text-sm, `md` in lg controls, icon buttons and menus. */
export const ICON_SIZES = { xs: 12, sm: 16, md: 18, lg: 24 } as const;
export type IconSize = keyof typeof ICON_SIZES;

interface IconProps {
  icon: LucideIcon;
  size?: IconSize;
  className?: string;
  /** Only for an icon that carries meaning on its own; decorative icons stay hidden. */
  label?: string;
}

/** Every icon goes through here: one set (Lucide), one stroke, four sizes. */
export function Icon({ icon: Glyph, size = 'sm', className, label }: IconProps) {
  return (
    <Glyph
      size={ICON_SIZES[size]}
      strokeWidth={1.75}
      className={className}
      aria-hidden={label ? undefined : true}
      aria-label={label}
      role={label ? 'img' : undefined}
      focusable="false"
    />
  );
}
