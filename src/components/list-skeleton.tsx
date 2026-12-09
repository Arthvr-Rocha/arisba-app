/**
 * Placeholder de lista enquanto o IndexedDB carrega (Fase 1.5): cartões cinza
 * no formato dos cartões reais, em vez de tela vazia. O leitor de tela ouve só
 * o texto `label`; quem pede "reduzir movimento" vê os cartões parados.
 */
export function ListSkeleton({ label, count = 3 }: { label: string; count?: number }) {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">{label}</span>
      {Array.from({ length: count }, (_, index) => (
        <div key={index} aria-hidden="true" className="flex flex-col gap-3 surface-card p-4 motion-safe:animate-pulse">
          <div className="flex items-center justify-between gap-3">
            <div className="h-5 w-2/3 rounded-full bg-neutral-200" />
            <div className="h-7 w-20 rounded-full bg-neutral-200" />
          </div>
          <div className="h-4 w-1/2 rounded-full bg-neutral-200" />
          <div className="h-4 w-5/6 rounded-full bg-neutral-100" />
        </div>
      ))}
    </div>
  );
}
