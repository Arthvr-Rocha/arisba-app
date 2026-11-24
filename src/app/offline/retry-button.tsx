"use client";

export function RetryButton() {
  return (
    <button
      type="button"
      onClick={() => window.location.reload()}
      className="min-h-12 w-full rounded-lg bg-green-900 px-4 text-lg font-semibold text-white hover:bg-green-950 focus:outline-none focus:ring-4 focus:ring-green-900/40"
    >
      Tentar novamente
    </button>
  );
}
