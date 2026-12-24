// Where ReadyCA's guidance and data come from, shown in Settings → Sources & evidence.
// `org` matches the `source` field on readiness tasks, so each source can list the plan
// tasks it backs.

export type SourceOrg = "CAL FIRE" | "Cal OES" | "FEMA" | "Ready.gov" | "CDPH" | "Data";

export type Source = {
  org: SourceOrg;
  publisher: string;
  title: string;
  topic: string;
  /** What ReadyCA takes from it. */
  use: string;
  url: string;
};

export const SOURCE_ORGS: SourceOrg[] = ["CAL FIRE", "Cal OES", "FEMA", "Ready.gov", "CDPH", "Data"];

export const SOURCES: Source[] = [
  { org: "CAL FIRE", publisher: "California Department of Forestry and Fire Protection", title: "Ready, Set, Go! wildfire preparedness", topic: "Evacuation planning", use: "Evacuation routes, leaving early, and the steps to take before you go.", url: "https://www.readyforwildfire.org/prepare-for-wildfire/" },
  { org: "CAL FIRE", publisher: "California Department of Forestry and Fire Protection", title: "Defensible space", topic: "Home protection", use: "The zones around a home, starting with the ember-resistant first 5 feet.", url: "https://www.readyforwildfire.org/prepare-for-wildfire/defensible-space/" },
  { org: "CAL FIRE", publisher: "California Department of Forestry and Fire Protection", title: "Hardening your home", topic: "Home protection", use: "Roofs, gutters, vents, and other ways embers get into homes.", url: "https://www.readyforwildfire.org/prepare-for-wildfire/hardening-your-home/" },
  { org: "CAL FIRE", publisher: "California Department of Forestry and Fire Protection", title: "Incidents and fire statistics", topic: "Local fire history", use: "Past fires by county, used for fire-season timing and the Advisor's fire answers.", url: "https://www.fire.ca.gov/incidents" },
  { org: "Cal OES", publisher: "California Governor's Office of Emergency Services", title: "CalAlerts county emergency alerts", topic: "Alerts", use: "Where to sign up for official evacuation warnings and orders.", url: "https://calalerts.org/" },
  { org: "Cal OES", publisher: "California Governor's Office of Emergency Services", title: "Evacuation zone lookup (Genasys Protect)", topic: "Evacuation zones", use: "Finding the zone officials use when they issue orders.", url: "https://protect.genasys.com/" },
  { org: "FEMA", publisher: "Federal Emergency Management Agency", title: "Make a plan", topic: "Communication", use: "Out-of-area contacts, household roles, and planning for people who need help.", url: "https://www.ready.gov/plan" },
  { org: "Ready.gov", publisher: "Ready.gov (FEMA)", title: "Build a kit", topic: "Emergency supplies", use: "What goes in a 72-hour kit, including a gallon of water per person per day.", url: "https://www.ready.gov/kit" },
  { org: "Ready.gov", publisher: "Ready.gov (FEMA)", title: "Pets and animals", topic: "Pet readiness", use: "Carriers, records, and supplies so pets can evacuate with you.", url: "https://www.ready.gov/pets" },
  { org: "Ready.gov", publisher: "Ready.gov (FEMA)", title: "Wildfires", topic: "Wildfire basics", use: "What to do before, during, and after a wildfire.", url: "https://www.ready.gov/wildfires" },
  { org: "CDPH", publisher: "California Department of Public Health", title: "Wildfire smoke and health", topic: "Health", use: "Protecting your household from smoke, including N95 masks.", url: "https://www.cdph.ca.gov/" },
  { org: "Data", publisher: "NASA FIRMS", title: "Active fire detections", topic: "Live data", use: "Satellite fire detections from the last 24 hours, for nearby-fire alerts and maps.", url: "https://firms.modaps.eosdis.nasa.gov/" },
  { org: "Data", publisher: "Open-Meteo", title: "Wind and air quality estimates", topic: "Live data", use: "Model estimates of wind, humidity, and air quality near your home and nearby fires. Not weather station readings.", url: "https://open-meteo.com/" },
  { org: "Data", publisher: "California Governor's Office of Emergency Services", title: "California Active Evacuation Zones", topic: "Evacuation zones", use: "Checking whether your zone is listed with a warning or order. Counties and Genasys Protect are the official word.", url: "https://experience.arcgis.com/experience/26648d73314e432aa5e0255e0a9890e6/" },
  { org: "Data", publisher: "OpenStreetMap contributors", title: "Maps, address search, and routing", topic: "Live data", use: "Finding places and planning evacuation routes. Routes don't know about closures.", url: "https://www.openstreetmap.org/" },
];
