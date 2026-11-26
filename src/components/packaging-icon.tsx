import type { ReactNode } from "react";
import type { PackagingCategory } from "@/domain/types";

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2.5,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

/** Desenho de cada categoria de embalagem (viewBox 56×56), o mesmo do Guia de Preparo. */
export const PACKAGING_ICON_PATHS: Record<PackagingCategory, ReactNode> = {
  lavaveis: (
    <>
      <path d="M14 10h12v5l5 5v26a3 3 0 0 1-3 3H12a3 3 0 0 1-3-3V20l5-5z" {...stroke} />
      <path d="M40 14c0 3-2 5-2 7a2 2 0 0 0 4 0c0-2-2-4-2-7zM44 26c0 2-1.5 3.5-1.5 5a1.5 1.5 0 0 0 3 0c0-1.5-1.5-3-1.5-5z" {...stroke} />
      <path d="M15 32h14M15 38h10" {...stroke} />
    </>
  ),
  nao_lavaveis: (
    <>
      <path d="M14 14l4-6h12l4 6v34a2 2 0 0 1-2 2H16a2 2 0 0 1-2-2z" {...stroke} />
      <path d="M14 14h20" {...stroke} />
      <path d="M8 8l40 40" stroke="#b91c1c" strokeWidth="4" strokeLinecap="round" />
    </>
  ),
  tampas_secundarias: (
    <>
      <rect x="8" y="22" width="30" height="24" rx="2" {...stroke} />
      <path d="M8 30h30M18 22v8M28 22v8" {...stroke} />
      <rect x="40" y="10" width="14" height="8" rx="2" {...stroke} />
      <path d="M44 18v4h6v-4" {...stroke} />
    </>
  ),
};

/** Ícone decorativo da categoria; o texto ao lado é quem diz a categoria. */
export function PackagingIcon({ category, className = "h-12 w-12" }: { category: PackagingCategory; className?: string }) {
  return (
    <svg viewBox="0 0 56 56" aria-hidden="true" className={`${className} shrink-0 text-green-900`}>
      {PACKAGING_ICON_PATHS[category]}
    </svg>
  );
}
