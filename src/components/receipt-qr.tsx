import { qrSvgPath } from "@/lib/receipts/qr";
import { verificationUrl } from "@/lib/receipts/verification";

/**
 * Endereço do app para o QR: o oficial (definido no build, ver next.config.ts)
 * ou, sem ele, o endereço em que o app está aberto.
 */
export function appOrigin(): string {
  const configured = process.env.NEXT_PUBLIC_APP_ORIGIN;
  if (configured) return configured;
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
