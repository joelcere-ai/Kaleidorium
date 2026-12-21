"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, BellOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { isNativeApp } from "@/lib/utils";

type PushState = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on" | "busy";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function isIos() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

function isStandalone() {
  return (window.navigator as any).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
}

async function authHeaders(): Promise<Record<string, string>> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function saveSubscription(subscription: PushSubscription) {
  const response = await fetch("/api/push/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(await authHeaders()) },
    body: JSON.stringify({ subscription: subscription.toJSON() }),
  });
  if (!response.ok) throw new Error("Could not save subscription");
}

export function PushNotificationToggle() {
  const [state, setState] = useState<PushState>("loading");

  useEffect(() => {
    if (!VAPID_PUBLIC_KEY) return;
    if (isNativeApp()) {
      setState("unsupported");
      return;
    }
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    if (!supported) {
      setState(isIos() && !isStandalone() ? "ios-install" : "unsupported");
      return;
    }
    if (Notification.permission === "denied") {
      setState("denied");
      return;
    }
    navigator.serviceWorker.ready
      .then((registration) => registration.pushManager.getSubscription())
      .then((subscription) => {
        setState(subscription ? "on" : "off");
        // Re-save so a subscription made as a guest gets linked once the user signs in.
        if (subscription) saveSubscription(subscription).catch(() => {});
      })
      .catch(() => setState("unsupported"));
  }, []);

  const enable = useCallback(async () => {
    if (!VAPID_PUBLIC_KEY) return;
    setState("busy");
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
        }));
      await saveSubscription(subscription);
      setState("on");
    } catch (error) {
      console.error("Enabling notifications failed:", error);
      setState("off");
    }
  }, []);

  const disable = useCallback(async () => {
    setState("busy");
    try {
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.getSubscription();
      if (subscription) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: subscription.toJSON() }),
        });
        await subscription.unsubscribe();
      }
      setState("off");
    } catch (error) {
      console.error("Disabling notifications failed:", error);
      setState("on");
    }
  }, []);

  if (!VAPID_PUBLIC_KEY || state === "loading" || state === "unsupported") return null;

  if (state === "ios-install") {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-[#FAFAF8] border border-[#E6E4DF] px-4 py-3 text-sm text-[#5F5F5A]">
        <Bell className="h-5 w-5 flex-shrink-0 text-[#1E1E1C]" />
        <p>
          To get notifications about new artworks, tap <strong>Share</strong> then{" "}
          <strong>Add to Home Screen</strong>, and open Kaleidorium from there.
        </p>
      </div>
    );
  }

  if (state === "denied") {
    return (
      <div className="flex items-start gap-3 rounded-xl bg-[#FAFAF8] border border-[#E6E4DF] px-4 py-3 text-sm text-[#5F5F5A]">
        <BellOff className="h-5 w-5 flex-shrink-0 text-[#1E1E1C]" />
        <p>Notifications are blocked. Allow them for Kaleidorium in your browser or phone settings.</p>
      </div>
    );
  }

  const isOn = state === "on";
  return (
    <Button
      variant="ghost"
      className="mobile-menu-btn w-full"
      disabled={state === "busy"}
      onClick={isOn ? disable : enable}
      aria-pressed={isOn}
    >
      {isOn ? <Bell className="mr-3 h-5 w-5" /> : <BellOff className="mr-3 h-5 w-5" />}
      Notifications
      <span className="ml-auto pl-3 text-sm font-medium text-[#8A8A84]">
        {state === "busy" ? "…" : isOn ? "On" : "Off"}
      </span>
    </Button>
  );
}
