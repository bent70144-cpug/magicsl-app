import type { Metadata } from "next";
import { Bricolage_Grotesque, Plus_Jakarta_Sans, Space_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { Toaster } from "@/components/ui/sonner";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
  axes: ["opsz"],
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  display: "swap",
});

const spaceMono = Space_Mono({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-space-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Vellum — Type the topic. Keep the craft.",
  description:
    "Vellum turns one prompt into an editable slide deck, document, spreadsheet or formatted PDF — and exports it as a real PPTX, DOCX, XLSX or PDF file. What you see is what they get.",
  keywords: [
    "AI slides",
    "AI presentation",
    "AI documents",
    "AI spreadsheets",
    "AI PDF",
    "presentation generator",
    "Vellum",
  ],
  authors: [{ name: "Vellum" }],
  icons: {
    icon: "/icon.svg",
  },
  openGraph: {
    title: "Vellum — One prompt. A finished deck.",
    description:
      "Generate editable slides, docs, sheets and PDFs from a single prompt. Export to PPTX, DOCX, XLSX and PDF.",
    siteName: "Vellum",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning data-theme="light">
      <body
        className={`${bricolage.variable} ${jakarta.variable} ${spaceMono.variable} font-sans antialiased`}
      >
        <ThemeProvider attribute="data-theme" defaultTheme="system" enableSystem disableTransitionOnChange>
          {children}
          <Toaster />
        </ThemeProvider>
      </body>
    </html>
  );
}
