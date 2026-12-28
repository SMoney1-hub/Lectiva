import React, { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Calendar,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Layers,
  Menu,
  Mic,
  PenTool,
  Radio,
  ShieldCheck,
  Users,
  Video,
  X,
} from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo';
import { PWAInstallButton } from '../components/PWAInstallButton';

interface LandingPageProps {
  onNavigate: (path: string) => void;
  isSignedIn: boolean;
}

const SHOWCASE_TABS = [
  {
    id: 'classroom',
    label: 'Live Classroom',
    title: 'Structured virtual classrooms built for large cohorts',
    summary:
      'Run lectures with controlled student microphones, active-speaker layouts, hand-raise queues, screen sharing, and four switchable session modes: Lecture, Discussion, Q&A, and Break.',
    points: [
      'Students join muted by default with teacher-managed speaking permissions',
      'Built on LiveKit SFU architecture for selective media subscriptions and low bandwidth resilience',
      'Integrated waiting room, classroom lock, live polls, announcements, and chat moderation',
    ],
    image: '/src/assets/images/feature_live_lecture_1798476548673.jpg',
    imageAlt: 'University educator presenting a live online lecture from a desk setup',
  },
  {
    id: 'teacher',
    label: 'Teacher Dashboard',
    title: 'Course creation, scheduling, and grading in one workspace',
    summary:
      'Manage independent cohorts or institutional classes with structured modules, assignment review queues, timed quizzes, attendance tracking, and recording management.',
    points: [
      'Create courses with unique joining codes, invitation links, and manual enrolment tools',
      'Schedule one-time or recurring lectures with timezone awareness (Africa/Lagos default)',
      'Review student submissions, award marks, return feedback, and export attendance logs',
    ],
    image: '/src/assets/images/hero_lectiva_classroom_1798476548643.jpg',
    imageAlt: 'Modern daylight university seminar room arranged for teaching',
  },
  {
    id: 'student',
    label: 'Student Experience',
    title: 'A focused home for classes, coursework, and recordings',
    summary:
      'Students join multiple courses and institutions under one account, receive lecture reminders, participate in discussions, submit assignments, and review published recordings.',
    points: [
      'One-click Join Class flow when a scheduled lecture goes live',
      'Central access to PDFs, presentation slides, reading resources, and recorded sessions',
      'Clear progress across upcoming deadlines, quiz attempts, and attendance history',
    ],
    image: '/src/assets/images/feature_students_collab_1798476550419.jpg',
    imageAlt: 'University students collaborating with laptops inside a bright library',
  },
  {
    id: 'institution',
    label: 'Institutions',
    title: 'Isolated workspaces for schools, universities, and academies',
    summary:
      'Configure your institution profile, invite administrators and teaching staff, assign courses, monitor session attendance, and apply approved branding without losing Lectiva identity.',
    points: [
      'Organization-level data isolation enforced by database security rules',
      'Teachers can operate independently while also teaching inside partner institutions',
      'Audit logs track sensitive actions and manual attendance corrections',
    ],
    image: '/src/assets/images/feature_institution_campus_1798476550174.jpg',
    imageAlt: 'Contemporary international university building courtyard with glass wing',
  },
] as const;

const FAQS = [
  {
    q: 'Is Lectiva free to use?',
    a: 'Yes. Lectiva is free to access for individual educators, students, schools, and universities during this launch phase, with no payment walls or subscriptions.',
  },
  {
    q: 'How do students join a course or live classroom?',
    a: 'Educators can enrol students manually, share a unique invitation link, or provide a joining code. Private classrooms validate access and support waiting rooms before entry.',
  },
  {
    q: 'Can teachers control microphones and cameras during lectures?',
    a: 'Yes. Students enter with microphones muted and cameras disabled by default. Teachers control who can speak, share screens, or draw on the whiteboard, and can switch between Lecture, Discussion, Q&A, and Break modes at any time.',
  },
  {
    q: 'How is live video and recording powered?',
    a: 'Lectiva integrates with LiveKit using a modular server adapter that supports both LiveKit Cloud and self-hosted deployments. Server-side Egress handles recordings when LiveKit and private object storage credentials are configured.',
  },
  {
    q: 'Does Lectiva work on mobile devices and slower connections?',
    a: 'Yes. Lectiva is a responsive Progressive Web App (PWA) designed for desktop, tablet, and mobile. Its live classroom architecture favors active-speaker video and audio-first fallback to stay resilient on constrained networks. Note that live video requires an active internet connection.',
  },
  {
    q: 'Can a single account belong to multiple courses and institutions?',
    a: 'Yes. Students can enrol across multiple courses and institutions with one account, and educators can teach independently while also holding memberships inside educational organizations.',
  },
] as const;

