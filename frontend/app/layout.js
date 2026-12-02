import "./globals.css";
import { Figtree } from "next/font/google";
import RegisterSW from "../components/RegisterSW";

const font = Figtree({ subsets: ["latin"] });

export const metadata = {
  title: "Player",
  manifest: "/manifest.json",
  appleWebApp: { capable: true, title: "Player", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon-192.png", apple: "/icon-180.png" },
};

export const viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
  themeColor: "#0D0E11",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={font.className}>
        {children}
        <RegisterSW />
      </body>
    </html>
  );
}
