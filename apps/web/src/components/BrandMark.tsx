import clsx from "clsx";

/**
 * Ürün işareti: apps/web/public/logo.png (ya da logo.svg). next.config.ts dosyayı derlemede bulur ve
 * NEXT_PUBLIC_LOGO_SRC olarak verir; dosya yoksa "D" harfli kare gösterilir.
 */
const LOGO_SRC = process.env.NEXT_PUBLIC_LOGO_SRC || "";

const SIZES = {
  sm: { box: "h-8 w-8 rounded-lg text-sm", px: 32 },
  lg: { box: "h-12 w-12 rounded-xl text-lg", px: 48 },
} as const;

export function BrandMark({ size = "sm", className }: { size?: keyof typeof SIZES; className?: string }) {
  const s = SIZES[size];
  if (LOGO_SRC)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={LOGO_SRC} alt="" aria-hidden width={s.px} height={s.px} className={clsx("block object-contain", s.box, className)} />;
  return (
    <div aria-hidden className={clsx("flex items-center justify-center bg-brand-600 font-bold text-white", s.box, className)}>
      D
    </div>
  );
}