export const LandingPage: React.FC<LandingPageProps> = ({ onNavigate, isSignedIn }) => {
  const [activeTab, setActiveTab] = useState<(typeof SHOWCASE_TABS)[number]['id']>('classroom');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const activeShowcase = SHOWCASE_TABS.find((t) => t.id === activeTab) ?? SHOWCASE_TABS[0];

  return (
    <div className="min-h-screen bg-white text-slate-900 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6 lg:px-8">
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
            className="focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-academic-blue rounded"
          >
            <BrandLogo />
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600" aria-label="Primary">
            <a href="#how-it-works" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#features" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Features
            </a>
            <a href="#audiences" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              Institutions
            </a>
            <a href="#faq" className="hover:text-slate-900 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="hidden md:flex items-center shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(isSignedIn ? '/dashboard' : '/register')}
              className="rounded-lg bg-academic-blue px-4 py-2 text-sm font-medium text-white hover:bg-academic-blue-hover transition-colors whitespace-nowrap shrink-0"
            >
              {isSignedIn ? 'Open Dashboard' : 'Get Started'}
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={mobileMenuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 text-slate-700"
          >
            {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-3">
            <a
              href="#how-it-works"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              How It Works
            </a>
            <a
              href="#features"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              Features
            </a>
            <a
              href="#audiences"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              Institutions
            </a>
            <a
              href="#faq"
              onClick={() => setMobileMenuOpen(false)}
              className="block py-2 text-sm font-medium text-slate-700"
            >
              FAQ
            </a>
            <div className="pt-2 border-t border-slate-100 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onNavigate(isSignedIn ? '/dashboard' : '/register')}
                className="w-full rounded-lg bg-academic-blue px-4 py-2.5 text-sm font-medium text-white"
              >
                {isSignedIn ? 'Open Dashboard' : 'Get Started'}
              </button>
              {!isSignedIn && (
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="w-full rounded-lg border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-800"
                >
                  Sign In
                </button>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="flex-1">
        {/* Hero Section */}
        <section className="mx-auto max-w-6xl px-4 pt-12 pb-16 sm:px-6 lg:px-8 lg:pt-16 lg:pb-24">
          <div className="grid gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-sm font-medium text-academic-teal">
                Learn. Connect. Excel.
              </p>
              <h1
                className="mt-3 font-semibold tracking-tight text-slate-900"
                style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.5rem)', lineHeight: 1.08 }}
              >
                Teaching and Learning, Without Boundaries.
              </h1>
              <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
                One platform for live lectures, interactive classrooms, learning materials and meaningful academic collaboration.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate(isSignedIn ? '/dashboard' : '/register')}
                  className="inline-flex items-center gap-2 rounded-lg bg-academic-blue px-5 py-3 text-sm font-medium text-white hover:bg-academic-blue-hover transition-colors whitespace-nowrap shrink-0"
                >
                  Get Started
                  <ArrowRight className="h-4 w-4" />
                </button>
                <a
                  href="#features"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-5 py-3 text-sm font-medium text-slate-800 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0"
                >
                  Explore Lectiva
                </a>
                <PWAInstallButton />
              </div>

              <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-slate-500">
                <span>Free access</span>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/login')}
                  className="font-medium text-slate-700 underline underline-offset-4 hover:text-academic-blue"
                >
                  Sign in to existing account
                </button>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/join')}
                  className="font-medium text-slate-700 underline underline-offset-4 hover:text-academic-blue"
                >
                  Join with code
                </button>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[280px] overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                <img
                  src="/src/assets/images/hero_lectiva_classroom_1798476548643.jpg"
                  alt="Modern international university lecture room with daylight and oak desks"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        {/* How It Works */}
        <section id="how-it-works" className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="max-w-2xl">
              <p className="text-sm font-medium text-academic-blue">How Lectiva works</p>
              <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
                From course setup to live academic sessions
              </h2>
            </div>

            <div className="mt-10 grid gap-8 md:grid-cols-3">
              <div className="border-t border-slate-300 pt-5">
                <p className="font-mono text-xs text-slate-500 tabular-nums">01</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">Create your workspace</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Register independently as an educator, launch an isolated institution workspace, or join directly as a student with a course invitation.
                </p>
              </div>
              <div className="border-t border-slate-300 pt-5">
                <p className="font-mono text-xs text-slate-500 tabular-nums">02</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">Structure courses and enrolment</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Organise modules, upload materials, publish assignments and timed quizzes, and invite learners via links, joining codes, or manual enrolment.
                </p>
              </div>
              <div className="border-t border-slate-300 pt-5">
                <p className="font-mono text-xs text-slate-500 tabular-nums">03</p>
                <h3 className="mt-2 text-lg font-semibold text-slate-900">Teach live and track progress</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  Conduct interactive classes with whiteboard collaboration, live polls, attendance logging, moderated Q&amp;A, and session recordings.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Interactive Showcase */}
        <section id="features" className="mx-auto max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-medium text-academic-teal">Platform overview</p>
            <h2 className="mt-2 text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
              Built for real classrooms, coursework, and academic governance
            </h2>
          </div>

          <div
            role="tablist"
            aria-label="Lectiva platform modules"
            className="mt-8 inline-flex flex-wrap gap-1 rounded-lg bg-slate-100 p-1"
          >
            {SHOWCASE_TABS.map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 sm:text-sm ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-8 grid gap-10 lg:grid-cols-12 lg:items-stretch">
            <div className="lg:col-span-5 flex flex-col justify-center">
              <h3 className="text-xl font-semibold text-slate-900 sm:text-2xl">
                {activeShowcase.title}
              </h3>
              <p className="mt-3 text-sm leading-relaxed text-slate-600 sm:text-base">
                {activeShowcase.summary}
              </p>
              <ul className="mt-6 space-y-3 border-t border-slate-200 pt-5 text-sm text-slate-700">
                {activeShowcase.points.map((pt) => (
                  <li key={pt} className="leading-relaxed">
                    {pt}
                  </li>
                ))}
              </ul>
              <div className="mt-7">
                <button
                  type="button"
                  onClick={() => onNavigate(isSignedIn ? '/dashboard' : '/register')}
                  className="inline-flex items-center gap-2 text-sm font-medium text-academic-blue hover:underline underline-offset-4"
                >
                  Open {activeShowcase.label}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
            <div className="lg:col-span-7">
              <div className="aspect-[16/10] w-full overflow-hidden rounded-2xl border border-slate-200 bg-slate-100">
                <img
                  src={activeShowcase.image}
                  alt={activeShowcase.imageAlt}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
              </div>
            </div>
          </div>

          {/* Core Capabilities Grid */}
          <div className="mt-16 grid gap-x-8 gap-y-10 border-t border-slate-200 pt-12 sm:grid-cols-2 lg:grid-cols-3">
            {[
              {
                icon: Video,
                title: 'Virtual Classrooms',
                desc: 'LiveKit-backed video architecture with waiting rooms, locks, active speaker prioritization, and 300-participant design target.',
              },
              {
                icon: PenTool,
                title: 'Interactive Whiteboard',
                desc: 'Real-time synced drawing, shapes, highlighter, eraser, undo, snapshot export, and teacher-granted student editing rights.',
              },
              {
                icon: Radio,
                title: 'Four Session Modes',
                desc: 'Switch seamlessly between Lecture, Discussion, Q&A question queues, and Break mode without restarting the session.',
              },
              {
                icon: ClipboardCheck,
                title: 'Assignments & Quizzes',
                desc: 'Collect written or link submissions, track late work, grade with feedback, and auto-grade timed MCQ and true/false quizzes.',
              },
              {
                icon: Calendar,
                title: 'Timezone-Aware Scheduling',
                desc: 'Schedule one-time or recurring lectures with automatic reminders and Africa/Lagos default regional support.',
              },
              {
                icon: ShieldCheck,
                title: 'Attendance & Audit Logs',
                desc: 'Capture join times, durations, late arrivals, and early departures with audited teacher correction records.',
              },
              {
                icon: FileText,
                title: 'Learning Materials',
                desc: 'Organise PDFs, slides, documents, images, and lecture video links by course module with download permissions.',
              },
              {
                icon: Layers,
                title: 'Live Polls & Chat',
                desc: 'Run anonymous or identified polls with live percentage breakdowns alongside moderated chat and teacher announcements.',
              },
              {
                icon: Mic,
                title: 'Structured Recordings',
                desc: 'Manage recording consent, live indicators, processing statuses, and access-controlled publishing to enrolled cohorts.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div key={item.title} className="space-y-2">
                  <Icon className="h-5 w-5 text-academic-blue" aria-hidden="true" />
                  <h4 className="text-base font-semibold text-slate-900">{item.title}</h4>
                  <p className="text-sm leading-relaxed text-slate-600">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Audiences */}
        <section id="audiences" className="border-y border-slate-200 bg-slate-50 py-16 sm:py-20">
          <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
            <div className="grid gap-8 lg:grid-cols-3">
              <div className="rounded-xl border border-slate-200 bg-white p-7 flex flex-col">
                <BookOpen className="h-5 w-5 text-academic-blue" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-semibold text-slate-900">For Teachers</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">
                  Run independent courses or teach across multiple institutions. Generate joining codes, manage live sessions, grade coursework, and monitor attendance from one clear dashboard.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/register?role=teacher')}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-academic-blue hover:underline underline-offset-4"
                >
                  Join as an Educator
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-7 flex flex-col">
                <Layers className="h-5 w-5 text-academic-teal" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-semibold text-slate-900">For Institutions</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">
                  Launch a dedicated organization workspace for your school, college, or university. Invite staff, oversee courses and classrooms, and keep academic records strictly isolated.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/register?role=institution_admin')}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-academic-teal hover:underline underline-offset-4"
                >
                  Register an Institution
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <div className="rounded-xl border border-slate-200 bg-white p-7 flex flex-col">
                <Users className="h-5 w-5 text-slate-800" aria-hidden="true" />
                <h3 className="mt-4 text-lg font-semibold text-slate-900">For Students</h3>
                <p className="mt-2 flex-1 text-sm leading-relaxed text-slate-600">
                  Access live lectures, raise your hand during Q&amp;A, submit assignments before deadlines, take timed quizzes, and revisit published recordings across all your enrolled courses.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/register?role=student')}
                  className="mt-6 inline-flex items-center gap-1.5 text-sm font-medium text-slate-900 hover:underline underline-offset-4"
                >
                  Create Student Account
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="mx-auto max-w-4xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
          <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
            Frequently asked questions
          </h2>
          <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q} className="py-5">
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 text-left"
                  >
                    <span className="text-base font-medium text-slate-900">{item.q}</span>
                    <ChevronDown
                      className={`h-5 w-5 shrink-0 text-slate-500 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 max-w-3xl">{item.a}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-center sm:justify-between sm:px-6 lg:px-8">
          <div className="space-y-1.5">
            <BrandLogo compact />
            <p className="text-xs text-slate-500">
              Learn. Connect. Excel. <span aria-hidden="true">·</span> Built by CoreStack Digital.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs font-medium text-slate-600">
            <button type="button" onClick={() => onNavigate('/login')} className="hover:text-slate-900">
              Sign In
            </button>
            <button type="button" onClick={() => onNavigate('/register')} className="hover:text-slate-900">
              Get Started
            </button>
            <button type="button" onClick={() => onNavigate('/join')} className="hover:text-slate-900">
              Join Classroom
            </button>
            <a href="#faq" className="hover:text-slate-900">
              FAQ
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
};
