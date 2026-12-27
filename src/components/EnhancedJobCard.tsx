import { useState, useMemo } from "react";
import { motion } from "framer-motion";
import { MapPin, Banknote, Briefcase, Sparkles, ExternalLink, FileText, Heart, ChevronDown, ChevronUp, TrendingUp, TrendingDown, AlertTriangle, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import type { EnhancedJob } from "@/utils/jobMatching";
import { parseSalaryRange, getMultiCurrencyDisplay, formatCurrency, convertCurrency, formatSalaryWithEur, type CurrencyCode } from "@/utils/currency";
import { getCostOfLivingInsight } from "@/utils/costOfLiving";
import RealValueInsight from "@/components/RealValueInsight";
import SmartMatchScore from "@/components/SmartMatchScore";
import MarketHeatIndex from "@/components/MarketHeatIndex";
import SkillBooster from "@/components/SkillBooster";
import LanguageTestDialog from "@/components/LanguageTestDialog";
import DimensionBreakdown from "@/components/DimensionBreakdown";
import UnknownEngine from "@/components/UnknownEngine";
import InfoTooltip from "@/components/InfoTooltip";
import JobActionBar from "@/components/JobActionBar";
import ReportJobButton from "@/components/ReportJobButton";
import { calculateSmartMatch } from "@/utils/smartMatch";
import { calculateDimensionMatch, detectUnknowns } from "@/utils/dimensionMatching";
import { defaultJobDimensions } from "@/types/candidateDimensions";
import { generateBoostSuggestions } from "@/utils/skillBooster";
import { useUser } from "@/context/UserContext";
import { toCzechPill } from "@/utils/reasonLabels";
import { Link } from "react-router-dom";
import { employerSlugFromUrl } from "@/lib/employerJobs";
import { useEmployerCompany } from "@/hooks/useEmployerCompany";
import { TRUST_LABELS } from "@/lib/companies";
import { formatViews, registerJobView } from "@/utils/jobViews";
import { useTranslation } from "react-i18next";
import { usePayReference } from "@/hooks/usePayReference";
import { buildPayLine } from "@/lib/jobPay";
import { jobTags } from "@/lib/jobFacts";
import type { CatalogFacts } from "@/hooks/useLiveMatches";

interface EnhancedJobCardProps {
  job: EnhancedJob;
  index: number;
  userCurrency?: CurrencyCode;
  onGenerateCoverLetter?: (job: EnhancedJob) => void;
  onSaveJob?: (job: EnhancedJob) => void;
}

const DIMENSION_LABELS: Record<string, string> = {
  role_match: "Role",
  location_match: "Lokace",
  seasonality_match: "Sezónnost",
  language_match: "Jazyk",
  salary_match: "Plat",
};

const COMPANY_SIGNAL_BADGE: Record<string, { label: string; className: string }> = {
  established: { label: "Ověřená firma", className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30" },
  growing: { label: "Rostoucí firma", className: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30" },
  unknown: { label: "Méně známá", className: "bg-muted text-muted-foreground border-border" },
  warning: { label: "Pozor!", className: "bg-destructive/15 text-destructive border-destructive/40" },
};

const dimColor = (n: number) =>
  n >= 70 ? "bg-emerald-500" : n >= 40 ? "bg-amber-500" : "bg-red-500";

const EnhancedJobCard = ({ job, index, userCurrency = "CZK", onGenerateCoverLetter, onSaveJob }: EnhancedJobCardProps) => {
  const [expanded, setExpanded] = useState(false);
  const [dimensionsOpen, setDimensionsOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const [langTestOpen, setLangTestOpen] = useState(false);
  const [langTestLang, setLangTestLang] = useState("English");
  const { activeAvatars, user } = useUser();
  const activeAvatar = activeAvatars[0] ?? null;

  const jobExtras = job as EnhancedJob & {
    scoreDimensions?: Record<string, number> | null;
    warnings?: string[];
    companySignal?: string | null;
    sourcePortal?: string;
    catalog?: CatalogFacts | null;
    category?: string | null;
    catalogJobId?: string | null;
    viewCount?: number;
  };
  const catalog = jobExtras.catalog ?? null;
  const { i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || "cs").startsWith("en") ? "en" : "cs";
  const payRef = usePayReference();
  const payLine = useMemo(() => buildPayLine({
    salaryText: catalog?.salary ?? (job.salary && !/not specified/i.test(job.salary) ? job.salary : null),
    salaryMin: catalog?.salary_min,
    salaryMax: catalog?.salary_max,
    currency: catalog?.currency,
    country: catalog?.country ?? job.country,
    category: catalog?.display_category ?? jobExtras.category ?? null,
    ratesCzk: payRef.ratesCzk,
    minimumWages: payRef.minimumWages,
  }), [catalog, job.salary, job.country, jobExtras.category, payRef]);
  const tags = useMemo(() => catalog ? jobTags({
    beginnerFriendly: catalog.beginner_friendly,
    englishOk: catalog.english_ok,
    accommodation: catalog.accommodation, languages: catalog.languages_required, benefitTags: catalog.benefit_tags,
    seasonKind: catalog.season_kind,
    seasonYears: catalog.season_years,
  }, lang) : [], [catalog, lang]);
  const scoreDimensions = jobExtras.scoreDimensions ?? null;
  const jobWarnings = Array.isArray(jobExtras.warnings) ? jobExtras.warnings : [];
  const companySignalKey = jobExtras.companySignal ?? null;
  const companySignalBadge = companySignalKey ? COMPANY_SIGNAL_BADGE[companySignalKey] ?? null : null;

  const scoreColor = job.matchScore >= 80
    ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/30"
    : job.matchScore >= 60
    ? "text-amber-500 bg-amber-500/10 border-amber-500/30"
    : "text-red-500 bg-red-500/10 border-red-500/30";

  const scoreLabel = job.matchScore >= 80 ? "Great Match" : job.matchScore >= 60 ? "Good Match" : "Low Match";

  const parsedRaw = parseSalaryRange(job.salary);
  // Treat near-zero / nonsense salaries as "not specified"
  const hasRealSalary = !!parsedRaw && (parsedRaw.max ?? parsedRaw.min ?? 0) > 100;
  const parsed = hasRealSalary ? parsedRaw : null;

  const costInsight = useMemo(() => {
    if (!parsed) return null;
    return getCostOfLivingInsight(job.country, job.title, parsed.min, parsed.max);
  }, [job.country, job.title, parsed?.min, parsed?.max]);

  // Location: drop empty / "—" city
  const cleanCity = job.city && job.city.trim() && job.city.trim() !== "—" ? job.city.trim() : null;
  const cleanCountry = job.country && job.country.trim() && job.country.trim() !== "—" ? job.country.trim() : null;
  const locationDisplay = [cleanCity, cleanCountry].filter(Boolean).join(", ") || "Neuvedeno";

  // URL safety
  const rawUrl = job.sourceUrl || "";
  const employerSlug = employerSlugFromUrl(rawUrl);
  const { data: employerCompany } = useEmployerCompany(employerSlug);
  const validUrl = employerSlug ? rawUrl :
    rawUrl &&
    /^https?:\/\//i.test(rawUrl) &&
    !/lovableproject\.com/i.test(rawUrl) &&
    !/lovable\.app/i.test(rawUrl)
      ? rawUrl
      : null;

  // Real view counter — the count arrives with the card; a click is deduped 1/user/day via RPC.
  const [viewCount, setViewCount] = useState(jobExtras.viewCount ?? 0);

  const handleViewFullJob = async () => {
    if (!validUrl) return;
    const next = await registerJobView(validUrl);
    if (next > 0) setViewCount(next);
  };

  // Smart Match
  const smartMatch = useMemo(() => {
    if (!activeAvatar) return null;
    return calculateSmartMatch(job, activeAvatar);
  }, [job, activeAvatar]);

  // Skill Booster
  const boostSuggestions = useMemo(() => {
    if (!smartMatch) return [];
    return generateBoostSuggestions(smartMatch.missingRequirements);
  }, [smartMatch]);

  // Dimension matching
  const dimMatch = useMemo(() => {
    const jobDims = job.dimensions ?? defaultJobDimensions;
    return calculateDimensionMatch(user.profile.dimensions, jobDims);
  }, [job, user.profile.dimensions]);

  // Unknown fields
  const unknowns = useMemo(() => detectUnknowns(user.profile.dimensions), [user.profile.dimensions]);

  const handleSave = () => {
    setSaved(!saved);
    onSaveJob?.(job);
  };

  const handleTestLanguage = (language: string) => {
    setLangTestLang(language);
    setLangTestOpen(true);
  };

  return (
    <>
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: index * 0.06, duration: 0.4 }}
        className="group bg-card rounded-xl border border-border shadow-sm transition-all duration-300 overflow-hidden hover:scale-[1.02] hover:-translate-y-1 hover:border-navy hover:ring-2 hover:ring-navy/40 hover:shadow-job-hover"
      >
        <div className="p-5">
          {/* Header */}
          <div className="flex items-start justify-between mb-3">
            <div className="flex-1 min-w-0">
              <h3 className="font-semibold text-foreground text-lg leading-tight">{job.title}</h3>
              <div className="text-muted-foreground text-sm mt-0.5 flex items-center gap-2 flex-wrap">
                {employerSlug ? (
                  <Link to={`/company/${employerSlug}`} className="flex items-center gap-2 hover:text-foreground">
                    {employerCompany?.logo && <img src={employerCompany.logo} alt="" className="w-6 h-6 rounded object-contain bg-muted" />}
                    <span className="underline-offset-2 hover:underline">{employerCompany?.name ?? job.company}</span>
                  </Link>
                ) : <span>{job.company}</span>}
                {employerCompany?.trust_level && (
                  <Badge variant="secondary" className="text-[10px] px-2 py-0">{TRUST_LABELS[employerCompany.trust_level ?? "new"]}</Badge>
                )}
                {!employerSlug && companySignalBadge && (
                  <span className={`text-[10px] px-2 py-0.5 rounded-full border ${companySignalBadge.className}`}>
                    {companySignalBadge.label}
                  </span>
                )}
              </div>
            </div>
            <div className={`flex flex-col items-center px-3 py-2 rounded-lg border ${scoreColor} relative`}>
              <div className="flex items-center gap-1">
                <span className="text-2xl font-bold leading-none">{job.matchScore}% shoda</span>
                <InfoTooltip content="Match Score ukazuje, jak dobře tato pozice odpovídá tvému profilu. 80%+ = skvělý match, 60-79% = dobrý match, pod 60% = nízká shoda." />
              </div>
              <span className="text-[10px] font-medium mt-0.5">{scoreLabel}</span>
            </div>
          </div>

          {/* Match reasons */}
          {(() => {
            const pills = (Array.isArray(job.matchReasons) ? job.matchReasons : [])
              .map((r) => toCzechPill(r))
              .filter((r) => r.length > 0);
            if (pills.length === 0) return null;
            return (
              <div className="flex gap-1 flex-wrap mt-2 mb-3">
                {pills.map((r, idx) => (
                  <span
                    key={`${idx}-${r}`}
                    className="text-xs px-2 py-1 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 rounded-full"
                  >
                    {r}
                  </span>
                ))}
              </div>
            );
          })()}

          {/* Dimension breakdown (collapsible) */}
          {scoreDimensions && Object.keys(scoreDimensions).length > 0 && (
            <div className="mb-3 border border-border/40 rounded-lg overflow-hidden">
              <button
                onClick={() => setDimensionsOpen((v) => !v)}
                className="w-full flex items-center justify-between px-3 py-2 text-xs font-medium text-foreground hover:bg-secondary/40 transition-colors"
              >
                <span>Detaily shody</span>
                {dimensionsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>
              {dimensionsOpen && (
                <div className="px-3 py-2 space-y-1.5 bg-secondary/20">
                  {Object.entries(DIMENSION_LABELS).map(([key, label]) => {
                    const v = Math.max(0, Math.min(100, Number(scoreDimensions[key] ?? 0)));
                    return (
                      <div key={key} className="flex items-center gap-2">
                        <span className="text-[11px] text-muted-foreground w-16 shrink-0">{label}</span>
                        <div className="flex-1 h-2 bg-muted rounded-full overflow-hidden">
                          <div className={`h-full ${dimColor(v)} transition-all`} style={{ width: `${v}%` }} />
                        </div>
                        <span className="text-[11px] font-medium text-foreground w-8 text-right">{v}</span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Warnings */}
          {jobWarnings.length > 0 && (
            <div className="mb-3 flex items-start gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30">
              <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-800 dark:text-amber-200 space-y-0.5">
                {jobWarnings.map((w, i) => (
                  <p key={i}>⚠️ {w}</p>
                ))}
              </div>
            </div>
          )}

          {/* Hard filter warning */}
          {job.hardFiltered && (
            <div className="flex items-center gap-1.5 mb-2 px-2.5 py-1.5 rounded-lg bg-destructive/10 border border-destructive/20">
              <AlertTriangle className="w-3.5 h-3.5 text-destructive shrink-0" />
              <span className="text-xs font-medium text-destructive">Not fully eligible — {job.hardFilterReason}</span>
            </div>
          )}

          {/* Meta */}
          <div className="flex flex-wrap gap-2 text-sm text-muted-foreground mb-3">
            <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{locationDisplay}</span>
            <span className="flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" />{job.type}</span>
            <span className="flex items-center gap-1" title="Kolik lidí si tuto nabídku zobrazilo na našich stránkách">
              <Eye className="w-3.5 h-3.5" />{formatViews(viewCount)} zobrazení
            </span>
          </div>

          {/* Market Heat Index */}
          {job.applicants != null && job.positions != null && (
            <div className="mb-3">
              <MarketHeatIndex
                applicants={job.applicants}
                positions={job.positions}
                avgDaysToFill={job.avgDaysToFill}
              />
            </div>
          )}

          {/* Pay in CZK per hour */}
          <div className="bg-secondary/50 rounded-lg p-3 mb-3" data-testid="pay-line">
            <div className="flex items-center gap-1.5">
              <Banknote className="w-4 h-4 text-accent" />
              <span className={`font-semibold text-sm ${payLine.kind === "none" ? "text-muted-foreground italic" : "text-foreground"}`}>{payLine.text}</span>
              <InfoTooltip content={payLine.kind === "minimum"
                ? `Inzerát plat neuvádí. Zobrazujeme minimum pro tuto zemi/obor (${payLine.year}), přepočteno denním kurzem ČNB.`
                : "Přepočteno denním kurzem ČNB. Měsíční a roční částky jsou přepočtené na hodinu při 40 h týdně (cca)."} />
              {payLine.kind === "minimum" && (
                <a href={payLine.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground">zdroj</a>
              )}
            </div>
          </div>

          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mb-3" data-testid="job-tags">
              {tags.map((t) => (
                <span key={t} className="text-xs font-medium px-2 py-1 rounded-full bg-secondary text-secondary-foreground border border-border">{t}</span>
              ))}
            </div>
          )}

          {/* AI Summary */}
          <p className="text-sm text-foreground/80 mb-3">{job.aiSummary}</p>

          {/* Real Value Insight */}
          {hasRealSalary && costInsight && (
            <div className="mb-3">
              <RealValueInsight insight={costInsight} userCurrency={userCurrency} />
            </div>
          )}

          {/* Skills */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {job.skills.map(skill => (
              <Badge key={skill} variant="secondary" className="text-xs">{skill}</Badge>
            ))}
          </div>

          {/* Why this match */}
          <div className="bg-secondary/30 rounded-lg p-3 border border-border/30 mb-3">
            <div className="flex items-center gap-1.5 mb-2">
              <Sparkles className="w-4 h-4 text-accent" />
              <span className="font-medium text-foreground text-sm">Why this job fits you</span>
              <InfoTooltip content="AI analýza shrnuje klíčové důvody, proč ti tato pozice sedí (zelené) a kde mohou být slabší stránky (oranžové)." />
            </div>
            <ul className="space-y-1">
              {job.matchReasons.slice(0, 3).map((r, i) => (
                <li key={i} className="text-xs text-foreground/80 flex items-start gap-1.5">
                  <TrendingUp className="w-3 h-3 text-emerald-500 mt-0.5 shrink-0" />
                  {r}
                </li>
              ))}
              {job.negativeSignals.slice(0, 2).map((r, i) => (
                <li key={`neg-${i}`} className="text-xs text-muted-foreground flex items-start gap-1.5">
                  <TrendingDown className="w-3 h-3 text-amber-500 mt-0.5 shrink-0" />
                  {r}
                </li>
              ))}
            </ul>
          </div>

          {/* Skill Booster */}
          {boostSuggestions.length > 0 && (
            <div className="mb-3">
              <SkillBooster suggestions={boostSuggestions} onTestLanguage={handleTestLanguage} />
            </div>
          )}

          {/* Expanded: Smart Match + Dimension Breakdown */}
          {expanded && (
            <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} className="mb-3 space-y-3">
              {smartMatch && (
                <div className="bg-secondary/20 rounded-lg p-3 border border-border/20">
                  <h4 className="text-xs font-semibold text-foreground mb-2">Smart Match Breakdown</h4>
                  <SmartMatchScore result={smartMatch} />
                </div>
              )}
              <div className="bg-secondary/20 rounded-lg p-3 border border-border/20">
                <DimensionBreakdown categories={dimMatch.categories} overallScore={dimMatch.overallScore} overallConfidence={dimMatch.overallConfidence} />
              </div>
              {unknowns.length > 0 && (
                <UnknownEngine unknowns={unknowns} onAnswerQuestion={() => {}} />
              )}
            </motion.div>
          )}

          {/* Toggle */}
          <button
            onClick={() => setExpanded(!expanded)}
            className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 mb-3 transition-colors"
          >
            {expanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
            {expanded ? "Less details" : "Smart match breakdown"}
          </button>

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            {validUrl ? (
              <Button variant="outline" size="sm" className="text-xs" asChild>
                <a href={validUrl} target="_blank" rel="noopener noreferrer" onClick={handleViewFullJob}>
                  <ExternalLink className="w-3 h-3 mr-1" />View Full Job
                </a>
              </Button>
            ) : (
              <Button variant="outline" size="sm" className="text-xs" disabled>
                <ExternalLink className="w-3 h-3 mr-1" />URL not available
              </Button>
            )}
            <Button variant="outline" size="sm" className="text-xs" onClick={() => onGenerateCoverLetter?.(job)}>
              <FileText className="w-3 h-3 mr-1" />✉️ Připravit žádost
            </Button>
            <JobActionBar job={job} />
            {jobExtras.catalogJobId && <ReportJobButton jobId={jobExtras.catalogJobId} />}

          </div>
        </div>
      </motion.div>

      <LanguageTestDialog
        open={langTestOpen}
        onOpenChange={setLangTestOpen}
        language={langTestLang}
      />
    </>
  );
};

export default EnhancedJobCard;
