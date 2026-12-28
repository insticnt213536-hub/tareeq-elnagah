// Standalone replacement for the Muse shell's safe-area scrim. On phones
// with a notch it paints only the top safe-area strip; elsewhere its height
// is zero.
export function SafeAreaTopScrim({
  backgroundColor = "#000000",
}: {
  backgroundColor?: string;
}) {
  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: "0 0 auto 0",
        height: "env(safe-area-inset-top, 0px)",
        backgroundColor,
        pointerEvents: "none",
        zIndex: 110,
      }}
    />
  );
}
