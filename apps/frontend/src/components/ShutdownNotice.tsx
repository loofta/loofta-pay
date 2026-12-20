"use client";

import { useEffect, useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const SHUTDOWN_DATE = "January 15";
const SUPPORT_URL = "https://t.me/looftapay";
// Shown once per browser session so it greets people when they come in without nagging on every page.
const SEEN_KEY = "loofta_shutdown_modal_seen";

function openWithdraw() {
  window.dispatchEvent(new CustomEvent("openBalanceModal", { detail: { tab: "withdraw" } }));
}

export function ShutdownBanner() {
  const { authenticated } = usePrivy();
  return (
    <div className="w-full bg-gradient-to-r from-[#f0452a] to-[#e8a93a] px-4 py-2.5 text-center text-base font-semibold text-[#0f0f12]">
      Loofta Pay shuts down on {SHUTDOWN_DATE}. Withdraw all your funds before then.
      {authenticated && (
        <>
          {" "}
          <button type="button" onClick={openWithdraw} className="underline underline-offset-2">
            Withdraw now
          </button>
        </>
      )}
    </div>
  );
}

export function ShutdownModal() {
  const [open, setOpen] = useState(false);
  const { authenticated } = usePrivy();

  useEffect(() => {
    try {
      if (sessionStorage.getItem(SEEN_KEY) === "1") return;
      sessionStorage.setItem(SEEN_KEY, "1");
    } catch {
      /* storage blocked: still show it */
    }
    setOpen(true);
  }, []);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md border-white/10 bg-[#17171b] text-slate-100">
        <DialogHeader>
          <DialogTitle className="text-2xl text-slate-100">Thank you for using Loofta Pay</DialogTitle>
          <DialogDescription className="space-y-3 pt-2 text-base text-slate-300">
            <span className="block">
              Loofta Pay will shut down on {SHUTDOWN_DATE}. Please withdraw all your funds from the top of the app before then.
            </span>
            <span className="block">
              If you have any issue withdrawing, come to our{" "}
              <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="text-orange-300 underline underline-offset-2">
                Telegram
              </a>{" "}
              and we will help you.
            </span>
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-2 pt-2 sm:flex-row">
          {authenticated && (
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                openWithdraw();
              }}
              className="flex-1 rounded-xl bg-gradient-to-r from-[#f0452a] to-[#e8a93a] px-4 py-3 text-base font-semibold text-white"
            >
              Withdraw my funds
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="flex-1 rounded-xl border border-white/15 px-4 py-3 text-base font-medium text-slate-200 hover:bg-white/5"
          >
            Close
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
