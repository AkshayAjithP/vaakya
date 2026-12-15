export function LoginLiquidBackground() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden select-none"
    >
      {/* Base multi-stop warm Ivory / Petrol / Saffron editorial gradient (light) & midnight/indigo/violet (dark) */}
      <div
        className="absolute inset-0 bg-[linear-gradient(135deg,#FEF0DD_0%,#FBE7CC_40%,#F4DEC0_72%,#E8EFEA_100%)] dark:bg-[linear-gradient(135deg,#060B18_0%,#0B1329_36%,#141436_70%,#09162E_100%)]"
      />

      {/* Soft drifting caustic light wash */}
      <div className="animate-liquid-drift absolute -inset-[12%] opacity-85 dark:opacity-80">
        <div className="absolute top-[6%] left-[8%] h-[42vw] max-h-[540px] w-[42vw] max-w-[540px] rounded-full bg-[radial-gradient(circle_at_35%_35%,rgba(0,45,55,0.16),rgba(183,200,194,0.34)_52%,transparent_75%)] blur-2xl dark:bg-[radial-gradient(circle_at_35%_35%,rgba(56,189,248,0.16),rgba(99,102,241,0.12)_52%,transparent_75%)]" />
        <div className="absolute right-[6%] bottom-[8%] h-[46vw] max-h-[600px] w-[46vw] max-w-[600px] rounded-full bg-[radial-gradient(circle_at_60%_60%,rgba(229,182,163,0.38),rgba(217,201,181,0.28)_50%,transparent_76%)] blur-2xl dark:bg-[radial-gradient(circle_at_60%_60%,rgba(139,92,246,0.2),rgba(79,70,229,0.12)_50%,transparent_76%)]" />
        <div className="hidden sm:block absolute top-[34%] right-[20%] h-[28vw] max-h-[360px] w-[28vw] max-w-[360px] rounded-full bg-[radial-gradient(circle,rgba(247,167,36,0.22),rgba(254,240,221,0.35)_48%,transparent_72%)] blur-2xl dark:bg-[radial-gradient(circle,rgba(99,102,241,0.16),transparent_70%)]" />
      </div>

      {/* Flowing translucent water ribbons (Light: Warm Sand / Muted Sage / Petrol / Saffron) */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="animate-ribbon-flow absolute inset-0 h-full w-full opacity-85 dark:hidden"
      >
        <defs>
          <linearGradient id="vaakya-ribbon-light-1" x1="0%" y1="15%" x2="100%" y2="85%">
            <stop offset="0%" stopColor="#002D37" stopOpacity="0.14" />
            <stop offset="50%" stopColor="#D9C9B5" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#B7C8C2" stopOpacity="0.34" />
          </linearGradient>
          <linearGradient id="vaakya-ribbon-light-2" x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#E5B6A3" stopOpacity="0.32" />
            <stop offset="52%" stopColor="#D9C9B5" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#002D37" stopOpacity="0.12" />
          </linearGradient>
          <linearGradient id="vaakya-ribbon-light-edge" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.25" />
            <stop offset="50%" stopColor="#F7A724" stopOpacity="0.55" />
            <stop offset="100%" stopColor="#002D37" stopOpacity="0.18" />
          </linearGradient>
        </defs>

        <path
          d="M-120,620 C220,460 440,760 790,560 C1100,380 1280,520 1560,340 L1560,520 C1250,700 1050,530 740,710 C420,895 190,620 -120,780 Z"
          fill="url(#vaakya-ribbon-light-1)"
        />
        <path
          d="M-120,620 C220,460 440,760 790,560 C1100,380 1280,520 1560,340"
          fill="none"
          stroke="url(#vaakya-ribbon-light-edge)"
          strokeWidth="1.75"
        />
        <path
          d="M-80,250 C260,390 480,140 860,290 C1160,410 1340,210 1540,120 L1540,235 C1320,335 1130,520 820,395 C460,250 240,485 -80,350 Z"
          fill="url(#vaakya-ribbon-light-2)"
        />
      </svg>

      {/* Flowing translucent water ribbons (Dark: preserved) */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="animate-ribbon-flow absolute inset-0 hidden h-full w-full opacity-75 dark:block"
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
      <div className="animate-ripple-pulse hidden sm:block absolute top-[18%] left-[14%] h-72 w-72 rounded-full border border-[#D9C9B5]/80 shadow-[inset_0_0_24px_rgba(0,45,55,0.08)] dark:border-indigo-400/15 dark:shadow-[inset_0_0_24px_rgba(99,102,241,0.14)]" />
      <div className="animate-ripple-pulse hidden md:block absolute right-[12%] bottom-[14%] h-80 w-80 rounded-full border border-[#B7C8C2]/70 shadow-[inset_0_0_32px_rgba(0,45,55,0.08)] dark:border-sky-400/15 dark:shadow-[inset_0_0_32px_rgba(56,189,248,0.12)]" />

      {/* Layered 3D frosted glass geometric planes (wide screens) */}
      <div
        className="animate-float-reverse hidden lg:block absolute top-[14%] right-[8%] h-44 w-64 rotate-12 rounded-2xl border border-[#D9C9B5]/85 bg-[#FFF9F0]/45 shadow-[0_18px_44px_-16px_rgba(0,45,55,0.14),inset_0_1px_1px_rgba(255,255,255,0.85)] backdrop-blur-md dark:border-indigo-300/15 dark:bg-indigo-950/25 dark:shadow-[0_20px_50px_-15px_rgba(2,6,23,0.65),inset_0_1px_1px_rgba(255,255,255,0.08)]"
      />
      <div
        className="animate-float-slower hidden lg:block absolute bottom-[16%] left-[7%] h-36 w-56 -rotate-12 rounded-2xl border border-[#D9C9B5]/80 bg-[#FEF0DD]/40 shadow-[0_18px_42px_-14px_rgba(0,45,55,0.12),inset_0_1px_1px_rgba(255,255,255,0.8)] backdrop-blur-md dark:border-sky-300/15 dark:bg-slate-900/35 dark:shadow-[0_20px_48px_-14px_rgba(2,6,23,0.65),inset_0_1px_1px_rgba(255,255,255,0.07)]"
      />

      {/* 3D Translucent glass spheres with warm editorial highlights */}
      <div
        className="animate-float-slow hidden md:block absolute top-[12%] left-[10%] h-36 w-36 rounded-full border border-[#D9C9B5]/85 bg-[radial-gradient(circle_at_30%_28%,rgba(255,255,255,0.92)_0%,rgba(254,240,221,0.65)_42%,rgba(183,200,194,0.34)_78%,rgba(255,255,255,0.45)_100%)] shadow-[0_22px_44px_-14px_rgba(0,45,55,0.16),inset_0_-8px_18px_rgba(0,45,55,0.08)] backdrop-blur-sm dark:border-indigo-300/20 dark:bg-[radial-gradient(circle_at_30%_28%,rgba(199,210,254,0.35)_0%,rgba(99,102,241,0.22)_42%,rgba(30,27,75,0.55)_82%,rgba(129,140,248,0.2)_100%)] dark:shadow-[0_24px_48px_-12px_rgba(2,6,23,0.7),inset_0_-8px_18px_rgba(99,102,241,0.25)]"
      />
      <div
        className="animate-float-slower hidden sm:block absolute right-[10%] bottom-[12%] h-44 w-44 rounded-full border border-[#D9C9B5]/80 bg-[radial-gradient(circle_at_32%_26%,rgba(255,255,255,0.9)_0%,rgba(229,182,163,0.45)_42%,rgba(217,201,181,0.34)_78%,rgba(255,255,255,0.38)_100%)] shadow-[0_24px_48px_-14px_rgba(0,45,55,0.14),inset_0_-10px_20px_rgba(0,45,55,0.08)] backdrop-blur-sm dark:border-sky-300/20 dark:bg-[radial-gradient(circle_at_32%_26%,rgba(186,230,253,0.28)_0%,rgba(99,102,241,0.2)_45%,rgba(15,23,42,0.6)_84%,rgba(167,139,250,0.2)_100%)] dark:shadow-[0_28px_56px_-14px_rgba(2,6,23,0.75),inset_0_-10px_20px_rgba(56,189,248,0.18)]"
      />
      <div
        className="animate-float-reverse hidden xl:block absolute top-[46%] left-[19%] h-20 w-20 rounded-full border border-[#D9C9B5]/85 bg-[radial-gradient(circle_at_28%_28%,rgba(255,255,255,0.94)_0%,rgba(247,167,36,0.28)_48%,rgba(254,240,221,0.42)_100%)] shadow-[0_14px_28px_-8px_rgba(0,45,55,0.14)] dark:border-violet-300/20 dark:bg-[radial-gradient(circle_at_28%_28%,rgba(221,214,254,0.32)_0%,rgba(79,70,229,0.22)_55%,rgba(15,23,42,0.55)_100%)] dark:shadow-[0_16px_32px_-8px_rgba(2,6,23,0.7)]"
      />
      <div
        className="animate-float-slow hidden xl:block absolute top-[28%] right-[22%] h-16 w-16 rounded-full border border-[#D9C9B5]/85 bg-[radial-gradient(circle_at_30%_30%,rgba(255,255,255,0.95)_0%,rgba(183,200,194,0.55)_50%,rgba(0,45,55,0.14)_100%)] shadow-[0_12px_24px_-6px_rgba(0,45,55,0.14)] dark:border-sky-300/25 dark:bg-[radial-gradient(circle_at_30%_30%,rgba(186,230,253,0.32)_0%,rgba(56,189,248,0.18)_55%,rgba(15,23,42,0.55)_100%)] dark:shadow-[0_14px_28px_-6px_rgba(2,6,23,0.7)]"
      />
    </div>
  );
}
