import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Download Anything — Simple Video Downloads",
  description:
    "A simple way to download short public YouTube and Instagram videos you own or have permission to use.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
