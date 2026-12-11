import { Bot, Compass, Sparkles, Terminal } from 'lucide-react';

interface Contributor {
  name: string;
  role: string;
  subtitle: string;
  icon: typeof Compass;
  badgeClass: string;
  iconWrapClass: string;
  contributions: string[];
}

const CONTRIBUTORS: Contributor[] = [
  {
    name: 'Akshay',
    role: 'Human Product Creator',
    subtitle: 'Product Vision & Human Direction',
    icon: Compass,
    badgeClass: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300',
    iconWrapClass: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
    contributions: [
      'Originated the idea and product vision for Vaakya.',
      'Defined core requirements and user experiences.',
      'Made product decisions and reviewed implementations.',
      'Guided development, testing, and production deployment.',
    ],
  },
  {
    name: 'ChatGPT',
    role: 'AI Engineering Collaborator',
    subtitle: 'AI Product & Engineering Collaborator',
    icon: Bot,
    badgeClass: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:border-indigo-500/40 dark:bg-indigo-950/60 dark:text-indigo-300',
    iconWrapClass: 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300',
    contributions: [
      'Translated product ideas into structured technical requirements.',
      'Contributed to application architecture and phase planning.',
      'Assisted with backend, frontend, AI integration, and debugging.',
      'Supported testing strategy, deployment planning, and documentation.',
    ],
  },
  {
    name: 'Google Antigravity',
    role: 'AI Development Environment',
    subtitle: 'Agentic Engineering & Execution',
    icon: Terminal,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200 dark:border-[#263248] dark:bg-[#0D1526] dark:text-slate-300',
    iconWrapClass: 'bg-slate-100 text-slate-800 dark:bg-[#0D1526] dark:text-slate-200',
    contributions: [
      'Implemented frontend and backend features across all phases.',
      'Generated, refactored, and refined application code.',
      'Executed automated tests, debugging, and UI quality checks.',
      'Handled cloud infrastructure setup and deployment workflows.',
    ],
  },
];

export function AboutPage() {
  return (
    <div className="space-y-6">
      <section className="surface-3d animate-surface-in rounded-2xl border p-6 sm:p-8">
        <div className="badge-3d inline-flex items-center gap-1.5 rounded-full border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:border-indigo-500/40 dark:bg-indigo-950/70 dark:text-indigo-300">
          <Sparkles className="h-3.5 w-3.5" />
          <span>Human–AI Collaboration</span>
        </div>

        <h2 className="mt-4 text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl dark:text-[#F1F5F9]">
          Built Together. Powered by Collaboration.
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
          Vaakya started with an idea and evolved through human creativity,
          AI collaboration, and continuous experimentation.
        </p>
      </section>

      <section
        aria-label="Project contributors"
        className="grid grid-cols-1 gap-4 md:grid-cols-3"
      >
        {CONTRIBUTORS.map((item) => {
          const Icon = item.icon;
          return (
            <article
              key={item.name}
              className="surface-3d surface-3d-interactive flex flex-col rounded-2xl border p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div
                  className={`badge-3d flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${item.iconWrapClass}`}
                >
                  <Icon className="h-5 w-5" />
                </div>
                <span
                  className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${item.badgeClass}`}
                >
                  {item.role}
                </span>
              </div>

              <h3 className="mt-4 text-base font-semibold text-slate-900 dark:text-[#F1F5F9]">
                {item.name}
              </h3>
              <p className="mt-0.5 text-xs font-medium text-slate-500 dark:text-[#94A3B8]">
                {item.subtitle}
              </p>

              <ul className="mt-4 space-y-2 border-t border-slate-100 pt-3.5 text-xs leading-relaxed text-slate-600 dark:border-[#263248] dark:text-[#94A3B8]">
                {item.contributions.map((point) => (
                  <li key={point} className="flex items-start gap-2">
                    <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-300 dark:bg-slate-600" />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </article>
          );
        })}
      </section>

      <section className="surface-3d rounded-2xl border p-6">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-[#F1F5F9]">Collaboration Story</h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-[#94A3B8]">
          Vaakya demonstrates how human creativity and AI-assisted development
          can come together to build a real-world product. The product vision, decisions,
          and direction came from its creator, while AI tools contributed to planning,
          engineering, implementation, and refinement.
        </p>
      </section>
    </div>
  );
}
