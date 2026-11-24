/** Botão "Sair": POST nativo para /auth/signout (funciona sem JavaScript). */
export function SignOutButton() {
  return (
    <form action="/auth/signout" method="post">
      <button
        type="submit"
        className="min-h-12 rounded-lg border-2 border-neutral-800 px-5 text-base font-semibold text-neutral-950 hover:bg-neutral-100 focus:outline-none focus:ring-4 focus:ring-neutral-800/30"
      >
        Sair
      </button>
    </form>
  );
}
