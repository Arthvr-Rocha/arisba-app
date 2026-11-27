import { qrSvgPath } from "@/lib/receipts/qr";
import { verificationUrl } from "@/lib/receipts/verification";

/** Domínio do app (o do aparelho; no PWA instalado é o endereço publicado). */
export function appOrigin(): string {
  return typeof window === "undefined" ? "" : window.location.origin;
}

/**
 * QR do Código de Verificação, gerado no aparelho (funciona sem internet).
 * Abre `/verificar/<código>` para o fiscal conferir.
 */
export function ReceiptQr({ code, origin, className = "" }: { code: string; origin: string; className?: string }) {
  const url = verificationUrl(origin, code);
  const { size, path } = qrSvgPath(url);
  return (
    <svg
      role="img"
      aria-label={`QR para conferir o comprovante: ${url}`}
      viewBox={`0 0 ${size} ${size}`}
      shapeRendering="crispEdges"
      className={`h-auto bg-white ${className}`}
    >
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}
