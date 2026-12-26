/** The card that the sign-in and password forms are set on. label: its top line. */
export function FormCard({
  title,
  label = "Your account",
  children,
  ...form
}: { title: string; label?: string } & React.ComponentProps<"form">) {
  return (
    <form
      {...form}
      className="relative mx-auto w-full max-w-md border-[1.5px] border-ink bg-card shadow-[10px_10px_0_var(--kh-ink)]"
    >
      <span
        aria-hidden="true"
        className="absolute -top-3 left-1/2 size-6 -translate-x-1/2 rounded-full border-[1.5px] border-ink bg-paper"
      />
      <div className="flex items-center justify-between border-b-[1.5px] border-ink bg-honey px-5 py-3.5 font-mono text-xs font-medium uppercase tracking-[0.08em] text-[#17140f]">
        <span>{label}</span>
        <span>Nº ———</span>
      </div>
      <div className="space-y-3 p-5 pt-6">
        <h1 className="pb-2 text-4xl">{title}</h1>
        {children}
      </div>
    </form>
  );
}
