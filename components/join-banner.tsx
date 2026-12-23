"use client"

interface JoinBannerProps {
  onOpenHowItWorks: () => void
}

export function JoinBanner({ onOpenHowItWorks }: JoinBannerProps) {
  return (
    <div className="shrink-0 overflow-hidden bg-[#F0EBFF] px-4 py-2 text-center">
      <p className="join-banner-text flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-sm text-[#1E1E1C]">
        <span>Stop doomscrolling. Start artscrolling.</span>
        <a
          href="/?view=why-kaleidorium"
          onClick={(e) => {
            e.preventDefault()
            onOpenHowItWorks()
          }}
          className="text-[#6B4FD4] underline underline-offset-4 hover:text-[#5A3AA8]"
        >
          Discover why you should join →
        </a>
      </p>
    </div>
  )
}
