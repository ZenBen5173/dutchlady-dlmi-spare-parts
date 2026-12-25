import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import { cookies } from "next/headers";
import { THEME_COOKIE } from "@/lib/theme";
import { KeepFiles } from "@/components/KeepFiles";
import "./globals.css";

const instrumentSans = Instrument_Sans({ variable: "--font-instrument-sans", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "DLMI Spare Parts",
  description: "Live spare parts tracking, alerts and run-out prediction for DLMI engineering.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#3e63dd",
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const dark = (await cookies()).get(THEME_COOKIE)?.value === "dark";
  return (
    <html lang="en" className={`${instrumentSans.variable}${dark ? " dark" : ""}`}>
      <body className="antialiased">
        {children}
        <KeepFiles />
      </body>
    </html>
  );
}
