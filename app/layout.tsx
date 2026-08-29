import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Can You Guess Her Name?",
  description: "A little mystery before the big reveal…",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="font-body">{children}</body>
    </html>
  );
}
