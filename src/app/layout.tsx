import type { Metadata, Viewport } from "next";
import { Readex_Pro } from "next/font/google";
import { I18nProvider } from "@/components/i18n-provider";
import { getI18n } from "@/lib/i18n-server";
import "./globals.css";

const readex = Readex_Pro({
  variable: "--font-readex",
  subsets: ["arabic", "latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    title: { default: t.appName, template: `%s · ${t.appName}` },
    description: t.taglineBody,
  };
}

export const viewport: Viewport = { themeColor: "#14203a" };

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { lang } = await getI18n();
  return (
    <html
      lang={lang}
      dir={lang === "ar" ? "rtl" : "ltr"}
      className={`${readex.variable} font-sans antialiased`}
    >
      <body className="min-h-dvh">
        <I18nProvider lang={lang}>{children}</I18nProvider>
      </body>
    </html>
  );
}
