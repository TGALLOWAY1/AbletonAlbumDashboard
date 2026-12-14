import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import { Sidebar } from "@/components/sidebar";
import { MobileBottomNavChrome } from "@/components/mobile/bottom-nav-chrome";
import { MobileHeader } from "@/components/mobile/mobile-header";
import { FocusSessionProvider } from "@/components/focus-session-provider";
import { FloatingFocusBar } from "@/components/floating-focus-bar";
import { NavigationTracker } from "@/components/navigation-tracker";
import { ToastProvider } from "@/components/toast";
import { getAccess } from "@/lib/auth/access";
import { APP_CHROME } from "@/lib/layout-chrome";
import { cn } from "@/lib/utils";

const geistSans = localFont({
  src: "./fonts/geist-latin.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
});

const geistMono = localFont({
  src: "./fonts/geist-mono-latin.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Finish Five",
  description: "Five tracks. One focus. Finish them.",
  applicationName: "Finish Five",
  manifest: "/manifest.webmanifest",
  // One person's studio, behind a sign-in. Nothing here is for a search index.
  robots: { index: false, follow: false },
  openGraph: {
    title: "Finish Five",
    description: "Five tracks. One focus. Finish them.",
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "Finish Five" }],
  },
  twitter: {
    card: "summary",
    title: "Finish Five",
    description: "Five tracks. One focus. Finish them.",
    images: ["/icon.png"],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

// Sidebar reads from Supabase on every render; opt the whole app out of
// static prerendering so build doesn't try to render `/_not-found` at compile
// time without DB credentials.
export const dynamic = "force-dynamic";

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // A visitor who has not signed in gets the page and nothing around it. The
  // sidebar prints the current track and the week's figures on every page —
  // including the login page, if it were drawn there.
  const locked = (await getAccess()) === "locked";

  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full">
        <ToastProvider>
          {locked ? (
            <main>{children}</main>
          ) : (
            <FocusSessionProvider>
              {/* Sidebar, header and bottom nav are all `fixed`, so they sit
                  outside flow and the scrolling column reserves their space
                  via APP_CHROME.contentColumn / .mainPadding. See
                  lib/layout-chrome. */}
              <Sidebar />
              <div className={cn(APP_CHROME.contentColumn, "flex flex-col")}>
                <MobileHeader />
                <main className={cn("flex-1", APP_CHROME.mainPadding)}>
                  {children}
                </main>
              </div>
              <MobileBottomNavChrome />
              <FloatingFocusBar />
              <NavigationTracker />
            </FocusSessionProvider>
          )}
        </ToastProvider>
      </body>
    </html>
  );
}
