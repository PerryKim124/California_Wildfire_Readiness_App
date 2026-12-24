import { useState } from "react";
import Icon from "../components/Icon";
import { useI18n } from "../lib/i18n";

const QUESTIONS: [string, string][] = [
  ["Is ReadyCA free?", "Yes. There's nothing to buy and no ads."],
  ["Do I need an account?", "No. You can explore everything with a sample household. Create a free account to save your own plan across devices and to email a caregiver or send check-ins."],
  ["Does ReadyCA replace official alerts?", "No. Evacuation orders come from your county and local officials. ReadyCA helps you prepare and links to the official sources, so also sign up for your county's emergency alerts. Call 911 in an emergency."],
  ["Where does the information come from?", "Live fire detections come from NASA's FIRMS satellites, named fires from CAL FIRE, air quality from the Copernicus atmosphere model through Open-Meteo, and fire history from CAL FIRE's records. Preparedness guidance follows CAL FIRE, Cal OES, FEMA and Ready.gov."],
  ["What happens to my information?", "Your household plan is stored in your account, and only you can read it. Caregiver emails and check-ins never include medical notes, medications or your address, and your location is rounded before air quality is looked up."],
  ["Which languages does it support?", "English and Spanish, plus 17 more languages including Chinese, Tagalog, Vietnamese, Korean, Armenian, Persian and Punjabi. Choose one from the language menu at the top."],
  ["Can it help an older parent or someone with a disability?", "Yes. The Accessibility section plans for extra time and help, medical equipment, medications and alerts that don't rely on one sense, and you can name a caregiver for anyone in your household."],
];

export default function Faq() {
  const { t } = useI18n();
  const [open, setOpen] = useState<number | null>(0);
  return <dl className="faq">{QUESTIONS.map(([q, a], i) => <div key={q} className={open === i ? "open" : ""}>
    <dt><button type="button" aria-expanded={open === i} aria-controls={`faq-${i}`} id={`faq-q-${i}`} onClick={() => setOpen(open === i ? null : i)}>{t(q)}<Icon name="chevron" size={18}/></button></dt>
    <dd id={`faq-${i}`} role="region" aria-labelledby={`faq-q-${i}`} hidden={open !== i}>{t(a)}</dd>
  </div>)}</dl>;
}
