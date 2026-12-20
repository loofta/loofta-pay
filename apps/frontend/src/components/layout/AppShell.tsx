'use client'

import { type ReactNode, useEffect } from "react";
import { Footer } from "./Footer";
import { BottomNav } from "./BottomNav";
import { MinimalHeader } from "./MinimalHeader";
import { UserSync } from "./UserSync";
import dynamic from "next/dynamic";
const UpdateJun26Modal = dynamic(() => import("@/components/UpdateJun26Modal").then(m => ({ default: m.UpdateJun26Modal })), { ssr: false });
import { usePathname } from "next/navigation";
import { useUpdateJun26 } from "@/hooks/useUpdateJun26";
import { useUnclaimedPaymentToast } from "@/hooks/useUnclaimedPaymentToast";
import { UnclaimedPaymentToast } from "@/components/UnclaimedPaymentToast";
import { useAddEmailToast } from "@/hooks/useAddEmailToast";
import { AddEmailToast } from "@/components/AddEmailToast";
import { useTerminalPromoToast } from "@/hooks/useTerminalPromoToast";
import { TerminalPromoToast } from "@/components/TerminalPromoToast";
import { ShutdownBanner, ShutdownModal } from "@/components/ShutdownNotice";

function ShellContent({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { show: updateShow } = useUpdateJun26();
  const { unclaimed, dismiss: dismissUnclaimed } = useUnclaimedPaymentToast();
  const { showAddEmail, addEmail, linking: addingEmail, error: addEmailError, dismiss: dismissAddEmail } = useAddEmailToast();
  const { showTerminalPromo, dismiss: dismissTerminalPromo } = useTerminalPromoToast();
  useEffect(() => {
    requestAnimationFrame(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }, [pathname]);

  // The partner withdraw page (recipients land here from a partner's app): no Loofta header,
  // footer or promo toasts, just the partner-branded page itself. Login still works through Privy.
  // The partner portal is a standalone product page for businesses, so it skips the chrome too.
  const isEmbed = pathname === '/withdraw' || pathname === '/app/withdraw' || /^\/(app\/)?partner(\/|$)/.test(pathname ?? '');
  const isCheckoutPage = pathname?.startsWith('/checkout') === true;
  // Loofta Rewards is a full-page spec with its own header. The app rewrite serves it at
  // /rewards-rail (internally /app/rewards-rail), so both shapes need to skip this chrome.
  const isRewardsRail = pathname === "/rewards-rail" || pathname === "/app/rewards-rail" || pathname?.startsWith("/rewards-rail/") || pathname?.startsWith("/app/rewards-rail/");
  const showBottomNav = !isCheckoutPage && (
    pathname === '/' || pathname === '/app' || pathname === '/app/send' || pathname === '/app/receive' ||
    pathname === '/history' || pathname === '/app/history' ||
    pathname === '/settings' || pathname === '/app/settings' || pathname === '/app/profile' || pathname === '/profile' ||
    pathname?.startsWith('/c/') || pathname?.startsWith('/app/c/') ||
    pathname === '/sparks' || pathname === '/app/sparks' ||
    pathname === '/app/card'
  );
  const showMinimalHeader = !isCheckoutPage && !isRewardsRail;
  const showFooter = !isCheckoutPage && !isRewardsRail;

  // UserSync still runs so someone logging in for the first time here gets their account and wallet
  // set up; only the onboarding prompts are suppressed.
  if (isEmbed) return <><UserSync suppressOnboarding />{children}</>;

  return (
    <div className="min-h-screen bg-[#0f0f12]">
      <UserSync suppressOnboarding={isCheckoutPage} />
      {/* Checkout is meant to feel like a self-contained payment page (Stripe-style) — none of
          these promo/update overlays belong on top of someone else's embedded payment flow. */}
      {!isCheckoutPage && !isRewardsRail && <UpdateJun26Modal show={updateShow} />}
      {!isCheckoutPage && !isRewardsRail && (unclaimed || showAddEmail || showTerminalPromo) && (
        <div className="fixed bottom-20 left-4 right-4 sm:left-auto sm:bottom-4 z-[100] sm:max-w-sm flex flex-col-reverse gap-3">
          {unclaimed && <UnclaimedPaymentToast payments={unclaimed} onDismiss={dismissUnclaimed} />}
          {showAddEmail && (
            <AddEmailToast
              onAddEmail={addEmail}
              onDismiss={dismissAddEmail}
              loading={addingEmail}
              alreadyLinked={addEmailError === "already_linked"}
            />
          )}
          {showTerminalPromo && <TerminalPromoToast onDismiss={dismissTerminalPromo} />}
        </div>
      )}
      {!isCheckoutPage && !isRewardsRail && <ShutdownBanner />}
      {!isCheckoutPage && !isRewardsRail && <ShutdownModal />}
      {showMinimalHeader && <MinimalHeader />}
      <main className={showBottomNav ? "pb-20 md:pb-0" : undefined}>
        {children}
      </main>
      {showFooter && <Footer />}
      {showBottomNav && <BottomNav />}
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  return <ShellContent>{children}</ShellContent>;
}
