import type { Metadata } from "next";
import "@fontsource-variable/inter";
import "@fontsource-variable/jetbrains-mono";
import "@fontsource/instrument-serif";
import "./globals.css";

export const metadata: Metadata = {
  title: "Baranj: pit to plant",
  description: "One truck, one tonne, pit to plant. An interactive walk-through of end-to-end coal tracking for the Baranj mine.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
