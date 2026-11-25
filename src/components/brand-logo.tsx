import Image from "next/image";

/** Proporção do arquivo public/brand/arisba-logo.png (600x311, gerado por scripts/generate-brand-assets.ps1). */
const LOGO_WIDTH = 600;
const LOGO_HEIGHT = 311;

const SIZES = {
  sm: "w-28",
  md: "w-40",
  lg: "w-64",
} as const;

interface BrandLogoProps {
  size?: keyof typeof SIZES;
  /** Logo da primeira dobra (ex.: login): carrega com prioridade. */
  eager?: boolean;
  className?: string;
}

/**
 * Logo oficial da ARISBA. `unoptimized`: servida direto de /brand/ para o
 * Service Worker guardar e a logo aparecer também sem internet.
 */
export function BrandLogo({ size = "md", eager = false, className = "" }: BrandLogoProps) {
  return (
    <Image
      src="/brand/arisba-logo.png"
      alt="ARISBA — Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia"
      width={LOGO_WIDTH}
      height={LOGO_HEIGHT}
      unoptimized
      loading={eager ? "eager" : "lazy"}
      fetchPriority={eager ? "high" : "auto"}
      className={`h-auto ${SIZES[size]} ${className}`}
    />
  );
}
