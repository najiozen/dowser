import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = { title: "Dowser", description: "LinkedIn müşteri bulma asistanı" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr">
      <body>{children}</body>
    </html>
  );
}
