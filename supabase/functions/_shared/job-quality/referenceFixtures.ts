/** All values are fictional owner-approved test examples, never market wages or live offers. */
import type { Context, QualityJob } from "./types.ts";
import { GOLD_AREAS, type GoldFact } from "./goldStandard.ts";
export const REFERENCE_NOW="2027-01-01T22:00:00Z";
export interface ReferenceFixture {code:string;label:string;fictional:true;jobs:QualityJob[];contexts:Context[]}
const MODELS=[
 {code:"A",label:"Sezónní pomocník hotelu v Norsku",titles:["Pomocný pracovník hotelu"],country:"Norway",city:"Tromsø",min:[210],max:[230],currency:"NOK",unit:"hour",hours:40,skills:["Základní hotelové práce"],schedule:"Sezónní směny",housing:"Sdílený zaměstnanecký pokoj, modelově 3000 NOK/měsíc"},
 {code:"B",label:"Skladový pracovník v Německu",titles:["Skladový pracovník"],country:"Germany",city:"Hamburg",min:[16],max:[18],currency:"EUR",unit:"hour",hours:40,skills:["Manipulace se zbožím","Bezpečnost práce"],schedule:"Ranní a odpolední směny",housing:"Modelové ubytování a doprava"},
 {code:"C",label:"Software engineer ve Švýcarsku",titles:["Software Engineer"],country:"Switzerland",city:"Zürich",min:[110000],max:[125000],currency:"CHF",unit:"year",hours:40,skills:["TypeScript","SQL"],schedule:"80–100 % úvazek; uvedená roční mzda při 100 %",housing:"Modelová informace: zaměstnavatel ubytování neposkytuje"},
 {code:"D",label:"Offshore servisní technik v Norsku",titles:["Offshore servisní technik"],country:"Norway",city:"Stavanger",min:[600000],max:[760000],currency:"NOK",unit:"year",hours:40,skills:["Modelová technická certifikace","Modelové bezpečnostní školení"],schedule:"Modelová rotace 2 týdny práce / 4 týdny volna; není právní ani tržní tvrzení",housing:"Modelově garantované ubytování během rotace a doprava"},
 {code:"E",label:"Dvě samostatné hotelové pozice pro pár ve Švýcarsku",titles:["Hotelový pracovník A","Hotelový pracovník B"],country:"Switzerland",city:"Davos",min:[4200,4400],max:[4200,4400],currency:"CHF",unit:"month",hours:40,skills:["Modelové hotelové dovednosti"],schedule:"Modelově navazující termíny 1. 6. až 30. 9. 2027",housing:"Modelově potvrzené společné ubytování"},
] as const;
export function referenceFixtures():ReferenceFixture[] {
  return MODELS.map(model=>{
    const jobs:QualityJob[]=[],contexts:Context[]=[];
    model.titles.forEach((title,index)=>{
      const id=`GOLD-${model.code}-${index+1}`,url=`https://leslie-fixtures.org/jobs/${id}`;
      const job:QualityJob={id,external_id:id,source_portal:"synthetic",is_test:true,url,title,company:`Fiktivní zaměstnavatel ${model.code}`,description:`Fiktivní referenční pracovní nabídka: ${title}. Náplň práce a podmínky jsou vytvořené výhradně pro syntetické testování Leslie. Žádná nabídka ani částka není reálné tržní tvrzení.`,country:model.country,location:`${model.city}, ${model.country}`,posted_at:"2026-12-30",fetched_at:REFERENCE_NOW,salary_min:model.min[index],salary_max:model.max[index],currency:model.currency,raw_data:{salary_period:model.unit,salary_basis:"gross",guaranteed_hours:model.hours,working_hours:model.schedule,required_skills:model.skills,accommodation_terms:model.housing},job_type:model.code==="A" ? "seasonal":"full-time",accommodation:model.code==="C" ? "not_provided":"included",language_requirements:["en"],benefits:["transport"]};
      const evidence:Record<string,GoldFact>={};
      // Fully documented synthetic values exercise the reference scoring contract, not real-world verification.
      const values:Record<string,unknown>={original_id:id,original_link:url,source:"synthetic",title,employer:job.company,employer_type:"direct",country:model.country,location_or_documented_remote:job.location,meaningful_description:job.description,
        application_method:"Modelový postup přihlášení v referenčním testu",current_offer_evidence:true,acquired_and_verified_dates:REFERENCE_NOW,
        employment_type:job.job_type,workload:model.code==="C" ? "80–100 %":"100 %",guaranteed_hours:model.hours,working_schedule:model.schedule,contract_type:"Modelová pracovní smlouva",contract_duration:model.code==="A"||model.code==="E" ? "Sezónní model":"Modelová dlouhodobá smlouva",start_date:"2027-06-01",end_date_or_indefinite:model.code==="A"||model.code==="E" ? "2027-09-30":"Modelově na dobu neurčitou",application_deadline:"2027-05-01",required_experience:"Modelově základní praxe",required_skills:model.skills,required_languages:["en"],mandatory_vs_preferred:"Modelově rozlišeno povinné a výhodou",
        offered_salary:{min:job.salary_min,max:job.salary_max},currency:model.currency,pay_unit:model.unit,gross_net:"gross",guaranteed_base:{min:job.salary_min,max:job.salary_max},variable_pay_rules:"Modelově žádné bonusy nejsou zahrnuty v základu",overtime_rules:"Modelové explicitní podmínky bez tvrzení o zákonném tarifu",deductions:"Modelově explicitně popsáno",recruitment_fees:0,
        work_location_scope:job.location,accommodation_status:job.accommodation,accommodation_guarantee:model.housing,accommodation_cost:model.code==="A" ? {amount:3000,currency:"NOK",period:"month"}:"Fiktivní explicitní podmínky",accommodation_type:model.housing,commute_options:"Modelová doprava",food_terms:"Modelově výslovně popsány podmínky stravy",insurance_terms:"Modelové pojistné podmínky bez právního závěru",equipment_terms:"Modelové pracovní vybavení",couple_work_terms:model.code==="E" ? "Potvrzená návaznost dvou pozic a společné ubytování":"Modelově výslovně uvedeno, že práce pro pár není garantována"};
      for(const area of GOLD_AREAS) for(const key of area.criteria) evidence[key]={jobId:id,state:"DOCUMENTED",value:values[key] ?? true,source:"fictional_reference",reference:`fixture:${id}:${key}`,checkedAt:REFERENCE_NOW,method:"synthetic_fixture"};
      jobs.push(job);contexts.push({now:REFERENCE_NOW,goldEvidence:evidence,link:{jobId:id,requestedUrl:url,checkedAt:REFERENCE_NOW,scope:"detail",status:200,identityMatched:true,content:"job",source:"fictional_reference"}});
    });
    return {code:model.code,label:model.label,fictional:true,jobs,contexts};
  });
}
export function referenceVariant(job:QualityJob,ctx:Context,kind:"missing"|"conflicting"|"unverified"):{job:QualityJob;context:Context} {
  const j=structuredClone(job),c=structuredClone(ctx);
  if(kind==="missing") {j.salary_min=null;j.salary_max=null;j.description=null;c.goldEvidence!.offered_salary={jobId:j.id,state:"MISSING_CATALOG"};c.goldEvidence!.meaningful_description={jobId:j.id,state:"MISSING_CATALOG"};}
  if(kind==="conflicting") {j.salary_min=100;j.salary_max=1;c.goldEvidence!.offered_salary={...c.goldEvidence!.offered_salary,state:"CONFLICT"};j.location="Toronto, Canada";c.goldEvidence!.original_country_consistency={...c.goldEvidence!.original_country_consistency,state:"CONFLICT"};}
  if(kind==="unverified") {c.link={...c.link!,status:429,identityMatched:false,content:"blocked"};for(const f of Object.values(c.goldEvidence!)) {f.state="UNVERIFIED";} }
  return {job:j,context:c};
}
