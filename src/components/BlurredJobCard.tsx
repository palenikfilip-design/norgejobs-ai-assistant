import { useMemo } from "react";
import { motion } from "framer-motion";
import { MapPin, Briefcase, Lock, Crown, Gift, Banknote, Loader2, Unlock } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { EnhancedJob } from "@/utils/jobMatching";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { usePayReference } from "@/hooks/usePayReference";
import { buildPayLine } from "@/lib/jobPay";
import { jobTags } from "@/lib/jobFacts";
import type { CatalogFacts } from "@/hooks/useLiveMatches";

interface BlurredJobCardProps {
  showMatch?: boolean;
  job: EnhancedJob;
  index: number;
  /** Unlocks the server still allows today (0 for a used-up Free day). */
  remainingUnlocks: number;
  unlocking: boolean;
  canUnlock: boolean;
  onUnlock: () => void;
  freeUnlocksAvailable: number;
  onUnlockWithFree: () => void;
}

// A locked card shows only what the server sends for locked offers: title, country and
// region, pay, category, tags and the match. The blurred block is decoration, not data.
const BlurredJobCard = ({ job, index, remainingUnlocks, unlocking, canUnlock, onUnlock, freeUnlocksAvailable, onUnlockWithFree, showMatch = true }: BlurredJobCardProps) => {
  const navigate = useNavigate();
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage || i18n.language || "cs").startsWith("en") ? "en" : "cs";
  const extras = job as EnhancedJob & { catalog?: CatalogFacts | null; category?: string | null };
  const catalog = extras.catalog ?? null;
  const payRef = usePayReference();
  const payLine = useMemo(() => buildPayLine({
    pay: catalog?.pay, targetCurrency: payRef.targetCurrency, rateDates: payRef.rateDates, language: i18n.language,
    salaryText: catalog?.salary ?? null,
    salaryMin: catalog?.salary_min,
    salaryMax: catalog?.salary_max,
    currency: catalog?.currency,
    country: catalog?.country ?? job.country,
    category: catalog?.display_category ?? extras.category ?? null,
    ratesCzk: payRef.ratesCzk,
    minimumWages: payRef.minimumWages,
  }), [catalog, job.country, extras.category, payRef]);
  const tags = useMemo(() => catalog ? jobTags({
    beginnerFriendly: catalog.beginner_friendly,
    englishOk: catalog.english_ok,
    accommodation: catalog.accommodation, languages: catalog.languages_required, benefitTags: catalog.benefit_tags,
    seasonKind: catalog.season_kind,
    seasonYears: catalog.season_years,
  }, lang) : [], [catalog, lang]);
  const category = catalog?.display_category ?? extras.category ?? null;
  const place = [job.city && job.city !== "—" ? job.city : null, job.country].filter(Boolean).join(", ");

  const scoreColor = job.matchScore >= 80
    ? "text-emerald-500 bg-emerald-500/10 border-emerald-500/30"
    : job.matchScore >= 60
    ? "text-amber-500 bg-amber-500/10 border-amber-500/30"
    : "text-red-500 bg-red-500/10 border-red-500/30";

  const matchLabel = job.matchScore >= 80 ? "Very strong fit" : job.matchScore >= 60 ? "Good fit" : "Potential fit";

  return (
    <motion.div
      initial={{ opacity: 0, y: 20 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: index * 0.06, duration: 0.4 }}
      className="bg-card rounded-xl border border-border shadow-sm overflow-hidden relative"
      data-testid="locked-job-card"
    >
      <div className="p-5">
        {/* Visible: title + match */}
        <div className="flex items-start justify-between mb-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-foreground text-lg leading-tight">{job.title}</h3>
          </div>
          {showMatch && <div className={`flex flex-col items-center px-3 py-2 rounded-lg border ${scoreColor}`}>
            <span className="text-2xl font-bold leading-none">{job.matchScore}%</span>
            <span className="text-[10px] font-medium mt-0.5">{matchLabel}</span>
          </div>}
        </div>

        {/* Visible: country/region + category */}
        <div className="flex flex-wrap gap-2 text-sm text-muted-foreground mb-3">
          {place && <span className="flex items-center gap-1"><MapPin className="w-3.5 h-3.5" />{place}</span>}
          {category && <span className="flex items-center gap-1"><Briefcase className="w-3.5 h-3.5" />{category}</span>}
        </div>

        {/* Visible: pay */}
        <div className="bg-secondary/50 rounded-lg p-3 mb-3" data-testid="pay-line">
          <div className="flex items-center gap-1.5">
            <Banknote className="w-4 h-4 text-accent" />
            <span className={`font-semibold text-sm ${payLine.kind === "none" ? "text-muted-foreground italic" : "text-foreground"}`}>{payLine.text}</span>
          </div>
          {payLine.conversion && <p className="text-xs text-muted-foreground mt-1">{payLine.conversion}</p>}
          {payLine.note && <p className="text-xs text-muted-foreground mt-1" role="note">{payLine.note}</p>}
        </div>

        {tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5 mb-3" data-testid="job-tags">
            {tags.map((tag) => (
              <span key={tag} className="text-xs font-medium px-2 py-1 rounded-full bg-secondary text-secondary-foreground border border-border">{tag}</span>
            ))}
          </div>
        )}

        {/* Blurred decoration + unlock */}
        <div className="relative">
          <div className="blur-md select-none pointer-events-none" aria-hidden>
            <p className="text-sm text-foreground/80 mb-3">
              This position offers excellent growth opportunities with a focus on modern technologies
              and a collaborative team environment in a dynamic company.
            </p>
            <div className="flex flex-wrap gap-1.5 mb-3">
              <span className="px-2 py-1 rounded bg-secondary text-xs">React</span>
              <span className="px-2 py-1 rounded bg-secondary text-xs">TypeScript</span>
              <span className="px-2 py-1 rounded bg-secondary text-xs">Node.js</span>
            </div>
            <div className="h-16" />
          </div>

          <div className="absolute inset-0 flex flex-col items-center justify-center bg-card/60 backdrop-blur-sm rounded-lg">
            <Lock className="w-6 h-6 text-muted-foreground mb-1" />
            <p className="text-xs text-muted-foreground text-center px-4 mb-3">
              {canUnlock ? t("dashboard.lockedHint") : t("dashboard.unavailable")}
            </p>

            <div className="flex flex-col gap-2 w-full px-6">
              {canUnlock && remainingUnlocks > 0 && (
                <Button className="w-full" size="sm" onClick={onUnlock} disabled={unlocking}>
                  {unlocking ? <Loader2 className="w-4 h-4 mr-1.5 animate-spin" /> : <Unlock className="w-4 h-4 mr-1.5" />}
                  {unlocking ? t("dashboard.unlocking") : `${t("dashboard.unlock")} (${t("dashboard.unlockLeft", { count: remainingUnlocks })})`}
                </Button>
              )}
              <Button
                className="w-full bg-accent-gradient text-accent-foreground"
                size="sm"
                onClick={() => navigate("/premium")}
              >
                <Crown className="w-4 h-4 mr-1.5" />
                Upgrade to Premium
              </Button>
              {canUnlock && remainingUnlocks <= 0 && freeUnlocksAvailable > 0 && (
                <Button variant="outline" size="sm" className="w-full" onClick={onUnlockWithFree} disabled={unlocking}>
                  <Gift className="w-4 h-4 mr-1.5" />
                  Unlock 1 job ({freeUnlocksAvailable} left)
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default BlurredJobCard;
