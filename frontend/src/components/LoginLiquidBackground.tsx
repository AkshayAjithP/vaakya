export function LoginLiquidBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
    >
      {/* Base multi-stop pearl/lavender/ice-blue (light) & midnight/indigo/violet (dark) gradient */}
      <div
        className="absolute inset-0 bg-[linear-gradient(135deg,#F8FAFF_0%,#EDF3FF_32%,#F2ECFF_66%,#E7F4FF_100%)] dark:bg-[linear-gradient(135deg,#060B18_0%,#0B1329_36%,#141436_70%,#09162E_100%)]"
      />

      {/* Soft drifting caustic light wash */}
      <div className="animate-liquid-drift absolute -inset-[12%] opacity-90 dark:opacity-80">
        <div className="absolute top-[6%] left-[8%] h-[42vw] max-h-[540px] w-[42vw] max-w-[540px] rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(191,219,254,0.72),rgba(199,210,254,0.28)_52%,transparent_75%)] blur-2xl dark:bg-[radial-gradient(circle_at_35%_35%,rgba(56,189,248,0.16),rgba(99,102,241,0.12)_52%,transparent_75%)]" />
        <div className="absolute right-[6%] bottom-[8%] h-[46vw] max-h-[600px] w-[46vw] max-w-[600px] rounded-full bg-[radial-gradient(circle_at_60%_60%,rgba(221,214,254,0.68),rgba(196,181,253,0.25)_50%,transparent_76%)] blur-2xl dark:bg-[radial-gradient(circle_at_60%_60%,rgba(139,92,246,0.2),rgba(79,70,229,0.12)_50%,transparent_76%)]" />
        <div className="hidden sm:block absolute top-[38%] right-[22%] h-[30vw] max-h-[380px] w-[30vw] max-w-[380px] rounded-full bg-[radial-gradient(circle,rgba(224,242,254,0.75),transparent_70%)] blur-xl dark:bg-[radial-gradient(circle,rgba(99,102,241,0.16),transparent_70%)]" />
      </div>

      {/* Flowing translucent water ribbons */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="animate-ribbon-flow absolute inset-0 h-full w-full opacity-85 dark:opacity-75"
      >
        <defs>
          <linearGradient id="vaakya-ribbon-1" x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#BAE6FD" stopOpacity="0.45" />
            <stop offset="45%" stopColor="#C7D2FE" stopOpacity="0.38" />
            <stop offset="100%" stopColor="#DDD6FE" stopOpacity="0.48" />
          </linearGradient>
          <linearGradient id="vaakya-ribbon-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E0E7FF" stopOpacity="0.55" />
            <stop offset="50%" stopColor="#BAE6FD" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#C4B5FD" stopOpacity="0.42" />
          </linearGradient>
          <linearGradient id="vaakya-ribbon-edge" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.1" />
            <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.65" />
            <stop offset="100%" stopColor="#E0E7FF" stopOpacity="0.15" />
          </linearGradient>
        </defs>

        <path
          d="M-120,620 C220,460 440,760 790,560 C1100,380 1280,520 1560,340 L1560,520 C1250,700 1050,530 740,710 C420,895 190,620 -120,780 Z"
          fill="url(#vaakya-ribbon-1)"
        />
        <path
          d="M-120,620 C220,460 440,760 790,560 C1100,380 1280,520 1560,340"
          fill="none"
          stroke="url(#vaakya-ribbon-edge)"
          strokeWidth="1.5"
        />
        <path
          d="M-80,250 C260,390 480,140 860,290 C1160,410 1340,210 1540,120 L1540,235 C1320,335 1130,520 820,395 C460,250 240,485 -80,350 Z"
          fill="url(#vaakya-ribbon-2)"
        />
      </svg>

      {/* Subtle concentric liquid ripples (desktop / tablet) */}
      <div className="animate-ripple-pulse hidden sm:block absolute top-[18%] left-[14%] h-72 w-72 rounded-full border border-white/60 shadow-[inset_0_0_24px_rgba(199,210,254,0.35)] dark:border-indigo-400/15 dark:shadow-[inset_0_0_24px_rgba(99,102,241,0.14)]" />
      <div className="animate-ripple-pulse hidden md:block absolute right-[12%] bottom-[14%] h-80 w-80 rounded-full border border-white/50 shadow-[inset_0_0_32px_rgba(186,230,253,0.32)] dark:border-sky-400/15 dark:shadow-[inset_0_0_32px_rgba(56,189,248,0.12)]" />

      {/* Layered 3D frosted glass geometric planes (wide screens) */}
      <div
        className="animate-float-reverse hidden lg:block absolute top-[14%] right-[8%] h-44 w-64 rotate-12 rounded-3xl border border-white/70 bg-white/30 shadow-[0_20px_50px_-15px_rgba(99,102,241,0.18),inset_0_1px_1px_rgba(255,255,255,0.85)] backdrop-blur-md dark:border-indigo-300/15 dark:bg-indigo-950/25 dark:shadow-[0_20px_50px_-15px_rgba(2,6,23,0.65),inset_0_1px_1px_rgba(255,255,255,0.08)]"
      />
      <div
        className="animate-float-slower hidden lg:block absolute bottom-[16%] left-[7%] h-36 w-56 -rotate-12 rounded-3xl border border-white/65 bg-white/25 shadow-[0_20px_48px_-14px_rgba(56,189,248,0.16),inset_0_1px_1px_rgba(255,255,255,0.8)] backdrop-blur-md dark:border-sky-300/15 dark:bg-slate-900/35 dark:shadow-[0_20px_48px_-14px_rgba(2,6,23,0.65),inset_0_1px_1px_rgba(255,255,255,0.07)]"
      />

      {/* 3D Translucent glass spheres with specular highlights */}
      <div
        className="animate-float-slow hidden md:block absolute top-[12%] left-[10%] h-36 w-36 rounded-full border border-white/80 bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.95)_0%,rgba(224,231,255,0.58)_38%,rgba(165,180,252,0.28)_76%,rgba(255,255,255,0.4)_100%)] shadow-[0_24px_48px_-12px_rgba(99,102,241,0.22),inset_0_-8px_18px_rgba(129,140,248,0.22)] backdrop-blur-sm dark:border-indigo-300/20 dark:bg-[radial-gradient(circle_at_30%_28%,rgba(199,210,254,0.35)_0%,rgba(99,102,241,0.22)_42%,rgba(30,27,75,0.55)_82%,rgba(129,140,248,0.2)_100%)] dark:shadow-[0_24px_48px_-12px_rgba(2,6,23,0.7),inset_0_-8px_18px_rgba(99,102,241,0.25)]"
      />
      <div
        className="animate-float-slower hidden sm:block absolute right-[10%] bottom-[12%] h-44 w-44 rounded-full border border-white/75 bg-[radial-gradient(circle_at_32%_26%,rgba(255,255,255,0.92)_0%,rgba(224,242,254,0.55)_40%,rgba(196,181,253,0.28)_78%,rgba(255,255,255,0.35)_100%)] shadow-[0_28px_56px_-14px_rgba(79,70,229,0.2),inset_0_-10px_20px_rgba(167,139,250,0.22)] backdrop-blur-sm dark:border-sky-300/20 dark:bg-[radial-gradient(circle_at_32%_26%,rgba(186,230,253,0.28)_0%,rgba(99,102,241,0.2)_45%,rgba(15,23,42,0.6)_84%,rgba(167,139,250,0.2)_100%)] dark:shadow-[0_28px_56px_-14px_rgba(2,6,23,0.75),inset_0_-10px_20px_rgba(56,189,248,0.18)]"
      />
      <div
        className="animate-float-reverse hidden xl:block absolute top-[46%] left-[19%] h-20 w-20 rounded-full border border-white/80 bg-[radial-gradient(circle_at_28%_28%,rgba(255,255,255,0.95)_0%,rgba(238,242,255,0.6)_45%,rgba(199,210,254,0.32)_100%)] shadow-[0_16px_32px_-8px_rgba(99,102,241,0.2)] dark:border-violet-300/20 dark:bg-[radial-gradient(circle_at_28%_28%,rgba(221,214,254,0.32)_0%,rgba(79,70,229,0.22)_55%,rgba(15,23,42,0.55)_100%)] dark:shadow-[0_16px_32px_-8px_rgba(2,6,23,0.7)]"
      />
      <div
        className="animate-float-slow hidden xl:block absolute top-[28%] right-[22%] h-16 w-16 rounded-full border border-white/80 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.96)_0%,rgba(224,242,254,0.62)_50%,rgba(165,180,252,0.28)_100%)] shadow-[0_14px_28px_-6px_rgba(56,189,248,0.22)] dark:border-sky-300/25 dark:bg-[radial-gradient(circle_at_30%_30%,rgba(186,230,253,0.32)_0%,rgba(56,189,248,0.18)_55%,rgba(15,23,42,0.55)_100%)] dark:shadow-[0_14px_28px_-6px_rgba(2,6,23,0.7)]"
      />
    </div>
  );
}
