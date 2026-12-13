import type { Metadata } from "next";
import Script from "next/script";
import "./globals.css";

export const metadata: Metadata = {
  title: "Rally · the group-chat butler that knows when to shut up",
  description: "Add Rally to your iMessage group. It runs the vote, nudges the quiet ones, locks the plan and reminds everyone.",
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
