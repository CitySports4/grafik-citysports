// Miniatury zrzutów pod treścią kroku instrukcji. Szerokość ~100%, maks. ok.
// 420 px wysokości; kliknięcie otwiera pełny rozmiar w nowej karcie.
export function StepImages({ images }: { images: string[] }) {
  if (images.length === 0) return null;
  return (
    <div className="mt-2 flex flex-col gap-2">
      {images.map((src) => (
        <a key={src} href={src} target="_blank" rel="noreferrer" className="block">
          <img
            src={src}
            alt=""
            loading="lazy"
            className="max-h-[420px] w-full rounded-lg border border-zinc-200 bg-white object-contain"
          />
        </a>
      ))}
    </div>
  );
}
