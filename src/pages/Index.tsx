import { Link, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import { useUser } from "@/context/UserContext";
import { Button } from "@/components/ui/button";
import { BarChart3, TrendingUp, Bot, ArrowRight, Sparkles, Globe, MessageCircle, MessagesSquare, Search, CheckCircle2, Building2, Users, ShieldCheck } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import LeslieAvatar from "@/components/LeslieAvatar";
import leslieFullBody from "@/assets/leslie-fullbody.png";
import LandingLandscape from "@/components/LandingLandscape";
import logoAsset from "@/assets/leslie-ai-norgejobs-logo.png.asset.json";
import { supabase } from "@/integrations/supabase/client";
import {
  type LeslieStats,
  STATIC_STATS_FALLBACK,
  hasStatNumbers,
  readCachedStats,
  writeCachedStats,
  showNewestJobs,
  mergeStats,
} from "@/data/statsFallback";

// Feature flag for testimonials section (flip to true once we have real ones)
const SHOW_TESTIMONIALS = false;

/** Lightweight count-up: animates from 0 → value over ~1s using rAF. */
function CountUp({ value, locale }: { value: number | null; locale: string }) {
  const [display, setDisplay] = useState(0);
  useEffect(() => {
    if (value == null) return;
    const start = performance.now();
    const duration = 1000;
    let raf = 0;
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      // ease-out cubic
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(Math.round(value * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);
  if (value == null) return <span>—</span>;
  return <span>{display.toLocaleString(locale)}</span>;
}

const Index = () => {
  const navigate = useNavigate();
  const { user } = useUser();
  const { t, i18n } = useTranslation();
  // Start from the browser's last good copy (or the baked-in floor) so the
  // counters are never empty, then refresh from the live endpoint.
  const [stats, setStats] = useState<LeslieStats>(() => readCachedStats() ?? STATIC_STATS_FALLBACK);

  useEffect(() => {
    let cancelled = false;
    // Hard client-side cap so a hanging backend never blocks the page.
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    supabase.functions
      .invoke("get-leslie-stats", { signal: controller.signal })
      .then(({ data, error }) => {
        if (cancelled || error) return;
        const fresh = data as LeslieStats | null;
        if (hasStatNumbers(fresh)) {
          setStats((previous) => {
            const merged = mergeStats(previous, fresh);
            writeCachedStats(merged);
            return merged;
          });
        }
      })
      .catch(() => {})
      .finally(() => clearTimeout(timer));
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, []);

  // The catalogue is for signed-in users only: the search field keeps what the visitor
  // typed for this browser tab and leads to registration.
  const [query, setQuery] = useState("");
  const submitSearch = (e: FormEvent) => {
    e.preventDefault();
    const text = query.trim();
    try { if (text) sessionStorage.setItem("leslie_pending_search", text); } catch { /* private mode */ }
    navigate("/signup");
  };

  useEffect(() => {
    if (user.isAuthenticated && user.hasCompletedOnboarding) {
      navigate("/dashboard");
    }
  }, [user, navigate]);

  const currentLang = i18n.resolvedLanguage === "en" ? "en" : "cs";
  const numberLocale = currentLang === "cs" ? "cs-CZ" : "en-US";

  // Keep <html lang> in sync with active language
  useEffect(() => {
    if (typeof document !== "undefined") {
      document.documentElement.lang = currentLang;
    }
  }, [currentLang]);

  const features = [
    { icon: Bot, title: t("landing.feat1Title"), desc: t("landing.feat1Desc") },
    { icon: Sparkles, title: t("landing.feat2Title"), desc: t("landing.feat2Desc") },
    { icon: Globe, title: t("landing.feat3Title"), desc: t("landing.feat3Desc") },
    { icon: MessageCircle, title: t("landing.feat4Title"), desc: t("landing.feat4Desc") },
  ];

  // Leslie is the only working guide; the others are announced, not selectable yet.
  const guides = [
    { name: "Leslie", role: t("landing.guideLeslie"), main: true },
    { name: "Max", role: t("landing.guideMax"), main: false },
    { name: "Erik", role: t("landing.guideErik"), main: false },
    { name: "Nora", role: t("landing.guideNora"), main: false },
  ];

  // Show the real catalog size; enrichment progress is shown as a subtitle.
  const jobCount = stats.total_active_jobs ?? stats.quality_active_jobs ?? STATIC_STATS_FALLBACK.total_active_jobs ?? 0;
  const qualityCount = stats.quality_active_jobs ?? null;
  const companies = stats.active_companies ?? STATIC_STATS_FALLBACK.active_companies ?? 0;
  const countries = stats.countries_covered ?? STATIC_STATS_FALLBACK.countries_covered ?? 0;
  const sources = stats.active_sources ?? 9;

  const steps = [
    { num: "1", icon: MessagesSquare, title: t("landing.step1Title"), desc: t("landing.step1Desc") },
    {
      num: "2",
      icon: Search,
      title: t("landing.step2Title"),
      desc: t("landing.step2Desc", { sources, companies: companies ?? "—" }),
    },
    { num: "3", icon: CheckCircle2, title: t("landing.step3Title"), desc: t("landing.step3Desc") },
  ];

  // "Updated X minutes ago" caption
  const updatedCaption = (() => {
    if (!stats?.last_ingest_run) return null;
    const ts = new Date(stats.last_ingest_run).getTime();
    if (Number.isNaN(ts)) return null;
    const minutes = Math.max(0, Math.round((Date.now() - ts) / 60000));
    if (minutes < 1) return t("landing.updatedJustNow");
    return t("landing.updatedAgo", { minutes });
  })();

  return (
    <div className="min-h-screen">
      {/* Hero */}
      <section className="relative overflow-hidden landing-hero">
        <LandingLandscape />

        {/* Top navigation */}
        <header className="relative z-20 max-w-6xl mx-auto px-4 pt-4 flex flex-wrap items-center gap-x-6 gap-y-3">
          <Link to="/" className="landing-logo-plate shrink-0">
            <img src={logoAsset.url} alt="Leslie AI by Norgejobs – Beyond Borders" width={900} height={271} className="h-10 md:h-12 w-auto" />
          </Link>
          <nav className="hidden md:flex items-center gap-5 text-sm font-medium text-primary-foreground" aria-label={t("landing.navLabel")}>
            <a href="#search" className="hover:underline underline-offset-4">{t("landing.navSearch")}</a>
            <a href="#chance" className="hover:underline underline-offset-4">{t("landing.navChance")}</a>
            <a href="#how" className="hover:underline underline-offset-4">{t("landing.navHow")}</a>
          </nav>
          <div className="ml-auto flex flex-wrap items-center justify-end gap-x-1 gap-y-2 text-sm">
            <Link
              to="/for-employers"
              data-testid="employer-entry"
              className="px-2 py-1 rounded font-medium text-primary-foreground hover:underline underline-offset-4"
            >
              {t("landing.forCompanies")}
            </Link>
            <span className="text-primary-foreground/30">|</span>
            <button
              onClick={() => i18n.changeLanguage("cs")}
              className={`px-2 py-1 rounded transition ${currentLang === "cs" ? "text-primary-foreground font-semibold" : "text-primary-foreground/75 hover:text-primary-foreground/90"}`}
              aria-label="Čeština"
            >
              CS
            </button>
            <span className="text-primary-foreground/30">|</span>
            <button
              onClick={() => i18n.changeLanguage("en")}
              className={`px-2 py-1 rounded transition ${currentLang === "en" ? "text-primary-foreground font-semibold" : "text-primary-foreground/75 hover:text-primary-foreground/90"}`}
              aria-label="English"
            >
              EN
            </button>
            <Button
              variant="outline"
              className="hidden sm:inline-flex ml-2 rounded-full border-primary-foreground/60 landing-panel-soft text-primary-foreground hover:bg-primary-foreground/20 hover:text-primary-foreground font-semibold"
              onClick={() => navigate("/login")}
            >
              {t("landing.navLogin")}
            </Button>
            <Button
              className="hidden sm:inline-flex rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 font-bold"
              onClick={() => navigate("/signup")}
            >
              {t("landing.navStart")}
            </Button>
          </div>
        </header>

        <div className="relative max-w-6xl mx-auto px-4 pt-8 md:pt-10 pb-8 md:pb-10">
          <div className="flex flex-col md:flex-row items-center gap-6 md:gap-10">
            {/* Leslie */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              transition={{ duration: 0.7, delay: 0.2 }}
              className="flex-shrink-0 hidden md:block"
            >
              <img
                src={leslieFullBody}
                alt="Leslie AI"
                width={768}
                height={1376}
                className="relative w-52 lg:w-64 h-auto drop-shadow-2xl select-none"
                draggable={false}
              />
            </motion.div>
            <div className="flex-shrink-0 md:hidden">
              <LeslieAvatar shape="circle" className="w-32 h-32 ring-4 ring-primary-foreground/20 shadow-2xl" />
            </div>

            {/* Text + search */}
            <motion.div
              initial={{ opacity: 0, y: 30 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.7 }}
              className="text-center md:text-left flex-1 min-w-0 landing-hero__text"
            >
              <div className="inline-flex items-center px-4 py-1.5 rounded-full landing-panel-soft border border-primary-foreground/60 text-primary-foreground text-sm mb-4">
                {t("landing.heroBadge")}
              </div>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-5xl font-bold text-primary-foreground leading-tight mb-4">
                {t("landing.heroTitle1")}{" "}
                <span className="md:block">
                  {t("landing.heroTitle2")}{" "}
                  <span className="landing-accent-word">{t("landing.heroTitleAccent")}</span>
                </span>
              </h1>

              <p className="text-base md:text-lg text-primary-foreground max-w-xl mx-auto md:mx-0 mb-5">
                {t("landing.heroIntro")}
              </p>

              <form
                id="search"
                role="search"
                onSubmit={submitSearch}
                className="landing-search flex items-center gap-2 rounded-full p-1.5 pl-4 max-w-xl mx-auto md:mx-0 scroll-mt-24"
              >
                <Search className="w-5 h-5 shrink-0" aria-hidden="true" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  maxLength={120}
                  placeholder={t("landing.searchPlaceholder")}
                  aria-label={t("landing.searchPlaceholder")}
                  className="flex-1 min-w-0 bg-transparent py-2 text-base outline-none placeholder:text-navy/70"
                />
                <Button type="submit" className="rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 font-bold px-4 sm:px-6 shrink-0">
                  <Search className="w-4 h-4 sm:mr-2" aria-hidden="true" />
                  <span className="hidden sm:inline">{t("landing.searchBtn")}</span>
                  <span className="sr-only sm:hidden">{t("landing.searchBtn")}</span>
                </Button>
              </form>

              <div className="mt-4 flex flex-col gap-3 sm:hidden">
                <Button size="lg" className="rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 font-bold" onClick={() => navigate("/signup")}>
                  {t("landing.navStart")}
                  <ArrowRight className="w-5 h-5 ml-2" />
                </Button>
                <Button size="lg" variant="outline" className="rounded-full border-primary-foreground/60 landing-panel-soft text-primary-foreground hover:bg-primary-foreground/20 hover:text-primary-foreground font-bold" onClick={() => navigate("/login")}>
                  {t("landing.navLogin")}
                </Button>
              </div>
            </motion.div>
          </div>

          {/* Market statistics — live figures from the server snapshot */}
          <div className="relative mt-6 rounded-2xl landing-panel border px-4 py-4 md:px-6" data-testid="landing-stats">
            <dl className="grid grid-cols-2 lg:grid-cols-5 gap-x-4 gap-y-4 text-center lg:text-left lg:divide-x lg:divide-primary-foreground/15">
              <div className="lg:pr-4">
                <dd className="font-display font-bold text-primary-foreground text-3xl md:text-4xl leading-none">
                  <CountUp value={jobCount} locale={numberLocale} />
                </dd>
                <dt className="mt-1 text-primary-foreground/85 text-sm">{t("landing.statsActive")}</dt>
                {qualityCount != null && jobCount != null && qualityCount < jobCount && (
                  <div className="mt-0.5 text-primary-foreground/75 text-xs">{t("landing.qualitySubtitle", { count: qualityCount })}</div>
                )}
              </div>
              {showNewestJobs(stats) && (
                <div data-testid="newest-jobs-counter" className="lg:px-4 min-w-0">
                  <dd className="font-display font-bold text-primary-foreground text-3xl md:text-4xl leading-none whitespace-nowrap">
                    +{stats.jobs_today?.toLocaleString(numberLocale)}
                  </dd>
                  <dt className="mt-1 text-primary-foreground/85 text-sm">{t("landing.newJobsLast24Hours")}</dt>
                </div>
              )}
              <div className="lg:px-4">
                <dd className="font-display font-bold text-primary-foreground text-3xl md:text-4xl leading-none">
                  <CountUp value={countries} locale={numberLocale} />
                </dd>
                <dt className="mt-1 text-primary-foreground/85 text-sm">{t("landing.countriesLabel")}</dt>
              </div>
              <div className="lg:px-4">
                <dd className="font-display font-bold text-primary-foreground text-3xl md:text-4xl leading-none">
                  <CountUp value={companies} locale={numberLocale} />
                </dd>
                <dt className="mt-1 text-primary-foreground/85 text-sm">{t("landing.employersLabel")}</dt>
              </div>
              {updatedCaption && (
                <div className="col-span-2 lg:col-span-1 lg:pl-4 flex items-center justify-center lg:justify-start gap-2 text-sm text-primary-foreground/85">
                  <span className="w-2.5 h-2.5 rounded-full bg-primary-foreground shrink-0" aria-hidden="true" />
                  {updatedCaption}
                </div>
              )}
            </dl>
          </div>
        </div>
      </section>

      {/* Jak to funguje — 3 steps */}
      <section id="how" className="py-16 md:py-20 bg-background scroll-mt-6">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-10">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-foreground mb-3">
              {t("landing.howTitle")}
            </h2>
            <p className="text-muted-foreground text-lg">{t("landing.howSubtitle")}</p>
          </div>

          <div className="grid md:grid-cols-3 gap-6">
            {steps.map((s, i) => (
              <motion.div
                key={s.num}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="landing-card p-7 relative"
              >
                <div className="flex items-center gap-3 mb-4">
                  <span className="font-display font-bold text-lg leading-none w-9 h-9 rounded-full bg-accent-gradient text-accent-foreground flex items-center justify-center shrink-0">
                    {s.num}
                  </span>
                  <div className="w-10 h-10 rounded-lg bg-primary-foreground/5 border border-border flex items-center justify-center">
                    <s.icon className="w-5 h-5 text-red-accent" />
                  </div>
                </div>
                <h3 className="font-display font-semibold text-foreground mb-2 text-lg">
                  {s.title}
                </h3>
                <p className="text-sm text-foreground/90 leading-relaxed">{s.desc}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Preview cards: features that open after registration. No figures are shown here. */}
      <section id="chance" className="pb-16 md:pb-20 bg-background scroll-mt-6">
        <div className="max-w-6xl mx-auto px-4">
          <div className="grid md:grid-cols-2 gap-6">
            <div className="landing-card overflow-hidden flex flex-col" data-testid="preview-chance">
              <div className="bg-navy-gradient text-primary-foreground px-6 py-5 flex items-center gap-4">
                <BarChart3 className="w-10 h-10 shrink-0" aria-hidden="true" />
                <div>
                  <h2 className="font-display text-2xl font-bold">{t("landing.chanceTitle")}</h2>
                  <p className="text-primary-foreground/90">{t("landing.chanceSub")}</p>
                </div>
              </div>
              <div className="p-6 flex flex-col gap-4 flex-1">
                <p className="text-foreground/90">{t("landing.chanceDesc")}</p>
                <Link to="/signup" className="mt-auto font-bold text-red-accent hover:underline underline-offset-4 inline-flex items-center gap-1">
                  {t("landing.chanceLink")} <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
              </div>
            </div>
            <div className="landing-card p-6 flex flex-col gap-4" data-testid="preview-plan">
              <h2 className="font-display text-2xl font-bold text-foreground flex items-center gap-3">
                <TrendingUp className="w-7 h-7 text-red-accent shrink-0" aria-hidden="true" />
                {t("landing.planTitle")}
              </h2>
              <p className="text-foreground/90">{t("landing.planDesc")}</p>
              <Button asChild className="mt-auto rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 font-bold">
                <Link to="/signup">{t("landing.planBtn")}</Link>
              </Button>
            </div>
          </div>

          <div className="text-center mt-14 mb-8">
            <p className="text-red-accent font-bold mb-1">{t("landing.guideKicker")}</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-foreground mb-3">{t("landing.guideTitle")}</h2>
            <p className="text-foreground/90 max-w-xl mx-auto">{t("landing.guideSub")}</p>
          </div>
          <ul className="grid grid-cols-2 lg:grid-cols-4 gap-4" data-testid="preview-guides">
            {guides.map((g) => (
              <li key={g.name} className={`landing-card p-4 flex flex-col gap-3 ${g.main ? "ring-2 ring-red-accent" : ""}`}>
                {g.main ? (
                  <LeslieAvatar shape="circle" className="w-20 h-20 mx-auto" />
                ) : (
                  <div className="w-20 h-20 mx-auto rounded-full bg-background border border-border flex items-center justify-center font-display text-3xl font-bold text-foreground" aria-hidden="true">
                    {g.name[0]}
                  </div>
                )}
                <div>
                  <h3 className="font-display text-xl font-bold text-foreground">{g.name}</h3>
                  <p className="text-sm text-foreground/90">{g.role}</p>
                </div>
                <span className={`mt-auto self-start text-xs font-bold px-2.5 py-1 rounded-full ${g.main ? "bg-accent-gradient text-accent-foreground" : "bg-background text-foreground border border-border"}`}>
                  {g.main ? t("landing.guideMain") : t("landing.guideSoon")}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Testimonials (hidden behind feature flag until we have real ones) */}
      {SHOW_TESTIMONIALS && (
        <section className="py-20 bg-card border-t border-border">
          <div className="max-w-5xl mx-auto px-4">
            <h2 className="font-display text-3xl md:text-4xl font-bold text-foreground mb-10 text-center">
              {t("landing.testimonialsTitle")}
            </h2>
            <div className="grid md:grid-cols-3 gap-6">
              {/* Testimonial cards rendered here once data is available */}
            </div>
          </div>
        </section>
      )}

      {/* Features */}
      <section className="pb-16 md:pb-20 bg-background">
        <div className="max-w-6xl mx-auto px-4">
          <div className="text-center mb-10">
            <p className="text-red-accent font-bold mb-1">{t("landing.featuresKicker")}</p>
            <h2 className="font-display text-3xl md:text-4xl font-bold text-foreground mb-3">
              {t("landing.featuresTitle")}
            </h2>
            <p className="text-muted-foreground text-lg">
              {t("landing.featuresSub")}
            </p>
          </div>

          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {features.map((f, i) => (
              <motion.div
                key={f.title}
                initial={{ opacity: 0, y: 20 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.1 }}
                className="landing-card p-5 flex items-start gap-4"
              >
                <f.icon className="w-9 h-9 text-red-accent shrink-0" strokeWidth={1.75} aria-hidden="true" />
                <div>
                  <h3 className="font-display font-bold text-foreground mb-1">{f.title}</h3>
                  <p className="text-sm text-foreground/90">{f.desc}</p>
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* CTA */}
      <section className="px-4 pb-16 bg-background">
        <div className="max-w-6xl mx-auto rounded-3xl bg-navy-gradient px-6 py-14 text-center shadow-xl">
          <LeslieAvatar
            shape="circle"
            className="w-20 h-20 mx-auto mb-6 border-2 border-primary-foreground/20 block"
          />
          <h2 className="font-display text-3xl md:text-4xl font-bold text-primary-foreground mb-4">
            {t("landing.ctaReadyTitle")}
          </h2>
          <p className="text-primary-foreground/85 text-lg mb-8">
            {t("landing.ctaReadySub")}
          </p>
          <Button
            size="lg"
            className="rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 text-[19px] font-bold px-10"
            onClick={() => navigate("/signup")}
          >
            {t("landing.ctaReadyBtn")}
            <ArrowRight className="w-5 h-5 ml-2" />
          </Button>
        </div>
      </section>

      {/* Pro firmy — vstup do existujícího firemního účtu (/for-employers) */}
      <section className="px-4 pb-16 bg-background">
        <div className="max-w-3xl mx-auto landing-card px-6 py-10 text-center">
          <p className="text-red-accent font-semibold uppercase tracking-wider text-xs mb-3">
            {t("landing.employerSectionKicker")}
          </p>
          <h2 className="font-display text-2xl md:text-3xl font-bold text-foreground mb-5">
            {t("landing.employerSectionTitle")}
          </h2>
          <ul className="space-y-2 mb-7">
            {[
              { icon: Building2, text: t("landing.employerSectionLine1") },
              { icon: Users, text: t("landing.employerSectionLine2") },
              { icon: ShieldCheck, text: t("landing.employerSectionLine3") },
            ].map((line) => (
              <li key={line.text} className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                <line.icon className="w-4 h-4 text-red-accent shrink-0" />
                <span>{line.text}</span>
              </li>
            ))}
          </ul>
          <Button
            asChild
            size="lg"
            className="rounded-full bg-accent-gradient text-accent-foreground hover:opacity-90 text-[19px] font-bold px-10"
          >
            <Link to="/for-employers" data-testid="employer-cta">
              {t("landing.employerSectionBtn")}
              <ArrowRight className="w-5 h-5 ml-2" />
            </Link>
          </Button>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-card border-t border-border py-8">
        <div className="max-w-3xl mx-auto px-4 text-center space-y-3">
          <img src={logoAsset.url} alt="Leslie AI by Norgejobs – Beyond Borders" width={900} height={271} loading="lazy" className="h-12 w-auto mx-auto landing-logo-plate" />
          <p className="text-xs text-muted-foreground leading-relaxed">
            {t("landing.footerBetaNote")}
          </p>
          <p className="text-xs text-muted-foreground/80">
            {t("landing.footerBuiltSolo")}
          </p>
          <p className="text-[11px] text-muted-foreground/60">© 2026 Leslie AI</p>
        </div>
      </footer>
    </div>
  );
};

export default Index;
