"use client";

import Link from "next/link";
import { AlertTriangle, ArrowLeft, Lock } from "lucide-react";
import { useLanguage } from "@/lib/i18n/LanguageProvider";
import { BrandMark } from "@/components/ui/BrandMark";
import { LanguageToggle } from "@/components/ui/LanguageToggle";
import { GoogleSignInButton } from "@/components/auth/GoogleSignInButton";
import { DEFAULT_BANNER_URL } from "@/lib/constants";

interface LoginCardProps {
  nextPath: string;
  errorCode?: string;
  setupMissing: boolean;
}

export function LoginCard({
  nextPath,
  errorCode,
  setupMissing,
}: LoginCardProps) {
  const { t } = useLanguage();
  const isInviteFlow = nextPath.startsWith("/invite/");

  return (
    <div className="flex h-full min-h-screen flex-col overflow-y-auto overscroll-contain bg-[#F7F5F0]">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-4 py-5 sm:px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-[#524D47] transition hover:text-[#1A1816]"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>{t.common.backToHome}</span>
        </Link>
        <LanguageToggle />
      </header>

      <main className="flex flex-1 items-center justify-center px-4 py-8">
        <div className="surface-elevated w-full max-w-md overflow-hidden rounded-3xl">
          <div className="relative h-28 w-full bg-[#EAE4DB]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={DEFAULT_BANNER_URL}
              alt={t.appName}
              className="h-full w-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#1A1816]/60 to-transparent" />
          </div>

          <div className="p-6 sm:p-8">
            <BrandMark label={t.appName} />

            <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-[#1A1816]">
              {t.auth.loginTitle}
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-[#524D47]">
              {isInviteFlow ? t.auth.inviteNotice : t.auth.loginSubtitle}
            </p>

            {setupMissing && (
              <div className="mt-5 flex items-start gap-3 rounded-xl border border-[#EAD9B0] bg-[#FAF4E6] p-3.5 text-xs leading-relaxed text-[#7A571A]">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">{t.auth.setupMissingTitle}</p>
                  <p className="mt-1">{t.auth.setupMissingBody}</p>
                </div>
              </div>
            )}

            {errorCode && (
              <div className="mt-5 rounded-xl border border-[#F1C9BE] bg-[#FDF5F3] p-3.5 text-xs font-medium text-[#8F3A24]">
                {errorCode === "callback"
                  ? t.auth.errorCallback
                  : t.auth.errorOAuth}
              </div>
            )}

            <div className="mt-6">
              <GoogleSignInButton
                id="login-google-button"
                nextPath={nextPath}
                label={t.auth.googleButton}
                fullWidth
                variant="primary"
              />
            </div>

            <div className="mt-5 flex items-center justify-center gap-2 text-xs text-[#78726A]">
              <Lock className="h-3.5 w-3.5 text-[#245340]" />
              <span>{t.auth.privacyNote}</span>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
