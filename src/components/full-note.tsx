/** A private note in full, with its line breaks. */
export function FullNote({ children }: { children: string }) {
  return (
    <div className="whitespace-pre-wrap break-words border-l-[3px] border-honey bg-honey-soft px-4 py-3 text-sm leading-relaxed">
      {children}
    </div>
  );
}
