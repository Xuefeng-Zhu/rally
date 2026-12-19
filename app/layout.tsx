import type { Metadata } from "next";
import Script from "next/script";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/fraunces/wght-italic.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rally · One plan across iMessage and WhatsApp",
  description: "Plan hikes, dinners, movies and road trips across iMessage and WhatsApp. Vote on a time, get a shared calendar link and RSVP with guests for a shared headcount.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  const slug = process.env.MS_PROJECT_SLUG || process.env.NEXT_PUBLIC_MS_PROJECT_SLUG || "";
  return (
    <html lang="en">
      <body>
        {children}
        {/* Merry Shipmas outside-user counter (no secret; Origin-checked against the saved live URL). */}
        <Script src="https://app.merryshipmas.com/u.js" data-project={slug} strategy="afterInteractive" />
      </body>
    </html>
  );
}
