import { clsx, type ClassValue } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** True when the site is running inside the Kaleidorium iOS/Android app (Capacitor). */
export function isNativeApp(): boolean {
  if (typeof window === "undefined") return false
  return Boolean((window as any).Capacitor?.isNativePlatform?.())
}
