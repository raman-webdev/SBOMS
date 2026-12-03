import type { Metadata } from "next";
import type { ReactNode } from "react";

import { Providers } from "@/components/Providers";

import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "SBOMS — Service Booking & Order Management",
    template: "%s · SBOMS",
  },
  description:
    "Browse services, book appointments and manage orders. Admins manage services, users and the full booking lifecycle.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
