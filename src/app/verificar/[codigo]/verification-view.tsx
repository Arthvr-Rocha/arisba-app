import { BrandLogo } from "@/components/brand-logo";
import { formatBahiaInstant, receiptSections } from "@/lib/receipts/return-receipt-view";
import type { VerificationResult } from "@/lib/receipts/verification";

/**
 * Resultado da verificação pública. Mostra só o permitido (D-5): situação,
 * número, data, local, volumes, iniciais e município do Produtor.
 */
export function VerificationView({ result, unavailable = false }: { result: VerificationResult; unavailable?: boolean }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-5 px-4 py-8">
      <header className="flex flex-col gap-1">
        <BrandLogo size="md" eager className="mb-2" />
        <p className="text-sm font-semibold uppercase tracking-wide text-green-800">Verificação</p>
        <h1 className="text-3xl font-bold text-neutral-950">Comprovante de Devolução</h1>
        <p className="text-base text-neutral-900">
          Conferência pública do comprovante emitido pela ARISBA na entrega de embalagens vazias de defensivos agrícolas.
        </p>
      </header>

      {unavailable ? (
        <p role="alert" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-4 text-lg text-neutral-950">
          Não foi possível conferir agora. Verifique a internet e tente de novo.
        </p>
      ) : result.kind === "not_found" ? (
        <section className="rounded-xl border-2 border-red-700 bg-red-50 p-4">
          <h2 className="text-2xl font-bold text-red-900">Comprovante não encontrado</h2>
          <p className="mt-1 text-base text-red-950">
            Este código não corresponde a nenhum comprovante emitido pela ARISBA. Confira se o QR foi lido inteiro.
          </p>
        </section>
      ) : (
        <section
          className={`flex flex-col gap-3 rounded-xl border-2 p-4 ${
            result.status === "valid" ? "border-green-800 bg-green-50" : "border-red-700 bg-red-50"
          }`}
        >
          <h2 className={`text-2xl font-extrabold ${result.status === "valid" ? "text-green-900" : "text-red-900"}`}>
            {result.status === "valid" ? "Comprovante VÁLIDO" : "Comprovante CANCELADO"}
          </h2>
          {result.status === "cancelled" && (
            <p className="text-base text-red-950">
              A ARISBA cancelou este comprovante{result.cancelledAt ? ` em ${formatBahiaInstant(result.cancelledAt)}` : ""}. Ele
              não vale como prova de devolução.
            </p>
          )}
          <dl className="flex flex-col gap-1 text-base text-neutral-950">
            <div>
              <dt className="inline font-semibold">Número: </dt>
              <dd className="inline tabular-nums">{result.receiptNumber}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Data da entrega: </dt>
              <dd className="inline tabular-nums">{formatBahiaInstant(result.issuedAt)}</dd>
            </div>
            <div>
              <dt className="inline font-semibold">Local: </dt>
              <dd className="inline">
                {result.locationName} — {result.locationMunicipality}
              </dd>
            </div>
            <div>
              <dt className="inline font-semibold">Produtor: </dt>
              <dd className="inline">
                {result.producerInitials || "—"} ({result.producerMunicipality})
              </dd>
            </div>
          </dl>
          {receiptSections({ items: result.items }).map((section) => (
            <div key={section.group} className="rounded-lg bg-white p-2">
              <p className="text-sm font-bold text-neutral-950">
                {section.label} · {section.total}
              </p>
              <p className="text-base text-neutral-900">{section.lines.join(" · ")}</p>
            </div>
          ))}
        </section>
      )}

      <p className="text-sm text-neutral-800">
        ARISBA — Associação dos Revendedores de Insumos Agrícolas do Sul da Bahia. A nota de devolução do Sistema Campo
        Limpo (SIP) também comprova a devolução.
      </p>
    </main>
  );
}
