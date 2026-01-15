import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Live Portrait App",
  description: "Generate character videos using Fal.ai live-portrait",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
