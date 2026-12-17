import { MoreDirectory, type MoreGroup } from "@/components/admin/MoreDirectory";
import { currentRole } from "@/lib/admin";
import type { AdminModule } from "@/lib/packs/types";
import { getRuntimeFarm } from "@/lib/profile";

type CatalogLink = {
  href: string;
  label: string;
  hint: string;
  module: AdminModule | null;
  find?: string;
};

const guide: CatalogLink[] = [
  { href: "/admin/guide", label: "Field guide", hint: "Photo, zones, rain advice, voice, and water", module: null, find: "plantix disease ndvi yield weather voice irrigation garden diagnose" },
  { href: "/admin/weather", label: "Weather trends", hint: "Week, month, and year on this pin", module: null, find: "rain yoy month week climate weather" },
  { href: "/admin/search", label: "Ask the notes", hint: "Talk or type — answers from your notes", module: null, find: "ask search voice" },
  { href: "/admin/season", label: "Season", hint: "Rain, harvest, planting windows", module: "season", find: "rain weather year" },
];

const work: CatalogLink[] = [
  { href: "/admin/today", label: "Today's report", hint: "Who came, work done, goats, water, problems, photos", module: null, find: "day daily report attendance whatsapp summary" },
  { href: "/admin/tasks", label: "Work list", hint: "Jobs with a due day. Tick them done with a photo.", module: "tasks", find: "task jobs assign" },
  { href: "/admin/workers", label: "Workers", hint: "Who came this week, and what is owed", module: null, find: "labour attendance wages pay coolie" },
  { href: "/admin/research", label: "Research", hint: "Studies, observations, and the month's records", module: null, find: "study trial experiment observation analysis monthly records learning" },
  { href: "/admin/team", label: "Team", hint: "Staff details, roles, and who can sign in", module: null, find: "staff people arjun sign in access roles" },
  { href: "/admin/brief", label: "Weekly brief", hint: "What to check this week", module: "brief", find: "tony print" },
];

const land: CatalogLink[] = [
  { href: "/admin/map?walk=fence", label: "Walk the fence", hint: "GPS the outer perimeter. Acres come from that walk.", module: "map", find: "gps boundary acres fence tony" },
  { href: "/admin/map?count=1", label: "Count a section", hint: "Photograph a belt or bed. Confirm trees and plants.", module: "map", find: "census photo trees plants" },
  { href: "/admin/map", label: "Map", hint: "Trees, beds, and the fence on this land", module: "map", find: "gps walk outline" },
  { href: "/admin/plots", label: "Plots", hint: "Named beds on the map", module: "plots" },
  { href: "/admin/stands", label: "Beds", hint: "Crop cycles on horticulture rows", module: "stands", find: "plants horticulture" },
  { href: "/admin/animals", label: "Goats", hint: "Herd, kids, deworming, vaccines", module: "animals", find: "goat cattle animals feed kidding deworm vaccine" },
  { href: "/admin/stay", label: "Stay", hint: "Occupancy history", module: "stay", find: "guests farm stay" },
];

const books: CatalogLink[] = [
  { href: "/admin/books", label: "Day book", hint: "Cash, bank, UPI — this Indian FY", module: "ledger", find: "gst gstin pan money ledger finance books" },
  { href: "/admin/books/new", label: "New bill", hint: "Photo, SMS, or type a voucher", module: "ledger", find: "gst invoice receipt bill" },
  { href: "/admin/books/reports", label: "Reports", hint: "P&L and GST for the CA", module: "ledger", find: "gst itr profit loss" },
];

const setup: CatalogLink[] = [
  { href: "/admin/nodes", label: "Nodes", hint: "Pair sensors and watch live values", module: "nodes", find: "pump mqtt sensor" },
  { href: "/admin/hardware", label: "4-acre kit", hint: "Phones first, then pond, soil, pump, rain", module: null, find: "lora kit" },
  { href: "/admin/setup", label: "Farm setup", hint: "Name, packs, map pin, first node", module: null, find: "onboard packs" },
];

export default async function AdminMorePage({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const params = await searchParams;
  const role = await currentRole();
  const runtime = await getRuntimeFarm();

  const staffHidden = new Set([
    "/admin/nodes",
    "/admin/hardware",
    "/admin/setup",
    "/admin/team",
    "/admin/map?walk=fence",
    "/admin/map?count=1",
  ]);

  function shown(links: CatalogLink[]) {
    return links.filter((link) => {
      if (link.module === "ledger" && role === "staff") return false;
      if (role === "staff" && staffHidden.has(link.href)) return false;
      if (link.module && !runtime.modules.includes(link.module)) return false;
      return true;
    });
  }

  const groups: MoreGroup[] = [
    { id: "work", title: "Work", blurb: "The day's report, jobs, workers, research, and the team.", links: shown(work) },
    { id: "guide", title: "Guide", blurb: "A sick leaf, the rain record, and questions from the notes.", links: shown(guide) },
    { id: "land", title: "Land", blurb: "Map, beds, goats, and stay.", links: shown(land) },
    { id: "books", title: "Books", blurb: "Bills, the day book, and GST.", links: shown(books) },
    { id: "setup", title: "Setup", blurb: "Sensors, the kit list, the fence walk, and the farm pin.", links: shown(setup) },
  ].filter((group) => group.links.length);

  return <MoreDirectory farmName={runtime.name} groups={groups} denied={params.denied} />;
}
